# 🧩 Little Steps Maze

A cozy spatial-memory maze adventure built for ages 3–4. Plan all arrow steps up front, press the big green **GO!** button, and watch animated friends hop, stomp, float, and bounce their way through world-themed mazes.

**Play Live:** [GitHub Pages](https://davtse15-alt.github.io/Maze-game/) · **Browse More Games:** [Playroom Hub](https://davtse15-alt.github.io/)

![Little Steps Maze](assets/maze-game.jpg)

## How to Play

1. **Trace the maze** — Look at the short corridor (**2 to 7 moves** on a `4×4`, `5×5`, or `6×6` grid).
2. **Plan steps up front** — Tap directional arrows to fill the numbered slots in **My Path**. Your character waits at the start so kids practice picturing the full path in their head.
3. **Press big green GO!** — Watch your character travel step-by-step, leaving character-themed footprints on the way to the goal treat.
4. **Gentle retry on bumps** — If a character bumps a wall or stops short of the goal, they do a playful **"Boing!"** wobble with dizzy stars, offer cheerful spoken encouragement, and hop cleanly back to Start with an empty path so kids can try the full sequence again.

## Characters

Switch between **4 expressive SVG characters** at any time. Every character has state-reactive faces (`idle`, `walking`, `bonk`, `celebrate`), directional lean/facing, custom footprints, and a unique walking animation:

| Character | Picker Label | Goal Treat | Footprint Trail | Animation & Detail |
| --- | --- | --- | --- | --- |
| **Bunny** | `Bunny` | Carrot | Paw print | Bouncy hop & floppy ears |
| **Dino** | `Dino` | Dino egg | 3-toed dino print | Playful stomp & swaying tail |
| **Astronaut** | `Astro` | Glowing star | Moon boot print | Buoyant moon-float & jetpack flame |
| **Numberblock** | `Blocks` | Golden crown | Mini-block tile | Rhythmic bounce & dynamic numeral (`2`–`7`) matching the maze's move count |

## World & Holiday Themes

Choose **🗺️ Tour** (`Auto`) to travel through all **5 worlds** across **15 handcrafted levels** (3 levels per world, progressing from 2 to 7 moves) followed by unlimited BFS-verified procedural mazes, or lock onto any favorite theme:

| World | Picker Label | Tagline | Skyline & Decor Highlights |
| --- | --- | --- | --- |
| 🎡 **London** | `London` | Big Ben & Red Buses | Big Ben, Tower Bridge, London Eye, red bus, phone boxes & drifting clouds |
| 🌉 **San Francisco** | `SF` | Golden Gate & Cable Cars | Golden Gate Bridge, Painted Ladies, sailboat, cable cars & coastal clouds |
| 🗽 **New York** | `NYC` | Lady Liberty & Yellow Cabs | Statue of Liberty, Empire State Building, Central Park & yellow taxis |
| 🌺 **Singapore** | `Singapore` | Supertrees & Sunny Gardens | Marina Bay Sands, glowing Supertrees, Merlion, orchids & sparkles |
| 🎅 **North Pole** | `North Pole` | Santa's Snowy Workshop | Aurora borealis, Santa's workshop, candy canes, snowy pines & gentle snowfall |

## Controls & Parent Settings

### Touch & Mouse
- **Directional D-Pad**: Big color-coded **Up**, **Down**, **Left**, and **Right** buttons
- **My Path**: **Undo** removes the last arrow; **Clear** empties all slots
- **Big Green GO!**: Runs the planned sequence (pulses when all slots are filled)
- **Stage & Header Helpers**: **New Maze** (shuffles a fresh BFS-verified layout), **Hear instructions again** speaker button, **Sound** mute toggle, **Character Picker**, and **World Picker**

### Keyboard
- `Arrow keys` or `W` / `A` / `S` / `D` — Queue a directional step
- `Backspace` — Undo the last queued step
- `Escape` — Clear all queued steps
- `Enter` or `Space` — Press **GO!** during planning or **Next Maze** after winning (focus-safe so focused toolbar buttons still activate normally)

### Parent Difficulty Picker
- **Auto**: Plays the 15 curated World Tour levels (`2` → `7` moves), then cycles `4` → `5` → `6` → `7` procedurally
- **2–3 (Easy)**: Procedural `4×4` mazes (2–3 moves)
- **4–5 (Medium)**: Procedural `5×5` mazes (4–5 moves)
- **6–7 (Hard)**: Procedural `6×6` mazes (6–7 moves)

Stars, selected character, world mode, difficulty, and sound mute preference save automatically in `localStorage` (`littleStepsMaze.v1`).

## Spoken Instructions & Audio

- **Pre-generated Voice Prompts**: **29 static ElevenLabs `.mp3` files** live in `assets/audio/voice/` (direction cues, move-count prompts for 2–7 steps, character greetings & cheers, world welcomes, and gentle bonk encouragement), generated with voice `cgSgspJ2msm6clMCkdW9` (`eleven_multilingual_v2`, `mp3_44100_128`). Playback uses single-channel interruption, first-gesture audio unlock for mobile/iframes, mute support that silences all sound and speech, and graceful browser `speechSynthesis` fallback when MP3 clips are missing or unavailable.
- **Zero-Latency Sound Effects**: Synthesized directly via the **Web Audio API** (pentatonic marimba taps, 4 character-specific footsteps, rubbery spring boing, and victory fanfare) — no external runtime API calls.

### Regenerating Voice Clips (Optional, Offline)
Validate the manifest without an API key:

```bash
node scripts/generate-audio.mjs --dry-run
```

Generate missing clips or overwrite existing clips using your own ElevenLabs key:

```bash
ELEVENLABS_API_KEY="your-key" node scripts/generate-audio.mjs
ELEVENLABS_API_KEY="your-key" node scripts/generate-audio.mjs --force
ELEVENLABS_API_KEY="your-key" node scripts/generate-audio.mjs --only=welcome,dir_up
```

> **Security:** Pass `ELEVENLABS_API_KEY` only via your shell environment at runtime. **Never** commit API keys or `.env` files to the repository.

## Regenerating the Landing Image

`assets/maze-game.jpg` (`1200×896`, 4:3 baseline RGB JPEG) is rendered completely offline from the game's real SVG modules (`src/sprites.js`, `src/themes.js`) using headless Playwright Chromium (`2×` supersampled) and Pillow (`LANCZOS`):

```bash
python3 scripts/render-landing.py
python3 scripts/render-landing.py --output /tmp/preview.jpg
```

## Running Locally & Testing

Little Steps Maze is a zero-build static vanilla ES-module web app using strictly relative asset paths.

### Local Dev Server
```bash
python3 -m http.server 4173
```
Open `http://localhost:4173/`.

### Unit Tests (Node.js built-in test runner, 71 tests)
```bash
node --test tests/unit/*.test.mjs
```

### End-to-End Tests (Python 3.12 + Playwright Chromium, 75 tests across Tiers 1–4)
```bash
python3 tests/e2e/runner.py --all
python3 tests/e2e/runner.py --tier 1   # also supports --tier 2, --tier 3, --tier 4
python3 tests/e2e/runner.py --list
```

## Playroom Hub & GitHub Pages

- **Live App**: `https://davtse15-alt.github.io/Maze-game/` (GitHub Pages serving root `index.html` from `main`)
- **Playroom Hub**: `https://davtse15-alt.github.io/` (tagged with topic `playroom`; embeds cleanly in Playroom's full-bleed iframe with `viewport-fit=cover` and strictly relative asset links)
