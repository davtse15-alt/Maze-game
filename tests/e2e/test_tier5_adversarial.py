"""Tier 5 — Adversarial Hardening E2E Tests for Little Steps Maze.

Covers white-box bugs and adversarial coverage gaps identified in M6 Phase 2:
- Broken/policy-disabled AudioContext, broken Audio/speechSynthesis, strict autoplay
- Delayed prompt_press_go cancellation race on Undo/Backspace
- Stale toolbar focus auto-blur on Arrow/WASD planning & focus safety preservation
- Early Enter/Space during 550ms win celebration beat & dialog focus management
- Text input ([contenteditable], <input>, <select>), modifiers, repeat, Escape guards
- localStorage extreme/prototype-pollution payloads, QuotaExceededError, persisted mute
- Async cancellation races (#diff-*, #btn-new-maze) across RUNNING/BONK/resetting/CELEBRATING
- prefers-reduced-motion: reduce CSS + confetti canvas suppression
- Confetti DPR=2 backing store, natural rAF termination, mid-celebration cancellation
- Edge responsive & Playroom iframe DPR=2 matrix (915x412, 932x430, 1024x540, 900x320, etc.)
- WAI-ARIA 1.2 compliance audit
- 15-level multi-world DOM/SVG-ID leak soak & Numberblock 2..7 + counter-flip verification
- scripts/render-landing.py custom dimension scaling verification
"""

from __future__ import annotations

from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from PIL import Image

from tests.e2e.helpers import (
    CHARACTER_ORDER,
    DIR_TO_ARROW_KEY,
    DIR_TO_WASD_KEY,
    REPO_ROOT,
    WORLD_ORDER,
    MazeE2ETestCase,
    check_viewport_fit,
    click_go_and_wait_bonk_and_reset,
    click_go_and_wait_win,
    click_next_level_and_wait,
    find_wall_bonk_sequence,
    get_embed_frame,
    get_filled_slot_count,
    get_level_number,
    get_player_state,
    get_star_count,
    is_win_overlay_visible,
    press_key_directions,
    read_board,
    solve_bfs,
    tap_directions,
    wait_for_animation_frames,
    wait_for_game_ready,
    wait_for_idle,
)


def _solve_current_board(target) -> tuple[object, list[str]]:
    board = read_board(target)
    sol = solve_bfs(board)
    assert sol is not None and len(sol) == board.slot_count, (
        f"Expected solvable board with {board.slot_count} slots, got {sol}"
    )
    return board, sol


class TestTier5AudioResilience(MazeE2ETestCase):
    """Broken Web Audio / Audio / speechSynthesis fault injection & voice cancellation races."""

    def test_throwing_audiocontext_full_gameplay_zero_errors(self) -> None:
        init_js = """
            class ThrowingAudioContext {
                constructor() {
                    this.state = 'running';
                    this.currentTime = 1.0;
                    this.sampleRate = 44100;
                    this.destination = {};
                }
                resume() { return Promise.reject(new Error('AudioContext resume blocked')); }
                createOscillator() { throw new Error('AudioContext disabled by policy'); }
                createGain() { throw new Error('AudioContext gain disabled by policy'); }
                createBiquadFilter() { throw new Error('AudioContext filter disabled by policy'); }
                createBuffer() { throw new Error('AudioContext buffer disabled by policy'); }
                createBufferSource() { throw new Error('AudioContext source disabled by policy'); }
            }
            window.AudioContext = ThrowingAudioContext;
            window.webkitAudioContext = ThrowingAudioContext;
        """
        _, page = self.new_isolated_page(init_script=init_js)
        self.open_game(page=page)

        board, sol = _solve_current_board(page)

        # Tap an arrow and verify DOM slot stays synced with internal queue
        tap_directions(page, [sol[0]])
        self.assertEqual(get_filled_slot_count(page), 1)

        # Undo must not throw and must clear slot 0
        page.locator("#btn-undo").click()
        self.assertEqual(get_filled_slot_count(page), 0)

        # Trigger wall bonk + clean reset
        bonk_seq = find_wall_bonk_sequence(board)
        tap_directions(page, bonk_seq)
        bonk_res = click_go_and_wait_bonk_and_reset(page, board)
        self.assertIn("bonk", bonk_res["states_seen"])
        self.assertEqual(bonk_res["filled_slots_after"], 0)

        # Now plan full winning path and complete level cleanly
        tap_directions(page, sol)
        self.assertEqual(get_filled_slot_count(page), len(sol))
        win_res = click_go_and_wait_win(page)
        self.assertEqual(win_res["new_stars"], win_res["prev_stars"] + 1)
        self.assert_no_runtime_errors()

    def test_broken_audio_and_throwing_speech_synthesis_full_playthrough(self) -> None:
        init_js = """
            window.Audio = function BrokenAudio() {
                throw new Error('HTMLAudioElement blocked by policy');
            };
            Object.defineProperty(window, 'speechSynthesis', {
                configurable: true,
                get() {
                    return {
                        speak() { throw new Error('speechSynthesis.speak blocked'); },
                        cancel() { throw new Error('speechSynthesis.cancel blocked'); },
                    };
                },
            });
        """
        _, page = self.new_isolated_page(init_script=init_js)
        self.open_game(page=page)

        page.locator("#btn-speak").click()
        board, sol = _solve_current_board(page)

        bonk_seq = find_wall_bonk_sequence(board)
        tap_directions(page, bonk_seq)
        click_go_and_wait_bonk_and_reset(page, board)

        tap_directions(page, sol)
        win_res = click_go_and_wait_win(page)
        self.assertEqual(win_res["new_stars"], 1)
        self.assert_no_runtime_errors()

    def test_undo_final_slot_cancels_delayed_prompt_press_go(self) -> None:
        self.open_game()
        _, sol = _solve_current_board(self.page)

        # Fill all slots except the final one first
        if len(sol) > 1:
            tap_directions(self.page, sol[:-1])

        self.server.clear_requests()

        # Fill final slot and immediately press Backspace before direction clip ends
        self.page.keyboard.press(DIR_TO_ARROW_KEY[sol[-1]])
        self.page.keyboard.press("Backspace")

        self.assertEqual(get_filled_slot_count(self.page), len(sol) - 1)

        # Wait past typical direction clip duration (~500ms) and ensure prompt_press_go was never fetched
        self.page.wait_for_timeout(900)
        requested_paths = [path for _, path, _ in self.server.get_requests()]
        self.assertFalse(
            any("prompt_press_go" in p for p in requested_paths),
            f"Undo/Backspace should cancel delayed prompt_press_go, but saw requests: {requested_paths}",
        )
        self.assert_no_runtime_errors()


