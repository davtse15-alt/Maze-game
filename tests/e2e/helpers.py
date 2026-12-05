"""Shared opaque-box E2E test harness for Little Steps Maze.

Provides:
- EphemeralMazeServer: ThreadingHTTPServer bound to 127.0.0.1:0 with strict
  /Maze-game/ subpath mode (returning 404 for root-relative asset leaks),
  opt-in root `/` parity mode, and synthetic /playroom-embed.html iframe host.
- MazeE2ETestCase: Class-scoped headless Chromium + ephemeral server with
  per-test isolated BrowserContext, Page, and runtime/network error capture.
- Pure opaque-box Board reader, path simulator, BFS solver, wall-bonk finder,
  and short-stop finder operating solely on Contract #5 DOM tiles.
- Unified PageOrFrame (Page | Frame) DOM actions, read-only MutationObserver
  state tracing, deterministic waits (zero time.sleep), and geometry checks.
"""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import mimetypes
from pathlib import Path
import re
import threading
from typing import Any, Literal, Sequence, Union
import unittest
from urllib.parse import unquote, urlsplit

from playwright.sync_api import (
    Browser,
    BrowserContext,
    Frame,
    Page,
    Playwright,
    TimeoutError as PlaywrightTimeoutError,
    sync_playwright,
)

# ---------------------------------------------------------------------------
# 1. Constants & Shared Types
# ---------------------------------------------------------------------------

Direction = Literal["up", "down", "left", "right"]
Coord = tuple[int, int]
PageOrFrame = Union[Page, Frame]

REPO_ROOT: Path = Path(__file__).resolve().parents[2]
SUBPATH_PREFIX: str = "/Maze-game"
EMBED_PATH: str = "/playroom-embed.html"

CHARACTER_ORDER: tuple[str, ...] = ("bunny", "dino", "astronaut", "numberblock")
WORLD_ORDER: tuple[str, ...] = (
    "london",
    "san-francisco",
    "new-york",
    "singapore",
    "north-pole",
)
WORLD_LABEL_SUBSTRINGS: dict[str, str] = {
    "london": "london",
    "san-francisco": "san francisco",
    "new-york": "new york",
    "singapore": "singapore",
    "north-pole": "north pole",
}
DIFFICULTY_ORDER: tuple[str, ...] = ("auto", "easy", "medium", "hard")
DIFFICULTY_BOUNDS: dict[str, tuple[int, int]] = {
    "auto": (2, 7),
    "easy": (2, 3),
    "medium": (4, 5),
    "hard": (6, 7),
}

VALID_TILE_TYPES: frozenset[str] = frozenset({"wall", "path", "start", "goal"})
DIRECTIONS: tuple[Direction, ...] = ("up", "right", "down", "left")
DIR_DELTAS: dict[Direction, Coord] = {
    "up": (-1, 0),
    "down": (1, 0),
    "left": (0, -1),
    "right": (0, 1),
}
OPPOSITE_DIR: dict[Direction, Direction] = {
    "up": "down",
    "down": "up",
    "left": "right",
    "right": "left",
}
DIR_TO_BUTTON_ID: dict[Direction, str] = {
    "up": "#btn-up",
    "down": "#btn-down",
    "left": "#btn-left",
    "right": "#btn-right",
}
DIR_TO_ARROW_KEY: dict[Direction, str] = {
    "up": "ArrowUp",
    "down": "ArrowDown",
    "left": "ArrowLeft",
    "right": "ArrowRight",
}
DIR_TO_WASD_KEY: dict[Direction, str] = {
    "up": "w",
    "down": "s",
    "left": "a",
    "right": "d",
}

DEFAULT_ACTION_TIMEOUT_MS: int = 6_000
DEFAULT_NAV_TIMEOUT_MS: int = 10_000
DEFAULT_RUN_TIMEOUT_MS: int = 12_000

EXPLICIT_MIME_TYPES: dict[str, str] = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".ogg": "audio/ogg",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".webmanifest": "application/manifest+json",
}


# ---------------------------------------------------------------------------
# 2. Ephemeral HTTP Server
# ---------------------------------------------------------------------------


def _build_playroom_embed_html(iframe_src: str) -> bytes:
    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <link rel="icon" href="data:," />
  <title>Playroom Embed Harness</title>
  <style>
    html, body {{
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #1e2430;
    }}
    #gameFrame {{
      display: block;
      width: 100%;
      height: 100%;
      border: 0;
    }}
  </style>
</head>
<body>
  <iframe
    id="gameFrame"
    class="stage-frame"
    title="Maze Game"
    src="{iframe_src}"
    allow="microphone; autoplay; fullscreen; clipboard-read; clipboard-write"
    allowfullscreen
  ></iframe>
