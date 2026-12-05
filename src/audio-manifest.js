/**
 * Canonical audio manifest for Little Steps Maze.
 * Defines all 49 spoken voice clips (ages 3-4 toddler-friendly scripts),
 * 4 optional ElevenLabs SFX prompts, and ElevenLabs TTS/SFX configuration.
 *
 * All asset paths are strictly relative (`./assets/audio/...`) so they work
 * identically locally and under GitHub Pages subpaths / Playroom iframes.
 */

export const ELEVENLABS_CONFIG = Object.freeze({
  defaultVoiceId: 'cgSgspJ2msm6clMCkdW9', // Jessica — Playful, Bright, Warm
  modelId: 'eleven_multilingual_v2',
  outputFormat: 'mp3_44100_128',
  voiceSettings: Object.freeze({
    stability: 0.48,
    similarity_boost: 0.78,
    style: 0.42,
    use_speaker_boost: true,
  }),
});

export const VOICE_CLIPS = Object.freeze({
  // Directions (4)
  dir_up: Object.freeze({
    file: './assets/audio/voice/dir_up.mp3',
    category: 'direction',
    text: 'Up!',
  }),
  dir_down: Object.freeze({
    file: './assets/audio/voice/dir_down.mp3',
    category: 'direction',
    text: 'Down!',
  }),
  dir_left: Object.freeze({
    file: './assets/audio/voice/dir_left.mp3',
    category: 'direction',
    text: 'Left!',
  }),
  dir_right: Object.freeze({
    file: './assets/audio/voice/dir_right.mp3',
    category: 'direction',
    text: 'Right!',
  }),

  // Prompts & Game Feedback (12)
  welcome: Object.freeze({
    file: './assets/audio/voice/welcome.mp3',
    category: 'prompt',
    text: 'Hi friend! Tap the arrows, then press the green Go button!',
  }),
  prompt_tap_2: Object.freeze({
    file: './assets/audio/voice/prompt_tap_2.mp3',
    category: 'prompt',
    text: 'Tap two arrows, then press Go!',
  }),
  prompt_tap_3: Object.freeze({
    file: './assets/audio/voice/prompt_tap_3.mp3',
    category: 'prompt',
    text: 'Tap three arrows, then press Go!',
  }),
  prompt_tap_4: Object.freeze({
    file: './assets/audio/voice/prompt_tap_4.mp3',
    category: 'prompt',
    text: 'Tap four arrows, then press Go!',
  }),
  prompt_tap_5: Object.freeze({
    file: './assets/audio/voice/prompt_tap_5.mp3',
    category: 'prompt',
    text: 'Tap five arrows, then press Go!',
  }),
  prompt_tap_6: Object.freeze({
    file: './assets/audio/voice/prompt_tap_6.mp3',
    category: 'prompt',
    text: 'Tap six arrows, then press Go!',
  }),
  prompt_tap_7: Object.freeze({
    file: './assets/audio/voice/prompt_tap_7.mp3',
    category: 'prompt',
    text: 'Tap seven arrows, then press Go!',
  }),
  prompt_press_go: Object.freeze({
    file: './assets/audio/voice/prompt_press_go.mp3',
    category: 'prompt',
    text: 'All set! Press the green Go button!',
  }),
  action_go: Object.freeze({
    file: './assets/audio/voice/action_go.mp3',
    category: 'action',
    text: 'Here we go!',
  }),
  bonk_wall: Object.freeze({
    file: './assets/audio/voice/bonk_wall.mp3',
    category: 'bonk',
    text: "Boing! Oops, a wall! Let's try again!",
  }),
  bonk_short: Object.freeze({
    file: './assets/audio/voice/bonk_short.mp3',
    category: 'bonk',
    text: "Almost there! Let's try again from the start!",
  }),
  win_generic: Object.freeze({
    file: './assets/audio/voice/win_generic.mp3',
    category: 'win',
    text: 'Yay! You did it! Great job!',
  }),

  // Characters & Character Celebrations (8)
  char_bunny: Object.freeze({
    file: './assets/audio/voice/char_bunny.mp3',
    category: 'character',
    text: "Hop, hop! I'm Bunny! Let's find my carrot!",
  }),
  char_dino: Object.freeze({
    file: './assets/audio/voice/char_dino.mp3',
    category: 'character',
    text: "Roar! I'm Dino! Let's find the dino egg!",
  }),
  char_astronaut: Object.freeze({
    file: './assets/audio/voice/char_astronaut.mp3',
    category: 'character',
    text: "Zoom! I'm Astronaut! Let's catch the star!",
  }),
  char_numberblock: Object.freeze({
    file: './assets/audio/voice/char_numberblock.mp3',
    category: 'character',
    text: "One, two, three! I'm Numberblock! Let's win the crown!",
  }),
  win_bunny: Object.freeze({
    file: './assets/audio/voice/win_bunny.mp3',
    category: 'win',
    text: 'Yum! Bunny got the carrot! Yay!',
  }),
  win_dino: Object.freeze({
    file: './assets/audio/voice/win_dino.mp3',
    category: 'win',
    text: 'Roar! Dino found the dino egg! Hooray!',
  }),
  win_astronaut: Object.freeze({
    file: './assets/audio/voice/win_astronaut.mp3',
    category: 'win',
    text: 'Blast off! Astronaut caught the star! Woo-hoo!',
  }),
  win_numberblock: Object.freeze({
    file: './assets/audio/voice/win_numberblock.mp3',
    category: 'win',
    text: 'One, two, three! Numberblock won the crown! Yay!',
  }),

  // Worlds (5)
  world_london: Object.freeze({
    file: './assets/audio/voice/world_london.mp3',
    category: 'world',
    text: 'Welcome to London! Look at Big Ben!',
  }),
  world_san_francisco: Object.freeze({
    file: './assets/audio/voice/world_san_francisco.mp3',
    category: 'world',
    text: 'Welcome to San Francisco! Look at the big red bridge!',
  }),
  world_new_york: Object.freeze({
    file: './assets/audio/voice/world_new_york.mp3',
    category: 'world',
    text: 'Welcome to New York! Look at the tall city!',
  }),
  world_singapore: Object.freeze({
    file: './assets/audio/voice/world_singapore.mp3',
    category: 'world',
    text: 'Welcome to Singapore! Look at the pretty gardens!',
  }),
  world_north_pole: Object.freeze({
    file: './assets/audio/voice/world_north_pole.mp3',
    category: 'world',
    text: "Ho, ho, ho! Welcome to Santa's North Pole!",
  }),

  // General Win Cheers (6)
  win_cheer_1: Object.freeze({
    file: './assets/audio/voice/win_cheer_1.mp3',
    category: 'win',
    text: 'Woohoo! Amazing job!',
  }),
  win_cheer_2: Object.freeze({
    file: './assets/audio/voice/win_cheer_2.mp3',
    category: 'win',
    text: 'Super duper! You found it!',
  }),
  win_cheer_3: Object.freeze({
    file: './assets/audio/voice/win_cheer_3.mp3',
    category: 'win',
    text: 'Hooray! What a smart path!',
  }),
  win_cheer_4: Object.freeze({
    file: './assets/audio/voice/win_cheer_4.mp3',
    category: 'win',
    text: 'Awesome! High five!',
  }),
  win_cheer_5: Object.freeze({
    file: './assets/audio/voice/win_cheer_5.mp3',
    category: 'win',
    text: "You're a maze superstar!",
  }),
  win_cheer_6: Object.freeze({
    file: './assets/audio/voice/win_cheer_6.mp3',
    category: 'win',
    text: 'Way to go, friend! Yay!',
  }),

  // Extra Character Wins (4)
  win_bunny_2: Object.freeze({
    file: './assets/audio/voice/win_bunny_2.mp3',
    category: 'win',
    text: 'Crunch, crunch! Happy bunny!',
  }),
  win_dino_2: Object.freeze({
    file: './assets/audio/voice/win_dino_2.mp3',
    category: 'win',
    text: 'Stomp, stomp! Dino loves the egg!',
  }),
  win_astronaut_2: Object.freeze({
    file: './assets/audio/voice/win_astronaut_2.mp3',
    category: 'win',
    text: 'Sparkle, sparkle! Space star!',
  }),
  win_numberblock_2: Object.freeze({
    file: './assets/audio/voice/win_numberblock_2.mp3',
    category: 'win',
    text: 'Ta-da! Shiny crown for Numberblock!',
  }),

  // GO! Exclamations (3)
  action_go_2: Object.freeze({
    file: './assets/audio/voice/action_go_2.mp3',
    category: 'action',
    text: 'Off we go!',
  }),
  action_go_3: Object.freeze({
    file: './assets/audio/voice/action_go_3.mp3',
    category: 'action',
    text: "Let's go!",
  }),
  action_go_4: Object.freeze({
    file: './assets/audio/voice/action_go_4.mp3',
    category: 'action',
    text: 'Zoom, zoom!',
  }),

  // Wall Bonk Variations (3)
  bonk_wall_2: Object.freeze({
    file: './assets/audio/voice/bonk_wall_2.mp3',
    category: 'bonk',
    text: 'Whoopsie! Bumpy wall! Try again!',
  }),
  bonk_wall_3: Object.freeze({
    file: './assets/audio/voice/bonk_wall_3.mp3',
    category: 'bonk',
    text: "Uh-oh! Bonk! You've got this!",
  }),
  bonk_wall_4: Object.freeze({
    file: './assets/audio/voice/bonk_wall_4.mp3',
    category: 'bonk',
    text: "Boing! Let's go a different way!",
  }),

  // Short Bonk Variations (2)
  bonk_short_2: Object.freeze({
    file: './assets/audio/voice/bonk_short_2.mp3',
    category: 'bonk',
    text: 'So close! One more try!',
  }),
  bonk_short_3: Object.freeze({
    file: './assets/audio/voice/bonk_short_3.mp3',
    category: 'bonk',
    text: "Good try! Let's try again!",
  }),

  // Press Go Prompt Variations (2)
  prompt_press_go_2: Object.freeze({
    file: './assets/audio/voice/prompt_press_go_2.mp3',
    category: 'prompt',
    text: 'Ready! Tap Go!',
  }),
  prompt_press_go_3: Object.freeze({
    file: './assets/audio/voice/prompt_press_go_3.mp3',
    category: 'prompt',
    text: 'Now press the green Go button!',
  }),
});