class TestTier5StrictAutoplayPolicy(MazeE2ETestCase):
    """Default Chromium strict autoplay policy (without --autoplay-policy=no-user-gesture-required)."""

    chromium_args: tuple[str, ...] = ()

    def test_strict_autoplay_policy_zero_unhandled_rejections_and_playable_win(self) -> None:
        self.open_game()
        # Boot must be clean with zero unhandled promise rejections
        self.assertEqual(self.page_errors, [])

        # Real user gesture triggers audio unlock and plays cleanly
        self.page.locator("#btn-speak").click()
        _, sol = _solve_current_board(self.page)
        tap_directions(self.page, sol)
        win_res = click_go_and_wait_win(self.page)
        self.assertEqual(win_res["new_stars"], 1)
        self.assert_no_runtime_errors()


class TestTier5KeyboardAndFocus(MazeE2ETestCase):
    """Stale toolbar focus, early win Enter/Space guard, focus movement, text inputs & modifiers."""

    def test_stale_toolbar_focus_cleared_on_arrow_planning_and_focus_safety_preserved(self) -> None:
        self.open_game()

        # 1) Click #btn-new-maze (focus stays on #btn-new-maze), plan via Arrow keys WITHOUT blurring, press Enter
        self.page.locator("#btn-new-maze").click()
        wait_for_game_ready(self.page)
        _, sol1 = _solve_current_board(self.page)
        press_key_directions(self.page, sol1, use_wasd=False, blur_first=False)
        self.assertEqual(get_filled_slot_count(self.page), len(sol1))
        self.page.keyboard.press("Enter")
        self.page.wait_for_function(
            "() => !document.querySelector('#win-overlay').hidden",
            timeout=10_000,
        )
        self.assertEqual(get_star_count(self.page), 1)
        click_next_level_and_wait(self.page)

        # 2) Click #char-dino (focus stays on #char-dino), plan via WASD WITHOUT blurring, press Space
        self.page.locator("#char-dino").click()
        _, sol2 = _solve_current_board(self.page)
        press_key_directions(self.page, sol2, use_wasd=True, blur_first=False)
        self.page.keyboard.press("Space")
        self.page.wait_for_function(
            "() => !document.querySelector('#win-overlay').hidden",
            timeout=10_000,
        )
        self.assertEqual(get_star_count(self.page), 2)
        click_next_level_and_wait(self.page)

        # 3) Click #btn-sound twice (unmuted, focus stays on #btn-sound), plan via Arrow keys, press Enter
        self.page.locator("#btn-sound").click()
        self.page.locator("#btn-sound").click()
        self.assertEqual(self.page.locator("#btn-sound").get_attribute("aria-pressed"), "true")
        _, sol3 = _solve_current_board(self.page)
        press_key_directions(self.page, sol3, use_wasd=False, blur_first=False)
        self.page.keyboard.press("Enter")
        self.page.wait_for_function(
            "() => !document.querySelector('#win-overlay').hidden",
            timeout=10_000,
        )
        self.assertEqual(self.page.locator("#btn-sound").get_attribute("aria-pressed"), "true")
        self.assertEqual(get_star_count(self.page), 3)
        click_next_level_and_wait(self.page)

        # 4) Explicit focus on #btn-undo AFTER arrow input still activates Undo on Enter
        _, sol4 = _solve_current_board(self.page)
        press_key_directions(self.page, sol4[:2], use_wasd=False, blur_first=False)
        self.assertEqual(get_filled_slot_count(self.page), 2)
        self.page.locator("#btn-undo").focus()
        self.page.keyboard.press("Enter")
        self.assertEqual(get_filled_slot_count(self.page), 1)
        self.assertEqual(get_player_state(self.page)["state"], "idle")

        self.assert_no_runtime_errors()

    def test_early_enter_and_space_during_celebration_beat_ignored_then_dialog_focus_advances_once(self) -> None:
        self.open_game()
        _, sol1 = _solve_current_board(self.page)
        press_key_directions(self.page, sol1)
        self.page.keyboard.press("Enter")

        # Wait for sprite to enter celebrate while #win-overlay is still hidden (during 550ms beat)
        self.page.wait_for_function(
            "() => document.querySelector('#player-sprite')?.dataset.state === 'celebrate'",
            timeout=10_000,
        )
        self.assertFalse(is_win_overlay_visible(self.page))
        self.assertEqual(get_level_number(self.page), 1)

        # Pressing Enter and Space during the 550ms celebration beat must be ignored
        self.page.keyboard.press("Enter")
        self.page.keyboard.press("Space")
        self.assertEqual(get_level_number(self.page), 1)

        # #win-overlay must still appear cleanly after the beat and focus #btn-next-level
        self.page.wait_for_function(
            "() => !document.querySelector('#win-overlay').hidden",
            timeout=3_000,
        )
        self.assertEqual(get_level_number(self.page), 1)
        active_id = self.page.evaluate("() => document.activeElement ? document.activeElement.id : ''")
        self.assertEqual(active_id, "btn-next-level")

        # Pressing Space once must advance by EXACTLY 1 level (1 -> 2, never 3)
        self.page.keyboard.press("Space")
        wait_for_game_ready(self.page)
        self.assertEqual(get_level_number(self.page), 2)
        self.page.wait_for_timeout(150)
        self.assertEqual(get_level_number(self.page), 2)

        # Win Level 2 via mouse click on #btn-go, verify focus moves to #btn-next-level, Enter advances to 3
        _, sol2 = _solve_current_board(self.page)
        tap_directions(self.page, sol2)
        click_go_and_wait_win(self.page)
        active_id2 = self.page.evaluate("() => document.activeElement ? document.activeElement.id : ''")
        self.assertEqual(active_id2, "btn-next-level")

        self.page.keyboard.press("Enter")
        wait_for_game_ready(self.page)
        self.assertEqual(get_level_number(self.page), 3)

        self.assert_no_runtime_errors()

    def test_text_inputs_modifiers_repeat_escape_and_win_overlay_toolbar_focus(self) -> None:
        self.open_game()
        board, sol = _solve_current_board(self.page)
        tap_directions(self.page, [sol[0]])
        self.assertEqual(get_filled_slot_count(self.page), 1)

        # 1) Synthetic <input>, <select>, and [contenteditable="true"] must suppress all game hotkeys
        self.page.evaluate(
            """() => {
                const wrap = document.createElement('div');
                wrap.id = 't5-synthetic-inputs';
                wrap.innerHTML = `
                    <input id="t5-input" type="text" value="abc" />
                    <select id="t5-select"><option value="a">A</option><option value="b">B</option></select>
                    <div id="t5-ce" contenteditable="true" tabindex="0">hello</div>
                `;
                document.body.appendChild(wrap);
            }"""
        )
        try:
            for sel in ("#t5-input", "#t5-select", "#t5-ce"):
                self.page.locator(sel).focus()
                for key in ("ArrowRight", "w", "Backspace", "Escape", "Enter", "Space"):
                    self.page.keyboard.press(key)
                self.assertEqual(
                    get_filled_slot_count(self.page),
                    1,
                    f"Game queue mutated while {sel} was focused",
                )
                self.assertEqual(
                    get_player_state(self.page)["state"],
                    "idle",
                    f"GO! launched while {sel} was focused",
                )
                self.assertFalse(self.page.locator("#btn-go").is_disabled())
        finally:
            self.page.evaluate("() => document.getElementById('t5-synthetic-inputs')?.remove()")

        # 2) Modifier combos must be ignored
        self.page.evaluate("() => document.activeElement?.blur?.()")
        for combo in (
            "Control+ArrowRight",
            "Alt+ArrowUp",
            "Meta+w",
            "Control+Backspace",
            "Control+Escape",
            "Control+Enter",
            "Alt+Space",
        ):
            self.page.keyboard.press(combo)
        self.assertEqual(get_filled_slot_count(self.page), 1)
        self.assertEqual(get_player_state(self.page)["state"], "idle")

        # 3) Held/repeated keys (e.repeat: true) must be ignored
        self.page.evaluate(
            """() => {
                for (const key of ['ArrowRight', 'w', 'Backspace', 'Escape', 'Enter', ' ']) {
                    window.dispatchEvent(new KeyboardEvent('keydown', { key, repeat: true, bubbles: true, cancelable: true }));
                }
            }"""
        )
        self.assertEqual(get_filled_slot_count(self.page), 1)
        self.assertEqual(get_player_state(self.page)["state"], "idle")

        # 4) Escape during BONK & RUNNING must be safely ignored
        self.page.locator("#btn-clear").click()
        bonk_seq = find_wall_bonk_sequence(board)
        tap_directions(self.page, bonk_seq)
        self.page.locator("#btn-go").click()
        self.page.wait_for_function(
            "() => document.querySelector('#player-sprite')?.dataset.state === 'bonk'",
            timeout=5_000,
        )
        self.page.keyboard.press("Escape")
        wait_for_idle(self.page)

        # 5) Escape during RUNNING & CELEBRATING, plus toolbar focus while #win-overlay is open
        tap_directions(self.page, sol)
        self.page.locator("#btn-go").click()
        self.page.wait_for_function(
            "() => document.querySelector('#player-sprite')?.dataset.state === 'walking'",
            timeout=5_000,
        )
        self.page.keyboard.press("Escape")
        self.page.wait_for_function(
            "() => !document.querySelector('#win-overlay').hidden",
            timeout=10_000,
        )
        self.page.keyboard.press("Escape")
        self.assertTrue(is_win_overlay_visible(self.page))

        # Focus #char-dino while #win-overlay is open -> Enter selects Dino without advancing level
        self.page.locator("#char-dino").focus()
        self.page.keyboard.press("Enter")
        self.assertEqual(get_player_state(self.page)["char"], "dino")
        self.assertTrue(is_win_overlay_visible(self.page))
        self.assertEqual(get_level_number(self.page), 1)

        # Focus #btn-sound while #win-overlay is open -> Space toggles sound without advancing level
        self.page.locator("#btn-sound").focus()
        self.page.keyboard.press("Space")
        self.assertEqual(self.page.locator("#btn-sound").get_attribute("aria-pressed"), "false")
        self.assertTrue(is_win_overlay_visible(self.page))
        self.assertEqual(get_level_number(self.page), 1)

        # Re-focus #btn-next-level and press Space -> advances once to Level 2
        self.page.locator("#btn-next-level").focus()
        self.page.keyboard.press("Space")
        wait_for_game_ready(self.page)
        self.assertEqual(get_level_number(self.page), 2)

        self.assert_no_runtime_errors()


