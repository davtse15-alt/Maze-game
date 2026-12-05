"""Tier 3 — Cross-Feature Pairwise Combinations E2E Tests (7 tests across 5 classes).

Exercises orthogonal pairwise matrices across:
- Character x World Theme (exhaustive 20-pair visual + 10-pair playable win matrix)
- Difficulty x World x Input Method (Touch vs Arrow+Enter vs WASD+Space)
- Cross-State Recovery (Bonk-Wall -> Retry -> Win & Bonk-Short -> Undo/Replan -> Win)
- Audio Controls x UI Navigation (Mute + Repeat Prompt + Char/World Switches + Unmute + Win)
- Multi-Round Persistence Across Page Reloads
"""

from __future__ import annotations

from tests.e2e.helpers import (
    CHARACTER_ORDER,
    DIFFICULTY_BOUNDS,
    DIRECTIONS,
    Direction,
    MazeE2ETestCase,
    WORLD_LABEL_SUBSTRINGS,
    WORLD_ORDER,
    click_go_and_wait_bonk_and_reset,
    click_go_and_wait_win,
    click_next_level_and_wait,
    find_short_stop_sequence,
    find_wall_bonk_sequence,
    get_bounding_box,
    get_filled_slot_count,
    get_player_state,
    get_slot_directions,
    get_star_count,
    get_status_message,
    is_win_overlay_visible,
    press_key_directions,
    read_board,
    solve_bfs,
    tap_directions,
    wait_for_animation_frames,
    wait_for_game_ready,
)


def _plan_and_launch_win(page, path: list[Direction], input_mode: str) -> dict:
    if input_mode == "touch":
        tap_directions(page, path)
        return click_go_and_wait_win(page, timeout_ms=15_000)
    if input_mode == "keyboard_arrows_enter":
        press_key_directions(page, path, use_wasd=False)
        return click_go_and_wait_win(page, trigger_key="Enter", timeout_ms=15_000)
    if input_mode == "keyboard_wasd_space":
        press_key_directions(page, path, use_wasd=True)
        return click_go_and_wait_win(page, trigger_key="Space", timeout_ms=15_000)
    raise ValueError(f"Unsupported input_mode: {input_mode!r}")


def _plan_and_launch_bonk(page, board, seq: list[Direction], input_mode: str) -> dict:
    if input_mode == "touch":
        tap_directions(page, seq)
        return click_go_and_wait_bonk_and_reset(page, board, timeout_ms=15_000)
    if input_mode == "keyboard_arrows_enter":
        press_key_directions(page, seq, use_wasd=False)
        return click_go_and_wait_bonk_and_reset(
            page, board, trigger_key="Enter", timeout_ms=15_000
        )
    if input_mode == "keyboard_wasd_space":
        press_key_directions(page, seq, use_wasd=True)
        return click_go_and_wait_bonk_and_reset(
            page, board, trigger_key="Space", timeout_ms=15_000
        )
    raise ValueError(f"Unsupported input_mode: {input_mode!r}")


# ===========================================================================
# Class 1: Character x World Combinations (2 tests)
# ===========================================================================


