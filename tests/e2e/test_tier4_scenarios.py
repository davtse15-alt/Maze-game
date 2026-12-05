"""Tier 4 — Real-World End-User Scenarios & Playroom Audit (8 tests across 5 classes).

Scenarios:
1. 3–4yo World Tour Session (6 sequential levels, monotonic stars & progressive tour)
2. Parent Difficulty & Shuffle Session + North Pole Holiday Theme
3. Playroom Embedded Iframe Simulation (1024x768 iPad/Desktop & 390x844 Mobile)
4. Full Keyboard-Only Accessible Playthrough (3 levels, zero D-pad mouse clicks)
5. Complete Asset, Metadata & Repo Hygiene Audit (Pillow 1200x896 JPEG, og:image,
   relative paths, README.md, .gitignore excluding .agents/)
"""

from __future__ import annotations

from html.parser import HTMLParser
import subprocess
import unittest
import urllib.request

from PIL import Image

from tests.e2e.helpers import (
    DIFFICULTY_ORDER,
    DIR_TO_ARROW_KEY,
    DIR_TO_WASD_KEY,
    EphemeralMazeServer,
    MazeE2ETestCase,
    REPO_ROOT,
    WORLD_LABEL_SUBSTRINGS,
    WORLD_ORDER,
    assert_min_touch_target,
    check_viewport_fit,
    click_go_and_wait_win,
    click_next_level_and_wait,
    get_bounding_box,
    get_filled_slot_count,
    get_level_number,
    get_player_state,
    get_slot_directions,
    get_star_count,
    press_key_directions,
    read_board,
    solve_bfs,
    tap_directions,
    wait_for_animation_frames,
    wait_for_game_ready,
)