class TestTier5Persistence(MazeE2ETestCase):
    """localStorage extreme values, prototype pollution, QuotaExceededError, and persisted mute."""

    def test_localstorage_extreme_partial_and_prototype_pollution_payloads(self) -> None:
        # Case A: Partial valid + extreme non-safe stars (1e300) + invalid strings
        self.open_game()
        self.page.evaluate(
            """() => {
                localStorage.setItem('littleStepsMaze.v1', JSON.stringify({
                    stars: 1e300,
                    characterId: 'dino',
                    worldMode: 'bogus',
                    difficulty: 'impossible',
                    soundEnabled: 'false',
                }));
            }"""
        )
        self.page.reload(wait_until="domcontentloaded")
        wait_for_game_ready(self.page)

        self.assertEqual(get_star_count(self.page), 0)
        self.assertEqual(get_player_state(self.page)["char"], "dino")
        self.assertEqual(self.page.locator("#world-auto").get_attribute("aria-pressed"), "true")
        self.assertEqual(self.page.locator("#diff-auto").get_attribute("aria-pressed"), "true")
        self.assertEqual(self.page.locator("#btn-sound").get_attribute("aria-pressed"), "true")

        _, sol = _solve_current_board(self.page)
        tap_directions(self.page, sol)
        win_res = click_go_and_wait_win(self.page)
        self.assertEqual(win_res["new_stars"], 1)

        # Case B: MAX_SAFE_INTEGER + prototype property strings
        for bad_stars in (9007199254740991, -5):
            self.page.evaluate(
                """(stars) => {
                    localStorage.setItem('littleStepsMaze.v1', JSON.stringify({
                        stars,
                        characterId: '__proto__',
                        worldMode: 'constructor',
                        difficulty: 'toString',
                        soundEnabled: 0,
                    }));
                }""",
                bad_stars,
            )
            self.page.reload(wait_until="domcontentloaded")
            wait_for_game_ready(self.page)
            self.assertEqual(get_star_count(self.page), 0)
            self.assertEqual(get_player_state(self.page)["char"], "bunny")
            self.assertEqual(self.page.locator("#world-auto").get_attribute("aria-pressed"), "true")
            self.assertEqual(self.page.locator("#diff-auto").get_attribute("aria-pressed"), "true")
            self.assertEqual(self.page.locator("#btn-sound").get_attribute("aria-pressed"), "true")

        self.assert_no_runtime_errors()

    def test_localstorage_quota_exceeded_on_setitem_with_working_getitem(self) -> None:
        init_js = """
            const seeded = JSON.stringify({
                stars: 3,
                characterId: 'astronaut',
                worldMode: 'singapore',
                difficulty: 'easy',
                soundEnabled: true,
            });
            const origGetItem = Storage.prototype.getItem;
            Storage.prototype.getItem = function(key) {
                if (key === 'littleStepsMaze.v1') return seeded;
                return origGetItem.call(this, key);
            };
            Storage.prototype.setItem = function() {
                throw new DOMException('Quota exceeded', 'QuotaExceededError');
            };
        """
        _, page = self.new_isolated_page(init_script=init_js)
        self.open_game(page=page)

        self.assertEqual(get_star_count(page), 3)
        self.assertEqual(get_player_state(page)["char"], "astronaut")
        self.assertEqual(page.locator("body").get_attribute("data-world"), "singapore")
        self.assertEqual(page.locator("#diff-easy").get_attribute("aria-pressed"), "true")

        _, sol = _solve_current_board(page)
        tap_directions(page, sol)
        win_res = click_go_and_wait_win(page)
        self.assertEqual(win_res["new_stars"], 4)
        self.assert_no_runtime_errors()

    def test_persisted_muted_state_across_reload_then_unmute_and_win(self) -> None:
        self.open_game()
        self.page.locator("#btn-sound").click()
        self.assertEqual(self.page.locator("#btn-sound").get_attribute("aria-pressed"), "false")

        self.page.reload(wait_until="domcontentloaded")
        wait_for_game_ready(self.page)
        self.assertEqual(self.page.locator("#btn-sound").get_attribute("aria-pressed"), "false")

        _, sol = _solve_current_board(self.page)
        tap_directions(self.page, [sol[0]])
        self.assertEqual(get_filled_slot_count(self.page), 1)

        # Unmute mid-planning and complete the maze
        self.page.locator("#btn-sound").click()
        self.assertEqual(self.page.locator("#btn-sound").get_attribute("aria-pressed"), "true")
        tap_directions(self.page, sol[1:])
        win_res = click_go_and_wait_win(self.page)
        self.assertEqual(win_res["new_stars"], 1)
        self.assert_no_runtime_errors()