class TestCharacterWorldCombinations(MazeE2ETestCase):
    def test_all_20_character_world_visual_matrix(self) -> None:
        page = self.open_game()

        for char_id in CHARACTER_ORDER:
            for world_id in WORLD_ORDER:
                with self.subTest(char=char_id, world=world_id):
                    page.locator(f"#char-{char_id}").click()
                    page.locator(f"#world-{world_id}").click()
                    wait_for_animation_frames(page, 2)

                    self.assertEqual(
                        page.locator(f"#char-{char_id}").get_attribute("aria-pressed"),
                        "true",
                    )
                    self.assertEqual(get_player_state(page)["char"], char_id)
                    self.assertEqual(
                        page.locator(f"#world-{world_id}").get_attribute("aria-pressed"),
                        "true",
                    )
                    self.assertEqual(page.locator("body").get_attribute("data-world"), world_id)

                    world_label = page.locator("#world-label").inner_text().strip().lower()
                    self.assertIn(WORLD_LABEL_SUBSTRINGS[world_id], world_label)

                    backdrop_box = get_bounding_box(page, ".world-backdrop svg")
                    self.assertGreater(backdrop_box["width"], 50.0)
                    self.assertGreater(backdrop_box["height"], 20.0)

                    sprite_box = get_bounding_box(page, "#player-sprite svg")
                    self.assertGreater(sprite_box["width"], 15.0)
                    self.assertGreater(sprite_box["height"], 15.0)

                    svg_ids = page.evaluate(
                        """() => Array.from(document.querySelectorAll('svg [id]'))
                            .map(el => el.getAttribute('id'))
                            .filter(Boolean)"""
                    )
                    dupes = sorted({x for x in svg_ids if svg_ids.count(x) > 1})
                    self.assertEqual(
                        dupes,
                        [],
                        f"Duplicate SVG IDs for ({char_id}, {world_id}): {dupes}",
                    )

        self.assert_no_runtime_errors()

    def test_character_world_pairwise_playable_wins(self) -> None:
        page = self.open_game()
        page.locator("#diff-easy").click()
        wait_for_game_ready(page)

        pairs: tuple[tuple[str, str], ...] = (
            ("bunny", "london"),
            ("dino", "san-francisco"),
            ("astronaut", "new-york"),
            ("numberblock", "singapore"),
            ("bunny", "north-pole"),
            ("dino", "london"),
            ("astronaut", "san-francisco"),
            ("numberblock", "new-york"),
            ("astronaut", "singapore"),
            ("numberblock", "north-pole"),
        )

        for idx, (char_id, world_id) in enumerate(pairs):
            with self.subTest(char=char_id, world=world_id):
                self.assertEqual(
                    page.locator("#diff-easy").get_attribute("aria-pressed"),
                    "true",
                )
                page.locator(f"#char-{char_id}").click()
                page.locator(f"#world-{world_id}").click()
                wait_for_game_ready(page)

                self.assertEqual(get_player_state(page)["char"], char_id)
                self.assertEqual(page.locator("body").get_attribute("data-world"), world_id)
                self.assertIn(
                    WORLD_LABEL_SUBSTRINGS[world_id],
                    page.locator("#world-label").inner_text().strip().lower(),
                )
                backdrop_box = get_bounding_box(page, ".world-backdrop svg")
                self.assertGreater(backdrop_box["width"], 50.0)

                stars_before = get_star_count(page)
                board = read_board(page)
                sol = solve_bfs(board)
                self.assertIsNotNone(sol)
                assert sol is not None
                self.assertGreaterEqual(len(sol), 2)
                self.assertLessEqual(len(sol), 3)

                tap_directions(page, sol)
                res = click_go_and_wait_win(page, timeout_ms=15_000)
                self.assertTrue(bool(res["win_title"]))
                self.assertEqual(res["new_stars"], stars_before + 1)
                self.assertGreaterEqual(page.locator("#trail-layer > *").count(), 1)

                if idx < len(pairs) - 1:
                    click_next_level_and_wait(page)

        self.assertEqual(get_star_count(page), len(pairs))
        self.assert_no_runtime_errors()


# ===========================================================================
# Class 2: Difficulty x World x Input Method Matrix (1 test)
# ===========================================================================


class TestDifficultyWorldInputCombinations(MazeE2ETestCase):
    def test_difficulty_world_input_pairwise_matrix(self) -> None:
        page = self.open_game()

        matrix: tuple[tuple[str, str, str], ...] = (
            ("auto", "london", "touch"),
            ("auto", "san-francisco", "keyboard_arrows_enter"),
            ("easy", "new-york", "touch"),
            ("easy", "singapore", "keyboard_wasd_space"),
            ("medium", "north-pole", "touch"),
            ("medium", "london", "keyboard_arrows_enter"),
            ("hard", "san-francisco", "touch"),
            ("hard", "north-pole", "keyboard_wasd_space"),
            ("easy", "singapore", "touch"),
            ("easy", "new-york", "keyboard_arrows_enter"),
        )

        for idx, (diff_id, world_id, input_mode) in enumerate(matrix):
            with self.subTest(diff=diff_id, world=world_id, input_mode=input_mode):
                page.locator(f"#diff-{diff_id}").click()
                page.locator(f"#world-{world_id}").click()
                wait_for_game_ready(page)

                self.assertEqual(
                    page.locator(f"#diff-{diff_id}").get_attribute("aria-pressed"),
                    "true",
                )
                self.assertEqual(
                    page.locator(f"#world-{world_id}").get_attribute("aria-pressed"),
                    "true",
                )
                self.assertEqual(page.locator("body").get_attribute("data-world"), world_id)

                board = read_board(page)
                sol = solve_bfs(board)
                self.assertIsNotNone(sol)
                assert sol is not None
                min_m, max_m = DIFFICULTY_BOUNDS[diff_id]
                self.assertGreaterEqual(len(sol), min_m)
                self.assertLessEqual(len(sol), max_m)
                self.assertEqual(board.slot_count, len(sol))

                stars_before = get_star_count(page)
                res = _plan_and_launch_win(page, sol, input_mode)
                self.assertEqual(res["new_stars"], stars_before + 1)

                if idx < len(matrix) - 1:
                    click_next_level_and_wait(page)

        self.assert_no_runtime_errors()


