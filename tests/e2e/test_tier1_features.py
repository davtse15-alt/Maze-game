"""Tier 1 — Feature Coverage E2E Tests (44 tests across 8 feature areas).

100% opaque-box tests derived strictly from ORIGINAL_REQUEST.md,
PROJECT.md (§ Feature Inventory & § Interface Contracts #1–#5), and TEST_INFRA.md.
Zero imports of src/*.js, zero hardcoded maze solutions, zero time.sleep().
"""

from __future__ import annotations

from html.parser import HTMLParser
import io
import re
import time
import urllib.request

from PIL import Image

from tests.e2e.helpers import (
    CHARACTER_ORDER,
    DIFFICULTY_ORDER,
    DIR_TO_BUTTON_ID,
    Direction,
    EphemeralMazeServer,
    MazeE2ETestCase,
    WORLD_LABEL_SUBSTRINGS,
    WORLD_ORDER,
    assert_min_touch_target,
    blur_active_element,
    check_trail_inside_board,
    click_go_and_wait_bonk_and_reset,
    click_go_and_wait_win,
    click_next_level_and_wait,
    collect_state_observer,
    find_short_stop_sequence,
    find_wall_bonk_sequence,
    get_bounding_box,
    get_filled_slot_count,
    get_level_number,
    get_player_state,
    get_slot_directions,
    get_star_count,
    get_status_message,
    install_state_observer,
    is_win_overlay_visible,
    press_key_directions,
    read_board,
    solve_bfs,
    tap_directions,
    wait_for_animation_frames,
    wait_for_game_ready,
    wait_for_idle,
    wait_for_sprite_settled,
)


def _normalize_svg(markup: str) -> str:
    return re.sub(r"\s+", " ", (markup or "").strip())