class TestTier5CancellationRaces(MazeE2ETestCase):
    """#diff-* and #btn-new-maze cancellation races across RUNNING, BONK, resetting, and CELEBRATING."""

    def test_diff_and_new_maze_cancellation_across_all_active_phases(self) -> None:
        self.open_game()

        # 1) #diff-hard during RUNNING
        self.page.locator("#diff-medium").click()
        wait_for_game_ready(self.page)
        _, med_sol = _solve_current_board(self.page)
        tap_directions(self.page, med_sol)
        self.page.locator("#btn-go").click()
        self.page.wait_for_function(
            "() => document.querySelector('#player-sprite')?.dataset.state === 'walking'",
            timeout=5_000,
        )
        self.page.locator("#diff-hard").click()
        wait_for_game_ready(self.page)
        hard_board = read_board(self.page)
        self.assertIn(hard_board.slot_count, (6, 7))
        self.assertEqual(get_filled_slot_count(self.page), 0)
        self.assertEqual(self.page.locator("#trail-layer > *").count(), 0)

        # 2) #btn-new-maze during BONK + immediately queue a move and ensure no zombie reset wipes it
        bonk_seq = find_wall_bonk_sequence(hard_board)
        tap_directions(self.page, bonk_seq)
        self.page.locator("#btn-go").click()
        self.page.wait_for_function(
            "() => document.querySelector('#player-sprite')?.dataset.state === 'bonk'",
            timeout=5_000,
        )
        self.page.locator("#btn-new-maze").click()
        wait_for_game_ready(self.page)
        _, new_hard_sol = _solve_current_board(self.page)
        tap_directions(self.page, [new_hard_sol[0]])
        self.assertEqual(get_filled_slot_count(self.page), 1)
        # Wait longer than bonk(820ms) + reset(500ms) to confirm zero zombie overwrite
        self.page.wait_for_timeout(1500)
        self.assertEqual(get_filled_slot_count(self.page), 1)
        self.assertEqual(get_player_state(self.page)["state"], "idle")
        self.assertFalse(
            self.page.evaluate(
                "() => document.querySelector('#player-sprite').classList.contains('bonk-nudge')"
            )
        )

        # 3) #diff-medium during 'resetting' + immediately queue a move and confirm zero zombie reset
        self.page.locator("#btn-clear").click()
        board3 = read_board(self.page)
        bonk_seq3 = find_wall_bonk_sequence(board3)
        tap_directions(self.page, bonk_seq3)
        self.page.locator("#btn-go").click()
        self.page.wait_for_function(
            "() => document.querySelector('#player-sprite')?.dataset.state === 'resetting'",
            timeout=6_000,
        )
        self.page.locator("#diff-medium").click()
        wait_for_game_ready(self.page)
        med_board2, med_sol2 = _solve_current_board(self.page)
        self.assertIn(med_board2.slot_count, (4, 5))
        tap_directions(self.page, [med_sol2[0]])
        self.page.wait_for_timeout(800)
        self.assertEqual(get_filled_slot_count(self.page), 1)
        self.assertEqual(get_player_state(self.page)["state"], "idle")

        # 4) #btn-new-maze during the 550ms pre-overlay celebration window suppresses stale overlay
        self.page.locator("#diff-easy").click()
        wait_for_game_ready(self.page)
        _, easy_sol = _solve_current_board(self.page)
        tap_directions(self.page, easy_sol)
        self.page.locator("#btn-go").click()
        self.page.wait_for_function(
            "() => document.querySelector('#player-sprite')?.dataset.state === 'celebrate'",
            timeout=8_000,
        )
        self.assertFalse(is_win_overlay_visible(self.page))
        self.page.locator("#btn-new-maze").click()
        wait_for_game_ready(self.page)
        self.page.wait_for_timeout(800)
        self.assertFalse(is_win_overlay_visible(self.page))
        self.assertEqual(get_player_state(self.page)["state"], "idle")

        # 5) #diff-auto while #win-overlay is open cleanly dismisses overlay
        _, easy_sol2 = _solve_current_board(self.page)
        tap_directions(self.page, easy_sol2)
        click_go_and_wait_win(self.page)
        self.assertTrue(is_win_overlay_visible(self.page))
        self.page.locator("#diff-auto").click()
        wait_for_game_ready(self.page)
        self.assertFalse(is_win_overlay_visible(self.page))
        self.assertEqual(get_level_number(self.page), 1)

        self.assert_no_runtime_errors()