export const SFX_CLIPS = Object.freeze({
  boing: Object.freeze({
    file: './assets/audio/sfx/boing.mp3',
    durationSeconds: 0.7,
    promptInfluence: 0.5,
    prompt:
      'Playful gentle cartoon rubber spring boing wobble sound, soft friendly comedic bounce for a toddler puzzle game, warm and cheerful, no harsh noise',
  }),
  win: Object.freeze({
    file: './assets/audio/sfx/win.mp3',
    durationSeconds: 1.6,
    promptInfluence: 0.5,
    prompt:
      'Cheerful bright children game victory fanfare, sparkling xylophone and marimba ascending major arpeggio with magical twinkle chimes, joyful and warm',
  }),
  go: Object.freeze({
    file: './assets/audio/sfx/go.mp3',
    durationSeconds: 0.6,
    promptInfluence: 0.5,
    prompt:
      'Happy upbeat two-note marimba start chime for a kids game, crisp warm wooden pop rising enthusiastically',
  }),
  step: Object.freeze({
    file: './assets/audio/sfx/step.mp3',
    durationSeconds: 0.5,
    promptInfluence: 0.5,
    prompt:
      'Soft cute cartoon tip-toe footstep pop sound, gentle plush wooden xylophone tap for a friendly character walking in a children maze game',
  }),
});