# ===========================================================================
# Class 3: Cross-State Recovery Combinations (2 tests)
# ===========================================================================


class TestCrossStateRecoveryCombinations(MazeE2ETestCase):
    def test_bonk_wall_retry_win_combinations(self) -> None:
        page = self.open_game()

        combos = (
            ("bunny", "london", "easy", "touch"),
            ("astronaut", "north-pole", "medium", "keyboard_arrows_enter"),
        )

        for idx, (char_id, world_id, diff_id, input_mode) in enumerate(combos):
            with self.subTest(char=char_id, world=world_id, diff=diff_id, mode=input_mode):
                page.locator(f"#char-{char_id}").click()
                page.locator(f"#world-{world_id}").click()
                page.locator(f"#diff-{diff_id}").click()
                wait_for_game_ready(page)

                self.assertEqual(get_player_state(page)["char"], char_id)
                self.assertEqual(page.locator("body").get_attribute("data-world"), world_id)

                board = read_board(page)
                bonk_seq = find_wall_bonk_sequence(board)
                sol = solve_bfs(board)
                self.assertIsNotNone(sol)
                assert sol is not None
                stars_before = get_star_count(page)

                bonk_res = _plan_and_launch_bonk(page, board, bonk_seq, input_mode)
                self.assertIn("bonk", bonk_res["states_seen"])
                self.assertEqual(
                    (bonk_res["final_state"]["r"], bonk_res["final_state"]["c"]),
                    board.start,
                )
                self.assertEqual(bonk_res["final_state"]["state"], "idle")
                self.assertEqual(bonk_res["filled_slots_after"], 0)
                self.assertFalse(is_win_overlay_visible(page))
                self.assertEqual(get_star_count(page), stars_before)
                self.assertTrue(bool(get_status_message(page)))

                win_res = _plan_and_launch_win(page, sol, input_mode)
                self.assertEqual(win_res["new_stars"], stars_before + 1)

                if idx < len(combos) - 1:
                    click_next_level_and_wait(page)

        self.assert_no_runtime_errors()

    def test_bonk_short_partial_undo_replan_win_combinations(self) -> None:
        page = self.open_game()

        combos = (
            ("dino", "singapore", "medium", "touch"),
            ("numberblock", "san-francisco", "medium", "keyboard_wasd_space"),
        )

        for idx, (char_id, world_id, diff_id, input_mode) in enumerate(combos):
            with self.subTest(char=char_id, world=world_id, diff=diff_id, mode=input_mode):
                page.locator(f"#char-{char_id}").click()
                page.locator(f"#world-{world_id}").click()
                page.locator(f"#diff-{diff_id}").click()
                wait_for_game_ready(page)

                board = read_board(page)
                sol = solve_bfs(board)
                self.assertIsNotNone(sol)
                assert sol is not None
                self.assertGreaterEqual(len(sol), 4)
                short_seq = find_short_stop_sequence(board, sol)
                stars_before = get_star_count(page)

                # Plan short sequence and verify GO is enabled before triggering
                if input_mode == "touch":
                    tap_directions(page, short_seq)
                else:
                    press_key_directions(page, short_seq, use_wasd=True)
                self.assertFalse(page.locator("#btn-go").is_disabled())

                trigger = None if input_mode == "touch" else "Space"
                bonk_res = click_go_and_wait_bonk_and_reset(
                    page, board, trigger_key=trigger, timeout_ms=15_000
                )
                self.assertIn("bonk", bonk_res["states_seen"])
                self.assertEqual(
                    (bonk_res["final_state"]["r"], bonk_res["final_state"]["c"]),
                    board.start,
                )
                self.assertEqual(bonk_res["filled_slots_after"], 0)
                self.assertFalse(is_win_overlay_visible(page))
                self.assertEqual(get_star_count(page), stars_before)

                # Partial Undo / Replan
                wrong_dir = next(d for d in DIRECTIONS if d != sol[1])
                if input_mode == "touch":
                    tap_directions(page, [sol[0], wrong_dir])
                    self.assertEqual(get_filled_slot_count(page), 2)
                    page.locator("#btn-undo").click()
                    self.assertEqual(get_filled_slot_count(page), 1)
                    self.assertEqual(get_slot_directions(page)[0], sol[0])
                    tap_directions(page, sol[1:])
                    self.assertEqual(get_slot_directions(page), sol)
                    win_res = click_go_and_wait_win(page, timeout_ms=15_000)
                else:
                    press_key_directions(page, [sol[0], wrong_dir], use_wasd=True)
                    self.assertEqual(get_filled_slot_count(page), 2)
                    page.keyboard.press("Backspace")
                    self.assertEqual(get_filled_slot_count(page), 1)
                    self.assertEqual(get_slot_directions(page)[0], sol[0])
                    page.keyboard.press("Escape")
                    self.assertEqual(get_filled_slot_count(page), 0)
                    press_key_directions(page, sol, use_wasd=True)
                    self.assertEqual(get_slot_directions(page), sol)
                    win_res = click_go_and_wait_win(
                        page, trigger_key="Space", timeout_ms=15_000
                    )

                self.assertEqual(win_res["new_stars"], stars_before + 1)

                if idx < len(combos) - 1:
                    click_next_level_and_wait(page)

        self.assert_no_runtime_errors()