class TestTier5MotionAndConfetti(MazeE2ETestCase):
    """Reduced motion accessibility & DPR=2 confetti lifecycle verification."""

    def _new_custom_page(
        self,
        *,
        viewport: dict[str, int] | None = None,
        device_scale_factor: float = 1.0,
        reduced_motion: str = "no-preference",
        init_script: str | None = None,
    ):
        assert self._browser is not None
        ctx = self._browser.new_context(
            viewport=dict(viewport or self.default_viewport),
            device_scale_factor=device_scale_factor,
            reduced_motion=reduced_motion,
        )
        self._extra_contexts.append(ctx)
        if init_script:
            ctx.add_init_script(init_script)
        page = ctx.new_page()
        page.set_default_timeout(6_000)
        page.set_default_navigation_timeout(10_000)
        self._attach_listeners(page)
        return ctx, page

    def test_prefers_reduced_motion_disables_css_animations_and_suppresses_confetti(self) -> None:
        raf_tracker = """
            window.__t5RafLog = { confettiFrames: 0 };
            const origRaf = window.requestAnimationFrame.bind(window);
            window.requestAnimationFrame = function(cb) {
                const name = cb && cb.name ? cb.name : '';
                if (name === 'frame') {
                    window.__t5RafLog.confettiFrames += 1;
                }
                return origRaf(cb);
            };
        """
        _, page = self._new_custom_page(reduced_motion="reduce", init_script=raf_tracker)
        self.open_game(page=page)

        self.assertTrue(
            page.evaluate("() => window.matchMedia('(prefers-reduced-motion: reduce)').matches")
        )

        # Switch to North Pole to check ambient snow & CSS animations
        page.locator("#world-north-pole").click()
        anim_states = page.evaluate(
            """() => {
                const amb = document.querySelector('#ambient-layer');
                const goal = document.querySelector('.goal-item');
                const nextSlot = document.querySelector('.move-slot.next');
                return {
                    snowBefore: amb ? getComputedStyle(amb, '::before').animationName : '',
                    snowAfter: amb ? getComputedStyle(amb, '::after').animationName : '',
                    goalAnim: goal ? getComputedStyle(goal).animationName : '',
                    nextSlotAnim: nextSlot ? getComputedStyle(nextSlot).animationName : '',
                };
            }"""
        )
        self.assertEqual(anim_states["snowBefore"], "none")
        self.assertEqual(anim_states["snowAfter"], "none")
        self.assertEqual(anim_states["goalAnim"], "none")
        self.assertEqual(anim_states["nextSlotAnim"], "none")

        # Bonk + reset completes cleanly without animation stall
        board, sol = _solve_current_board(page)
        bonk_seq = find_wall_bonk_sequence(board)
        tap_directions(page, bonk_seq)
        bonk_res = click_go_and_wait_bonk_and_reset(page, board)
        self.assertIn("bonk", bonk_res["states_seen"])

        # Win and confirm trail marks are visible (not stuck at scale(0)) and confetti stays idle
        tap_directions(page, sol)
        click_go_and_wait_win(page)
        wait_for_animation_frames(page, 4)

        win_metrics = page.evaluate(
            """() => {
                const winOv = document.querySelector('#win-overlay');
                const winCard = document.querySelector('.win-card');
                const trails = Array.from(document.querySelectorAll('#trail-layer .trail-mark')).map(el => {
                    const r = el.getBoundingClientRect();
                    return { width: r.width, height: r.height };
                });
                const canvas = document.querySelector('#confetti-canvas');
                let nonZeroAlpha = 0;
                if (canvas && canvas.width > 0 && canvas.height > 0) {
                    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
                    for (let i = 3; i < data.length; i += 4) {
                        if (data[i] > 0) nonZeroAlpha++;
                    }
                }
                return {
                    winOvAnim: getComputedStyle(winOv).animationName,
                    winCardAnim: getComputedStyle(winCard).animationName,
                    trails,
                    confettiFrames: window.__t5RafLog.confettiFrames,
                    nonZeroAlpha,
                };
            }"""
        )
        self.assertEqual(win_metrics["winOvAnim"], "none")
        self.assertEqual(win_metrics["winCardAnim"], "none")
        self.assertGreaterEqual(len(win_metrics["trails"]), len(sol))
        for tr in win_metrics["trails"]:
            self.assertGreater(tr["width"], 12)
            self.assertGreater(tr["height"], 12)
        self.assertEqual(win_metrics["confettiFrames"], 0)
        self.assertEqual(win_metrics["nonZeroAlpha"], 0)

        self.assert_no_runtime_errors()

    def test_confetti_dpr2_backing_store_natural_termination_and_mid_celebration_cancel(self) -> None:
        raf_tracker = """
            window.__t5Confetti = { active: new Set(), totalFrames: 0 };
            const origRaf = window.requestAnimationFrame.bind(window);
            const origCaf = window.cancelAnimationFrame.bind(window);
            window.requestAnimationFrame = function(cb) {
                if (cb && cb.name === 'frame') {
                    let id;
                    id = origRaf((ts) => {
                        window.__t5Confetti.active.delete(id);
                        window.__t5Confetti.totalFrames += 1;
                        cb(ts);
                    });
                    window.__t5Confetti.active.add(id);
                    return id;
                }
                return origRaf(cb);
            };
            window.cancelAnimationFrame = function(id) {
                window.__t5Confetti.active.delete(id);
                return origCaf(id);
            };
        """
        _, page = self._new_custom_page(
            viewport={"width": 1024, "height": 768},
            device_scale_factor=2.0,
            init_script=raf_tracker,
        )
        self.open_game(page=page)

        # Win Level 1 and inspect DPR=2 backing store while confetti is actively painting
        _, sol1 = _solve_current_board(page)
        tap_directions(page, sol1)
        page.locator("#btn-go").click()
        page.wait_for_function(
            "() => window.__t5Confetti.totalFrames >= 2",
            timeout=10_000,
        )

        active_metrics = page.evaluate(
            """() => {
                const canvas = document.querySelector('#confetti-canvas');
                const r = canvas.getBoundingClientRect();
                const dpr = window.devicePixelRatio || 1;
                const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
                let painted = 0;
                for (let i = 3; i < data.length; i += 4) {
                    if (data[i] > 0) painted++;
                }
                return {
                    dpr,
                    cw: canvas.width,
                    ch: canvas.height,
                    expectedW: Math.round(r.width * dpr),
                    expectedH: Math.round(r.height * dpr),
                    painted,
                };
            }"""
        )
        self.assertEqual(active_metrics["dpr"], 2)
        self.assertLessEqual(abs(active_metrics["cw"] - active_metrics["expectedW"]), 2)
        self.assertLessEqual(abs(active_metrics["ch"] - active_metrics["expectedH"]), 2)
        self.assertGreater(active_metrics["painted"], 0)

        # Wait for natural confetti rAF loop termination and cleared canvas
        page.wait_for_function(
            "() => window.__t5Confetti.active.size === 0",
            timeout=6_000,
        )
        end_painted = page.evaluate(
            """() => {
                const canvas = document.querySelector('#confetti-canvas');
                const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
                let painted = 0;
                for (let i = 3; i < data.length; i += 4) {
                    if (data[i] > 0) painted++;
                }
                return painted;
            }"""
        )
        self.assertEqual(end_painted, 0)

        # Mid-celebration cancellation during the 550ms pre-overlay beat via #diff-easy
        click_next_level_and_wait(page)
        _, sol2 = _solve_current_board(page)
        tap_directions(page, sol2)
        page.locator("#btn-go").click()
        page.wait_for_function(
            "() => document.querySelector('#player-sprite')?.dataset.state === 'celebrate'",
            timeout=10_000,
        )
        self.assertFalse(is_win_overlay_visible(page))
        page.locator("#diff-easy").click()
        wait_for_game_ready(page)

        cancel_check = page.evaluate(
            """() => {
                const canvas = document.querySelector('#confetti-canvas');
                const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
                let painted = 0;
                for (let i = 3; i < data.length; i += 4) {
                    if (data[i] > 0) painted++;
                }
                return {
                    activeRafs: window.__t5Confetti.active.size,
                    painted,
                };
            }"""
        )
        self.assertEqual(cancel_check["activeRafs"], 0)
        self.assertEqual(cancel_check["painted"], 0)
        page.wait_for_timeout(750)
        self.assertFalse(is_win_overlay_visible(page))

        self.assert_no_runtime_errors()