</body>
</html>
"""
    return html.encode("utf-8")


class _QuietThreadingHTTPServer(ThreadingHTTPServer):
    daemon_threads: bool = True
    allow_reuse_address: bool = True


class EphemeralMazeServer:
    """Ephemeral static HTTP server for strict subpath or root testing.

    In default ``mode="subpath"``, files are served ONLY under ``/Maze-game/*``
    (plus ``/playroom-embed.html`` and ``301 /Maze-game -> /Maze-game/``).
    Requests to root paths like ``/styles.css``, ``/src/game.js``, or
    ``/assets/...`` intentionally return HTTP 404 so root-relative path leaks
    fail loudly.
    """

    def __init__(
        self,
        root_dir: Path | str = REPO_ROOT,
        *,
        mode: Literal["subpath", "root"] = "subpath",
        subpath_prefix: str = SUBPATH_PREFIX,
    ) -> None:
        if mode not in ("subpath", "root"):
            raise ValueError(f"Unsupported server mode: {mode!r}")
        self.root_dir: Path = Path(root_dir).resolve()
        self.mode: Literal["subpath", "root"] = mode
        self.subpath_prefix: str = "/" + subpath_prefix.strip("/")
        self._lock = threading.Lock()
        self._requests: list[tuple[str, str, int]] = []
        self._httpd: _QuietThreadingHTTPServer | None = None
        self._thread: threading.Thread | None = None
        self.port: int = 0

    @property
    def base_url(self) -> str:
        return f"http://127.0.0.1:{self.port}"

    @property
    def root_url(self) -> str:
        return f"http://127.0.0.1:{self.port}/"

    @property
    def subpath_url(self) -> str:
        return f"http://127.0.0.1:{self.port}{self.subpath_prefix}/"

    @property
    def embed_url(self) -> str:
        return f"http://127.0.0.1:{self.port}{EMBED_PATH}"

    @property
    def default_url(self) -> str:
        return self.subpath_url if self.mode == "subpath" else self.root_url

    def record_request(self, method: str, path: str, status: int) -> None:
        with self._lock:
            self._requests.append((method, path, int(status)))

    def get_requests(self) -> list[tuple[str, str, int]]:
        with self._lock:
            return list(self._requests)

    def clear_requests(self) -> None:
        with self._lock:
            self._requests.clear()

    def get_failed_requests(
        self, ignore_substrings: Sequence[str] = ("/favicon.ico",)
    ) -> list[tuple[str, str, int]]:
        failed: list[tuple[str, str, int]] = []
        for method, path, status in self.get_requests():
            if status < 400:
                continue
            if status == 404 and any(sub in path for sub in ignore_substrings):
                continue
            failed.append((method, path, status))
        return failed

    def start(self) -> "EphemeralMazeServer":
        if self._httpd is not None:
            return self

        server_owner = self
        root_resolved = self.root_dir
        mode = self.mode
        prefix = self.subpath_prefix
        prefix_slash = f"{prefix}/"
        embed_body = _build_playroom_embed_html(
            prefix_slash if mode == "subpath" else "/"
        )

        class _Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, format: str, *args: object) -> None:  # noqa: A002
                return

            def do_GET(self) -> None:  # noqa: N802
                self._serve(send_body=True)

            def do_HEAD(self) -> None:  # noqa: N802
                self._serve(send_body=False)

            def _write_bytes(
                self,
                status: int,
                content_type: str,
                body: bytes,
                *,
                send_body: bool,
                extra_headers: dict[str, str] | None = None,
            ) -> None:
                req_path = urlsplit(self.path).path
                server_owner.record_request(self.command, req_path, status)
                try:
                    self.send_response(status)
                    self.send_header("Content-Type", content_type)
                    self.send_header("Content-Length", str(len(body)))
                    self.send_header("Cache-Control", "no-store")
                    self.send_header("Accept-Ranges", "none")
                    if extra_headers:
                        for k, v in extra_headers.items():
                            self.send_header(k, v)
                    self.end_headers()
                    if send_body and body:
                        self.wfile.write(body)
                except (BrokenPipeError, ConnectionResetError):
                    pass

            def _send_404(self, send_body: bool) -> None:
                self._write_bytes(
                    HTTPStatus.NOT_FOUND,
                    "text/plain; charset=utf-8",
                    b"Not Found",
                    send_body=send_body,
                )

            def _serve(self, *, send_body: bool) -> None:
                raw_path = urlsplit(self.path).path

                if raw_path == EMBED_PATH:
                    self._write_bytes(
                        HTTPStatus.OK,
                        "text/html; charset=utf-8",
                        embed_body,
                        send_body=send_body,
                    )
                    return

                if mode == "subpath":
                    if raw_path == prefix:
                        self._write_bytes(
                            HTTPStatus.MOVED_PERMANENTLY,
                            "text/plain; charset=utf-8",
                            b"Moved Permanently",
                            send_body=send_body,
                            extra_headers={"Location": prefix_slash},
                        )
                        return
                    if not raw_path.startswith(prefix_slash):
                        self._send_404(send_body)
                        return
                    rel_raw = raw_path[len(prefix_slash) :]
                else:
                    rel_raw = raw_path.lstrip("/")

                rel_decoded = unquote(rel_raw)
                if "\x00" in rel_decoded:
                    self._send_404(send_body)
                    return
                # Guard against raw traversal segments before Path resolution.
                parts = [p for p in rel_decoded.split("/") if p]
                if any(p in ("..", ".") for p in parts):
                    self._send_404(send_body)
                    return

                candidate = root_resolved.joinpath(*parts) if parts else root_resolved
                try:
                    resolved = candidate.resolve(strict=False)
                    if not resolved.is_relative_to(root_resolved):
                        self._send_404(send_body)
                        return

                    if resolved.is_dir():
                        index_file = resolved / "index.html"
                        if index_file.is_file():
                            resolved = index_file
                        else:
                            self._send_404(send_body)
                            return

                    if not resolved.is_file():
                        self._send_404(send_body)
                        return
                except (OSError, ValueError, RuntimeError):
                    self._send_404(send_body)
                    return

                suffix = resolved.suffix.lower()
                content_type = (
                    EXPLICIT_MIME_TYPES.get(suffix)
                    or mimetypes.guess_type(str(resolved))[0]
                    or "application/octet-stream"
                )
                try:
                    body = resolved.read_bytes()
                except OSError:
                    self._send_404(send_body)
                    return

                self._write_bytes(
                    HTTPStatus.OK,
                    content_type,
                    body,
                    send_body=send_body,
                )

        self._httpd = _QuietThreadingHTTPServer(("127.0.0.1", 0), _Handler)
        self.port = int(self._httpd.server_address[1])
        self._thread = threading.Thread(
            target=self._httpd.serve_forever,
            kwargs={"poll_interval": 0.1},
            daemon=True,
            name=f"EphemeralMazeServer-{self.port}",
        )
        self._thread.start()
        return self

    def stop(self) -> None:
        httpd = self._httpd
        thread = self._thread
        self._httpd = None
        self._thread = None
        if httpd is not None:
            try:
                httpd.shutdown()
            except Exception:
                pass
            if thread is not None:
                try:
                    thread.join(timeout=3.0)
                except Exception:
                    pass
            try:
                httpd.server_close()
            except Exception:
                pass

    def __enter__(self) -> "EphemeralMazeServer":
        return self.start()

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        self.stop()


# ---------------------------------------------------------------------------
# 3. Playwright Chromium Base TestCase
# ---------------------------------------------------------------------------


class MazeE2ETestCase(unittest.TestCase):
    """Class-scoped headless Chromium + EphemeralMazeServer with per-test isolation."""

    server_mode: Literal["subpath", "root"] = "subpath"
    default_viewport: dict[str, int] = {"width": 1280, "height": 800}
    chromium_args: tuple[str, ...] = ("--autoplay-policy=no-user-gesture-required",)

    server: EphemeralMazeServer
    _pw: Playwright | None = None
    _browser: Browser | None = None

    @classmethod
    def _safe_cleanup_class(cls) -> None:
        browser = getattr(cls, "_browser", None)
        cls._browser = None
        if browser is not None:
            try:
                browser.close()
            except Exception:
                pass

        pw = getattr(cls, "_pw", None)
        cls._pw = None
        if pw is not None:
            try:
                pw.stop()
            except Exception:
                pass

        server = getattr(cls, "server", None)
        if server is not None:
            try:
                server.stop()
            except Exception:
                pass

    @classmethod
    def setUpClass(cls) -> None:
        super().setUpClass()
        try:
            cls.server = EphemeralMazeServer(REPO_ROOT, mode=cls.server_mode)
            cls.server.start()
            cls._pw = sync_playwright().start()
            cls._browser = cls._pw.chromium.launch(
                headless=True,
                args=list(cls.chromium_args),
            )
        except BaseException:
            cls._safe_cleanup_class()
            raise

    @classmethod
    def tearDownClass(cls) -> None:
        cls._safe_cleanup_class()
        super().tearDownClass()

    def setUp(self) -> None:
        super().setUp()
        self.server.clear_requests()
        self.console_errors: list[str] = []
        self.page_errors: list[str] = []
        self.failed_responses: list[tuple[str, int, str]] = []
        self.request_failures: list[tuple[str, str, str]] = []
        self._extra_contexts: list[BrowserContext] = []

        assert self._browser is not None
        self.context: BrowserContext = self._browser.new_context(
            viewport=dict(self.default_viewport)
        )
        self.page: Page = self.context.new_page()
        self.page.set_default_timeout(DEFAULT_ACTION_TIMEOUT_MS)
        self.page.set_default_navigation_timeout(DEFAULT_NAV_TIMEOUT_MS)
        self._attach_listeners(self.page)

    def tearDown(self) -> None:
        try:
            self.page.close()
        except Exception:
            pass
        try:
            self.context.close()
        except Exception:
            pass
        for ctx in self._extra_contexts:
            try:
                ctx.close()
            except Exception:
                pass
        self._extra_contexts.clear()
        super().tearDown()

    def _attach_listeners(self, page: Page) -> None:
        def on_console(msg: Any) -> None:
            if msg.type == "error":
                self.console_errors.append(msg.text)

        def on_pageerror(exc: Any) -> None:
            self.page_errors.append(str(exc))

        def on_response(resp: Any) -> None:
            if resp.status >= 400:
                self.failed_responses.append(
                    (resp.request.method, resp.status, resp.url)
                )

        def on_requestfailed(req: Any) -> None:
            self.request_failures.append(
                (req.method, req.url, str(req.failure or "failed"))
            )

        page.on("console", on_console)
        page.on("pageerror", on_pageerror)
        page.on("response", on_response)
        page.on("requestfailed", on_requestfailed)

    def new_isolated_page(
        self,
        *,
        viewport: dict[str, int] | None = None,
        init_script: str | None = None,
    ) -> tuple[BrowserContext, Page]:
        assert self._browser is not None
        ctx = self._browser.new_context(
            viewport=dict(viewport or self.default_viewport)
        )
        self._extra_contexts.append(ctx)
        if init_script:
            ctx.add_init_script(init_script)
        page = ctx.new_page()
        page.set_default_timeout(DEFAULT_ACTION_TIMEOUT_MS)
        page.set_default_navigation_timeout(DEFAULT_NAV_TIMEOUT_MS)
        self._attach_listeners(page)
        return ctx, page

    def open_game(
        self,
        url: str | None = None,
        *,
        page: Page | None = None,
        wait_ready: bool = True,
    ) -> Page:
        p = page or self.page
        target_url = url or self.server.default_url
        p.goto(target_url, wait_until="domcontentloaded")
        if wait_ready:
            wait_for_game_ready(p)
        return p

    def open_playroom_embed(
        self,
        *,
        viewport: dict[str, int] | None = None,
        page: Page | None = None,
    ) -> Frame:
        p = page or self.page
        if viewport is not None:
            p.set_viewport_size(viewport)
        p.goto(self.server.embed_url, wait_until="domcontentloaded")
        return get_embed_frame(p)

    def assert_no_runtime_errors(
        self,
        *,
        allow_404_substrings: Sequence[str] = ("/favicon.ico",),
        check_server_log: bool = True,
        allow_aborted_audio: bool = True,
    ) -> None:
        if self.page_errors:
            self.fail(f"Uncaught page errors / unhandled rejections: {self.page_errors}")

        unexpected_responses: list[tuple[str, int, str]] = []
        allowed_404_seen = False
        for method, status, url in self.failed_responses:
            if status == 404 and any(sub in url for sub in allow_404_substrings):
                allowed_404_seen = True
                continue
            unexpected_responses.append((method, status, url))
        if unexpected_responses:
            self.fail(f"Unexpected HTTP >=400 responses: {unexpected_responses}")

        unexpected_console: list[str] = []
        for msg in self.console_errors:
            if (
                allowed_404_seen
                and "Failed to load resource: the server responded with a status of 404" in msg
            ):
                continue
            unexpected_console.append(msg)
        if unexpected_console:
            self.fail(f"Unexpected console.error messages: {unexpected_console}")

        unexpected_failures: list[tuple[str, str, str]] = []
        for method, url, failure in self.request_failures:
            if (
                allow_aborted_audio
                and "ERR_ABORTED" in failure
                and any(ext in url.lower() for ext in (".mp3", ".wav", ".ogg"))
            ):
                continue
            unexpected_failures.append((method, url, failure))
        if unexpected_failures:
            self.fail(f"Unexpected network request failures: {unexpected_failures}")

        if check_server_log:
            server_failed = self.server.get_failed_requests(
                ignore_substrings=allow_404_substrings
            )
            if server_failed:
                self.fail(f"Server recorded HTTP >=400 requests: {server_failed}")


# ---------------------------------------------------------------------------
# 4. Opaque-Box Board Reader, Simulator, BFS Solver & Sequence Finders
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Board:
    rows: int
    cols: int
    grid: tuple[tuple[str, ...], ...]
    start: Coord
    goal: Coord
    slot_count: int

    def in_bounds(self, r: int, c: int) -> bool:
        return 0 <= r < self.rows and 0 <= c < self.cols

    def tile_at(self, r: int, c: int) -> str | None:
        if not self.in_bounds(r, c):
            return None
        return self.grid[r][c]

    def is_walkable(self, r: int, c: int) -> bool:
        t = self.tile_at(r, c)
        return t in ("path", "start", "goal")

    def signature(self) -> tuple[Any, ...]:
        return (self.rows, self.cols, self.grid, self.start, self.goal)


@dataclass(frozen=True)
class SimulationResult:
    final_pos: Coord
    visited: tuple[Coord, ...]
    hit_wall: bool
    hit_wall_step: int | None
    hit_oob: bool
    reached_goal: bool
    reached_goal_step: int | None


def read_board(target: PageOrFrame) -> Board:
    """Parse the rendered #maze-board DOM grid & #move-slots count."""
    raw = target.evaluate(
        """() => {
            const board = document.querySelector('#maze-board');
            if (!board) return { error: 'Missing #maze-board' };
            const tiles = Array.from(board.querySelectorAll('.maze-tile')).map(el => ({
                r: el.getAttribute('data-r'),
                c: el.getAttribute('data-c'),
                type: el.getAttribute('data-type'),
            }));
            const slots = document.querySelectorAll('#move-slots .move-slot').length;
            return { tiles, slots };
        }"""
    )
    if "error" in raw:
        raise AssertionError(raw["error"])
    tiles = raw["tiles"]
    if not tiles:
        raise AssertionError("#maze-board has zero .maze-tile elements")

    coords: dict[Coord, str] = {}
    max_r = -1
    max_c = -1
    starts: list[Coord] = []
    goals: list[Coord] = []

    for item in tiles:
        r_str, c_str, t_type = item["r"], item["c"], item["type"]
        if r_str is None or c_str is None:
            raise AssertionError(f"Tile missing data-r/data-c: {item}")
        try:
            r = int(r_str)
            c = int(c_str)
        except ValueError as exc:
            raise AssertionError(f"Non-integer tile coordinates: {item}") from exc
        if r < 0 or c < 0:
            raise AssertionError(f"Negative tile coordinates: {item}")
        if t_type not in VALID_TILE_TYPES:
            raise AssertionError(f"Invalid tile data-type {t_type!r} at ({r}, {c})")
        if (r, c) in coords:
            raise AssertionError(f"Duplicate tile coordinate ({r}, {c})")
        coords[(r, c)] = t_type
        if r > max_r:
            max_r = r
        if c > max_c:
            max_c = c
        if t_type == "start":
            starts.append((r, c))
        elif t_type == "goal":
            goals.append((r, c))

    rows = max_r + 1
    cols = max_c + 1
    if len(coords) != rows * cols:
        raise AssertionError(
            f"Incomplete grid: found {len(coords)} tiles for {rows}x{cols} board"
        )

    grid_rows: list[tuple[str, ...]] = []
    for r in range(rows):
        row_cells: list[str] = []
        for c in range(cols):
            if (r, c) not in coords:
                raise AssertionError(f"Missing tile at ({r}, {c}) in {rows}x{cols} grid")
            row_cells.append(coords[(r, c)])
        grid_rows.append(tuple(row_cells))

    if len(starts) != 1:
        raise AssertionError(f"Expected exactly 1 start tile, found {len(starts)}: {starts}")
    if len(goals) != 1:
        raise AssertionError(f"Expected exactly 1 goal tile, found {len(goals)}: {goals}")
    if starts[0] == goals[0]:
        raise AssertionError(f"Start and goal occupy same tile: {starts[0]}")

    return Board(
        rows=rows,
        cols=cols,
        grid=tuple(grid_rows),
        start=starts[0],
        goal=goals[0],
        slot_count=int(raw["slots"]),
    )


def simulate_path(board: Board, moves: Sequence[Direction]) -> SimulationResult:
    """Pure deterministic walk on a parsed Board."""
    r, c = board.start
    visited: list[Coord] = [(r, c)]
    for i, d in enumerate(moves):
        dr, dc = DIR_DELTAS[d]
        nr, nc = r + dr, c + dc
        if not board.in_bounds(nr, nc):
            return SimulationResult(
                final_pos=(r, c),
                visited=tuple(visited),
                hit_wall=True,
                hit_wall_step=i,
                hit_oob=True,
                reached_goal=False,
                reached_goal_step=None,
            )
        if not board.is_walkable(nr, nc):
            return SimulationResult(
                final_pos=(r, c),
                visited=tuple(visited),
                hit_wall=True,
                hit_wall_step=i,
                hit_oob=False,
                reached_goal=False,
                reached_goal_step=None,
            )
        r, c = nr, nc
        visited.append((r, c))
        if (r, c) == board.goal:
            return SimulationResult(
                final_pos=(r, c),
                visited=tuple(visited),
                hit_wall=False,
                hit_wall_step=None,
                hit_oob=False,
                reached_goal=True,
                reached_goal_step=i,
            )
    return SimulationResult(
        final_pos=(r, c),
        visited=tuple(visited),
        hit_wall=False,
        hit_wall_step=None,
        hit_oob=False,
        reached_goal=False,
        reached_goal_step=None,
    )


def solve_bfs(board: Board) -> list[Direction] | None:
    """Independent BFS shortest path from board.start to board.goal."""
    queue: deque[tuple[Coord, list[Direction]]] = deque([(board.start, [])])
    seen: set[Coord] = {board.start}
    while queue:
        (r, c), path = queue.popleft()
        if (r, c) == board.goal:
            return path
        for d in DIRECTIONS:
            dr, dc = DIR_DELTAS[d]
            nr, nc = r + dr, c + dc
            if (nr, nc) not in seen and board.is_walkable(nr, nc):
                seen.add((nr, nc))
                queue.append(((nr, nc), path + [d]))
    return None


def find_wall_bonk_sequence(
    board: Board,
    max_slots: int | None = None,
    *,
    prefer_move_first: bool = False,
) -> list[Direction]:
    """Find a deterministic move sequence that hits a wall/OOB without reaching goal.

    When ``prefer_move_first=True`` and ``limit >= 2``, searches for a sequence
    that takes >=1 valid walkable step off start before bumping a wall/edge.
    """
    limit = max_slots if max_slots is not None else max(1, board.slot_count)

    def _search(require_explicit_wall: bool, min_prefix: int) -> list[Direction] | None:
        queue: deque[tuple[Coord, list[Direction]]] = deque([(board.start, [])])
        seen: set[Coord] = {board.start}
        while queue:
            (r, c), path = queue.popleft()
            if len(path) >= min_prefix and len(path) + 1 <= limit:
                for d in DIRECTIONS:
                    dr, dc = DIR_DELTAS[d]
                    nr, nc = r + dr, c + dc
                    if require_explicit_wall:
                        if board.in_bounds(nr, nc) and board.tile_at(nr, nc) == "wall":
                            return path + [d]
                    else:
                        if not board.is_walkable(nr, nc):
                            return path + [d]
            if len(path) + 1 >= limit:
                continue
            for d in DIRECTIONS:
                dr, dc = DIR_DELTAS[d]
                nr, nc = r + dr, c + dc
                if (
                    (nr, nc) not in seen
                    and (nr, nc) != board.goal
                    and board.is_walkable(nr, nc)
                ):
                    seen.add((nr, nc))
                    queue.append(((nr, nc), path + [d]))
        return None

    candidate: list[Direction] | None = None
    if prefer_move_first and limit >= 2:
        candidate = _search(True, 1) or _search(False, 1)
    if candidate is None:
        candidate = _search(True, 0) or _search(False, 0)
    if candidate is None:
        raise ValueError(
            f"Unable to find wall-bonk sequence within {limit} moves on {board.rows}x{board.cols} board"
        )

    sim = simulate_path(board, candidate)
    if not (1 <= len(candidate) <= limit and sim.hit_wall and not sim.reached_goal):
        raise ValueError(f"Post-condition failed for wall-bonk sequence {candidate}: {sim}")
    return candidate


def find_short_stop_sequence(
    board: Board,
    solution: Sequence[Direction] | None = None,
    max_slots: int | None = None,
) -> list[Direction]:
    """Find a valid non-wall move sequence strictly shorter than optimal path."""
    sol = list(solution) if solution is not None else solve_bfs(board)
    if not sol:
        raise ValueError("Board is unsolvable; cannot compute short-stop sequence")
    limit = max_slots if max_slots is not None else max(1, board.slot_count)
    if limit < 1:
        raise ValueError(f"max_slots must be >= 1, got {limit}")

    if len(sol) >= 2:
        seq = sol[:-1]
        if len(seq) > limit:
            seq = sol[: min(limit, len(sol) - 1)]
    else:
        sr, sc = board.start
        seq = []
        for d in DIRECTIONS:
            dr, dc = DIR_DELTAS[d]
            nr, nc = sr + dr, sc + dc
            if board.is_walkable(nr, nc) and (nr, nc) != board.goal:
                seq = [d]
                break
        if not seq:
            raise ValueError("Cannot construct short-stop sequence on 1-move board")

    sim = simulate_path(board, seq)
    if (
        not (1 <= len(seq) <= limit)
        or sim.hit_wall
        or sim.reached_goal
        or sim.final_pos == board.goal
    ):
        raise ValueError(f"Post-condition failed for short-stop sequence {seq}: {sim}")
    return seq


# ---------------------------------------------------------------------------
# 5. DOM Readers, Deterministic Waits, Observers, Actions & Geometry
# ---------------------------------------------------------------------------


def _get_page(target: PageOrFrame) -> Page:
    return target.page if isinstance(target, Frame) else target


def parse_star_count(text: str) -> int:
    m = re.search(r"-?\d+", text or "")
    if not m:
        raise AssertionError(f"Could not parse star count from text: {text!r}")
    return int(m.group(0))


def parse_level_number(text: str) -> int:
    m = re.search(r"\d+", text or "")
    if not m:
        raise AssertionError(f"Could not parse level number from text: {text!r}")
    return int(m.group(0))


def get_star_count(target: PageOrFrame) -> int:
    txt = target.locator("#star-count").inner_text()
    return parse_star_count(txt)


def get_level_number(target: PageOrFrame) -> int:
    txt = target.locator("#level-label").inner_text()
    return parse_level_number(txt)


def get_status_message(target: PageOrFrame) -> str:
    return target.locator("#status-message").inner_text().strip()


def get_player_state(target: PageOrFrame) -> dict[str, Any]:
    return target.evaluate(
        """() => {
            const el = document.querySelector('#player-sprite');
            if (!el) return null;
            const rRaw = el.getAttribute('data-r');
            const cRaw = el.getAttribute('data-c');
            return {
                char: el.getAttribute('data-char'),
                state: el.getAttribute('data-state'),
                facing: el.getAttribute('data-facing'),
                dir: el.getAttribute('data-dir'),
                r: rRaw !== null && rRaw.trim() !== '' ? Number(rRaw) : null,
                c: cRaw !== null && cRaw.trim() !== '' ? Number(cRaw) : null,
            };
        }"""
    )


def get_slot_directions(target: PageOrFrame) -> list[str | None]:
    return target.evaluate(
        """() => Array.from(document.querySelectorAll('#move-slots .move-slot')).map(
            s => s.getAttribute('data-dir') || null
        )"""
    )


def get_filled_slot_count(target: PageOrFrame) -> int:
    return int(
        target.evaluate(
            """() => Array.from(document.querySelectorAll('#move-slots .move-slot')).filter(
                s => s.classList.contains('filled') || Boolean(s.getAttribute('data-dir'))
            ).length"""
        )
    )


def is_win_overlay_visible(target: PageOrFrame) -> bool:
    return bool(
        target.evaluate(
            """() => {
                const el = document.querySelector('#win-overlay');
                if (!el) return false;
                if (el.hasAttribute('hidden')) return false;
                const cs = getComputedStyle(el);
                return cs.display !== 'none' && cs.visibility !== 'hidden';
            }"""
        )
    )


def wait_for_game_ready(target: PageOrFrame, timeout_ms: int = DEFAULT_NAV_TIMEOUT_MS) -> None:
    try:
        target.wait_for_function(
            """() => {
                const tiles = document.querySelectorAll('#maze-board .maze-tile');
                const slots = document.querySelectorAll('#move-slots .move-slot');
                const sprite = document.querySelector('#player-sprite');
                if (!tiles.length || !slots.length || !sprite) return false;
                const r = sprite.getAttribute('data-r');
                const c = sprite.getAttribute('data-c');
                const state = sprite.getAttribute('data-state');
                return r !== null && r.trim() !== '' && c !== null && c.trim() !== '' && state === 'idle';
            }""",
            timeout=timeout_ms,
        )
    except PlaywrightTimeoutError as exc:
        diag = target.evaluate(
            """() => {
                const sprite = document.querySelector('#player-sprite');
                return {
                    mazeTiles: document.querySelectorAll('#maze-board .maze-tile').length,
                    moveSlots: document.querySelectorAll('#move-slots .move-slot').length,
                    hasSprite: Boolean(sprite),
                    spriteState: sprite ? sprite.getAttribute('data-state') : null,
                    spriteR: sprite ? sprite.getAttribute('data-r') : null,
                    spriteC: sprite ? sprite.getAttribute('data-c') : null,
                    spriteChar: sprite ? sprite.getAttribute('data-char') : null,
                };
            }"""
        )
        raise AssertionError(
            f"Game did not reach Contract #5 ready state within {timeout_ms}ms: {diag}"
        ) from exc


def wait_for_idle(target: PageOrFrame, timeout_ms: int = DEFAULT_RUN_TIMEOUT_MS) -> None:
    target.wait_for_function(
        """() => {
            const sprite = document.querySelector('#player-sprite');
            return Boolean(sprite && sprite.getAttribute('data-state') === 'idle');
        }""",
        timeout=timeout_ms,
    )


def wait_for_animation_frames(target: PageOrFrame, count: int = 2) -> None:
    target.evaluate(
        """(n) => new Promise(resolve => {
            let remaining = Math.max(1, n);
            function step() {
                remaining -= 1;
                if (remaining <= 0) resolve();
                else requestAnimationFrame(step);
            }
            requestAnimationFrame(step);
        })""",
        count,
    )


def wait_for_sprite_settled(
    target: PageOrFrame,
    timeout_ms: int = 2_500,
) -> None:
    """Wait until #player-sprite finishes any running CSS transitions and stabilizes.

    Uses Web Animations API to wait for running CSSTransitions without hanging on
    infinite CSS @keyframes (such as idle bob or celebrate bounce), then confirms
    bounding-box stability across 2 consecutive animation frames.
    """
    wait_for_animation_frames(target, 1)
    target.evaluate("() => { window.__e2eSpriteSettle = null; }")
    try:
        target.wait_for_function(
            """() => {
                const sprite = document.querySelector('#player-sprite');
                if (!sprite) return false;
                const anims = typeof sprite.getAnimations === 'function'
                    ? sprite.getAnimations()
                    : [];
                const isTransition = (a) =>
                    Boolean(
                        (a.constructor && a.constructor.name === 'CSSTransition') ||
                        'transitionProperty' in a
                    );
                const hasRunningTransition = anims.some(
                    (a) => a.playState === 'running' && isTransition(a)
                );
                if (hasRunningTransition) {
                    window.__e2eSpriteSettle = null;
                    return false;
                }
                const hasInfiniteKeyframe = anims.some(
                    (a) =>
                        a.playState === 'running' &&
                        !isTransition(a) &&
                        a.effect &&
                        typeof a.effect.getTiming === 'function' &&
                        a.effect.getTiming().iterations === Infinity
                );
                const r = sprite.getBoundingClientRect();
                const cx = r.left + r.width / 2;
                const cy = r.top + r.height / 2;
                const prev = window.__e2eSpriteSettle;
                if (!prev) {
                    window.__e2eSpriteSettle = { cx, cy, w: r.width, h: r.height, stable: 0 };
                    return false;
                }
                const dx = Math.abs(cx - prev.cx);
                const dy = Math.abs(cy - prev.cy);
                const dw = Math.abs(r.width - prev.w);
                const dh = Math.abs(r.height - prev.h);
                const stableThisFrame = hasInfiniteKeyframe
                    ? dx <= 0.5
                    : (dx <= 0.5 && dy <= 0.5 && dw <= 0.5 && dh <= 0.5);
                if (stableThisFrame) {
                    prev.stable += 1;
                    prev.cx = cx;
                    prev.cy = cy;
                    prev.w = r.width;
                    prev.h = r.height;
                    return prev.stable >= 2;
                }
                window.__e2eSpriteSettle = { cx, cy, w: r.width, h: r.height, stable: 0 };
                return false;
            }""",
            timeout=timeout_ms,
        )
    finally:
        try:
            target.evaluate("() => { delete window.__e2eSpriteSettle; }")
        except Exception:
            pass


def get_embed_frame(
    page: Page,
    selector: str = "#gameFrame",
    timeout_ms: int = DEFAULT_NAV_TIMEOUT_MS,
) -> Frame:
    iframe_el = page.wait_for_selector(selector, state="attached", timeout=timeout_ms)
    if iframe_el is None:
        raise AssertionError(f"Iframe {selector!r} did not attach")
    frame = iframe_el.content_frame()
    if frame is None:
        raise AssertionError(f"Iframe {selector!r} has no content_frame()")
    wait_for_game_ready(frame, timeout_ms=timeout_ms)
    return frame


def install_state_observer(target: PageOrFrame) -> None:
    """Install a read-only DOM MutationObserver on Contract #5 stage elements."""
    target.evaluate(
        """() => {
            if (window.__e2eStateObserver && window.__e2eStateObserver.disconnect) {
                window.__e2eStateObserver.disconnect();
            }

            function isVis(el) {
                if (!el) return false;
                if (el.hasAttribute('hidden')) return false;
                const cs = getComputedStyle(el);
                if (cs.display === 'none' || cs.visibility === 'hidden') return false;
                if (parseFloat(cs.opacity) <= 0.01) return false;
                return true;
            }

            const data = {
                states: [],
                transitions: [],
                coords: [],
                dirs: [],
                facings: [],
                executingSlots: [],
                doneSlots: [],
                bonkStarsVisibleDuringBonk: false,
                faceWalkingVisibleDuringWalking: false,
                faceBonkVisibleDuringBonk: false,
                faceCelebrateVisibleDuringCelebrate: false,
                bonkStatusText: '',
                statusMessages: [],
                maxTrailCount: 0,
            };

            function sampleVisuals() {
                const sprite = document.querySelector('#player-sprite');
                if (!sprite) return;
                const state = sprite.getAttribute('data-state') || '';
                const faceWalk = sprite.querySelector('.face-walking');
                const faceBonk = sprite.querySelector('.face-bonk');
                const faceCel = sprite.querySelector('.face-celebrate');
                const bonkStars = sprite.querySelector('.bonk-stars');

                if (state === 'walking' && isVis(faceWalk)) {
                    data.faceWalkingVisibleDuringWalking = true;
                }
                if (state === 'bonk') {
                    if (isVis(faceBonk)) data.faceBonkVisibleDuringBonk = true;
                    if (isVis(bonkStars)) data.bonkStarsVisibleDuringBonk = true;
                    const statusEl = document.querySelector('#status-message');
                    if (statusEl && statusEl.textContent.trim()) {
                        data.bonkStatusText = statusEl.textContent.trim();
                    }
                }
                if (state === 'celebrate' && isVis(faceCel)) {
                    data.faceCelebrateVisibleDuringCelebrate = true;
                }
            }

            function sampleSprite() {
                const sprite = document.querySelector('#player-sprite');
                if (!sprite) return;
                const state = sprite.getAttribute('data-state') || '';
                const facing = sprite.getAttribute('data-facing') || '';
                const dir = sprite.getAttribute('data-dir') || '';
                const rRaw = sprite.getAttribute('data-r');
                const cRaw = sprite.getAttribute('data-c');
                const r = rRaw !== null && rRaw.trim() !== '' ? Number(rRaw) : null;
                const c = cRaw !== null && cRaw.trim() !== '' ? Number(cRaw) : null;

                if (state && data.states[data.states.length - 1] !== state) {
                    data.states.push(state);
                }
                if (r !== null && c !== null) {
                    const last = data.coords[data.coords.length - 1];
                    if (!last || last[0] !== r || last[1] !== c) {
                        data.coords.push([r, c]);
                    }
                }
                if (dir) {
                    data.dirs.push(dir);
                }
                if (facing) {
                    data.facings.push(facing);
                }

                sampleVisuals();

                data.transitions.push({
                    t: performance.now(),
                    state,
                    facing,
                    dir,
                    r,
                    c,
                });
            }

            function sampleSlots() {
                const slots = Array.from(document.querySelectorAll('#move-slots .move-slot'));
                slots.forEach((slot, idx) => {
                    if (slot.classList.contains('executing')) {
                        if (data.executingSlots[data.executingSlots.length - 1] !== idx) {
                            data.executingSlots.push(idx);
                        }
                    }
                    if (slot.classList.contains('done')) {
                        if (!data.doneSlots.includes(idx)) {
                            data.doneSlots.push(idx);
                        }
                    }
                });
            }

            function sampleTrail() {
                const trail = document.querySelector('#trail-layer');
                if (trail) {
                    const cnt = trail.children.length;
                    if (cnt > data.maxTrailCount) data.maxTrailCount = cnt;
                }
            }

            function sampleStatus() {
                const statusEl = document.querySelector('#status-message');
                if (!statusEl) return;
                const txt = statusEl.textContent.trim();
                if (txt && data.statusMessages[data.statusMessages.length - 1] !== txt) {
                    data.statusMessages.push(txt);
                }
                const sprite = document.querySelector('#player-sprite');
                if (sprite && sprite.getAttribute('data-state') === 'bonk' && txt) {
                    data.bonkStatusText = txt;
                }
            }

            const observers = [];
            const spriteEl = document.querySelector('#player-sprite');
            if (spriteEl) {
                const obs = new MutationObserver(() => {
                    sampleSprite();
                    sampleTrail();
                    sampleStatus();
                });
                obs.observe(spriteEl, {
                    attributes: true,
                    attributeFilter: ['data-state', 'data-facing', 'data-dir', 'data-r', 'data-c', 'data-char'],
                });
                observers.push(obs);
            }

            const slotsEl = document.querySelector('#move-slots');
            if (slotsEl) {
                const obs = new MutationObserver(sampleSlots);
                obs.observe(slotsEl, {
                    subtree: true,
                    childList: true,
                    attributes: true,
                    attributeFilter: ['class', 'data-dir'],
                });
                observers.push(obs);
            }

            const trailEl = document.querySelector('#trail-layer');
            if (trailEl) {
                const obs = new MutationObserver(sampleTrail);
                obs.observe(trailEl, { childList: true, subtree: true });
                observers.push(obs);
            }

            const statusEl = document.querySelector('#status-message');
            if (statusEl) {
                const obs = new MutationObserver(sampleStatus);
                obs.observe(statusEl, { childList: true, characterData: true, subtree: true });
                observers.push(obs);
            }

            // Record initial baseline immediately.
            sampleSprite();
            sampleSlots();
            sampleTrail();
            sampleStatus();

            // Sample CSS transition / keyframe opacity visibility across animation frames
            // without duplicating state/coord/transition trace entries.
            let disconnected = false;
            let rafId = null;
            function rafTick() {
                if (disconnected) return;
                sampleVisuals();
                if (!disconnected) {
                    rafId = requestAnimationFrame(rafTick);
                }
            }
            rafId = requestAnimationFrame(rafTick);

            window.__e2eStateObserver = {
                data,
                sampleAll: () => { sampleSprite(); sampleSlots(); sampleTrail(); sampleStatus(); },
                disconnect: () => {
                    disconnected = true;
                    if (rafId !== null) {
                        try { cancelAnimationFrame(rafId); } catch (_) {}
                        rafId = null;
                    }
                    observers.forEach(o => { try { o.disconnect(); } catch (_) {} });
                },
            };
        }"""
    )


def collect_state_observer(target: PageOrFrame) -> dict[str, Any]:
    """Disconnect observer, remove handle, and return captured trace."""
    return target.evaluate(
        """() => {
            const handle = window.__e2eStateObserver;
            if (!handle) {
                return {
                    states: [],
                    transitions: [],
                    coords: [],
                    dirs: [],
                    facings: [],
                    executingSlots: [],
                    doneSlots: [],
                    bonkStarsVisibleDuringBonk: false,
                    faceWalkingVisibleDuringWalking: false,
                    faceBonkVisibleDuringBonk: false,
                    faceCelebrateVisibleDuringCelebrate: false,
                    bonkStatusText: '',
                    statusMessages: [],
                    maxTrailCount: 0,
                };
            }
            try { handle.sampleAll(); } catch (_) {}
            try { handle.disconnect(); } catch (_) {}
            const result = handle.data;
            delete window.__e2eStateObserver;
            return result;
        }"""
    )


def tap_directions(
    target: PageOrFrame,
    dirs: Sequence[Direction],
    *,
    verify_slots: bool = True,
    timeout_ms: int = 5_000,
) -> None:
    total = len(get_slot_directions(target))
    for d in dirs:
        before = get_filled_slot_count(target)
        target.locator(DIR_TO_BUTTON_ID[d]).click()
        if verify_slots:
            expected = min(before + 1, total)
            target.wait_for_function(
                """(exp) => Array.from(document.querySelectorAll('#move-slots .move-slot')).filter(
                    s => s.classList.contains('filled') || Boolean(s.getAttribute('data-dir'))
                ).length === exp""",
                arg=expected,
                timeout=timeout_ms,
            )


def _focus_frame_if_needed(target: PageOrFrame) -> None:
    if isinstance(target, Frame):
        target.evaluate("() => { if (!document.hasFocus()) window.focus(); }")


def blur_active_element(target: PageOrFrame) -> None:
    target.evaluate(
        """() => {
            if (document.activeElement && typeof document.activeElement.blur === 'function') {
                document.activeElement.blur();
            }
        }"""
    )


def press_key_directions(
    target: PageOrFrame,
    dirs: Sequence[Direction],
    *,
    use_wasd: bool = False,
    blur_first: bool = True,
    verify_slots: bool = True,
    timeout_ms: int = 5_000,
) -> None:
    page = _get_page(target)
    _focus_frame_if_needed(target)
    if blur_first:
        blur_active_element(target)
    key_map = DIR_TO_WASD_KEY if use_wasd else DIR_TO_ARROW_KEY
    total = len(get_slot_directions(target))
    for d in dirs:
        before = get_filled_slot_count(target)
        page.keyboard.press(key_map[d])
        if verify_slots:
            expected = min(before + 1, total)
            target.wait_for_function(
                """(exp) => Array.from(document.querySelectorAll('#move-slots .move-slot')).filter(
                    s => s.classList.contains('filled') || Boolean(s.getAttribute('data-dir'))
                ).length === exp""",
                arg=expected,
                timeout=timeout_ms,
            )


def click_go_and_wait_win(
    target: PageOrFrame,
    *,
    trigger_key: str | None = None,
    timeout_ms: int = DEFAULT_RUN_TIMEOUT_MS,
) -> dict[str, Any]:
    prev_stars = get_star_count(target)
    install_state_observer(target)
    try:
        if trigger_key is not None:
            _focus_frame_if_needed(target)
            blur_active_element(target)
            _get_page(target).keyboard.press(trigger_key)
        else:
            target.locator("#btn-go").click()

        target.wait_for_function(
            """() => {
                const el = document.querySelector('#win-overlay');
                if (!el || el.hasAttribute('hidden')) return false;
                const cs = getComputedStyle(el);
                return cs.display !== 'none' && cs.visibility !== 'hidden';
            }""",
            timeout=timeout_ms,
        )
        try:
            target.wait_for_function(
                """() => {
                    const obs = window.__e2eStateObserver;
                    if (obs && obs.data && obs.data.faceCelebrateVisibleDuringCelebrate) return true;
                    const sprite = document.querySelector('#player-sprite');
                    if (!sprite || sprite.getAttribute('data-state') !== 'celebrate') return true;
                    const face = sprite.querySelector('.face-celebrate');
                    if (!face) return true;
                    if (face.hasAttribute('hidden')) return false;
                    const cs = getComputedStyle(face);
                    return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.01;
                }""",
                timeout=400,
            )
        except PlaywrightTimeoutError:
            pass
    finally:
        trace = collect_state_observer(target)

    return {
        "trace": trace,
        "states_seen": trace["states"],
        "transitions": trace["transitions"],
        "final_state": get_player_state(target),
        "prev_stars": prev_stars,
        "new_stars": get_star_count(target),
        "win_title": target.locator("#win-title").inner_text().strip(),
    }


def click_go_and_wait_bonk_and_reset(
    target: PageOrFrame,
    board: Board,
    *,
    trigger_key: str | None = None,
    timeout_ms: int = DEFAULT_RUN_TIMEOUT_MS,
) -> dict[str, Any]:
    install_state_observer(target)
    try:
        if trigger_key is not None:
            _focus_frame_if_needed(target)
            blur_active_element(target)
            _get_page(target).keyboard.press(trigger_key)
        else:
            target.locator("#btn-go").click()

        target.wait_for_function(
            """([sr, sc]) => {
                const obs = window.__e2eStateObserver;
                const sawBonk = Boolean(obs && obs.data && obs.data.states.includes('bonk'));
                const sprite = document.querySelector('#player-sprite');
                if (!sprite) return false;
                const state = sprite.getAttribute('data-state');
                const rRaw = sprite.getAttribute('data-r');
                const cRaw = sprite.getAttribute('data-c');
                if (rRaw === null || rRaw.trim() === '' || cRaw === null || cRaw.trim() === '') return false;
                const r = Number(rRaw);
                const c = Number(cRaw);
                const filled = Array.from(document.querySelectorAll('#move-slots .move-slot')).filter(
                    s => s.classList.contains('filled') || Boolean(s.getAttribute('data-dir'))
                ).length;
                return sawBonk && state === 'idle' && r === sr && c === sc && filled === 0;
            }""",
            arg=[board.start[0], board.start[1]],
            timeout=timeout_ms,
        )
    finally:
        trace = collect_state_observer(target)

    return {
        "trace": trace,
        "states_seen": trace["states"],
        "bonk_status_text": trace["bonkStatusText"] or get_status_message(target),
        "transitions": trace["transitions"],
        "final_state": get_player_state(target),
        "filled_slots_after": get_filled_slot_count(target),
    }


def click_next_level_and_wait(
    target: PageOrFrame,
    timeout_ms: int = DEFAULT_NAV_TIMEOUT_MS,
) -> Board:
    target.locator("#btn-next-level").click()
    target.wait_for_function(
        """() => {
            const el = document.querySelector('#win-overlay');
            if (!el) return true;
            if (el.hasAttribute('hidden')) return true;
            const cs = getComputedStyle(el);
            return cs.display === 'none' || cs.visibility === 'hidden';
        }""",
        timeout=timeout_ms,
    )
    wait_for_game_ready(target, timeout_ms=timeout_ms)
    return read_board(target)


def get_bounding_box(target: PageOrFrame, selector: str) -> dict[str, float]:
    box = target.locator(selector).first.bounding_box()
    if box is None:
        raise AssertionError(f"Element {selector!r} has no bounding box (not visible)")
    return {
        "x": float(box["x"]),
        "y": float(box["y"]),
        "width": float(box["width"]),
        "height": float(box["height"]),
    }


def assert_min_touch_target(
    target: PageOrFrame,
    selector: str,
    min_px: float = 44.0,
    tolerance_px: float = 0.5,
) -> dict[str, float]:
    box = get_bounding_box(target, selector)
    if box["width"] < min_px - tolerance_px or box["height"] < min_px - tolerance_px:
        raise AssertionError(
            f"Touch target {selector!r} too small: "
            f"{box['width']:.1f}x{box['height']:.1f}px (required >= {min_px}px)"
        )
    return box


def check_viewport_fit(
    target: PageOrFrame,
    tolerance_px: float = 2.0,
) -> dict[str, Any]:
    metrics = target.evaluate(
        """() => ({
            innerWidth: window.innerWidth,
            innerHeight: window.innerHeight,
            docScrollWidth: document.documentElement.scrollWidth,
            docScrollHeight: document.documentElement.scrollHeight,
            docClientWidth: document.documentElement.clientWidth,
            docClientHeight: document.documentElement.clientHeight,
            bodyScrollWidth: document.body ? document.body.scrollWidth : 0,
            bodyScrollHeight: document.body ? document.body.scrollHeight : 0,
        })"""
    )
    max_scroll_w = max(metrics["docScrollWidth"], metrics["bodyScrollWidth"])
    max_scroll_h = max(metrics["docScrollHeight"], metrics["bodyScrollHeight"])
    metrics["has_horizontal_overflow"] = max_scroll_w > metrics["innerWidth"] + tolerance_px
    metrics["has_vertical_overflow"] = max_scroll_h > metrics["innerHeight"] + tolerance_px
    return metrics


def check_trail_inside_board(
    target: PageOrFrame,
    tolerance_px: float = 6.0,
) -> dict[str, Any]:
    return target.evaluate(
        """(tol) => {
            const board = document.querySelector('#maze-board');
            const sprite = document.querySelector('#player-sprite');
            const trailLayer = document.querySelector('#trail-layer');
            if (!board || !sprite) {
                return { error: 'Missing #maze-board or #player-sprite' };
            }
            const br = board.getBoundingClientRect();
            const pr = sprite.getBoundingClientRect();

            function inside(childRect) {
                return (
                    childRect.left >= br.left - tol &&
                    childRect.top >= br.top - tol &&
                    childRect.right <= br.right + tol &&
                    childRect.bottom <= br.bottom + tol
                );
            }

            const trails = trailLayer ? Array.from(trailLayer.children) : [];
            const oobTrails = [];
            const trailRects = [];
            trails.forEach((el, idx) => {
                const r = el.getBoundingClientRect();
                if (r.width === 0 && r.height === 0) return;
                const info = {
                    idx,
                    left: r.left,
                    top: r.top,
                    right: r.right,
                    bottom: r.bottom,
                    cx: r.left + r.width / 2,
                    cy: r.top + r.height / 2,
                };
                trailRects.push(info);
                if (!inside(r)) {
                    oobTrails.push(info);
                }
            });

            return {
                board_rect: { left: br.left, top: br.top, right: br.right, bottom: br.bottom, width: br.width, height: br.height },
                player_rect: { left: pr.left, top: pr.top, right: pr.right, bottom: pr.bottom, cx: pr.left + pr.width / 2, cy: pr.top + pr.height / 2 },
                player_inside: inside(pr),
                trail_count: trailRects.length,
                trail_rects: trailRects,
                all_trails_inside: oobTrails.length === 0,
                out_of_bounds_trails: oobTrails,
            };
        }""",
        tolerance_px,
    )