class _AssetUrlParser(HTMLParser):
    """Collect href/src attributes from HTML without external dependencies."""

    def __init__(self) -> None:
        super().__init__()
        self.urls: list[tuple[str, str, str]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag_l = tag.lower()
        if tag_l not in ("script", "link", "img", "source"):
            return
        for k, v in attrs:
            if k.lower() in ("src", "href") and v is not None:
                self.urls.append((tag_l, k.lower(), v.strip()))


# ===========================================================================
# Area (a): Characters & Walking Sprites (6 tests)
# ===========================================================================


class TestTier1Characters(MazeE2ETestCase):
    def test_character_pickers_update_aria_pressed_and_sprite_data_char(self) -> None:
        page = self.open_game()
        artworks: dict[str, str] = {}

        for char_id in CHARACTER_ORDER:
            page.locator(f"#char-{char_id}").click()
            wait_for_animation_frames(page, 2)

            for other_id in CHARACTER_ORDER:
                expected = "true" if other_id == char_id else "false"
                actual = page.locator(f"#char-{other_id}").get_attribute("aria-pressed")
                self.assertEqual(
                    actual,
                    expected,
                    f"After clicking #char-{char_id}, #char-{other_id} aria-pressed was {actual!r}",
                )

            pstate = get_player_state(page)
            self.assertEqual(pstate["char"], char_id)

            svg_box = get_bounding_box(page, "#player-sprite svg")
            self.assertGreater(svg_box["width"], 20.0)
            self.assertGreater(svg_box["height"], 20.0)

            svg_html = page.locator("#player-sprite svg").first.evaluate("el => el.outerHTML")
            artworks[char_id] = _normalize_svg(svg_html)

        self.assertEqual(
            len(set(artworks.values())),
            4,
            "Expected 4 distinct character SVG artworks across Bunny, Dino, Astronaut, Numberblock",
        )
        self.assert_no_runtime_errors()

    def test_articulated_svg_structure_and_facial_expression_groups(self) -> None:
        page = self.open_game()

        for char_id in CHARACTER_ORDER:
            with self.subTest(char=char_id):
                page.locator(f"#char-{char_id}").click()
                wait_for_animation_frames(page, 2)

                info = page.evaluate(
                    """() => {
                        const sprite = document.querySelector('#player-sprite');
                        if (!sprite) return { error: 'missing #player-sprite' };
                        const inner = sprite.querySelector('.sprite-inner');
                        const bonkStars = inner ? inner.querySelector('.bonk-stars') : null;
                        const svg = inner ? inner.querySelector('svg') : null;
                        const bodyGroup = svg ? svg.querySelector('.body-group') : null;
                        const limbs = ['.leg-left', '.leg-right', '.arm-left', '.arm-right', '.ears-group', '.tail-group']
                            .filter(sel => Boolean(svg && svg.querySelector(sel)));
                        const isVis = (el) => {
                            if (!el) return false;
                            const cs = getComputedStyle(el);
                            return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.01;
                        };
                        const faceIdle = svg ? svg.querySelector('.face-idle') : null;
                        const faceWalk = svg ? svg.querySelector('.face-walking') : null;
                        const faceBonk = svg ? svg.querySelector('.face-bonk') : null;
                        const faceCel = svg ? svg.querySelector('.face-celebrate') : null;
                        return {
                            state: sprite.getAttribute('data-state'),
                            hasInner: Boolean(inner),
                            hasBonkStars: Boolean(bonkStars),
                            viewBox: svg ? svg.getAttribute('viewBox') : null,
                            hasBodyGroup: Boolean(bodyGroup),
                            limbs,
                            hasFaceIdle: Boolean(faceIdle),
                            hasFaceWalk: Boolean(faceWalk),
                            hasFaceBonk: Boolean(faceBonk),
                            hasFaceCel: Boolean(faceCel),
                            idleVisible: isVis(faceIdle),
                            bonkVisible: isVis(faceBonk),
                            celVisible: isVis(faceCel),
                        };
                    }"""
                )
                self.assertNotIn("error", info)
                self.assertEqual(info["state"], "idle")
                self.assertTrue(info["hasInner"], f"{char_id}: missing .sprite-inner")
                self.assertTrue(info["hasBonkStars"], f"{char_id}: missing .bonk-stars")
                self.assertEqual(info["viewBox"], "0 0 100 100")
                self.assertTrue(info["hasBodyGroup"], f"{char_id}: missing .body-group")
                self.assertGreaterEqual(
                    len(info["limbs"]),
                    2,
                    f"{char_id}: expected >=2 articulated limb/appendage groups, got {info['limbs']}",
                )
                self.assertTrue(info["hasFaceIdle"], f"{char_id}: missing .face-idle")
                self.assertTrue(info["hasFaceWalk"], f"{char_id}: missing .face-walking")
                self.assertTrue(info["hasFaceBonk"], f"{char_id}: missing .face-bonk")
                self.assertTrue(info["hasFaceCel"], f"{char_id}: missing .face-celebrate")
                self.assertTrue(info["idleVisible"], f"{char_id}: .face-idle should be visible in idle")
                self.assertFalse(info["bonkVisible"], f"{char_id}: .face-bonk should be hidden in idle")
                self.assertFalse(info["celVisible"], f"{char_id}: .face-celebrate should be hidden in idle")

        self.assert_no_runtime_errors()

    def test_unique_svg_gradient_and_filter_ids_across_page(self) -> None:
        page = self.open_game()
        page.locator("#diff-easy").click()
        wait_for_game_ready(page)

        for idx, char_id in enumerate(CHARACTER_ORDER):
            with self.subTest(char=char_id):
                page.locator(f"#char-{char_id}").click()
                wait_for_animation_frames(page, 2)

                if idx == 0:
                    board = read_board(page)
                    sol = solve_bfs(board)
                    self.assertIsNotNone(sol)
                    assert sol is not None
                    tap_directions(page, sol)
                    click_go_and_wait_win(page)

                ids = page.evaluate(
                    """() => Array.from(document.querySelectorAll('svg [id]'))
                        .map(el => el.getAttribute('id'))
                        .filter(Boolean)"""
                )
                self.assertGreater(
                    len(ids),
                    0,
                    "Expected SVG definitions with id attributes (gradients/filters/clips)",
                )
                dupes = sorted({x for x in ids if ids.count(x) > 1})
                self.assertEqual(
                    dupes,
                    [],
                    f"Duplicate SVG element IDs detected for {char_id}: {dupes}",
                )

                if idx == 0 and is_win_overlay_visible(page):
                    click_next_level_and_wait(page)

        self.assert_no_runtime_errors()

    def test_walking_state_facing_and_direction_attributes_during_movement(self) -> None:
        page = self.open_game()
        page.locator("#diff-medium").click()
        wait_for_game_ready(page)

        board = read_board(page)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None

        tap_directions(page, sol)
        res = click_go_and_wait_win(page)
        trace = res["trace"]

        self.assertIn("idle", trace["states"])
        self.assertIn("walking", trace["states"])
        self.assertIn("celebrate", trace["states"])
        self.assertTrue(
            trace["faceWalkingVisibleDuringWalking"],
            "Expected .face-walking to become visible during data-state='walking'",
        )
        self.assertTrue(
            trace["faceCelebrateVisibleDuringCelebrate"],
            "Expected .face-celebrate to become visible during data-state='celebrate'",
        )

        # Verify every direction in sol appeared in order in trace["dirs"]
        cursor = 0
        for expected_dir in sol:
            found = False
            while cursor < len(trace["dirs"]):
                if trace["dirs"][cursor] == expected_dir:
                    found = True
                    cursor += 1
                    break
                cursor += 1
            self.assertTrue(
                found,
                f"Expected data-dir sequence {sol} as subsequence of observed {trace['dirs']}",
            )

        facings_seen = set(trace["facings"])
        # Ensure both left and right facing orientations are verified on real walking moves
        for needed_dir in ("left", "right"):
            if needed_dir in facings_seen:
                continue
            click_next_level_and_wait(page)
            found_dir = False
            for _ in range(12):
                b = read_board(page)
                s = solve_bfs(b)
                if s and needed_dir in s:
                    tap_directions(page, s)
                    r2 = click_go_and_wait_win(page)
                    facings_seen.update(r2["trace"]["facings"])
                    found_dir = True
                    break
                page.locator("#btn-new-maze").click()
                wait_for_game_ready(page)
            self.assertTrue(
                found_dir and needed_dir in facings_seen,
                f"Could not observe data-facing={needed_dir!r} during walking; saw {facings_seen}",
            )

        self.assertIn("left", facings_seen)
        self.assertIn("right", facings_seen)
        self.assert_no_runtime_errors()

    def test_character_specific_goal_treats_and_trail_footprints(self) -> None:
        page = self.open_game()
        page.locator("#diff-easy").click()
        wait_for_game_ready(page)

        goal_signatures: dict[str, str] = {}
        trail_signatures: dict[str, str] = {}

        for char_id in CHARACTER_ORDER:
            page.locator(f"#char-{char_id}").click()
            wait_for_animation_frames(page, 2)

            goal_box = get_bounding_box(page, '.maze-tile[data-type="goal"] svg')
            self.assertGreater(goal_box["width"], 10.0)
            self.assertGreater(goal_box["height"], 10.0)
            goal_inner = page.locator('.maze-tile[data-type="goal"] svg').first.evaluate(
                "el => el.innerHTML"
            )
            goal_signatures[char_id] = _normalize_svg(goal_inner)

            board = read_board(page)
            sol = solve_bfs(board)
            self.assertIsNotNone(sol)
            assert sol is not None
            tap_directions(page, sol)
            click_go_and_wait_win(page)

            trail_count = page.locator("#trail-layer svg").count()
            self.assertGreaterEqual(
                trail_count,
                1,
                f"Expected >=1 visible footprint SVG in #trail-layer for {char_id}",
            )
            trail_inner = page.locator("#trail-layer svg").first.evaluate("el => el.innerHTML")
            trail_signatures[char_id] = _normalize_svg(trail_inner)

            click_next_level_and_wait(page)

        self.assertEqual(
            len(set(goal_signatures.values())),
            4,
            "Expected 4 distinct character-themed goal treat SVGs",
        )
        self.assertEqual(
            len(set(trail_signatures.values())),
            4,
            "Expected 4 distinct character-themed trail footprint SVGs",
        )
        self.assert_no_runtime_errors()

    def test_numberblock_dynamic_number_matches_level_move_count(self) -> None:
        page = self.open_game()
        page.locator("#char-numberblock").click()
        wait_for_animation_frames(page, 2)

        markups_by_diff: dict[str, tuple[int, str]] = {}
        for diff_id in ("easy", "medium", "hard"):
            page.locator(f"#diff-{diff_id}").click()
            wait_for_game_ready(page)
            board = read_board(page)
            sol = solve_bfs(board)
            self.assertIsNotNone(sol)
            assert sol is not None
            n = len(sol)

            sprite_info = page.evaluate(
                """() => {
                    const sprite = document.querySelector('#player-sprite');
                    const svg = sprite ? sprite.querySelector('svg') : null;
                    const texts = svg
                        ? Array.from(svg.querySelectorAll('text')).map(t => t.textContent.trim())
                        : [];
                    return {
                        char: sprite ? sprite.getAttribute('data-char') : null,
                        textContent: sprite ? sprite.textContent.trim() : '',
                        svgTexts: texts,
                        svgHtml: svg ? svg.outerHTML : '',
                    };
                }"""
            )
            self.assertEqual(sprite_info["char"], "numberblock")
            found_numeral = (
                str(n) in sprite_info["svgTexts"]
                or str(n) in sprite_info["textContent"]
            )
            self.assertTrue(
                found_numeral,
                f"Expected Numberblock sprite to display move count {n} on {diff_id}; "
                f"svgTexts={sprite_info['svgTexts']!r}, text={sprite_info['textContent']!r}",
            )
            markups_by_diff[diff_id] = (n, _normalize_svg(sprite_info["svgHtml"]))

        self.assertNotEqual(
            markups_by_diff["easy"][1],
            markups_by_diff["medium"][1],
            "Numberblock SVG markup should change between Easy and Medium move counts",
        )
        self.assertNotEqual(
            markups_by_diff["medium"][1],
            markups_by_diff["hard"][1],
            "Numberblock SVG markup should change between Medium and Hard move counts",
        )
        self.assert_no_runtime_errors()


# ===========================================================================
# Area (b): World & Holiday Themes (6 tests)
# ===========================================================================


class TestTier1WorldThemes(MazeE2ETestCase):
    def test_world_pickers_update_body_data_world_aria_pressed_and_label(self) -> None:
        page = self.open_game()
        all_pickers = ("auto",) + WORLD_ORDER

        for world_id in WORLD_ORDER:
            page.locator(f"#world-{world_id}").click()
            wait_for_animation_frames(page, 2)

            for other in all_pickers:
                expected = "true" if other == world_id else "false"
                actual = page.locator(f"#world-{other}").get_attribute("aria-pressed")
                self.assertEqual(
                    actual,
                    expected,
                    f"After clicking #world-{world_id}, #world-{other} aria-pressed was {actual!r}",
                )

            body_world = page.locator("body").get_attribute("data-world")
            self.assertEqual(body_world, world_id)

            world_label = page.locator("#world-label").inner_text().strip().lower()
            self.assertIn(
                WORLD_LABEL_SUBSTRINGS[world_id],
                world_label,
                f"Expected #world-label {world_label!r} to mention {world_id}",
            )

        page.locator("#world-auto").click()
        wait_for_animation_frames(page, 2)
        self.assertEqual(page.locator("#world-auto").get_attribute("aria-pressed"), "true")
        for world_id in WORLD_ORDER:
            self.assertEqual(page.locator(f"#world-{world_id}").get_attribute("aria-pressed"), "false")
        self.assertIn(page.locator("body").get_attribute("data-world"), WORLD_ORDER)
        self.assert_no_runtime_errors()

    def test_worlds_have_distinct_computed_css_palettes_and_backgrounds(self) -> None:
        page = self.open_game()
        tokens = (
            "--bg-top",
            "--bg-bottom",
            "--accent",
            "--tile-path",
            "--tile-wall-top",
            "--board-frame",
        )
        palettes: dict[str, tuple[str, ...]] = {}

        for world_id in WORLD_ORDER:
            page.locator(f"#world-{world_id}").click()
            wait_for_animation_frames(page, 2)

            vals = page.evaluate(
                """(toks) => {
                    const cs = getComputedStyle(document.body);
                    const wall = document.querySelector('.maze-tile[data-type="wall"]');
                    const wcs = wall ? getComputedStyle(wall) : null;
                    return {
                        tokens: toks.map(t => cs.getPropertyValue(t).trim()),
                        bodyBg: cs.backgroundImage + '|' + cs.backgroundColor,
                        wallBg: wcs ? (wcs.backgroundImage + '|' + wcs.backgroundColor) : '',
                    };
                }""",
                list(tokens),
            )
            for name, value in zip(tokens, vals["tokens"]):
                self.assertTrue(
                    bool(value),
                    f"CSS custom property {name} resolved empty in world {world_id}",
                )
            palettes[world_id] = (
                vals["tokens"][0],  # --bg-top
                vals["tokens"][1],  # --bg-bottom
                vals["tokens"][2],  # --accent
                vals["tokens"][4],  # --tile-wall-top
                vals["tokens"][5],  # --board-frame
            )

        self.assertEqual(
            len(set(palettes.values())),
            5,
            f"Expected 5 distinct world CSS palettes, got {palettes}",
        )
        self.assert_no_runtime_errors()

    def test_world_backdrop_svg_skyline_is_distinct_and_non_blocking(self) -> None:
        page = self.open_game()
        skylines: dict[str, str] = {}

        for world_id in WORLD_ORDER:
            page.locator(f"#world-{world_id}").click()
            wait_for_animation_frames(page, 2)

            backdrop_info = page.evaluate(
                """() => {
                    const bd = document.querySelector('.world-backdrop');
                    if (!bd) return { error: 'Missing .world-backdrop' };
                    const svg = bd.querySelector('svg');
                    const cs = getComputedStyle(bd);
                    const r = svg ? svg.getBoundingClientRect() : null;
                    return {
                        pointerEvents: cs.pointerEvents,
                        display: cs.display,
                        visibility: cs.visibility,
                        hasSvg: Boolean(svg),
                        width: r ? r.width : 0,
                        height: r ? r.height : 0,
                        svgHtml: svg ? svg.outerHTML : '',
                    };
                }"""
            )
            self.assertNotIn("error", backdrop_info)
            self.assertTrue(backdrop_info["hasSvg"], f"{world_id}: missing SVG in .world-backdrop")
            self.assertNotEqual(backdrop_info["display"], "none")
            self.assertNotEqual(backdrop_info["visibility"], "hidden")
            self.assertGreater(backdrop_info["width"], 100.0)
            self.assertGreater(backdrop_info["height"], 20.0)
            self.assertEqual(
                backdrop_info["pointerEvents"],
                "none",
                f".world-backdrop must be pointer-events: none in {world_id}",
            )
            skylines[world_id] = _normalize_svg(backdrop_info["svgHtml"])

        self.assertEqual(
            len(set(skylines.values())),
            5,
            "Expected 5 distinct skyline backdrop SVGs across all 5 worlds",
        )

        # Confirm controls remain fully clickable (not obstructed by backdrop)
        page.locator("#char-dino").click()
        self.assertEqual(get_player_state(page)["char"], "dino")
        page.locator("#btn-up").click()
        self.assertEqual(get_filled_slot_count(page), 1)
        self.assert_no_runtime_errors()

    def test_wall_decorations_preserve_solid_wall_visual_distinction_from_paths(self) -> None:
        page = self.open_game()
        page.locator("#diff-hard").click()
        wait_for_game_ready(page)

        total_wall_svgs = 0
        for world_id in WORLD_ORDER:
            page.locator(f"#world-{world_id}").click()
            wait_for_animation_frames(page, 2)

            metrics = page.evaluate(
                """() => {
                    const walls = Array.from(document.querySelectorAll('.maze-tile[data-type="wall"]'));
                    const paths = Array.from(document.querySelectorAll('.maze-tile[data-type="path"]'));
                    const wStyle = walls[0] ? getComputedStyle(walls[0]) : null;
                    const pStyle = paths[0] ? getComputedStyle(paths[0]) : null;
                    const wallSvgs = walls.reduce((acc, el) => acc + el.querySelectorAll('svg').length, 0);
                    const pathSvgs = paths.reduce((acc, el) => acc + el.querySelectorAll('svg').length, 0);
                    return {
                        wallCount: walls.length,
                        pathCount: paths.length,
                        wallBg: wStyle ? `${wStyle.backgroundColor}|${wStyle.backgroundImage}` : '',
                        pathBg: pStyle ? `${pStyle.backgroundColor}|${pStyle.backgroundImage}` : '',
                        wallSvgs,
                        pathSvgs,
                    };
                }"""
            )
            self.assertGreater(metrics["wallCount"], 0)
            self.assertGreater(metrics["pathCount"], 0)
            self.assertNotEqual(
                metrics["wallBg"],
                metrics["pathBg"],
                f"Wall and path tiles must have distinct styling in {world_id}",
            )
            self.assertEqual(
                metrics["pathSvgs"],
                0,
                f"Path tiles must not contain wall decoration SVGs in {world_id}",
            )
            total_wall_svgs += metrics["wallSvgs"]

        self.assertGreater(
            total_wall_svgs,
            0,
            "Expected deterministic wall decoration SVGs on solid wall tiles across worlds",
        )
        self.assert_no_runtime_errors()

    def test_north_pole_ambient_snow_active_only_in_north_pole(self) -> None:
        page = self.open_game()

        page.locator("#world-north-pole").click()
        wait_for_animation_frames(page, 2)
        snow_np = page.evaluate(
            """() => {
                const el = document.querySelector('.ambient-snow');
                if (!el) return { exists: false };
                const cs = getComputedStyle(el);
                const r = el.getBoundingClientRect();
                return {
                    exists: true,
                    hidden: el.hasAttribute('hidden'),
                    display: cs.display,
                    visibility: cs.visibility,
                    opacity: parseFloat(cs.opacity),
                    pointerEvents: cs.pointerEvents,
                    width: r.width,
                    height: r.height,
                    childCount: el.children.length,
                };
            }"""
        )
        self.assertTrue(snow_np["exists"], "Missing .ambient-snow element in North Pole world")
        self.assertFalse(snow_np["hidden"])
        self.assertNotEqual(snow_np["display"], "none")
        self.assertNotEqual(snow_np["visibility"], "hidden")
        self.assertGreater(snow_np["opacity"], 0.0)
        self.assertEqual(snow_np["pointerEvents"], "none")
        self.assertTrue(
            (snow_np["width"] > 0 and snow_np["height"] > 0) or snow_np["childCount"] > 0,
            f"Expected active visible snow container/flakes in North Pole: {snow_np}",
        )

        page.locator("#world-london").click()
        wait_for_animation_frames(page, 2)
        snow_london = page.evaluate(
            """() => {
                const el = document.querySelector('.ambient-snow');
                if (!el) return { inactive: true };
                const cs = getComputedStyle(el);
                const inactive = (
                    el.hasAttribute('hidden') ||
                    cs.display === 'none' ||
                    cs.visibility === 'hidden' ||
                    parseFloat(cs.opacity) <= 0.01
                );
                return {
                    inactive,
                    hidden: el.hasAttribute('hidden'),
                    display: cs.display,
                    opacity: parseFloat(cs.opacity),
                };
            }"""
        )
        self.assertTrue(
            snow_london["inactive"],
            f".ambient-snow should be inactive in London world, got {snow_london}",
        )
        self.assert_no_runtime_errors()

    def test_auto_world_mode_cycles_worlds_across_progressive_levels(self) -> None:
        page = self.open_game()
        self.assertEqual(page.locator("#world-auto").get_attribute("aria-pressed"), "true")

        worlds_seen: list[str] = []
        for idx in range(4):
            world = page.locator("body").get_attribute("data-world")
            self.assertIn(world, WORLD_ORDER)
            assert world is not None
            label = page.locator("#world-label").inner_text().strip().lower()
            self.assertIn(WORLD_LABEL_SUBSTRINGS[world], label)
            worlds_seen.append(world)

            board = read_board(page)
            sol = solve_bfs(board)
            self.assertIsNotNone(sol)
            assert sol is not None
            tap_directions(page, sol)
            click_go_and_wait_win(page)
            if idx < 3:
                click_next_level_and_wait(page)

        self.assertGreaterEqual(
            len(set(worlds_seen)),
            2,
            f"Expected auto world tour to advance across >=2 distinct worlds in Levels 1–4; saw {worlds_seen}",
        )
        self.assert_no_runtime_errors()


# ===========================================================================
# Area (c): Arrow Slots & Big Green GO! Spatial-Memory Loop (5 tests)
# ===========================================================================


class TestTier1SpatialMemoryLoop(MazeE2ETestCase):
    def test_upfront_arrow_planning_fills_slots_without_premature_character_motion(self) -> None:
        page = self.open_game()
        board = read_board(page)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None
        self.assertEqual(board.slot_count, len(sol))

        wait_for_sprite_settled(page)
        start_box = get_bounding_box(page, "#player-sprite")
        start_cx = start_box["x"] + start_box["width"] / 2
        start_cy = start_box["y"] + start_box["height"] / 2

        for i, d in enumerate(sol):
            tap_directions(page, [d])
            slot_dirs = get_slot_directions(page)
            self.assertEqual(slot_dirs[: i + 1], list(sol[: i + 1]))
            self.assertTrue(all(x is None for x in slot_dirs[i + 1 :]))

            pstate = get_player_state(page)
            self.assertEqual((pstate["r"], pstate["c"]), board.start)
            self.assertEqual(pstate["state"], "idle")

            cur_box = get_bounding_box(page, "#player-sprite")
            cur_cx = cur_box["x"] + cur_box["width"] / 2
            cur_cy = cur_box["y"] + cur_box["height"] / 2
            self.assertLessEqual(abs(cur_cx - start_cx), 4.0)
            self.assertLessEqual(abs(cur_cy - start_cy), 4.0)

            self.assertEqual(page.locator("#trail-layer > *").count(), 0)

        self.assert_no_runtime_errors()

    def test_go_button_executes_step_by_step_locomotion_with_slot_and_trail_progression(self) -> None:
        page = self.open_game()
        page.locator("#diff-medium").click()
        wait_for_game_ready(page)

        board = read_board(page)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None
        n = len(sol)

        tap_directions(page, sol)
        res = click_go_and_wait_win(page)
        trace = res["trace"]

        coords = [tuple(c) for c in trace["coords"]]
        self.assertGreaterEqual(
            len(coords),
            n + 1,
            f"Expected step-by-step coordinate updates ({n + 1} tiles), observed {coords}",
        )
        self.assertEqual(coords[0], board.start)
        self.assertEqual(coords[-1], board.goal)
        for prev_rc, next_rc in zip(coords, coords[1:]):
            manhattan = abs(prev_rc[0] - next_rc[0]) + abs(prev_rc[1] - next_rc[1])
            self.assertEqual(
                manhattan,
                1,
                f"Expected Manhattan distance 1 per step (no teleport), got {prev_rc} -> {next_rc}",
            )

        self.assertEqual(
            trace["executingSlots"],
            list(range(n)),
            f"Expected slots 0..{n-1} to execute in order, saw {trace['executingSlots']}",
        )
        self.assertEqual(
            sorted(trace["doneSlots"]),
            list(range(n)),
            f"Expected all slots 0..{n-1} marked .done, saw {trace['doneSlots']}",
        )

        trail_geom = check_trail_inside_board(page)
        self.assertGreaterEqual(trail_geom["trail_count"], n - 1)
        self.assertTrue(
            trail_geom["all_trails_inside"],
            f"Trail footprints outside #maze-board: {trail_geom['out_of_bounds_trails']}",
        )
        self.assert_no_runtime_errors()

    def test_win_overlay_celebration_title_and_star_count_increment(self) -> None:
        page = self.open_game()
        self.assertFalse(is_win_overlay_visible(page))
        stars_before = get_star_count(page)

        board = read_board(page)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None

        tap_directions(page, sol)
        res = click_go_and_wait_win(page)

        self.assertTrue(is_win_overlay_visible(page))
        win_box = get_bounding_box(page, "#win-overlay")
        self.assertGreater(win_box["width"], 50.0)
        self.assertGreater(win_box["height"], 50.0)

        title = res["win_title"]
        self.assertTrue(bool(title))
        self.assertNotIn("undefined", title.lower())
        self.assertNotIn("null", title.lower())

        pstate = res["final_state"]
        self.assertEqual((pstate["r"], pstate["c"]), board.goal)
        self.assertEqual(pstate["state"], "celebrate")
        self.assertEqual(res["new_stars"], stars_before + 1)
        self.assert_no_runtime_errors()

    def test_next_level_button_advances_level_and_resets_board_and_slots(self) -> None:
        page = self.open_game()
        level_1 = get_level_number(page)
        board_1 = read_board(page)
        sol_1 = solve_bfs(board_1)
        self.assertIsNotNone(sol_1)
        assert sol_1 is not None

        tap_directions(page, sol_1)
        click_go_and_wait_win(page)

        board_2 = click_next_level_and_wait(page)
        self.assertFalse(is_win_overlay_visible(page))
        level_2 = get_level_number(page)
        self.assertEqual(level_2, level_1 + 1)

        slot_summary = page.evaluate(
            """() => {
                const slots = Array.from(document.querySelectorAll('#move-slots .move-slot'));
                return {
                    count: slots.length,
                    filled: slots.filter(s => s.classList.contains('filled')).length,
                    executing: slots.filter(s => s.classList.contains('executing')).length,
                    done: slots.filter(s => s.classList.contains('done')).length,
                    withDir: slots.filter(s => Boolean(s.getAttribute('data-dir'))).length,
                };
            }"""
        )
        self.assertEqual(slot_summary["filled"], 0)
        self.assertEqual(slot_summary["executing"], 0)
        self.assertEqual(slot_summary["done"], 0)
        self.assertEqual(slot_summary["withDir"], 0)
        self.assertEqual(page.locator("#trail-layer > *").count(), 0)

        pstate = get_player_state(page)
        self.assertEqual((pstate["r"], pstate["c"]), board_2.start)
        self.assertEqual(pstate["state"], "idle")

        sol_2 = solve_bfs(board_2)
        self.assertIsNotNone(sol_2)
        assert sol_2 is not None
        self.assertEqual(board_2.slot_count, len(sol_2))
        self.assert_no_runtime_errors()

    def test_go_button_readiness_and_status_message_guidance_through_loop(self) -> None:
        page = self.open_game()
        assert_min_touch_target(page, "#btn-go", min_px=48.0)

        msg_initial = get_status_message(page)
        self.assertTrue(bool(msg_initial))

        board = read_board(page)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None

        tap_directions(page, [sol[0]])
        self.assertFalse(page.locator("#btn-go").is_disabled())

        if len(sol) > 1:
            tap_directions(page, sol[1:])
        self.assertFalse(page.locator("#btn-go").is_disabled())
        msg_full = get_status_message(page)

        res = click_go_and_wait_win(page)
        messages = [msg_initial, msg_full, get_status_message(page)] + res["trace"]["statusMessages"]
        non_empty = [m for m in messages if m]
        self.assertGreater(len(non_empty), 0)
        for m in non_empty:
            low = m.lower()
            self.assertNotIn("undefined", low)
            self.assertNotIn("nan", low)
            self.assertNotIn("[object object]", low)
        self.assert_no_runtime_errors()


# ===========================================================================
# Area (d): Wall Bump & Short-Stop Boing + Clean Reset (5 tests)
# ===========================================================================


class TestTier1BonkAndReset(MazeE2ETestCase):
    def test_wall_bump_triggers_bonk_state_dizzy_stars_and_friendly_status(self) -> None:
        page = self.open_game()
        stars_before = get_star_count(page)
        board = read_board(page)
        bonk_seq = find_wall_bonk_sequence(board)

        tap_directions(page, bonk_seq)
        res = click_go_and_wait_bonk_and_reset(page, board)
        trace = res["trace"]

        self.assertIn("bonk", res["states_seen"])
        self.assertTrue(
            trace["bonkStarsVisibleDuringBonk"],
            "Expected .bonk-stars to be visible during data-state='bonk'",
        )
        self.assertTrue(
            trace["faceBonkVisibleDuringBonk"],
            "Expected .face-bonk to be visible during data-state='bonk'",
        )
        self.assertTrue(bool(res["bonk_status_text"]))
        self.assertFalse(is_win_overlay_visible(page))
        self.assertEqual(get_star_count(page), stars_before)
        self.assert_no_runtime_errors()

    def test_wall_bump_automatically_resets_sprite_to_start_and_clears_slots(self) -> None:
        page = self.open_game()
        page.locator("#diff-medium").click()
        wait_for_game_ready(page)

        board = read_board(page)
        bonk_seq = find_wall_bonk_sequence(board, prefer_move_first=True)
        self.assertGreaterEqual(len(bonk_seq), 2)

        tap_directions(page, bonk_seq)
        res = click_go_and_wait_bonk_and_reset(page, board)

        coords = [tuple(c) for c in res["trace"]["coords"]]
        self.assertTrue(
            any(rc != board.start for rc in coords),
            f"Expected sprite to step away from start before bonk; coords={coords}",
        )
        self.assertEqual((res["final_state"]["r"], res["final_state"]["c"]), board.start)
        self.assertEqual(res["final_state"]["state"], "idle")

        # Verify visual alignment back on start tile after any reset transition settles
        wait_for_sprite_settled(page)
        start_tile_box = get_bounding_box(page, '.maze-tile[data-type="start"]')
        sprite_box = get_bounding_box(page, "#player-sprite")
        scx = start_tile_box["x"] + start_tile_box["width"] / 2
        scy = start_tile_box["y"] + start_tile_box["height"] / 2
        pcx = sprite_box["x"] + sprite_box["width"] / 2
        pcy = sprite_box["y"] + sprite_box["height"] / 2
        self.assertLessEqual(abs(pcx - scx), 10.0)
        self.assertLessEqual(abs(pcy - scy), 10.0)

        self.assertEqual(get_filled_slot_count(page), 0)
        self.assertEqual(page.locator("#move-slots .move-slot.executing").count(), 0)
        self.assertEqual(page.locator("#move-slots .move-slot.done").count(), 0)
        self.assertEqual(page.locator("#trail-layer > *").count(), 0)
        self.assert_no_runtime_errors()

    def test_stopping_short_of_goal_triggers_bonk_and_clean_reset(self) -> None:
        page = self.open_game()
        stars_before = get_star_count(page)
        board = read_board(page)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None
        short_seq = find_short_stop_sequence(board, sol)

        tap_directions(page, short_seq)
        res = click_go_and_wait_bonk_and_reset(page, board)

        self.assertIn("bonk", res["states_seen"])
        self.assertTrue(res["trace"]["bonkStarsVisibleDuringBonk"])
        self.assertTrue(bool(res["bonk_status_text"]))
        self.assertEqual((res["final_state"]["r"], res["final_state"]["c"]), board.start)
        self.assertEqual(res["final_state"]["state"], "idle")
        self.assertEqual(get_filled_slot_count(page), 0)
        self.assertEqual(page.locator("#trail-layer > *").count(), 0)
        self.assertFalse(is_win_overlay_visible(page))
        self.assertEqual(get_star_count(page), stars_before)
        self.assert_no_runtime_errors()

    def test_retrying_full_valid_sequence_after_bonk_wins_cleanly(self) -> None:
        page = self.open_game()
        stars_before = get_star_count(page)
        board = read_board(page)
        bonk_seq = find_wall_bonk_sequence(board)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None

        tap_directions(page, bonk_seq)
        click_go_and_wait_bonk_and_reset(page, board)

        tap_directions(page, sol)
        res = click_go_and_wait_win(page)
        self.assertTrue(is_win_overlay_visible(page))
        self.assertEqual((res["final_state"]["r"], res["final_state"]["c"]), board.goal)
        self.assertEqual(res["new_stars"], stars_before + 1)
        self.assert_no_runtime_errors()

    def test_wall_collision_aborts_remaining_moves_and_keeps_sprite_in_bounds(self) -> None:
        page = self.open_game()
        board = read_board(page)
        # Find a wall-hitting sequence and pad with extra repeats of its final move
        bonk_seq = find_wall_bonk_sequence(board)
        padded: list[Direction] = list(bonk_seq)
        while len(padded) < board.slot_count:
            padded.append(bonk_seq[-1])

        tap_directions(page, padded)
        res = click_go_and_wait_bonk_and_reset(page, board)

        self.assertIn("bonk", res["states_seen"])
        for r, c in res["trace"]["coords"]:
            self.assertTrue(
                board.in_bounds(r, c),
                f"Sprite stepped out of bounds to ({r}, {c}) on {board.rows}x{board.cols} board",
            )
            self.assertNotEqual(
                board.tile_at(r, c),
                "wall",
                f"Sprite illegally entered wall tile ({r}, {c})",
            )

        self.assertEqual((res["final_state"]["r"], res["final_state"]["c"]), board.start)
        self.assert_no_runtime_errors()


# ===========================================================================
# Area (e): Progressive Levels (2–7 Moves) & Parent Difficulty Picker (6 tests)
# ===========================================================================


class TestTier1LevelsAndDifficulty(MazeE2ETestCase):
    def test_initial_auto_level_is_two_moves_and_progresses_upward(self) -> None:
        page = self.open_game()
        self.assertEqual(page.locator("#diff-auto").get_attribute("aria-pressed"), "true")

        moves_history: list[int] = []
        for idx in range(5):
            board = read_board(page)
            sol = solve_bfs(board)
            self.assertIsNotNone(sol)
            assert sol is not None
            self.assertEqual(board.slot_count, len(sol))
            moves_history.append(len(sol))

            tap_directions(page, sol)
            click_go_and_wait_win(page)
            if idx < 4:
                click_next_level_and_wait(page)

        self.assertEqual(moves_history[0], 2, f"Level 1 should be 2 moves, got {moves_history}")
        self.assertEqual(
            moves_history,
            sorted(moves_history),
            f"Auto progression should be non-decreasing: {moves_history}",
        )
        self.assertGreaterEqual(
            max(moves_history),
            3,
            f"Auto progression should advance upward by Level 5: {moves_history}",
        )
        self.assert_no_runtime_errors()

    def _assert_difficulty_shuffles_in_bounds(
        self, diff_id: str, min_moves: int, max_moves: int
    ) -> None:
        page = self.open_game()
        page.locator(f"#diff-{diff_id}").click()
        wait_for_game_ready(page)

        for other in DIFFICULTY_ORDER:
            expected = "true" if other == diff_id else "false"
            self.assertEqual(
                page.locator(f"#diff-{other}").get_attribute("aria-pressed"),
                expected,
            )

        for attempt in range(5):
            board = read_board(page)
            sol = solve_bfs(board)
            self.assertIsNotNone(sol, f"Unsolvable {diff_id} maze on check #{attempt + 1}")
            assert sol is not None
            self.assertGreaterEqual(len(sol), min_moves)
            self.assertLessEqual(len(sol), max_moves)
            self.assertEqual(board.slot_count, len(sol))
            if attempt < 4:
                page.locator("#btn-new-maze").click()
                wait_for_game_ready(page)

        self.assert_no_runtime_errors()

    def test_easy_difficulty_yields_2_to_3_moves_verified_by_bfs(self) -> None:
        self._assert_difficulty_shuffles_in_bounds("easy", 2, 3)

    def test_medium_difficulty_yields_4_to_5_moves_verified_by_bfs(self) -> None:
        self._assert_difficulty_shuffles_in_bounds("medium", 4, 5)

    def test_hard_difficulty_yields_6_to_7_moves_verified_by_bfs(self) -> None:
        self._assert_difficulty_shuffles_in_bounds("hard", 6, 7)

    def test_new_maze_button_regenerates_solvable_maze_and_clears_queued_moves(self) -> None:
        page = self.open_game()
        page.locator("#diff-medium").click()
        wait_for_game_ready(page)

        initial_board = read_board(page)
        initial_sig = initial_board.signature()
        tap_directions(page, ["up", "right"])
        self.assertEqual(get_filled_slot_count(page), 2)

        saw_distinct = False
        new_board = initial_board
        for _ in range(3):
            page.locator("#btn-new-maze").click()
            wait_for_game_ready(page)
            self.assertEqual(get_filled_slot_count(page), 0)
            new_board = read_board(page)
            pstate = get_player_state(page)
            self.assertEqual((pstate["r"], pstate["c"]), new_board.start)
            self.assertEqual(pstate["state"], "idle")

            sol = solve_bfs(new_board)
            self.assertIsNotNone(sol)
            assert sol is not None
            self.assertGreaterEqual(len(sol), 4)
            self.assertLessEqual(len(sol), 5)
            self.assertEqual(new_board.slot_count, len(sol))

            if new_board.signature() != initial_sig:
                saw_distinct = True
                break

        self.assertTrue(saw_distinct, "Expected #btn-new-maze to produce a new layout within 3 shuffles")
        sol_final = solve_bfs(new_board)
        assert sol_final is not None
        tap_directions(page, sol_final)
        click_go_and_wait_win(page)
        self.assert_no_runtime_errors()

    def test_switching_difficulty_updates_slot_capacity_and_clears_partial_queue(self) -> None:
        page = self.open_game()
        page.locator("#diff-easy").click()
        wait_for_game_ready(page)
        tap_directions(page, ["up", "right"])
        self.assertEqual(get_filled_slot_count(page), 2)

        page.locator("#diff-hard").click()
        wait_for_game_ready(page)
        self.assertEqual(get_filled_slot_count(page), 0)
        hard_board = read_board(page)
        hard_sol = solve_bfs(hard_board)
        self.assertIsNotNone(hard_sol)
        assert hard_sol is not None
        self.assertIn(len(hard_sol), (6, 7))
        self.assertEqual(hard_board.slot_count, len(hard_sol))
        pstate = get_player_state(page)
        self.assertEqual((pstate["r"], pstate["c"]), hard_board.start)

        page.locator("#diff-easy").click()
        wait_for_game_ready(page)
        easy_board = read_board(page)
        easy_sol = solve_bfs(easy_board)
        self.assertIsNotNone(easy_sol)
        assert easy_sol is not None
        self.assertIn(len(easy_sol), (2, 3))
        self.assertEqual(easy_board.slot_count, len(easy_sol))
        self.assert_no_runtime_errors()


# ===========================================================================
# Area (f): Touch & Keyboard Controls (6 tests)
# ===========================================================================


class TestTier1TouchAndKeyboard(MazeE2ETestCase):
    def test_onscreen_dpad_taps_queue_all_four_directions_and_win(self) -> None:
        page = self.open_game()
        page.locator("#diff-medium").click()
        wait_for_game_ready(page)

        seq: list[Direction] = ["up", "right", "down", "left"]
        tap_directions(page, seq)
        self.assertEqual(get_slot_directions(page)[:4], seq)

        page.locator("#btn-clear").click()
        self.assertEqual(get_filled_slot_count(page), 0)

        board = read_board(page)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None
        stars_before = get_star_count(page)
        tap_directions(page, sol)
        res = click_go_and_wait_win(page)
        self.assertTrue(is_win_overlay_visible(page))
        self.assertEqual(res["new_stars"], stars_before + 1)
        self.assert_no_runtime_errors()

    def test_undo_and_clear_buttons_edit_planned_sequence_accurately(self) -> None:
        page = self.open_game()
        page.locator("#diff-medium").click()
        wait_for_game_ready(page)

        tap_directions(page, ["up", "right", "down"])
        self.assertEqual(get_slot_directions(page)[:3], ["up", "right", "down"])

        page.locator("#btn-undo").click()
        self.assertEqual(get_filled_slot_count(page), 2)
        self.assertEqual(get_slot_directions(page)[:3], ["up", "right", None])

        tap_directions(page, ["left"])
        self.assertEqual(get_slot_directions(page)[:3], ["up", "right", "left"])

        page.locator("#btn-clear").click()
        self.assertEqual(get_filled_slot_count(page), 0)
        self.assertTrue(all(x is None for x in get_slot_directions(page)))
        self.assert_no_runtime_errors()

    def test_toddler_touch_target_dimensions_meet_minimum_thresholds(self) -> None:
        page = self.open_game()

        # Tablet viewport 1024x768
        page.set_viewport_size({"width": 1024, "height": 768})
        wait_for_animation_frames(page, 3)
        for sel in ("#btn-up", "#btn-down", "#btn-left", "#btn-right", "#btn-go", "#btn-undo", "#btn-clear"):
            assert_min_touch_target(page, sel, min_px=48.0)

        # Verify D-pad buttons are pairwise disjoint (zero overlap)
        dpad_boxes = [get_bounding_box(page, sel) for sel in DIR_TO_BUTTON_ID.values()]
        for i in range(len(dpad_boxes)):
            for j in range(i + 1, len(dpad_boxes)):
                a, b = dpad_boxes[i], dpad_boxes[j]
                overlaps = (
                    a["x"] < b["x"] + b["width"] - 1.0
                    and a["x"] + a["width"] > b["x"] + 1.0
                    and a["y"] < b["y"] + b["height"] - 1.0
                    and a["y"] + a["height"] > b["y"] + 1.0
                )
                self.assertFalse(overlaps, f"D-pad buttons overlap: {a} vs {b}")

        # Mobile viewport 390x844
        page.set_viewport_size({"width": 390, "height": 844})
        wait_for_animation_frames(page, 3)
        for sel in ("#btn-up", "#btn-down", "#btn-left", "#btn-right", "#btn-go"):
            assert_min_touch_target(page, sel, min_px=48.0)
        for sel in ("#btn-undo", "#btn-clear", "#btn-sound", "#btn-speak", "#btn-new-maze"):
            assert_min_touch_target(page, sel, min_px=44.0)
        self.assert_no_runtime_errors()

    def test_keyboard_arrow_keys_and_wasd_plan_moves(self) -> None:
        page = self.open_game()
        page.locator("#diff-medium").click()
        wait_for_game_ready(page)

        seq: list[Direction] = ["up", "right", "down", "left"]
        press_key_directions(page, seq, use_wasd=False)
        self.assertEqual(get_slot_directions(page)[:4], seq)

        page.keyboard.press("Escape")
        self.assertEqual(get_filled_slot_count(page), 0)

        press_key_directions(page, seq, use_wasd=True)
        self.assertEqual(get_slot_directions(page)[:4], seq)
        self.assert_no_runtime_errors()

    def test_keyboard_backspace_undo_and_escape_clear(self) -> None:
        page = self.open_game()
        page.locator("#diff-medium").click()
        wait_for_game_ready(page)

        press_key_directions(page, ["up", "down", "left"], use_wasd=False)
        self.assertEqual(get_filled_slot_count(page), 3)

        page.keyboard.press("Backspace")
        self.assertEqual(get_filled_slot_count(page), 2)
        self.assertEqual(get_slot_directions(page)[:3], ["up", "down", None])

        page.keyboard.press("Escape")
        self.assertEqual(get_filled_slot_count(page), 0)
        self.assert_no_runtime_errors()

    def test_keyboard_enter_and_space_launch_go_reliably(self) -> None:
        page = self.open_game()

        # Level 1 via Arrow keys + Enter
        board_1 = read_board(page)
        sol_1 = solve_bfs(board_1)
        self.assertIsNotNone(sol_1)
        assert sol_1 is not None
        press_key_directions(page, sol_1, use_wasd=False)
        res_1 = click_go_and_wait_win(page, trigger_key="Enter")
        self.assertEqual(res_1["new_stars"], 1)

        # Level 2 via WASD + Space
        board_2 = click_next_level_and_wait(page)
        sol_2 = solve_bfs(board_2)
        self.assertIsNotNone(sol_2)
        assert sol_2 is not None
        blur_active_element(page)
        press_key_directions(page, sol_2, use_wasd=True)
        res_2 = click_go_and_wait_win(page, trigger_key="Space")
        self.assertEqual(res_2["new_stars"], 2)
        self.assert_no_runtime_errors()


# ===========================================================================
# Area (g): Audio, Spoken Instructions & Fallback (5 tests)
# ===========================================================================


class TestTier1AudioAndVoice(MazeE2ETestCase):
    @staticmethod
    def _sound_button_signature(page) -> dict[str, str | None]:
        return page.evaluate(
            """() => {
                const el = document.querySelector('#btn-sound');
                if (!el) return null;
                return {
                    ariaPressed: el.getAttribute('aria-pressed'),
                    ariaLabel: el.getAttribute('aria-label'),
                    title: el.getAttribute('title'),
                    text: el.textContent.trim(),
                    className: el.className,
                };
            }"""
        )

    def test_sound_button_toggles_mute_unmute_with_accessible_state_feedback(self) -> None:
        page = self.open_game()
        sig_initial = self._sound_button_signature(page)
        self.assertIsNotNone(sig_initial)
        assert sig_initial is not None

        page.locator("#btn-sound").click()
        wait_for_animation_frames(page, 2)
        sig_toggled = self._sound_button_signature(page)
        self.assertNotEqual(
            sig_toggled,
            sig_initial,
            f"#btn-sound did not update accessible/visual state on mute click: {sig_toggled}",
        )
        if sig_initial["ariaPressed"] is not None:
            self.assertNotEqual(sig_toggled["ariaPressed"], sig_initial["ariaPressed"])

        page.locator("#btn-sound").click()
        wait_for_animation_frames(page, 2)
        sig_restored = self._sound_button_signature(page)
        self.assertEqual(sig_restored, sig_initial)
        self.assert_no_runtime_errors()

    def test_speak_button_triggers_instruction_replay_without_errors(self) -> None:
        page = self.open_game()
        page.locator("#btn-speak").click()
        wait_for_animation_frames(page, 8)
        page.locator("#btn-speak").click()
        page.locator("#btn-speak").click()
        wait_for_animation_frames(page, 6)

        self.assertEqual(get_player_state(page)["state"], "idle")
        self.assertEqual(get_filled_slot_count(page), 0)
        self.assert_no_runtime_errors()

    def test_full_gameplay_audio_lifecycle_has_zero_unhandled_rejections(self) -> None:
        page = self.open_game()
        page.locator("#char-dino").click()
        page.locator("#world-north-pole").click()
        page.locator("#btn-speak").click()

        board = read_board(page)
        bonk_seq = find_wall_bonk_sequence(board)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None

        tap_directions(page, [sol[0]])
        page.locator("#btn-undo").click()
        tap_directions(page, [sol[0]])
        page.locator("#btn-clear").click()

        tap_directions(page, bonk_seq)
        click_go_and_wait_bonk_and_reset(page, board)

        tap_directions(page, sol)
        click_go_and_wait_win(page)
        self.assert_no_runtime_errors()

    def test_audio_requests_resolve_relative_to_subpath_without_404s(self) -> None:
        page = self.open_game()
        audio_responses: list[tuple[int, str, int]] = []

        def _capture_audio(resp) -> None:
            url = resp.url
            url_low = url.lower()
            if "/assets/audio/" in url_low or url_low.endswith((".mp3", ".wav", ".ogg")):
                try:
                    size = len(resp.body())
                except Exception:
                    try:
                        size = int(resp.headers.get("content-length") or 0)
                    except (TypeError, ValueError):
                        size = 0
                audio_responses.append((resp.status, url, size))

        page.on("response", _capture_audio)

        page.locator("#btn-speak").click()
        page.locator("#char-bunny").click()
        page.locator("#world-london").click()
        board = read_board(page)
        bonk_seq = find_wall_bonk_sequence(board)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None

        tap_directions(page, bonk_seq)
        click_go_and_wait_bonk_and_reset(page, board)
        tap_directions(page, sol)
        click_go_and_wait_win(page)

        self.assertGreater(
            len(audio_responses),
            0,
            "Expected static audio MP3 requests during spoken instructions & gameplay",
        )
        for status, url, size in audio_responses:
            self.assertEqual(status, 200, f"Audio request failed ({status}): {url}")
            self.assertIn(
                "/Maze-game/assets/audio/",
                url,
                f"Audio URL must resolve relative to /Maze-game/ subpath, got {url}",
            )
            self.assertGreater(size, 0, f"Audio asset returned 0 bytes: {url}")

        self.assert_no_runtime_errors()

    def test_muted_state_allows_full_silent_gameplay_without_audio_stalls(self) -> None:
        page = self.open_game()
        page.locator("#btn-sound").click()
        wait_for_animation_frames(page, 2)

        t0 = time.monotonic()
        page.locator("#btn-speak").click()
        page.locator("#char-astronaut").click()

        board = read_board(page)
        bonk_seq = find_wall_bonk_sequence(board)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None

        tap_directions(page, bonk_seq)
        click_go_and_wait_bonk_and_reset(page, board, timeout_ms=10_000)

        stars_before = get_star_count(page)
        tap_directions(page, sol)
        res = click_go_and_wait_win(page, timeout_ms=10_000)
        elapsed = time.monotonic() - t0

        self.assertLess(elapsed, 15.0, f"Muted gameplay stalled excessively ({elapsed:.2f}s)")
        self.assertEqual(res["new_stars"], stars_before + 1)

        playing_unmuted = page.evaluate(
            """() => Array.from(document.querySelectorAll('audio')).some(
                a => !a.paused && !a.muted && a.volume > 0
            )"""
        )
        self.assertFalse(playing_unmuted, "No <audio> element should play unmuted while muted")

        click_next_level_and_wait(page)
        self.assert_no_runtime_errors()


# ===========================================================================
# Area (h): Landing Image & Playroom Subpath Readiness (5 tests)
# ===========================================================================


class TestTier1SubpathAndPlayroom(MazeE2ETestCase):
    def test_subpath_maze_game_loads_cleanly_with_zero_404s(self) -> None:
        resp = self.page.goto(self.server.subpath_url, wait_until="domcontentloaded")
        self.assertIsNotNone(resp)
        assert resp is not None
        self.assertEqual(resp.status, 200)
        wait_for_game_ready(self.page)

        for sel in ("#maze-board", "#player-sprite", "#move-slots", "#btn-go"):
            box = get_bounding_box(self.page, sel)
            self.assertGreater(box["width"], 0.0)
            self.assertGreater(box["height"], 0.0)

        board = read_board(self.page)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None
        tap_directions(self.page, sol)
        click_go_and_wait_win(self.page)
        self.assert_no_runtime_errors()

        # Also verify explicit root `/` local-dev parity with a scoped root server
        with EphemeralMazeServer(self.server.root_dir, mode="root") as root_srv:
            _, root_page = self.new_isolated_page()
            r_resp = root_page.goto(root_srv.root_url, wait_until="domcontentloaded")
            self.assertIsNotNone(r_resp)
            assert r_resp is not None
            self.assertEqual(r_resp.status, 200)
            wait_for_game_ready(root_page)
            self.assertEqual(root_srv.get_failed_requests(), [])

    def test_viewport_meta_includes_viewport_fit_cover_and_allows_zoom(self) -> None:
        page = self.open_game()
        content = page.locator('meta[name="viewport"]').first.get_attribute("content")
        self.assertIsNotNone(content, "Missing <meta name='viewport'>")
        assert content is not None
        low = content.lower()
        self.assertIn("viewport-fit=cover", low)
        self.assertIn("width=device-width", low)
        self.assertNotIn("user-scalable=no", low)
        self.assertNotIn("maximum-scale=1", low)
        self.assert_no_runtime_errors()

    def test_og_image_and_twitter_image_meta_tags_match_contract(self) -> None:
        page = self.open_game()
        expected = "https://davtse15-alt.github.io/Maze-game/assets/maze-game.jpg"

        og = page.locator('meta[property="og:image"]').first.get_attribute("content")
        self.assertEqual(og, expected, f"Expected og:image={expected!r}, got {og!r}")

        tw = page.evaluate(
            """() => {
                const el = document.querySelector('meta[name="twitter:image"], meta[property="twitter:image"]');
                return el ? el.getAttribute('content') : null;
            }"""
        )
        self.assertEqual(tw, expected, f"Expected twitter:image={expected!r}, got {tw!r}")
        self.assert_no_runtime_errors()

    def test_index_html_uses_strictly_relative_asset_urls(self) -> None:
        with urllib.request.urlopen(f"{self.server.subpath_url}index.html", timeout=5) as resp:
            self.assertEqual(resp.status, 200)
            html_text = resp.read().decode("utf-8")

        parser = _AssetUrlParser()
        parser.feed(html_text)
        parser.close()

        local_links = 0
        local_scripts = 0
        for tag, attr, val in parser.urls:
            if not val or val.startswith(("http://", "https://", "data:", "#")):
                continue
            self.assertFalse(
                val.startswith("/"),
                f"Root-relative URL forbidden in index.html: <{tag} {attr}={val!r}>",
            )
            if tag == "link":
                local_links += 1
            elif tag == "script":
                local_scripts += 1

        self.assertGreaterEqual(local_links, 1, "Expected >=1 relative <link> in index.html")
        self.assertGreaterEqual(local_scripts, 1, "Expected >=1 relative <script> in index.html")

    def test_landing_image_assets_maze_game_jpg_reachable_and_valid_jpeg(self) -> None:
        url = f"{self.server.subpath_url}assets/maze-game.jpg"
        with urllib.request.urlopen(url, timeout=5) as resp:
            self.assertEqual(resp.status, 200)
            ctype = resp.headers.get("Content-Type", "")
            self.assertTrue(
                ctype.lower().startswith("image/jpeg"),
                f"Expected image/jpeg Content-Type, got {ctype!r}",
            )
            body = resp.read()

        self.assertGreater(len(body), 10_000, "Landing JPEG appears too small / placeholder")
        with Image.open(io.BytesIO(body)) as img:
            self.assertEqual(img.format, "JPEG")
            self.assertEqual(img.size, (1200, 896))
            ratio = img.width / img.height
            self.assertLess(abs(ratio - (4 / 3)), 0.01)
            img.load()


class TestTier1PreReaderLayout(MazeE2ETestCase):
    def test_pre_reader_layout_removes_instruction_banner_enlarges_maze_and_renders_pictorial_cue(self) -> None:
        page = self.open_game()
        page.set_viewport_size({"width": 1280, "height": 800})
        wait_for_animation_frames(page, 2)

        # 1. No visible .level-banner prose instruction bar; #status-message is visually hidden (.sr-only)
        self.assertEqual(
            page.locator(".level-banner").count(),
            0,
            "Visual .level-banner instruction bar should be removed",
        )
        status_box = get_bounding_box(page, "#status-message")
        self.assertLessEqual(
            status_box["width"],
            2.0,
            f"#status-message must be visually hidden (.sr-only), got width={status_box['width']}",
        )
        self.assertLessEqual(
            status_box["height"],
            2.0,
            f"#status-message must be visually hidden (.sr-only), got height={status_box['height']}",
        )

        # 2. Larger desktop maze (>= 480px wide on 1280x800)
        board_box = get_bounding_box(page, "#maze-board")
        self.assertGreaterEqual(
            board_box["width"],
            480.0,
            f"Expected enlarged desktop maze >= 480px wide, got {board_box['width']:.1f}px",
        )

        # 3. Pictorial #goal-cue displays character + goal SVGs with zero duplicate SVG IDs across all 4 characters
        for char_id in CHARACTER_ORDER:
            page.locator(f"#char-{char_id}").click()
            wait_for_animation_frames(page, 2)

            cue_box = get_bounding_box(page, "#goal-cue")
            self.assertGreater(cue_box["width"], 60.0)
            self.assertGreater(cue_box["height"], 24.0)
            self.assertGreaterEqual(page.locator("#cue-char svg").count(), 1)
            self.assertGreaterEqual(page.locator("#cue-goal svg").count(), 1)

            dup_ids = page.evaluate(
                """() => {
                    const seen = new Set();
                    const dups = [];
                    for (const el of document.querySelectorAll('svg [id]')) {
                        if (seen.has(el.id)) dups.push(el.id);
                        seen.add(el.id);
                    }
                    return dups;
                }"""
            )
            self.assertEqual(
                dup_ids,
                [],
                f"Duplicate SVG IDs found after selecting {char_id}: {dup_ids}",
            )

        self.assert_no_runtime_errors()


if __name__ == "__main__":
    import unittest

    unittest.main()