export const VOICE_CLIP_KEYS = Object.freeze(Object.keys(VOICE_CLIPS));
export const SFX_CLIP_KEYS = Object.freeze(Object.keys(SFX_CLIPS));

/**
 * Whether pre-generated static SFX MP3 files (`assets/audio/sfx/*.mp3`) are
 * bundled in the repository. Set to `false` when only TTS voice clips are
 * generated so `SoundEngine` uses instant Web Audio SFX synthesis without
 * issuing 404 network requests for absent SFX MP3s.
 */
export const SFX_ASSETS_GENERATED = false;

/**
 * Normalize a world ID (e.g. 'san-francisco' or 'world_san_francisco')
 * into a canonical VOICE_CLIPS world key, or null if unknown.
 */
export function getWorldClipKey(worldId, clips = VOICE_CLIPS) {
  if (typeof worldId !== 'string') return null;
  const safeClips = clips && typeof clips === 'object' ? clips : VOICE_CLIPS;
  const normalized = worldId.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!normalized) return null;
  const key = normalized.startsWith('world_') ? normalized : `world_${normalized}`;
  return Object.prototype.hasOwnProperty.call(safeClips, key) ? key : null;
}

/**
 * Map a target move count into `prompt_tap_2`..`prompt_tap_7`, or `'welcome'`
 * when no finite move count is supplied. Safely handles arbitrary fuzz inputs
 * (including Symbol, Object.create(null), ±Infinity, and NaN) without throwing.
 */
export function getPromptTapClipKey(moveCount, clips = VOICE_CLIPS) {
  const safeClips = clips && typeof clips === 'object' ? clips : VOICE_CLIPS;
  let numeric = NaN;
  if (typeof moveCount === 'number') {
    numeric = moveCount;
  } else if (typeof moveCount === 'string') {
    const trimmed = moveCount.trim();
    if (trimmed !== '') {
      numeric = Number(trimmed);
    }
  }
  if (!Number.isFinite(numeric)) {
    return 'welcome';
  }
  const clamped = Math.max(2, Math.min(7, Math.round(numeric)));
  const key = `prompt_tap_${clamped}`;
  return Object.prototype.hasOwnProperty.call(safeClips, key) ? key : 'welcome';
}

/**
 * Resolve a character ID into its celebration voice clip key, falling back
 * to `'win_generic'`.
 */
export function getCharacterWinClipKey(charId, clips = VOICE_CLIPS) {
  const safeClips = clips && typeof clips === 'object' ? clips : VOICE_CLIPS;
  if (typeof charId === 'string') {
    const normalized = charId.trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (normalized) {
      const key = normalized.startsWith('win_') ? normalized : `win_${normalized}`;
      if (Object.prototype.hasOwnProperty.call(safeClips, key)) {
        return key;
      }
    }
  }
  return 'win_generic';
}

/**
 * Normalize a direction string (`'up'|'down'|'left'|'right'`) into a canonical
 * VOICE_CLIPS direction key, or null if invalid.
 */
export function getDirectionClipKey(dir, clips = VOICE_CLIPS) {
  if (typeof dir !== 'string') return null;
  const safeClips = clips && typeof clips === 'object' ? clips : VOICE_CLIPS;
  const normalized = dir.trim().toLowerCase();
  if (!normalized) return null;
  const key = normalized.startsWith('dir_') ? normalized : `dir_${normalized}`;
  return Object.prototype.hasOwnProperty.call(safeClips, key) ? key : null;
}