# ===========================================================================
# Class 4: Audio Controls x UI Navigation Combinations (1 test)
# ===========================================================================


class TestAudioAndUINavigationCombinations(MazeE2ETestCase):
    @staticmethod
    def _sound_sig(page) -> dict:
        return page.evaluate(
            """() => {
                const el = document.querySelector('#btn-sound');
                return el ? {
                    ariaPressed: el.getAttribute('aria-pressed'),
                    ariaLabel: el.getAttribute('aria-label'),
                    title: el.getAttribute('title'),
                    text: el.textContent.trim(),
                    className: el.className,
                } : null;
            }"""
        )

    def test_mute_speak_switches_unmute_play_to_win(self) -> None:
        page = self.open_game()
        page.locator("#diff-easy").click()
        wait_for_game_ready(page)

        # Speak while unmuted
        page.locator("#btn-speak").click()
        wait_for_animation_frames(page, 4)
        self.assertFalse(is_win_overlay_visible(page))

        sig_unmuted = self._sound_sig(page)
        self.assertIsNotNone(sig_unmuted)

        # Mute
        page.locator("#btn-sound").click()
        wait_for_animation_frames(page, 2)
        sig_muted = self._sound_sig(page)
        self.assertNotEqual(sig_muted, sig_unmuted)

        # Exercise speak, char switches, world switches, tap + undo while muted
        page.locator("#btn-speak").click()
        page.locator("#btn-speak").click()

        for cid in ("bunny", "astronaut", "numberblock"):
            page.locator(f"#char-{cid}").click()
        self.assertEqual(get_player_state(page)["char"], "numberblock")

        for wid in ("london", "new-york", "north-pole"):
            page.locator(f"#world-{wid}").click()
        self.assertEqual(page.locator("body").get_attribute("data-world"), "north-pole")

        tap_directions(page, ["right"])
        page.locator("#btn-undo").click()
        self.assertEqual(get_filled_slot_count(page), 0)

        # Unmute
        page.locator("#btn-sound").click()
        wait_for_animation_frames(page, 2)
        self.assertEqual(self._sound_sig(page), sig_unmuted)

        # Single-channel voice interruption across speak -> char -> world
        page.locator("#btn-speak").click()
        page.locator("#char-dino").click()
        page.locator("#world-singapore").click()
        wait_for_game_ready(page)

        board = read_board(page)
        sol = solve_bfs(board)
        self.assertIsNotNone(sol)
        assert sol is not None
        tap_directions(page, sol)
        res = click_go_and_wait_win(page)
        self.assertEqual(res["new_stars"], 1)
        self.assert_no_runtime_errors()