class TestTier5ResponsiveMatrix(MazeE2ETestCase):
    """Edge responsive & Playroom iframe DPR=2 layout matrix (Astronaut + Hard 6x6)."""

    def test_edge_viewports_and_playroom_iframe_dpr2_playable_and_unclipped(self) -> None:
        # (width, height, use_iframe, win_and_verify_overlay)
        matrix = [
            (915, 412, True, True),
            (932, 430, True, True),
            (1024, 540, True, True),
            (900, 320, False, True),
            (320, 568, True, True),
            (667, 375, True, True),
            (844, 390, True, False),
            (360, 640, True, False),
            (1024, 600, True, False),
            (800, 600, True, False),
            (768, 1024, True, False),
        ]

        assert self._browser is not None
        for width, height, use_iframe, check_win in matrix:
            label = f"{width}x{height} ({'iframe' if use_iframe else 'direct'} DPR=2)"
            with self.subTest(viewport=label):
                ctx = self._browser.new_context(
                    viewport={"width": width, "height": height},
                    device_scale_factor=2.0,
                )
                self._extra_contexts.append(ctx)
                page = ctx.new_page()
                page.set_default_timeout(8_000)
                page.set_default_navigation_timeout(10_000)
                self._attach_listeners(page)
                try:
                    if use_iframe:
                        page.goto(self.server.embed_url, wait_until="domcontentloaded")
                        target = get_embed_frame(page)
                    else:
                        self.open_game(page=page)
                        target = page

                    # Worst-case character (longest winText) + Hard 6x6 grid
                    target.locator("#char-astronaut").click()
                    target.locator("#diff-hard").click()
                    wait_for_game_ready(target)
                    wait_for_animation_frames(target, 2)

                    fit = check_viewport_fit(target)
                    self.assertFalse(
                        fit["has_horizontal_overflow"],
                        f"{label}: horizontal overflow detected: {fit}",
                    )

                    metrics = target.evaluate(
                        """() => {
                            const board = document.querySelector('#maze-board').getBoundingClientRect();
                            const tiles = Array.from(document.querySelectorAll('#maze-board .maze-tile')).map(t => {
                                const r = t.getBoundingClientRect();
                                return { w: r.width, h: r.height };
                            });
                            const minTileW = Math.min(...tiles.map(t => t.w));
                            const minTileH = Math.min(...tiles.map(t => t.h));

                            // Check pairwise overlap of visible buttons (excluding hidden #win-overlay)
                            const btns = Array.from(document.querySelectorAll('button')).filter(b => {
                                if (b.closest('[hidden]')) return false;
                                const r = b.getBoundingClientRect();
                                return r.width > 0 && r.height > 0;
                            }).map(b => {
                                const r = b.getBoundingClientRect();
                                return { id: b.id, left: r.left, top: r.top, right: r.right, bottom: r.bottom };
                            });
                            const overlaps = [];
                            for (let i = 0; i < btns.length; i++) {
                                for (let j = i + 1; j < btns.length; j++) {
                                    const a = btns[i];
                                    const b = btns[j];
                                    const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
                                    const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
                                    if (ox > 1 && oy > 1) {
                                        overlaps.push([a.id, b.id, ox, oy]);
                                    }
                                }
                            }
                            return {
                                boardW: board.width,
                                boardH: board.height,
                                minTileW,
                                minTileH,
                                overlaps,
                            };
                        }"""
                    )
                    self.assertGreaterEqual(
                        metrics["boardW"], 220.0, f"{label}: board width collapsed: {metrics}"
                    )
                    self.assertGreaterEqual(
                        metrics["boardH"], 220.0, f"{label}: board height collapsed: {metrics}"
                    )
                    self.assertGreaterEqual(
                        metrics["minTileW"], 28.0, f"{label}: tile width collapsed: {metrics}"
                    )
                    self.assertGreaterEqual(
                        metrics["minTileH"], 28.0, f"{label}: tile height collapsed: {metrics}"
                    )
                    self.assertEqual(
                        metrics["overlaps"], [], f"{label}: overlapping buttons: {metrics['overlaps']}"
                    )

                    if check_win:
                        _, sol = _solve_current_board(target)
                        tap_directions(target, sol)
                        click_go_and_wait_win(target)
                        wait_for_animation_frames(target, 2)
                        win_geom = target.evaluate(
                            """() => {
                                const ov = document.querySelector('#win-overlay').getBoundingClientRect();
                                const card = document.querySelector('.win-card').getBoundingClientRect();
                                const btn = document.querySelector('#btn-next-level').getBoundingClientRect();
                                return {
                                    cardOverflowTop: ov.top - card.top,
                                    cardOverflowBottom: card.bottom - ov.bottom,
                                    cardOverflowLeft: ov.left - card.left,
                                    cardOverflowRight: card.right - ov.right,
                                    btnOverflowBottom: btn.bottom - ov.bottom,
                                    btnHeight: btn.height,
                                    btnWidth: btn.width,
                                };
                            }"""
                        )
                        self.assertLessEqual(
                            win_geom["cardOverflowTop"], 2.0, f"{label}: .win-card overflows top: {win_geom}"
                        )
                        self.assertLessEqual(
                            win_geom["cardOverflowBottom"], 2.0, f"{label}: .win-card overflows bottom: {win_geom}"
                        )
                        self.assertLessEqual(
                            win_geom["cardOverflowLeft"], 2.0, f"{label}: .win-card overflows left: {win_geom}"
                        )
                        self.assertLessEqual(
                            win_geom["cardOverflowRight"], 2.0, f"{label}: .win-card overflows right: {win_geom}"
                        )
                        self.assertLessEqual(
                            win_geom["btnOverflowBottom"], 2.0, f"{label}: #btn-next-level overflows overlay: {win_geom}"
                        )
                        self.assertGreaterEqual(
                            win_geom["btnHeight"], 44.0, f"{label}: #btn-next-level touch target < 44px: {win_geom}"
                        )
                finally:
                    ctx.close()
                    if ctx in self._extra_contexts:
                        self._extra_contexts.remove(ctx)

        self.assert_no_runtime_errors()


