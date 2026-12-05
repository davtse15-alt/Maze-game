"""Tier 2 — Boundary & Corner Cases E2E Tests (16 tests across 4 classes).

Tests slot capacity limits, 0-move/empty-queue safety, toddler rapid-mashing
concurrency during RUNNING and BONK, mid-run & win-overlay switches, exact
2-move / 7-move bounds, mid-run/post-run viewport resize alignment, keyboard
focus-hijack protection, localStorage SecurityError & corruption, and 404 MP3
graceful degradation.
"""

from __future__ import annotations

from tests.e2e.helpers import (
    CHARACTER_ORDER,
    Direction,
    MazeE2ETestCase,
    WORLD_ORDER,
    blur_active_element,
    check_trail_inside_board,
    click_go_and_wait_bonk_and_reset,
    click_go_and_wait_win,
    click_next_level_and_wait,
    find_wall_bonk_sequence,
    get_bounding_box,
    get_filled_slot_count,
    get_player_state,
    get_slot_directions,
    get_star_count,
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


def _click_respecting_disabled(page, selector: str, timeout_ms: int = 2_500) -> None:
    """Perform a real Chromium pointer click that respects native HTML <button disabled>.

    Unlike dispatch_event('click'), locator.click(force=True) routes through Chromium's
    pointer pipeline so native HTML disabled controls suppress click listeners, without
    hanging waiting for a disabled control to become enabled.
    """
    page.locator(selector).first.click(force=True, timeout=timeout_ms)


def _mash_controls_while_in_state(
    page,
    expected_state: str,
    selectors: list[str],
    keys: list[str],
) -> dict:
    """Atomically mash buttons and keys inside a single browser turn while in expected_state.

    Uses native HTMLButtonElement.prototype.click() (which is natively a no-op when
    button.disabled === true) and bubbling KeyboardEvent('keydown') dispatches on
    document.body/document, re-checking #player-sprite[data-state] before every input
    so inputs never spill past a short state window (e.g. BONK) into idle/PLANNING.
    """
    return page.evaluate(
        """({ expectedState, selectors, keys }) => {
            const getState = () =>
                document.querySelector('#player-sprite')?.getAttribute('data-state') || '';
            const stateAtStart = getState();
            let fired = 0;
            let disabledCount = 0;

            for (const sel of selectors) {
                if (getState() !== expectedState) break;
                const el = document.querySelector(sel);
                if (!el) continue;
                if (el.disabled) disabledCount += 1;
                el.click();
                fired += 1;
            }
            if (document.activeElement && typeof document.activeElement.blur === 'function') {
                document.activeElement.blur();
            }
            const keyTarget = document.body || document;
            for (const key of keys) {
                if (getState() !== expectedState) break;
                const ev = new KeyboardEvent('keydown', {
                    key,
                    code: key.length === 1 ? `Key${key.toUpperCase()}` : key,
                    bubbles: true,
                    cancelable: true,
                });
                keyTarget.dispatchEvent(ev);
                fired += 1;
            }
            return {
                fired,
                disabledCount,
                stateAtStart,
                stateAtEnd: getState(),
            };
        }""",
        {"expectedState": expected_state, "selectors": selectors, "keys": keys},
    )


# ===========================================================================
# Class 1: Queue Boundaries (4 tests)
# ===========================================================================


class TestTier2QueueBoundaries(MazeE2ETestCase):
    def test_filling_max_slots_rejects_extra_taps_and_keyboard_presses(self) -> None:
        page = self.open_game()

        for label, setup_fn in (
            ("min_2_slots", lambda: None),
            ("max_hard_slots", lambda: (page.locator("#diff-hard").click(), wait_for_game_ready(page))),
        ):
            with self.subTest(case=label):
                setup_fn()
                board = read_board(page)
                n = board.slot_count
                fill_seq: list[Direction] = [
                    (["up", "right", "down", "left"][i % 4]) for i in range(n)
                ]
                tap_directions(page, fill_seq)
                self.assertEqual(get_filled_slot_count(page), n)
                snapshot = get_slot_directions(page)
                self.assertEqual(snapshot, fill_seq)

                # Attempt overflow via D-pad taps + Arrow keys + WASD
                _click_respecting_disabled(page, "#btn-down")
                _click_respecting_disabled(page, "#btn-left")
                blur_active_element(page)
                for key in ("ArrowDown", "ArrowLeft", "s", "a"):
                    page.keyboard.press(key)

                wait_for_animation_frames(page, 2)
                self.assertEqual(len(get_slot_directions(page)), n)
                self.assertEqual(get_filled_slot_count(page), n)
                self.assertEqual(
                    get_slot_directions(page),
                    snapshot,
                    f"Overflow input mutated full slot sequence in {label}",
                )

        self.assert_no_runtime_errors()

    def test_pressing_go_with_zero_moves_queued_is_safe_noop(self) -> None:
        page = self.open_game()
        board = read_board(page)
        stars_before = get_star_count(page)
        self.assertEqual(get_filled_slot_count(page), 0)

        _click_respecting_disabled(page, "#btn-go")
        blur_active_element(page)
        page.keyboard.press("Enter")
        page.keyboard.press("Space")
        wait_for_animation_frames(page, 4)

        pstate = get_player_state(page)
        self.assertEqual((pstate["r"], pstate["c"]), board.start)
        self.assertEqual(pstate["state"], "idle")
        self.assertEqual(page.locator("#trail-layer > *").count(), 0)
        self.assertFalse(is_win_overlay_visible(page))
        self.assertEqual(get_star_count(page), stars_before)

        # Prove FSM is not wedged after 0-move GO
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None
        tap_directions(page, sol)
        res = click_go_and_wait_win(page)
        self.assertEqual(res["new_stars"], stars_before + 1)
        self.assert_no_runtime_errors()

    def test_undo_on_empty_queue_is_safe_noop(self) -> None:
        page = self.open_game()
        board = read_board(page)

        _click_respecting_disabled(page, "#btn-undo")
        _click_respecting_disabled(page, "#btn-undo")
        blur_active_element(page)
        page.keyboard.press("Backspace")
        page.keyboard.press("Backspace")
        wait_for_animation_frames(page, 2)

        self.assertEqual(get_filled_slot_count(page), 0)
        self.assertEqual((get_player_state(page)["r"], get_player_state(page)["c"]), board.start)

        # 1 move -> 2 undos (1 valid + 1 empty)
        tap_directions(page, ["up"])
        self.assertEqual(get_filled_slot_count(page), 1)
        _click_respecting_disabled(page, "#btn-undo")
        _click_respecting_disabled(page, "#btn-undo")
        self.assertEqual(get_filled_slot_count(page), 0)

        sol = solve_bfs(board)
        assert sol is not None
        tap_directions(page, sol)
        click_go_and_wait_win(page)
        self.assert_no_runtime_errors()

    def test_clear_on_empty_and_full_queue(self) -> None:
        page = self.open_game()
        _click_respecting_disabled(page, "#btn-clear")
        blur_active_element(page)
        page.keyboard.press("Escape")
        self.assertEqual(get_filled_slot_count(page), 0)

        page.locator("#diff-hard").click()
        wait_for_game_ready(page)
        board = read_board(page)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None
        self.assertIn(len(sol), (6, 7))

        tap_directions(page, sol)
        self.assertEqual(get_filled_slot_count(page), len(sol))

        page.locator("#btn-clear").click()
        self.assertEqual(get_filled_slot_count(page), 0)
        self.assertTrue(all(d is None for d in get_slot_directions(page)))

        tap_directions(page, sol)
        click_go_and_wait_win(page)
        self.assert_no_runtime_errors()


# ===========================================================================
# Class 2: Concurrency & Toddler Mashing (5 tests)
# ===========================================================================


class TestTier2ConcurrencyAndMashing(MazeE2ETestCase):
    def test_rapid_mashing_controls_during_running_state(self) -> None:
        page = self.open_game()
        page.locator("#diff-hard").click()
        wait_for_game_ready(page)

        board = read_board(page)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None
        stars_before = get_star_count(page)

        tap_directions(page, sol)
        page.locator("#btn-go").click()
        page.wait_for_function(
            "() => document.querySelector('#player-sprite')?.getAttribute('data-state') === 'walking'",
            timeout=6_000,
        )

        # Toddler burst-mashing atomically while character is mid-walk
        mash = _mash_controls_while_in_state(
            page,
            "walking",
            ["#btn-up", "#btn-down", "#btn-go", "#btn-undo", "#btn-clear", "#btn-go"],
            ["ArrowUp", "Backspace", "Escape", "Enter"],
        )
        self.assertGreater(
            mash["fired"],
            0,
            f"Expected rapid mash inputs to fire while walking, got {mash}",
        )

        page.wait_for_function(
            """() => {
                const el = document.querySelector('#win-overlay');
                if (!el || el.hasAttribute('hidden')) return false;
                const cs = getComputedStyle(el);
                return cs.display !== 'none' && cs.visibility !== 'hidden';
            }""",
            timeout=15_000,
        )

        self.assertEqual(
            get_star_count(page),
            stars_before + 1,
            "Rapid GO mashing must never double-award stars",
        )
        pstate = get_player_state(page)
        self.assertEqual((pstate["r"], pstate["c"]), board.goal)
        self.assert_no_runtime_errors()

    def test_rapid_mashing_new_maze_during_running_state(self) -> None:
        page = self.open_game()
        page.locator("#diff-hard").click()
        wait_for_game_ready(page)

        board = read_board(page)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None

        tap_directions(page, sol)
        page.locator("#btn-go").click()
        page.wait_for_function(
            "() => document.querySelector('#player-sprite')?.getAttribute('data-state') === 'walking'",
            timeout=6_000,
        )

        for _ in range(3):
            _click_respecting_disabled(page, "#btn-new-maze")

        # Wait until either the run was cleanly cancelled to idle OR locked and completed to win
        page.wait_for_function(
            """() => {
                const sprite = document.querySelector('#player-sprite');
                const win = document.querySelector('#win-overlay');
                const winVis = Boolean(win && !win.hasAttribute('hidden') && getComputedStyle(win).display !== 'none');
                return winVis || (sprite && sprite.getAttribute('data-state') === 'idle');
            }""",
            timeout=15_000,
        )

        if not is_win_overlay_visible(page):
            # Settling check: wait ~45 animation frames (~750ms) to detect any zombie timer step
            wait_for_animation_frames(page, 45)
            new_board = read_board(page)
            pstate = get_player_state(page)
            self.assertEqual(pstate["state"], "idle")
            self.assertEqual((pstate["r"], pstate["c"]), new_board.start)
            self.assertEqual(get_filled_slot_count(page), 0)
            self.assertEqual(page.locator("#trail-layer > *").count(), 0)

            new_sol = solve_bfs(new_board)
            self.assertIsNotNone(new_sol)
            assert new_sol is not None
            tap_directions(page, new_sol)
            click_go_and_wait_win(page)

        self.assertTrue(is_win_overlay_visible(page))
        self.assert_no_runtime_errors()

    def test_rapid_mashing_controls_during_bonk_state(self) -> None:
        page = self.open_game()
        board = read_board(page)
        bonk_seq = find_wall_bonk_sequence(board)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None

        tap_directions(page, bonk_seq)
        page.locator("#btn-go").click()
        page.wait_for_function(
            "() => document.querySelector('#player-sprite')?.getAttribute('data-state') === 'bonk'",
            timeout=8_000,
        )

        mash = _mash_controls_while_in_state(
            page,
            "bonk",
            ["#btn-up", "#btn-right", "#btn-go", "#btn-undo", "#btn-clear"],
            ["ArrowRight", "Enter"],
        )
        self.assertGreater(
            mash["fired"],
            0,
            f"Expected rapid mash inputs to fire while in bonk state, got {mash}",
        )

        wait_for_idle(page, timeout_ms=10_000)
        pstate = get_player_state(page)
        self.assertEqual((pstate["r"], pstate["c"]), board.start)
        self.assertEqual(get_filled_slot_count(page), 0)
        self.assertEqual(page.locator("#trail-layer > *").count(), 0)

        tap_directions(page, sol)
        click_go_and_wait_win(page)
        self.assert_no_runtime_errors()

    def test_switching_character_and_world_mid_run_does_not_corrupt_state(self) -> None:
        page = self.open_game()
        page.locator("#diff-hard").click()
        wait_for_game_ready(page)
        page.locator("#char-bunny").click()
        page.locator("#world-london").click()
        wait_for_game_ready(page)

        board = read_board(page)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None
        stars_before = get_star_count(page)

        tap_directions(page, sol)
        page.locator("#btn-go").click()
        page.wait_for_function(
            "() => document.querySelector('#player-sprite')?.getAttribute('data-state') === 'walking'",
            timeout=6_000,
        )

        _click_respecting_disabled(page, "#char-astronaut")
        _click_respecting_disabled(page, "#world-singapore")

        page.wait_for_function(
            """() => {
                const el = document.querySelector('#win-overlay');
                if (!el || el.hasAttribute('hidden')) return false;
                const cs = getComputedStyle(el);
                return cs.display !== 'none' && cs.visibility !== 'hidden';
            }""",
            timeout=15_000,
        )

        pstate = get_player_state(page)
        self.assertEqual((pstate["r"], pstate["c"]), board.goal)
        self.assertEqual(get_star_count(page), stars_before + 1)

        # Ensure UI aria-pressed strictly matches active DOM attributes (zero desync)
        pressed_chars = [
            cid for cid in CHARACTER_ORDER
            if page.locator(f"#char-{cid}").get_attribute("aria-pressed") == "true"
        ]
        self.assertEqual(pressed_chars, [pstate["char"]])

        body_world = page.locator("body").get_attribute("data-world")
        self.assertIn(body_world, WORLD_ORDER)
        if page.locator("#world-auto").get_attribute("aria-pressed") != "true":
            pressed_worlds = [
                wid for wid in WORLD_ORDER
                if page.locator(f"#world-{wid}").get_attribute("aria-pressed") == "true"
            ]
            self.assertEqual(pressed_worlds, [body_world])

        self.assert_no_runtime_errors()

    def test_switching_character_and_world_during_win_overlay(self) -> None:
        page = self.open_game()
        board = read_board(page)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None

        tap_directions(page, sol)
        click_go_and_wait_win(page)

        # Probe whether #char-dino is uncovered or intentionally masked by modal #win-overlay
        dino_uncovered = page.evaluate(
            """() => {
                const btn = document.querySelector('#char-dino');
                if (!btn) return false;
                const r = btn.getBoundingClientRect();
                const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                return Boolean(hit && (hit === btn || btn.contains(hit)));
            }"""
        )

        if dino_uncovered:
            page.locator("#char-dino").click()
            page.locator("#world-north-pole").click()
            wait_for_animation_frames(page, 2)
            self.assertEqual(get_player_state(page)["char"], "dino")
            self.assertEqual(page.locator("body").get_attribute("data-world"), "north-pole")
            click_next_level_and_wait(page)
            self.assertEqual(get_player_state(page)["char"], "dino")
            self.assertEqual(page.locator("body").get_attribute("data-world"), "north-pole")
        else:
            # Modal overlay covers pickers; #btn-next-level must be uncovered and functional
            next_uncovered = page.evaluate(
                """() => {
                    const btn = document.querySelector('#btn-next-level');
                    if (!btn) return false;
                    const r = btn.getBoundingClientRect();
                    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                    return Boolean(hit && (hit === btn || btn.contains(hit)));
                }"""
            )
            self.assertTrue(next_uncovered, "#btn-next-level must be uncovered on #win-overlay")
            click_next_level_and_wait(page)
            page.locator("#char-dino").click()
            page.locator("#world-north-pole").click()
            wait_for_animation_frames(page, 2)
            self.assertEqual(get_player_state(page)["char"], "dino")
            self.assertEqual(page.locator("body").get_attribute("data-world"), "north-pole")

        self.assert_no_runtime_errors()


# ===========================================================================
# Class 3: Maze Length & Viewport Boundaries (3 tests)
# ===========================================================================


class TestTier2MazeLengthAndViewportBoundaries(MazeE2ETestCase):
    def test_exact_minimum_2_move_maze_bfs_and_playable_to_win(self) -> None:
        page = self.open_game()
        board = read_board(page)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None
        self.assertEqual(len(sol), 2)
        self.assertEqual(board.slot_count, 2)

        tap_directions(page, sol)
        res = click_go_and_wait_win(page)
        self.assertTrue(is_win_overlay_visible(page))
        self.assertEqual(res["new_stars"], 1)
        self.assert_no_runtime_errors()

    def test_exact_maximum_7_move_maze_bfs_and_playable_to_win(self) -> None:
        page = self.open_game()
        page.locator("#diff-hard").click()
        wait_for_game_ready(page)

        board = read_board(page)
        sol = solve_bfs(board)
        for _ in range(25):
            if sol is not None and len(sol) == 7:
                break
            page.locator("#btn-new-maze").click()
            wait_for_game_ready(page)
            board = read_board(page)
            sol = solve_bfs(board)

        self.assertIsNotNone(sol)
        assert sol is not None
        self.assertEqual(
            len(sol),
            7,
            f"Hard difficulty never generated an exact 7-move maze within 25 shuffles (last={len(sol)})",
        )
        self.assertEqual(board.slot_count, 7)

        # Verify all 7 slots render visibly inside viewport
        slot_boxes = page.evaluate(
            """() => Array.from(document.querySelectorAll('#move-slots .move-slot')).map(s => {
                const r = s.getBoundingClientRect();
                return { left: r.left, right: r.right, width: r.width, height: r.height };
            })"""
        )
        vp_w = page.evaluate("() => window.innerWidth")
        self.assertEqual(len(slot_boxes), 7)
        for idx, sb in enumerate(slot_boxes):
            self.assertGreater(sb["width"], 16.0, f"Slot {idx} collapsed width")
            self.assertGreater(sb["height"], 16.0, f"Slot {idx} collapsed height")
            self.assertGreaterEqual(sb["left"], -2.0, f"Slot {idx} clipped left")
            self.assertLessEqual(sb["right"], vp_w + 2.0, f"Slot {idx} clipped right")

        stars_before = get_star_count(page)
        tap_directions(page, sol)
        res = click_go_and_wait_win(page, timeout_ms=15_000)
        self.assertEqual(res["new_stars"], stars_before + 1)
        self.assert_no_runtime_errors()

    def test_viewport_resize_mid_run_and_post_run_preserves_alignment(self) -> None:
        page = self.open_game()
        page.set_viewport_size({"width": 1280, "height": 800})
        page.locator("#diff-hard").click()
        wait_for_game_ready(page)

        board = read_board(page)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None

        tap_directions(page, sol)
        page.locator("#btn-go").click()
        page.wait_for_function(
            "() => document.querySelector('#player-sprite')?.getAttribute('data-state') === 'walking'",
            timeout=6_000,
        )

        # Mid-run resize
        page.set_viewport_size({"width": 768, "height": 1024})
        page.wait_for_function(
            """() => {
                const el = document.querySelector('#win-overlay');
                if (!el || el.hasAttribute('hidden')) return false;
                const cs = getComputedStyle(el);
                return cs.display !== 'none' && cs.visibility !== 'hidden';
            }""",
            timeout=15_000,
        )

        # Post-run resize to compact portrait width
        page.set_viewport_size({"width": 480, "height": 844})
        wait_for_sprite_settled(page)

        geom = check_trail_inside_board(page, tolerance_px=6.0)
        self.assertTrue(geom["player_inside"], f"Player sprite drifted outside board: {geom}")
        self.assertTrue(
            geom["all_trails_inside"],
            f"Trail footprints drifted outside board after resize: {geom['out_of_bounds_trails']}",
        )

        # Verify player aligns with goal tile center and every trail aligns with a walkable tile center
        alignment = page.evaluate(
            """() => {
                const goal = document.querySelector('.maze-tile[data-type="goal"]');
                const sprite = document.querySelector('#player-sprite');
                const gr = goal.getBoundingClientRect();
                const pr = sprite.getBoundingClientRect();
                const goalDx = Math.abs((gr.left + gr.width / 2) - (pr.left + pr.width / 2));
                const goalDy = Math.abs((gr.top + gr.height / 2) - (pr.top + pr.height / 2));
                const goalDist = Math.hypot(goalDx, goalDy);
                const walkableCenters = Array.from(
                    document.querySelectorAll('.maze-tile[data-type="path"], .maze-tile[data-type="start"], .maze-tile[data-type="goal"]')
                ).map(t => {
                    const r = t.getBoundingClientRect();
                    return [r.left + r.width / 2, r.top + r.height / 2];
                });
                const trails = Array.from(document.querySelectorAll('#trail-layer > *'));
                const maxTrailDist = trails.reduce((worst, el) => {
                    const r = el.getBoundingClientRect();
                    if (r.width === 0 && r.height === 0) return worst;
                    const cx = r.left + r.width / 2;
                    const cy = r.top + r.height / 2;
                    const best = Math.min(...walkableCenters.map(([wx, wy]) => Math.hypot(wx - cx, wy - cy)));
                    return Math.max(worst, best);
                }, 0);
                return { goalDx, goalDy, goalDist, goalTileHeight: gr.height, maxTrailDist, trailCount: trails.length };
            }"""
        )
        self.assertGreater(alignment["trailCount"], 0)
        self.assertLessEqual(
            alignment["goalDx"],
            12.0,
            f"Player sprite horizontally drifted {alignment['goalDx']:.1f}px from goal tile center after resize",
        )
        max_goal_dist = max(18.0, float(alignment["goalTileHeight"]) * 0.35)
        self.assertLessEqual(
            alignment["goalDist"],
            max_goal_dist,
            f"Player sprite drifted {alignment['goalDist']:.1f}px from goal tile center after resize (limit {max_goal_dist:.1f}px)",
        )
        self.assertLessEqual(
            alignment["maxTrailDist"],
            14.0,
            f"Trail footprint drifted {alignment['maxTrailDist']:.1f}px from tile center after resize",
        )
        self.assert_no_runtime_errors()


# ===========================================================================
# Class 4: Keyboard Focus, Storage Faults & 404 Audio Fallback (4 tests)
# ===========================================================================


class TestTier2KeyboardFocusStorageAndFaults(MazeE2ETestCase):
    def test_enter_and_space_on_focused_non_go_button_do_not_hijack_go(self) -> None:
        page = self.open_game()
        page.locator("#diff-medium").click()
        wait_for_game_ready(page)

        press_key_directions(page, ["up", "right"])
        self.assertEqual(get_filled_slot_count(page), 2)

        # (1) Focus #btn-undo and press Enter -> exactly 1 undo, GO NOT hijacked
        page.locator("#btn-undo").focus()
        page.keyboard.press("Enter")
        wait_for_animation_frames(page, 2)
        self.assertEqual(
            get_filled_slot_count(page),
            1,
            "Enter on focused #btn-undo must trigger undo exactly once",
        )
        self.assertEqual(get_player_state(page)["state"], "idle")

        # (2) Focus #char-dino and press Space -> selects Dino, GO NOT hijacked
        page.locator("#char-dino").focus()
        page.keyboard.press("Space")
        wait_for_animation_frames(page, 2)
        self.assertEqual(page.locator("#char-dino").get_attribute("aria-pressed"), "true")
        self.assertEqual(get_player_state(page)["char"], "dino")
        self.assertEqual(get_player_state(page)["state"], "idle")

        # (3) Focus #diff-hard and press Enter -> selects Hard, GO NOT hijacked
        page.locator("#diff-hard").focus()
        page.keyboard.press("Enter")
        wait_for_game_ready(page)
        self.assertEqual(page.locator("#diff-hard").get_attribute("aria-pressed"), "true")
        hard_board = read_board(page)
        hard_sol = solve_bfs(hard_board)
        self.assertIsNotNone(hard_sol)
        assert hard_sol is not None
        self.assertIn(len(hard_sol), (6, 7))
        self.assertEqual(get_player_state(page)["state"], "idle")

        # (4) Queue BFS path, focus #btn-go, press Enter -> GO runs ONCE and wins
        stars_before = get_star_count(page)
        tap_directions(page, hard_sol)
        page.locator("#btn-go").focus()
        page.keyboard.press("Enter")
        page.wait_for_function(
            """() => {
                const el = document.querySelector('#win-overlay');
                if (!el || el.hasAttribute('hidden')) return false;
                const cs = getComputedStyle(el);
                return cs.display !== 'none' && cs.visibility !== 'hidden';
            }""",
            timeout=15_000,
        )
        self.assertEqual(get_star_count(page), stars_before + 1)
        self.assert_no_runtime_errors()

    def test_localstorage_blocked_security_error_does_not_break_play(self) -> None:
        block_storage_script = """
            (() => {
                const makeErr = () => new DOMException('Blocked by sandbox', 'SecurityError');
                try {
                    Object.defineProperty(window, 'localStorage', {
                        configurable: true,
                        get() { throw makeErr(); },
                    });
                } catch (_) {
                    Storage.prototype.getItem = () => { throw makeErr(); };
                    Storage.prototype.setItem = () => { throw makeErr(); };
                    Storage.prototype.removeItem = () => { throw makeErr(); };
                }
            })();
        """
        _, blocked_page = self.new_isolated_page(init_script=block_storage_script)
        self.open_game(page=blocked_page)

        blocked_page.locator("#char-dino").click()
        blocked_page.locator("#world-london").click()
        blocked_page.locator("#diff-easy").click()
        wait_for_game_ready(blocked_page)

        board = read_board(blocked_page)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None
        tap_directions(blocked_page, sol)
        res = click_go_and_wait_win(blocked_page)
        self.assertTrue(is_win_overlay_visible(blocked_page))
        self.assertEqual(res["new_stars"], 1)
        self.assert_no_runtime_errors()

    def test_corrupted_localstorage_json_recovers_cleanly(self) -> None:
        page = self.open_game()
        page.locator("#char-dino").click()
        page.locator("#world-london").click()
        board = read_board(page)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None
        tap_directions(page, sol)
        click_go_and_wait_win(page)

        # Discover keys black-box (zero coupling to internal key names)
        keys = page.evaluate("() => Object.keys(window.localStorage)")
        self.assertGreater(
            len(keys),
            0,
            "Expected app to persist state in localStorage after char/world switch and win",
        )

        # (1) Malformed syntax JSON
        page.evaluate(
            """(ks) => {
                for (const k of ks) window.localStorage.setItem(k, '{not-valid-json!!!');
            }""",
            keys,
        )
        page.reload(wait_until="domcontentloaded")
        wait_for_game_ready(page)
        pstate = get_player_state(page)
        self.assertIn(pstate["char"], CHARACTER_ORDER)
        self.assertIn(page.locator("body").get_attribute("data-world"), WORLD_ORDER)
        self.assertGreaterEqual(get_star_count(page), 0)
        self.assertIsNotNone(solve_bfs(read_board(page)))

        # (2) Hostile schema JSON
        page.evaluate(
            """(ks) => {
                const hostile = JSON.stringify({
                    level: 'NaN',
                    stars: -999,
                    char: 'ghost',
                    world: 'mars',
                    difficulty: 'extreme',
                });
                for (const k of ks) window.localStorage.setItem(k, hostile);
            }""",
            keys,
        )
        page.reload(wait_until="domcontentloaded")
        wait_for_game_ready(page)
        pstate2 = get_player_state(page)
        self.assertIn(pstate2["char"], CHARACTER_ORDER)
        self.assertIn(page.locator("body").get_attribute("data-world"), WORLD_ORDER)
        self.assertGreaterEqual(get_star_count(page), 0)

        board2 = read_board(page)
        sol2 = solve_bfs(board2)
        self.assertIsNotNone(sol2)
        assert sol2 is not None
        tap_directions(page, sol2)
        click_go_and_wait_win(page)
        self.assert_no_runtime_errors()

    def test_missing_404_audio_mp3_degrades_gracefully_with_full_playability(self) -> None:
        self.page.route(
            "**/*.mp3",
            lambda route: route.fulfill(
                status=404,
                content_type="text/plain",
                body=b"Not Found",
            ),
        )
        page = self.open_game()

        page.locator("#btn-speak").click()
        page.locator("#char-astronaut").click()
        page.locator("#world-north-pole").click()
        wait_for_game_ready(page)

        board = read_board(page)
        bonk_seq = find_wall_bonk_sequence(board)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None

        tap_directions(page, bonk_seq)
        click_go_and_wait_bonk_and_reset(page, board)

        stars_before = get_star_count(page)
        tap_directions(page, sol)
        res = click_go_and_wait_win(page)
        self.assertTrue(is_win_overlay_visible(page))
        self.assertEqual(res["new_stars"], stars_before + 1)

        click_next_level_and_wait(page)
        self.assert_no_runtime_errors(
            allow_404_substrings=("/favicon.ico", ".mp3"),
            check_server_log=True,
        )


if __name__ == "__main__":
    import unittest

    unittest.main()