# ===========================================================================
# Class 5: Multi-Round Persistence Across Reloads (1 test)
# ===========================================================================


class TestPersistenceCombinations(MazeE2ETestCase):
    def test_preferences_and_stars_persist_across_reload(self) -> None:
        page = self.open_game()

        # Round 1: Astronaut + Medium + North Pole, win 2 levels
        page.locator("#char-astronaut").click()
        page.locator("#diff-medium").click()
        page.locator("#world-north-pole").click()
        wait_for_game_ready(page)

        for expected_stars in (1, 2):
            board = read_board(page)
            sol = solve_bfs(board)
            self.assertIsNotNone(sol)
            assert sol is not None
            self.assertIn(len(sol), (4, 5))
            tap_directions(page, sol)
            res = click_go_and_wait_win(page, timeout_ms=15_000)
            self.assertEqual(res["new_stars"], expected_stars)
            click_next_level_and_wait(page)

        # Reload #1
        page.reload(wait_until="domcontentloaded")
        wait_for_game_ready(page)

        self.assertEqual(page.locator("#char-astronaut").get_attribute("aria-pressed"), "true")
        self.assertEqual(get_player_state(page)["char"], "astronaut")
        self.assertEqual(page.locator("#diff-medium").get_attribute("aria-pressed"), "true")
        self.assertEqual(page.locator("#world-north-pole").get_attribute("aria-pressed"), "true")
        self.assertEqual(page.locator("body").get_attribute("data-world"), "north-pole")
        self.assertEqual(get_star_count(page), 2)

        board_r1 = read_board(page)
        sol_r1 = solve_bfs(board_r1)
        self.assertIsNotNone(sol_r1)
        assert sol_r1 is not None
        self.assertIn(len(sol_r1), (4, 5))
        tap_directions(page, sol_r1)
        res_r1 = click_go_and_wait_win(page, timeout_ms=15_000)
        self.assertEqual(res_r1["new_stars"], 3)
        click_next_level_and_wait(page)

        # Round 2: Numberblock + Hard + Singapore -> Reload #2
        page.locator("#char-numberblock").click()
        page.locator("#diff-hard").click()
        page.locator("#world-singapore").click()
        wait_for_game_ready(page)

        page.reload(wait_until="domcontentloaded")
        wait_for_game_ready(page)

        self.assertEqual(page.locator("#char-numberblock").get_attribute("aria-pressed"), "true")
        self.assertEqual(get_player_state(page)["char"], "numberblock")
        self.assertEqual(page.locator("#diff-hard").get_attribute("aria-pressed"), "true")
        self.assertEqual(page.locator("#world-singapore").get_attribute("aria-pressed"), "true")
        self.assertEqual(page.locator("body").get_attribute("data-world"), "singapore")
        self.assertEqual(get_star_count(page), 3)
        sol_r2 = solve_bfs(read_board(page))
        self.assertIsNotNone(sol_r2)
        assert sol_r2 is not None
        self.assertIn(len(sol_r2), (6, 7))

        # Round 3: World Auto + Easy -> Reload #3
        page.locator("#world-auto").click()
        page.locator("#diff-easy").click()
        wait_for_game_ready(page)

        page.reload(wait_until="domcontentloaded")
        wait_for_game_ready(page)

        self.assertEqual(page.locator("#world-auto").get_attribute("aria-pressed"), "true")
        self.assertEqual(page.locator("#diff-easy").get_attribute("aria-pressed"), "true")
        self.assertIn(page.locator("body").get_attribute("data-world"), WORLD_ORDER)
        self.assertEqual(get_star_count(page), 3)
        sol_r3 = solve_bfs(read_board(page))
        self.assertIsNotNone(sol_r3)
        assert sol_r3 is not None
        self.assertIn(len(sol_r3), (2, 3))
        self.assert_no_runtime_errors()


if __name__ == "__main__":
    import unittest

    unittest.main()