class TestTier5AccessibilityAudit(MazeE2ETestCase):
    """WAI-ARIA 1.2 compliance audit for roles, naming, live regions, SVGs, and dialog focus."""

    def test_wai_aria_12_roles_live_region_decorative_svgs_and_dialog_focus(self) -> None:
        self.open_game()
        _, sol = _solve_current_board(self.page)
        tap_directions(self.page, [sol[0]])

        audit = self.page.evaluate(
            """() => {
                // 1) No role="grid" missing required row/gridcell children
                const badGrids = Array.from(document.querySelectorAll('[role="grid"]')).filter(g => {
                    return !g.querySelector('[role="row"] [role="gridcell"]');
                }).map(g => g.id || g.className);

                // 2) Every element carrying aria-label must have a valid nameable implicit or explicit role
                const nativeNameableTags = new Set([
                    'A', 'AREA', 'ARTICLE', 'ASIDE', 'BUTTON', 'DIALOG', 'FIELDSET', 'FIGURE',
                    'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'IMG',
                    'INPUT', 'MAIN', 'METER', 'NAV', 'OUTPUT', 'PROGRESS', 'SECTION', 'SELECT',
                    'SUMMARY', 'SVG', 'TABLE', 'TEXTAREA',
                ]);
                const validExplicitRoles = new Set([
                    'alert', 'alertdialog', 'application', 'article', 'banner', 'button', 'checkbox',
                    'complementary', 'contentinfo', 'dialog', 'document', 'feed', 'figure', 'form',
                    'grid', 'gridcell', 'group', 'heading', 'img', 'link', 'list', 'listbox',
                    'listitem', 'log', 'main', 'marquee', 'math', 'menu', 'menubar', 'menuitem',
                    'meter', 'navigation', 'note', 'option', 'progressbar', 'radio', 'radiogroup',
                    'region', 'row', 'rowgroup', 'rowheader', 'scrollbar', 'search', 'searchbox',
                    'separator', 'slider', 'spinbutton', 'status', 'switch', 'tab', 'table',
                    'tablist', 'tabpanel', 'textbox', 'timer', 'toolbar', 'tooltip', 'tree',
                    'treegrid', 'treeitem',
                ]);
                const unroledAriaLabels = Array.from(document.querySelectorAll('[aria-label]')).filter(el => {
                    const role = (el.getAttribute('role') || '').trim().toLowerCase();
                    if (role) return !validExplicitRoles.has(role);
                    return !nativeNameableTags.has(el.tagName);
                }).map(el => ({ tag: el.tagName, id: el.id, cls: el.className, role: el.getAttribute('role') }));

                // 3) Every <button> has a non-empty accessible name
                const unnamedButtons = Array.from(document.querySelectorAll('button')).filter(b => {
                    const ariaLabel = (b.getAttribute('aria-label') || '').trim();
                    const text = (b.textContent || '').trim();
                    return !ariaLabel && !text;
                }).map(b => b.id || b.className);

                // 4) Decorative SVGs must carry aria-hidden="true" or live inside an aria-hidden or role="img" ancestor
                const exposedSvgs = Array.from(document.querySelectorAll('svg')).filter(svg => {
                    if (svg.getAttribute('aria-hidden') === 'true') return false;
                    if (svg.closest('[aria-hidden="true"]')) return false;
                    if (svg.closest('[role="img"][aria-label]')) return false;
                    return true;
                }).map(svg => svg.outerHTML.slice(0, 80));

                const statusEl = document.querySelector('#status-message');
                const boardRole = document.querySelector('#maze-board')?.getAttribute('role');
                const slotsRole = document.querySelector('#move-slots')?.getAttribute('role');
                const slotItemRoles = Array.from(document.querySelectorAll('#move-slots .move-slot')).map(
                    s => s.getAttribute('role')
                );
                const winOv = document.querySelector('#win-overlay');

                return {
                    badGrids,
                    unroledAriaLabels,
                    unnamedButtons,
                    exposedSvgs,
                    statusAriaLive: statusEl?.getAttribute('aria-live'),
                    statusRole: statusEl?.getAttribute('role'),
                    boardRole,
                    slotsRole,
                    slotItemRoles,
                    winRole: winOv?.getAttribute('role'),
                    winLabelledBy: winOv?.getAttribute('aria-labelledby'),
                };
            }"""
        )

        self.assertEqual(audit["badGrids"], [])
        self.assertEqual(audit["unroledAriaLabels"], [])
        self.assertEqual(audit["unnamedButtons"], [])
        self.assertEqual(audit["exposedSvgs"], [])
        self.assertEqual(audit["statusAriaLive"], "polite")
        self.assertEqual(audit["boardRole"], "region")
        self.assertEqual(audit["slotsRole"], "list")
        self.assertTrue(all(r == "listitem" for r in audit["slotItemRoles"]))
        self.assertEqual(audit["winRole"], "dialog")
        self.assertEqual(audit["winLabelledBy"], "win-title")

        # Complete level and verify dialog moves focus to #btn-next-level
        tap_directions(self.page, sol[1:])
        click_go_and_wait_win(self.page)
        active_id = self.page.evaluate("() => document.activeElement ? document.activeElement.id : ''")
        self.assertEqual(active_id, "btn-next-level")

        self.assert_no_runtime_errors()