class _IndexHtmlAuditParser(HTMLParser):
    """Extract meta tags and all href/src attributes from index.html."""

    def __init__(self) -> None:
        super().__init__()
        self.metas: list[dict[str, str]] = []
        self.refs: list[tuple[str, str, str]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag_l = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        if tag_l == "meta":
            self.metas.append(attr_map)
        for k in ("href", "src"):
            if k in attr_map:
                self.refs.append((tag_l, k, attr_map[k].strip()))


# ===========================================================================
# Scenario 1: 3–4yo World Tour Session (1 test)
# ===========================================================================


class TestScenario1WorldTourSession(MazeE2ETestCase):
    default_viewport = {"width": 1024, "height": 768}

    def test_toddler_six_level_world_tour_session(self) -> None:
        page = self.open_game()

        self.assertEqual(page.locator("#diff-auto").get_attribute("aria-pressed"), "true")
        self.assertEqual(page.locator("#world-auto").get_attribute("aria-pressed"), "true")
        self.assertEqual(get_star_count(page), 0)
        self.assertEqual(get_level_number(page), 1)

        levels_seen: list[int] = []
        worlds_seen: list[str] = []
        move_counts: list[int] = []
        stars_history: list[int] = [0]

        for idx in range(1, 7):
            if idx == 3:
                page.locator("#char-dino").click()
                wait_for_animation_frames(page, 2)
                self.assertEqual(get_player_state(page)["char"], "dino")

            lvl = get_level_number(page)
            world = page.locator("body").get_attribute("data-world")
            self.assertIn(world, WORLD_ORDER)
            assert world is not None
            world_label = page.locator("#world-label").inner_text().strip()
            self.assertTrue(bool(world_label))
            self.assertIn(WORLD_LABEL_SUBSTRINGS[world], world_label.lower())

            board = read_board(page)
            sol = solve_bfs(board)
            self.assertIsNotNone(sol, f"Unsolvable board on tour level {idx}")
            assert sol is not None
            self.assertGreaterEqual(len(sol), 2)
            self.assertLessEqual(len(sol), 7)
            self.assertEqual(board.slot_count, len(sol))

            levels_seen.append(lvl)
            worlds_seen.append(world)
            move_counts.append(len(sol))

            tap_directions(page, sol)
            res = click_go_and_wait_win(page, timeout_ms=15_000)
            self.assertTrue(bool(res["win_title"]))
            self.assertEqual(res["new_stars"], idx)
            stars_history.append(res["new_stars"])

            if idx < 6:
                click_next_level_and_wait(page)

        self.assertEqual(stars_history, [0, 1, 2, 3, 4, 5, 6])
        self.assertEqual(levels_seen, [1, 2, 3, 4, 5, 6])
        self.assertGreaterEqual(
            len(set(worlds_seen)),
            2,
            f"Expected World Tour to span >=2 distinct worlds in 6 levels; saw {worlds_seen}",
        )
        self.assertLessEqual(move_counts[0], 3)
        self.assertEqual(
            move_counts,
            sorted(move_counts),
            f"Expected smooth non-decreasing difficulty across Levels 1–6; got {move_counts}",
        )
        self.assertGreater(
            max(move_counts),
            min(move_counts),
            f"Expected difficulty to progress upward across Levels 1–6; got {move_counts}",
        )
        self.assert_no_runtime_errors()


# ===========================================================================
# Scenario 2: Parent Configuration & Shuffle Session (1 test)
# ===========================================================================


class TestScenario2ParentConfigAndShuffle(MazeE2ETestCase):
    default_viewport = {"width": 1024, "height": 768}

    def test_parent_difficulty_shuffle_and_north_pole_playthrough(self) -> None:
        page = self.open_game()

        for diff_id, min_moves, max_moves in (
            ("easy", 2, 3),
            ("medium", 4, 5),
            ("hard", 6, 7),
        ):
            with self.subTest(diff=diff_id):
                page.locator(f"#diff-{diff_id}").click()
                wait_for_game_ready(page)

                for other in DIFFICULTY_ORDER:
                    expected = "true" if other == diff_id else "false"
                    self.assertEqual(
                        page.locator(f"#diff-{other}").get_attribute("aria-pressed"),
                        expected,
                    )

                signatures = set()
                for check_idx in range(5):
                    board = read_board(page)
                    sol = solve_bfs(board)
                    self.assertIsNotNone(sol)
                    assert sol is not None
                    self.assertGreaterEqual(len(sol), min_moves)
                    self.assertLessEqual(len(sol), max_moves)
                    self.assertEqual(board.slot_count, len(sol))
                    pstate = get_player_state(page)
                    self.assertEqual((pstate["r"], pstate["c"]), board.start)
                    self.assertEqual(get_filled_slot_count(page), 0)
                    signatures.add(board.signature())

                    if check_idx < 4:
                        page.locator("#btn-new-maze").click()
                        wait_for_game_ready(page)

                self.assertGreaterEqual(
                    len(signatures),
                    2,
                    f"Expected #btn-new-maze to produce distinct layouts in {diff_id}",
                )

        # Parent picks North Pole holiday theme + Astronaut (Hard 6–7 moves)
        page.locator("#world-north-pole").click()
        page.locator("#char-astronaut").click()
        wait_for_game_ready(page)

        self.assertEqual(page.locator("body").get_attribute("data-world"), "north-pole")
        self.assertEqual(page.locator("#world-north-pole").get_attribute("aria-pressed"), "true")
        self.assertIn("north pole", page.locator("#world-label").inner_text().strip().lower())
        backdrop_box = get_bounding_box(page, ".world-backdrop svg")
        self.assertGreater(backdrop_box["width"], 50.0)
        self.assertEqual(get_player_state(page)["char"], "astronaut")

        hard_board = read_board(page)
        hard_sol = solve_bfs(hard_board)
        self.assertIsNotNone(hard_sol)
        assert hard_sol is not None
        self.assertIn(len(hard_sol), (6, 7))
        tap_directions(page, hard_sol)
        res_1 = click_go_and_wait_win(page, timeout_ms=15_000)
        self.assertEqual(res_1["new_stars"], 1)

        # Advance, switch to Medium + Numberblock, stay on North Pole and win
        click_next_level_and_wait(page)
        page.locator("#diff-medium").click()
        page.locator("#char-numberblock").click()
        wait_for_game_ready(page)

        self.assertEqual(page.locator("body").get_attribute("data-world"), "north-pole")
        self.assertEqual(get_player_state(page)["char"], "numberblock")
        med_board = read_board(page)
        med_sol = solve_bfs(med_board)
        self.assertIsNotNone(med_sol)
        assert med_sol is not None
        self.assertIn(len(med_sol), (4, 5))
        tap_directions(page, med_sol)
        res_2 = click_go_and_wait_win(page, timeout_ms=15_000)
        self.assertEqual(res_2["new_stars"], 2)
        self.assert_no_runtime_errors()


# ===========================================================================
# Scenario 3: Playroom Embedded Iframe Simulation (2 tests)
# ===========================================================================


class TestScenario3PlayroomIframeEmbed(MazeE2ETestCase):
    def _run_playroom_embed_check(self, width: int, height: int) -> None:
        self.server.clear_requests()
        frame = self.open_playroom_embed(viewport={"width": width, "height": height})
        wait_for_animation_frames(frame, 3)

        self.assertTrue(
            frame.url.rstrip("/").endswith("/Maze-game"),
            f"Expected iframe URL under /Maze-game/, got {frame.url!r}",
        )

        # Overflow & geometry audit inside #gameFrame
        fit = check_viewport_fit(frame, tolerance_px=2.0)
        self.assertFalse(
            fit["has_horizontal_overflow"],
            f"Horizontal overflow inside Playroom iframe at {width}x{height}: {fit}",
        )

        board_box = get_bounding_box(frame, "#maze-board")
        self.assertGreater(board_box["width"], 120.0)
        self.assertGreater(board_box["height"], 120.0)
        self.assertGreaterEqual(board_box["x"], -2.0)
        self.assertLessEqual(board_box["x"] + board_box["width"], width + 2.0)

        for sel in ("#btn-up", "#btn-down", "#btn-left", "#btn-right", "#btn-go", "#btn-undo", "#btn-clear"):
            box = assert_min_touch_target(frame, sel, min_px=44.0, tolerance_px=0.5)
            self.assertGreaterEqual(box["x"], -2.0, f"{sel} clipped left at {width}x{height}")
            self.assertLessEqual(
                box["x"] + box["width"],
                width + 2.0,
                f"{sel} clipped right at {width}x{height}",
            )

        # Full Level 1 -> Win -> Level 2 playthrough strictly inside iframe
        board = read_board(frame)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None
        tap_directions(frame, sol)
        res = click_go_and_wait_win(frame, timeout_ms=15_000)
        self.assertEqual(res["new_stars"], 1)

        click_next_level_and_wait(frame)
        self.assertEqual(get_level_number(frame), 2)

        # Strict network hygiene: zero 404/5xx and zero root-relative asset leaks
        self.assert_no_runtime_errors(allow_404_substrings=(), check_server_log=True)
        for _method, path, status in self.server.get_requests():
            self.assertLess(status, 400, f"Unexpected HTTP {status} for {path}")
            if path not in ("/playroom-embed.html", "/favicon.ico"):
                self.assertTrue(
                    path.startswith("/Maze-game/"),
                    f"Root-relative asset leak inside Playroom iframe: {path!r}",
                )

    def test_playroom_iframe_ipad_desktop_1024x768(self) -> None:
        self._run_playroom_embed_check(1024, 768)

    def test_playroom_iframe_mobile_390x844(self) -> None:
        self._run_playroom_embed_check(390, 844)


# ===========================================================================
# Scenario 4: Full Keyboard-Only Accessible Playthrough (1 test)
# ===========================================================================


class TestScenario4KeyboardOnlyPlaythrough(MazeE2ETestCase):
    default_viewport = {"width": 1024, "height": 768}

    def _advance_next_level_keyboard(self, page, expected_level: int) -> None:
        for _ in range(40):
            active_id = page.evaluate("() => document.activeElement ? document.activeElement.id : ''")
            if active_id == "btn-next-level":
                break
            page.keyboard.press("Tab")
        active_id = page.evaluate("() => document.activeElement ? document.activeElement.id : ''")
        self.assertEqual(
            active_id,
            "btn-next-level",
            f"Could not reach #btn-next-level via Tab keyboard navigation (focused: {active_id!r})",
        )
        page.keyboard.press("Enter")
        page.wait_for_function(
            """() => {
                const el = document.querySelector('#win-overlay');
                if (!el) return true;
                return el.hasAttribute('hidden') || getComputedStyle(el).display === 'none';
            }""",
            timeout=10_000,
        )
        wait_for_game_ready(page)
        self.assertEqual(get_level_number(page), expected_level)

    def test_three_level_keyboard_only_accessible_playthrough(self) -> None:
        page = self.open_game()

        # Level 1: Arrow keys + Enter (zero mouse clicks anywhere)
        b1 = read_board(page)
        sol1 = solve_bfs(b1)
        self.assertIsNotNone(sol1)
        assert sol1 is not None
        press_key_directions(page, sol1, use_wasd=False, blur_first=False)
        self.assertEqual(get_slot_directions(page), sol1)
        res1 = click_go_and_wait_win(page, trigger_key="Enter", timeout_ms=15_000)
        self.assertEqual(res1["new_stars"], 1)
        self._advance_next_level_keyboard(page, expected_level=2)

        # Level 2: WASD + Backspace undo + Escape clear + Space launch
        b2 = read_board(page)
        sol2 = solve_bfs(b2)
        self.assertIsNotNone(sol2)
        assert sol2 is not None

        page.keyboard.press("w")
        self.assertEqual(get_filled_slot_count(page), 1)
        page.keyboard.press("Backspace")
        self.assertEqual(get_filled_slot_count(page), 0)

        page.keyboard.press("d")
        page.keyboard.press("s")
        self.assertEqual(get_filled_slot_count(page), 2)
        page.keyboard.press("Escape")
        self.assertEqual(get_filled_slot_count(page), 0)

        press_key_directions(page, sol2, use_wasd=True, blur_first=False)
        self.assertEqual(get_slot_directions(page), sol2)
        res2 = click_go_and_wait_win(page, trigger_key="Space", timeout_ms=15_000)
        self.assertEqual(res2["new_stars"], 2)
        self._advance_next_level_keyboard(page, expected_level=3)

        # Level 3: Alternating Arrow / WASD + Enter
        b3 = read_board(page)
        sol3 = solve_bfs(b3)
        self.assertIsNotNone(sol3)
        assert sol3 is not None
        for i, d in enumerate(sol3):
            key = DIR_TO_ARROW_KEY[d] if i % 2 == 0 else DIR_TO_WASD_KEY[d]
            page.keyboard.press(key)
        self.assertEqual(get_slot_directions(page), sol3)
        res3 = click_go_and_wait_win(page, trigger_key="Enter", timeout_ms=15_000)
        self.assertEqual(res3["new_stars"], 3)
        self.assert_no_runtime_errors()


# ===========================================================================
# Scenario 5: Complete Asset, Metadata & Repo Hygiene Audit (3 tests)
# ===========================================================================


class TestScenario5AssetMetadataAndRepoHygieneAudit(unittest.TestCase):
    def test_landing_image_exists_valid_jpeg_1200x896_4_3(self) -> None:
        img_path = REPO_ROOT / "assets" / "maze-game.jpg"
        self.assertTrue(img_path.is_file(), f"Missing landing image: {img_path}")
        self.assertGreaterEqual(
            img_path.stat().st_size,
            10_000,
            f"Landing image {img_path} is too small ({img_path.stat().st_size} bytes)",
        )

        # Pass 1: Pillow verify() integrity check
        with Image.open(img_path) as img_v:
            self.assertEqual(img_v.format, "JPEG")
            img_v.verify()

        # Pass 2: Re-open to inspect dimensions, ratio, and decode pixel data
        with Image.open(img_path) as img:
            self.assertEqual(img.format, "JPEG")
            self.assertEqual(img.size, (1200, 896))
            ratio = img.width / img.height
            self.assertLess(abs(ratio - (4 / 3)), 0.01)
            img.load()

        # Verify HTTP serving under /Maze-game/ subpath
        with EphemeralMazeServer(REPO_ROOT, mode="subpath") as srv:
            url = f"{srv.subpath_url}assets/maze-game.jpg"
            with urllib.request.urlopen(url, timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                ctype = resp.headers.get("Content-Type", "")
                self.assertTrue(
                    ctype.lower().startswith("image/jpeg"),
                    f"Expected image/jpeg Content-Type, got {ctype!r}",
                )

    def test_index_html_og_twitter_viewport_and_relative_paths(self) -> None:
        index_path = REPO_ROOT / "index.html"
        self.assertTrue(index_path.is_file(), f"Missing {index_path}")
        html_text = index_path.read_text(encoding="utf-8")

        parser = _IndexHtmlAuditParser()
        parser.feed(html_text)
        parser.close()

        expected_img = "https://davtse15-alt.github.io/Maze-game/assets/maze-game.jpg"
        og_matches = [
            m.get("content", "")
            for m in parser.metas
            if m.get("property", "").lower() == "og:image"
        ]
        self.assertIn(
            expected_img,
            og_matches,
            f"Expected <meta property='og:image' content='{expected_img}'>, found {og_matches}",
        )

        tw_matches = [
            m.get("content", "")
            for m in parser.metas
            if m.get("name", "").lower() == "twitter:image"
            or m.get("property", "").lower() == "twitter:image"
        ]
        self.assertIn(
            expected_img,
            tw_matches,
            f"Expected twitter:image meta pointing to {expected_img!r}, found {tw_matches}",
        )

        vp_matches = [
            m.get("content", "")
            for m in parser.metas
            if m.get("name", "").lower() == "viewport"
        ]
        self.assertTrue(vp_matches, "Missing <meta name='viewport'> in index.html")
        self.assertTrue(
            any("viewport-fit=cover" in vp.lower() for vp in vp_matches),
            f"Expected viewport-fit=cover in viewport meta, got {vp_matches}",
        )

        local_refs_checked = 0
        for tag, attr, val in parser.refs:
            if not val:
                continue
            self.assertFalse(
                val.startswith("/"),
                f"Forbidden root-relative or protocol-relative URL in index.html: <{tag} {attr}={val!r}>",
            )
            if val.startswith(("http://", "https://", "data:", "#", "mailto:")):
                continue
            clean_rel = val.split("?", 1)[0].split("#", 1)[0]
            target = (REPO_ROOT / clean_rel).resolve()
            self.assertTrue(
                target.is_relative_to(REPO_ROOT) and target.exists(),
                f"Broken relative reference in index.html: <{tag} {attr}={val!r}> -> {target}",
            )
            local_refs_checked += 1

        self.assertGreaterEqual(local_refs_checked, 2)

    def test_readme_and_gitignore_hygiene(self) -> None:
        readme_path = REPO_ROOT / "README.md"
        self.assertTrue(readme_path.is_file(), "Missing README.md at repository root")
        readme_text = readme_path.read_text(encoding="utf-8").strip()
        self.assertGreaterEqual(
            len(readme_text),
            100,
            f"README.md is unexpectedly short ({len(readme_text)} chars)",
        )

        gitignore_path = REPO_ROOT / ".gitignore"
        self.assertTrue(gitignore_path.is_file(), "Missing .gitignore at repository root")
        rules = [
            line.strip()
            for line in gitignore_path.read_text(encoding="utf-8").splitlines()
            if line.strip() and not line.strip().startswith("#")
        ]
        has_agents_rule = any(
            r.rstrip("/").lstrip("/") == ".agents" for r in rules
        )
        self.assertTrue(
            has_agents_rule,
            f".gitignore must exclude .agents/ (found rules: {rules})",
        )

        proc = subprocess.run(
            ["git", "check-ignore", "-q", ".agents/teamwork/ORIGINAL_REQUEST.md"],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(
            proc.returncode,
            0,
            "git check-ignore did not ignore .agents/teamwork/ORIGINAL_REQUEST.md",
        )


if __name__ == "__main__":
    unittest.main()