class TestTier5SoakAndSprites(MazeE2ETestCase):
    """15-level multi-world DOM/SVG-ID soak & Numberblock 2..7 + counter-flip verification."""

    def test_15_level_world_tour_dom_svg_id_soak_and_numberblock_counter_flip(self) -> None:
        self.open_game()

        visited_worlds: set[str] = set()
        numberblock_counts_seen: set[int] = set()
        saw_left_counter_flip = False

        # Choose Numberblock on levels that cover every move count 2..7 (L1=2, L3=3, L5=3 left, L6=4, L9=5, L12=6, L14=7)
        nb_levels = {1, 3, 5, 6, 9, 12, 14}
        other_chars = ("bunny", "dino", "astronaut")

        for level in range(1, 16):
            self.assertEqual(get_level_number(self.page), level)

            # Rotate characters while ensuring Numberblock covers all 2..7 lengths & left-facing levels
            desired_char = "numberblock" if level in nb_levels else other_chars[level % len(other_chars)]
            if get_player_state(self.page)["char"] != desired_char:
                self.page.locator(f"#char-{desired_char}").click()

            # Mid-tour shuffle on Level 7 to verify shuffle doesn't leak DOM nodes or duplicate SVG IDs
            if level == 7:
                self.page.locator("#btn-new-maze").click()
                wait_for_game_ready(self.page)

            world_id = self.page.locator("body").get_attribute("data-world")
            assert world_id is not None
            visited_worlds.add(world_id)

            board, sol = _solve_current_board(self.page)

            # Assert zero duplicate [id]s and bounded DOM child counts on every level
            dom_audit = self.page.evaluate(
                """() => {
                    const ids = Array.from(document.querySelectorAll('[id]')).map(el => el.id);
                    const seen = new Set();
                    const dups = [];
                    for (const id of ids) {
                        if (seen.has(id)) dups.push(id);
                        seen.add(id);
                    }
                    const nbText = document.querySelector('#player-sprite .numberling-text')?.textContent?.trim() || null;
                    const nbBlocks = document.querySelectorAll('#player-sprite .nb-block').length;
                    const facing = document.querySelector('#player-sprite')?.getAttribute('data-facing');
                    const flipEl = document.querySelector('#player-sprite .numberling-flip');
                    const flipTransform = flipEl ? getComputedStyle(flipEl).transform : null;
                    return {
                        dups,
                        backdropChildren: document.querySelector('#world-backdrop')?.children.length ?? -1,
                        ambientChildren: document.querySelector('#ambient-layer')?.children.length ?? -1,
                        spriteChildren: document.querySelector('#player-sprite')?.children.length ?? -1,
                        trailChildren: document.querySelector('#trail-layer')?.children.length ?? -1,
                        nbText,
                        nbBlocks,
                        facing,
                        flipTransform,
                    };
                }"""
            )
            self.assertEqual(dom_audit["dups"], [], f"Duplicate DOM/SVG IDs on L{level}: {dom_audit['dups']}")
            self.assertEqual(dom_audit["backdropChildren"], 1, f"L{level} #world-backdrop leak")
            self.assertEqual(dom_audit["ambientChildren"], 0, f"L{level} #ambient-layer leak")
            self.assertEqual(dom_audit["spriteChildren"], 1, f"L{level} #player-sprite leak")
            self.assertEqual(dom_audit["trailChildren"], 0, f"L{level} #trail-layer not cleared")

            if desired_char == "numberblock":
                self.assertEqual(dom_audit["nbText"], str(len(sol)), f"L{level} Numberblock numeral mismatch")
                self.assertEqual(dom_audit["nbBlocks"], len(sol), f"L{level} Numberblock block count mismatch")
                numberblock_counts_seen.add(len(sol))
                if dom_audit["facing"] == "left":
                    self.assertEqual(
                        dom_audit["flipTransform"],
                        "matrix(-1, 0, 0, 1, 0, 0)",
                        f"L{level} expected counter-flip on .numberling-flip when facing left",
                    )
                    saw_left_counter_flip = True

            # Complete the level (if Numberblock and left-move present, also verify flip during walk)
            press_key_directions(self.page, sol)
            if desired_char == "numberblock" and "left" in sol and not saw_left_counter_flip:
                self.page.keyboard.press("Enter")
                self.page.wait_for_function(
                    "() => document.querySelector('#player-sprite')?.getAttribute('data-facing') === 'left'",
                    timeout=8_000,
                )
                flip_during_walk = self.page.evaluate(
                    "() => getComputedStyle(document.querySelector('#player-sprite .numberling-flip')).transform"
                )
                self.assertEqual(flip_during_walk, "matrix(-1, 0, 0, 1, 0, 0)")
                saw_left_counter_flip = True
                self.page.wait_for_function(
                    "() => !document.querySelector('#win-overlay').hidden",
                    timeout=12_000,
                )
            else:
                click_go_and_wait_win(self.page, trigger_key="Enter")

            if level < 15:
                click_next_level_and_wait(self.page)

        self.assertEqual(visited_worlds, set(WORLD_ORDER))
        self.assertEqual(numberblock_counts_seen, {2, 3, 4, 5, 6, 7})
        self.assertTrue(saw_left_counter_flip, "Expected to verify Numberblock left-facing counter-flip")
        self.assertEqual(get_star_count(self.page), 15)
        self.assert_no_runtime_errors()


class TestTier5LandingScript(unittest.TestCase):
    """Verify scripts/render-landing.py scales custom --width/--height cleanly instead of cropping."""

    def test_render_landing_custom_dimensions_scales_full_composition(self) -> None:
        script_path = REPO_ROOT / "scripts" / "render-landing.py"
        with tempfile.TemporaryDirectory(prefix="maze_landing_t5_") as tmp_dir:
            out_path = Path(tmp_dir) / "landing_600x448.jpg"
            proc = subprocess.run(
                [
                    sys.executable,
                    str(script_path),
                    "--width",
                    "600",
                    "--height",
                    "448",
                    "--scale",
                    "1",
                    "--output",
                    str(out_path),
                ],
                cwd=str(REPO_ROOT),
                capture_output=True,
                text=True,
                timeout=45,
                check=False,
            )
            self.assertEqual(
                proc.returncode,
                0,
                f"render-landing.py failed:\nstdout={proc.stdout}\nstderr={proc.stderr}",
            )
            self.assertTrue(out_path.is_file(), "Scaled landing JPEG was not created")

            with Image.open(out_path) as img:
                img.load()
                self.assertEqual(img.format, "JPEG")
                self.assertEqual(img.mode, "RGB")
                self.assertEqual(img.size, (600, 448))
                self.assertFalse(bool(img.info.get("progressive", False)))

                # Inspect lower-right quadrant (where the big green GO! button sits when scaled, NOT cropped)
                # At 1200x896, the GO! button is near x=820..1130, y=680..790 -> scaled 0.5x: x=410..565, y=340..395
                green_pixels = 0
                for y in range(340, 405):
                    for x in range(410, 565):
                        r, g, b = img.getpixel((x, y))
                        if g > 140 and g > r + 40 and g > b + 40:
                            green_pixels += 1
                self.assertGreater(
                    green_pixels,
                    800,
                    f"Expected bright green GO! button pixels in scaled lower-right quadrant, found only {green_pixels}",
                )


if __name__ == "__main__":
    unittest.main()
