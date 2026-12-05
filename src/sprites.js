/**
 * Articulated storybook SVG characters, goal treats, and directional footprints
 * for Little Steps Maze.
 *
 * Implements Interface Contract #1 (PROJECT.md):
 * - Exports: CHARACTER_ORDER, CHARACTERS, getSpriteMarkup, getGoalMarkup,
 *   getTrailMarkup, getArrowIconSvg
 * - Every character SVG (viewBox="0 0 100 100") includes .ground-shadow,
 *   .body-group, .leg-left, .leg-right, .arm-left, .arm-right, character-specific
 *   articulated groups, and all 4 state-reactive faces (.face-idle with .eye-blink,
 *   .face-walking, .face-bonk, .face-celebrate).
 * - All SVG <defs> IDs are uniquely prefixed and instance-scoped in getSpriteMarkup()
 *   so .char-preview, #player-sprite, .goal-item, and #trail-layer never collide.
 */

export const CHARACTER_ORDER = Object.freeze([
  'bunny',
  'dino',
  'astronaut',
  'numberblock',
]);

const VALID_CHAR_IDS = new Set(CHARACTER_ORDER);

const DIR_ANGLES = Object.freeze({
  up: 0,
  right: 90,
  down: 180,
  left: 270,
});

const ARROW_PATHS = Object.freeze({
  up: '<line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/>',
  down: '<line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/>',
  left: '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
  right: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
});

let spriteInstanceSeq = 0;

function resolveCharId(charId) {
  return typeof charId === 'string' && VALID_CHAR_IDS.has(charId)
    ? charId
    : 'bunny';
}

function resolveDir(dir) {
  const normalized = typeof dir === 'string' ? dir.trim().toLowerCase() : '';
  return Object.prototype.hasOwnProperty.call(DIR_ANGLES, normalized)
    ? normalized
    : 'up';
}

function resolveNumberValue(raw) {
  if (typeof raw !== 'number' && typeof raw !== 'string') {
    return 3;
  }
  if (typeof raw === 'string' && raw.trim() === '') {
    return 3;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    return 3;
  }
  return Math.min(7, Math.max(2, Math.round(parsed)));
}

function resolveArrowSize(size) {
  if (typeof size !== 'number' && typeof size !== 'string') {
    return 28;
  }
  if (typeof size === 'string' && size.trim() === '') {
    return 28;
  }
  const parsed = Number(size);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 28;
}

function resolveInstancePrefix(charId, options) {
  const opts = options && typeof options === 'object' ? options : {};
  if (typeof opts.idPrefix === 'string') {
    const cleaned = opts.idPrefix.trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (/[a-zA-Z0-9]/.test(cleaned)) {
      return /^[a-zA-Z]/.test(cleaned) ? cleaned : `s-${cleaned}`;
    }
  }
  spriteInstanceSeq += 1;
  return `sprite-${charId}-i${spriteInstanceSeq}`;
}

/* ==========================================================================
   Character Sprite Builders (viewBox="0 0 100 100")
   ========================================================================== */

function buildBunnySprite(prefix) {
  const furId = `${prefix}-fur`;
  const furBackId = `${prefix}-fur-back`;
  const earPinkId = `${prefix}-ear-pink`;
  const bellyId = `${prefix}-belly`;
  const ribbonId = `${prefix}-ribbon`;

  return `
    <svg class="sprite-svg sprite-bunny" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id="${furId}" x1="25%" y1="5%" x2="75%" y2="95%">
          <stop offset="0%" stop-color="#fffef9" />
          <stop offset="100%" stop-color="#f7e5cf" />
        </linearGradient>
        <linearGradient id="${furBackId}" x1="20%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stop-color="#eed7bc" />
          <stop offset="100%" stop-color="#dfc09e" />
        </linearGradient>
        <linearGradient id="${earPinkId}" x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stop-color="#ffc4d4" />
          <stop offset="100%" stop-color="#ff8fab" />
        </linearGradient>
        <radialGradient id="${bellyId}" cx="50%" cy="42%" r="60%">
          <stop offset="0%" stop-color="#fff5f8" />
          <stop offset="100%" stop-color="#ffd7e3" />
        </radialGradient>
        <linearGradient id="${ribbonId}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#ff758f" />
          <stop offset="100%" stop-color="#e04867" />
        </linearGradient>
      </defs>

      <ellipse class="ground-shadow" cx="50" cy="90" rx="23" ry="6" fill="rgba(34, 24, 18, 0.22)" />

      <g class="body-group">
        <!-- Fluffy 3-Puff Cotton Tail -->
        <g class="tail-group">
          <circle cx="24" cy="64" r="6.2" fill="#fffdf8" stroke="#664935" stroke-width="2.4" />
          <circle cx="22" cy="70" r="5.5" fill="#fffdf8" stroke="#664935" stroke-width="2.4" />
          <circle cx="28" cy="68" r="6.6" fill="#fffef9" stroke="#664935" stroke-width="2.4" />
          <circle cx="26.5" cy="66.5" r="4.6" fill="#ffffff" />
        </g>

        <!-- Legs & Paws -->
        <g class="leg-left">
          <rect x="35" y="69" width="12" height="17" rx="6" fill="url(#${furBackId})" stroke="#664935" stroke-width="2.5" />
          <ellipse cx="42.5" cy="86" rx="8.5" ry="4.6" fill="url(#${furId})" stroke="#664935" stroke-width="2.4" />
          <ellipse cx="45" cy="86" rx="3" ry="1.8" fill="#ffb3c6" />
        </g>
        <g class="leg-right">
          <rect x="53" y="69" width="12" height="17" rx="6" fill="url(#${furId})" stroke="#664935" stroke-width="2.5" />
          <ellipse cx="60.5" cy="86" rx="8.5" ry="4.6" fill="url(#${furId})" stroke="#664935" stroke-width="2.4" />
          <ellipse cx="63" cy="86" rx="3" ry="1.8" fill="#ffb3c6" />
        </g>

        <!-- Back Arm -->
        <g class="arm-left">
          <rect x="24" y="52" width="11.5" height="17" rx="5.7" fill="url(#${furBackId})" stroke="#664935" stroke-width="2.4" />
        </g>

        <!-- Plump Torso & Cozy Belly -->
        <ellipse cx="50" cy="65" rx="20" ry="17.5" fill="url(#${furId})" stroke="#664935" stroke-width="2.8" />
        <ellipse cx="52" cy="67" rx="11.5" ry="11" fill="url(#${bellyId})" />

        <!-- Coral Storybook Neck Bow (crisp contrast on snowy/light tiles) -->
        <path d="M49 52 L39 48 C37 51 37 55 39 58 L49 54 Z" fill="url(#${ribbonId})" stroke="#7c2036" stroke-width="2" stroke-linejoin="round" />
        <path d="M51 52 L61 48 C63 51 63 55 61 58 L51 54 Z" fill="url(#${ribbonId})" stroke="#7c2036" stroke-width="2" stroke-linejoin="round" />
        <circle cx="50" cy="53" r="3.4" fill="#ff94aa" stroke="#7c2036" stroke-width="2" />

        <!-- Front Arm -->
        <g class="arm-right">
          <rect x="64.5" y="52" width="11.5" height="17" rx="5.7" fill="url(#${furId})" stroke="#664935" stroke-width="2.4" />
        </g>

        <!-- Head & Articulated Ears -->
        <g class="head-group">
          <g class="ears-group">
            <g class="ear-left">
              <ellipse cx="39" cy="19" rx="7.6" ry="16.5" transform="rotate(-11 39 19)" fill="url(#${furId})" stroke="#664935" stroke-width="2.6" />
              <ellipse cx="39.5" cy="20" rx="3.9" ry="10.8" transform="rotate(-11 39.5 20)" fill="url(#${earPinkId})" />
            </g>
            <g class="ear-right">
              <ellipse cx="61" cy="19" rx="7.6" ry="16.5" transform="rotate(11 61 19)" fill="url(#${furId})" stroke="#664935" stroke-width="2.6" />
              <ellipse cx="60.5" cy="20" rx="3.9" ry="10.8" transform="rotate(11 60.5 20)" fill="url(#${earPinkId})" />
            </g>
          </g>

          <!-- Head Base -->
          <ellipse cx="50" cy="39" rx="19.5" ry="18" fill="url(#${furId})" stroke="#664935" stroke-width="2.8" />
          <path d="M39 27 Q50 22 60 27" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" opacity="0.7" />

          <!-- Face: Idle -->
          <g class="face-idle">
            <ellipse cx="37.5" cy="43.5" rx="4.4" ry="2.7" fill="#ff9eb5" opacity="0.78" />
            <ellipse cx="64.5" cy="43.5" rx="4.4" ry="2.7" fill="#ff9eb5" opacity="0.78" />
            <g class="eye-blink">
              <circle cx="43.5" cy="37" r="3.6" fill="#3a2820" />
              <circle cx="44.7" cy="35.6" r="1.35" fill="#ffffff" />
              <circle cx="42.4" cy="38.2" r="0.65" fill="#ffffff" />
              <circle cx="58.5" cy="37" r="3.6" fill="#3a2820" />
              <circle cx="59.7" cy="35.6" r="1.35" fill="#ffffff" />
              <circle cx="57.4" cy="38.2" r="0.65" fill="#ffffff" />
            </g>
            <ellipse cx="51" cy="42" rx="3.2" ry="2.3" fill="#ff7494" />
            <path d="M46.5 46 Q49 49 51 46.5 Q53 49 55.5 46" fill="none" stroke="#3a2820" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
          </g>

          <!-- Face: Walking (eager bright expression) -->
          <g class="face-walking" display="none">
            <ellipse cx="37.5" cy="43.5" rx="4.6" ry="2.8" fill="#ff96b0" opacity="0.85" />
            <ellipse cx="64.5" cy="43.5" rx="4.6" ry="2.8" fill="#ff96b0" opacity="0.85" />
            <path d="M40 31.5 Q43.5 29.5 47 31.5" fill="none" stroke="#664935" stroke-width="1.9" stroke-linecap="round" />
            <path d="M55 31.5 Q58.5 29.5 62 31.5" fill="none" stroke="#664935" stroke-width="1.9" stroke-linecap="round" />
            <circle cx="44.2" cy="37" r="3.8" fill="#3a2820" />
            <circle cx="45.6" cy="35.5" r="1.45" fill="#ffffff" />
            <circle cx="59.2" cy="37" r="3.8" fill="#3a2820" />
            <circle cx="60.6" cy="35.5" r="1.45" fill="#ffffff" />
            <ellipse cx="51.5" cy="41.8" rx="3.2" ry="2.3" fill="#ff7494" />
            <path d="M46.5 45.5 Q51.5 52 56.5 45.5 Z" fill="#ff7d9b" stroke="#3a2820" stroke-width="2" stroke-linejoin="round" />
          </g>

          <!-- Face: Bonk (gentle playful squeezed eyes) -->
          <g class="face-bonk" display="none">
            <ellipse cx="37" cy="43.5" rx="5" ry="3.2" fill="#ff85a2" opacity="0.88" />
            <ellipse cx="65" cy="43.5" rx="5" ry="3.2" fill="#ff85a2" opacity="0.88" />
            <polyline points="40,34.5 45.5,37.5 40,40.5" fill="none" stroke="#3a2820" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
            <polyline points="62,34.5 56.5,37.5 62,40.5" fill="none" stroke="#3a2820" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
            <ellipse cx="51" cy="42" rx="3" ry="2.1" fill="#ff7494" />
            <circle cx="51" cy="47.8" r="2.7" fill="#ff8ea8" stroke="#3a2820" stroke-width="2" />
          </g>

          <!-- Face: Celebrate (joyful laughing arcs) -->
          <g class="face-celebrate" display="none">
            <ellipse cx="37" cy="43" rx="5" ry="3" fill="#ff8ea8" opacity="0.9" />
            <ellipse cx="65" cy="43" rx="5" ry="3" fill="#ff8ea8" opacity="0.9" />
            <path d="M39.5 38 Q43.5 32.5 47.5 38" fill="none" stroke="#3a2820" stroke-width="2.8" stroke-linecap="round" />
            <path d="M54.5 38 Q58.5 32.5 62.5 38" fill="none" stroke="#3a2820" stroke-width="2.8" stroke-linecap="round" />
            <ellipse cx="51" cy="41.8" rx="3.2" ry="2.2" fill="#ff7494" />
            <path d="M45 45.2 Q51 53.5 57 45.2 Z" fill="#ff6b8d" stroke="#3a2820" stroke-width="2" stroke-linejoin="round" />
          </g>
        </g>
      </g>
    </svg>
  `.trim();
}

function buildDinoSprite(prefix) {
  const skinId = `${prefix}-skin`;
  const skinBackId = `${prefix}-skin-back`;
  const bellyId = `${prefix}-belly`;
  const spikeId = `${prefix}-spike`;

  return `
    <svg class="sprite-svg sprite-dino" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id="${skinId}" x1="20%" y1="5%" x2="80%" y2="95%">
          <stop offset="0%" stop-color="#7ce082" />
          <stop offset="100%" stop-color="#45b553" />
        </linearGradient>
        <linearGradient id="${skinBackId}" x1="20%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stop-color="#4ba856" />
          <stop offset="100%" stop-color="#33853d" />
        </linearGradient>
        <linearGradient id="${bellyId}" x1="30%" y1="0%" x2="70%" y2="100%">
          <stop offset="0%" stop-color="#fff6b8" />
          <stop offset="100%" stop-color="#ffe278" />
        </linearGradient>
        <linearGradient id="${spikeId}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#ffae42" />
          <stop offset="100%" stop-color="#ef7315" />
        </linearGradient>
      </defs>

      <ellipse class="ground-shadow" cx="50" cy="90" rx="24" ry="6" fill="rgba(22, 34, 22, 0.24)" />

      <g class="body-group">
        <!-- Expressive Tail with Orange Spikes -->
        <g class="tail-group">
          <polygon points="18,60 11,53 22,55" fill="url(#${spikeId})" stroke="#994408" stroke-width="1.9" stroke-linejoin="round" />
          <polygon points="27,59 22,51 31,55" fill="url(#${spikeId})" stroke="#994408" stroke-width="1.9" stroke-linejoin="round" />
          <path d="M35 69 Q13 74 12 58 Q21 61 33 57 Z" fill="url(#${skinId})" stroke="#1f5929" stroke-width="2.6" stroke-linejoin="round" />
        </g>

        <!-- Torso Back Spikes -->
        <polygon points="30,45 20,49 29,55" fill="url(#${spikeId})" stroke="#994408" stroke-width="2.1" stroke-linejoin="round" />
        <polygon points="30,57 21,62 31,66" fill="url(#${spikeId})" stroke="#994408" stroke-width="2.1" stroke-linejoin="round" />

        <!-- Chunky Stompy Legs -->
        <g class="leg-left">
          <rect x="35" y="69" width="13" height="17" rx="6" fill="url(#${skinBackId})" stroke="#1f5929" stroke-width="2.6" />
          <ellipse cx="43.5" cy="86" rx="8.6" ry="4.7" fill="url(#${skinId})" stroke="#1f5929" stroke-width="2.4" />
          <circle cx="48.5" cy="86.5" r="1.7" fill="#fff6c7" />
          <circle cx="51" cy="85.2" r="1.4" fill="#fff6c7" />
        </g>
        <g class="leg-right">
          <rect x="53" y="69" width="13" height="17" rx="6" fill="url(#${skinId})" stroke="#1f5929" stroke-width="2.6" />
          <ellipse cx="61.5" cy="86" rx="8.6" ry="4.7" fill="url(#${skinId})" stroke="#1f5929" stroke-width="2.4" />
          <circle cx="66.5" cy="86.5" r="1.7" fill="#fff6c7" />
          <circle cx="69" cy="85.2" r="1.4" fill="#fff6c7" />
        </g>

        <!-- Little Back Arm -->
        <g class="arm-left">
          <rect x="29" y="54" width="10.5" height="12" rx="5.2" fill="url(#${skinBackId})" stroke="#1f5929" stroke-width="2.3" />
        </g>

        <!-- Torso & Sunny Striped Belly -->
        <ellipse cx="50" cy="62" rx="20.5" ry="18.5" fill="url(#${skinId})" stroke="#1f5929" stroke-width="2.8" />
        <ellipse cx="56" cy="64" rx="12" ry="13" fill="url(#${bellyId})" />
        <path d="M49 58 Q56 60 63 58" fill="none" stroke="#e8bd4c" stroke-width="1.8" stroke-linecap="round" />
        <path d="M48 65 Q56 67 64 65" fill="none" stroke="#e8bd4c" stroke-width="1.8" stroke-linecap="round" />
        <path d="M50 71 Q56 73 62 71" fill="none" stroke="#e8bd4c" stroke-width="1.8" stroke-linecap="round" />

        <!-- Little Front Arm -->
        <g class="arm-right">
          <rect x="64" y="54" width="12.5" height="10.5" rx="5.2" fill="url(#${skinId})" stroke="#1f5929" stroke-width="2.3" />
        </g>

        <!-- Articulated Head Group with Crown Spikes -->
        <g class="head-group">
          <polygon points="36,24 27,21 32,31" fill="url(#${spikeId})" stroke="#994408" stroke-width="2.1" stroke-linejoin="round" />
          <polygon points="44,19 38,12 48,18" fill="url(#${spikeId})" stroke="#994408" stroke-width="2.1" stroke-linejoin="round" />
          <polygon points="32,33 23,36 31,42" fill="url(#${spikeId})" stroke="#994408" stroke-width="2.1" stroke-linejoin="round" />

          <ellipse cx="54" cy="36" rx="21" ry="17" fill="url(#${skinId})" stroke="#1f5929" stroke-width="2.8" />
          <path d="M43 24 Q55 20 65 25" fill="none" stroke="#bdf5bf" stroke-width="2.4" stroke-linecap="round" opacity="0.7" />
          <!-- Cute Spots & Nostril -->
          <circle cx="40" cy="30" r="3" fill="#3a9d46" />
          <circle cx="45" cy="24.5" r="2.2" fill="#3a9d46" />
          <circle cx="70" cy="35" r="1.4" fill="#1f5929" />

          <!-- Face: Idle -->
          <g class="face-idle">
            <ellipse cx="66.5" cy="40" rx="4.2" ry="2.6" fill="#ff9eb5" opacity="0.78" />
            <g class="eye-blink">
              <circle cx="50.5" cy="33" r="3.8" fill="#1d2f1e" />
              <circle cx="51.8" cy="31.6" r="1.4" fill="#ffffff" />
              <circle cx="49.5" cy="34.2" r="0.65" fill="#ffffff" />
              <circle cx="63.5" cy="33" r="3.8" fill="#1d2f1e" />
              <circle cx="64.8" cy="31.6" r="1.4" fill="#ffffff" />
              <circle cx="62.5" cy="34.2" r="0.65" fill="#ffffff" />
            </g>
            <path d="M51 42 Q60 47.5 69 42" fill="none" stroke="#1d2f1e" stroke-width="2.5" stroke-linecap="round" />
          </g>

          <!-- Face: Walking (playful chompy grin with tiny baby teeth) -->
          <g class="face-walking" display="none">
            <ellipse cx="67" cy="40" rx="4.4" ry="2.7" fill="#ff95b0" opacity="0.85" />
            <path d="M47 28 Q50.5 26 54 28" fill="none" stroke="#1f5929" stroke-width="1.9" stroke-linecap="round" />
            <path d="M60 28 Q63.5 26 67 28" fill="none" stroke="#1f5929" stroke-width="1.9" stroke-linecap="round" />
            <circle cx="51.2" cy="33" r="3.9" fill="#1d2f1e" />
            <circle cx="52.6" cy="31.5" r="1.45" fill="#ffffff" />
            <circle cx="64.2" cy="33" r="3.9" fill="#1d2f1e" />
            <circle cx="65.6" cy="31.5" r="1.45" fill="#ffffff" />
            <path d="M50 41 Q60 50.5 70 41 Z" fill="#e65c7b" stroke="#1d2f1e" stroke-width="2.2" stroke-linejoin="round" />
            <polygon points="54,41.6 56.5,45 59,41.6" fill="#ffffff" />
            <polygon points="62,41.6 64.5,45 67,41.6" fill="#ffffff" />
          </g>

          <!-- Face: Bonk (squeezed > < eyes + surprised o) -->
          <g class="face-bonk" display="none">
            <ellipse cx="66.5" cy="40.5" rx="4.8" ry="3" fill="#ff84a0" opacity="0.9" />
            <polyline points="47,30.5 52.5,33.5 47,36.5" fill="none" stroke="#1d2f1e" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round" />
            <polyline points="67,30.5 61.5,33.5 67,36.5" fill="none" stroke="#1d2f1e" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round" />
            <circle cx="60" cy="44" r="3.1" fill="#ff8ca6" stroke="#1d2f1e" stroke-width="2.1" />
          </g>

          <!-- Face: Celebrate (happy ^ ^ eyes + wide joyful grin) -->
          <g class="face-celebrate" display="none">
            <ellipse cx="67" cy="40" rx="5" ry="3" fill="#ff8ca6" opacity="0.9" />
            <path d="M46.5 34.5 Q50.5 29 54.5 34.5" fill="none" stroke="#1d2f1e" stroke-width="2.8" stroke-linecap="round" />
            <path d="M59.5 34.5 Q63.5 29 67.5 34.5" fill="none" stroke="#1d2f1e" stroke-width="2.8" stroke-linecap="round" />
            <path d="M50 40.5 Q60 51.5 70 40.5 Z" fill="#ff6b8d" stroke="#1d2f1e" stroke-width="2.2" stroke-linejoin="round" />
          </g>
        </g>
      </g>
    </svg>
  `.trim();
}

function buildAstronautSprite(prefix) {
  const suitId = `${prefix}-suit`;
  const suitBackId = `${prefix}-suit-back`;
  const visorId = `${prefix}-visor`;
  const accentId = `${prefix}-accent`;
  const flameId = `${prefix}-flame`;

  return `
    <svg class="sprite-svg sprite-astronaut" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id="${suitId}" x1="20%" y1="5%" x2="80%" y2="95%">
          <stop offset="0%" stop-color="#ffffff" />
          <stop offset="100%" stop-color="#dbe7fc" />
        </linearGradient>
        <linearGradient id="${suitBackId}" x1="20%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stop-color="#c7d9f7" />
          <stop offset="100%" stop-color="#afc6ec" />
        </linearGradient>
        <linearGradient id="${visorId}" x1="15%" y1="0%" x2="85%" y2="100%">
          <stop offset="0%" stop-color="#15254d" />
          <stop offset="100%" stop-color="#2c4c8e" />
        </linearGradient>
        <linearGradient id="${accentId}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#ff7373" />
          <stop offset="100%" stop-color="#df4242" />
        </linearGradient>
        <linearGradient id="${flameId}" x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stop-color="#fff4a3" />
          <stop offset="50%" stop-color="#ff8c2b" />
          <stop offset="100%" stop-color="#ff4d4d" />
        </linearGradient>
      </defs>

      <ellipse class="ground-shadow" cx="50" cy="91" rx="22" ry="5.5" fill="rgba(16, 26, 52, 0.28)" />

      <g class="body-group">
        <!-- Jetpack & Thruster Flame (hidden by default via presentation attribute opacity="0") -->
        <g class="jetpack-group">
          <g class="jetpack-flame" opacity="0">
            <path d="M22.5 72 Q27.5 94 32.5 72 Q27.5 78 22.5 72 Z" fill="url(#${flameId})" />
            <path d="M25 72 Q27.5 85 30 72 Z" fill="#fffbe0" />
          </g>
          <rect x="20.5" y="47" width="14.5" height="24.5" rx="6" fill="url(#${suitBackId})" stroke="#2d436e" stroke-width="2.6" />
          <rect x="22" y="54" width="11.5" height="4" rx="2" fill="url(#${accentId})" />
          <rect x="22.5" y="69.5" width="10.5" height="4" rx="1.8" fill="#5e76a6" stroke="#2d436e" stroke-width="1.8" />
        </g>

        <!-- Legs & Moon Boots -->
        <g class="leg-left">
          <rect x="35" y="69" width="13" height="16.5" rx="5.5" fill="url(#${suitBackId})" stroke="#2d436e" stroke-width="2.5" />
          <rect x="33.5" y="80.5" width="16.5" height="8.5" rx="4.2" fill="url(#${accentId})" stroke="#8c2323" stroke-width="2.2" />
          <line x1="36.5" y1="86.5" x2="47" y2="86.5" stroke="#fff4f4" stroke-width="1.8" stroke-linecap="round" />
        </g>
        <g class="leg-right">
          <rect x="53" y="69" width="13" height="16.5" rx="5.5" fill="url(#${suitId})" stroke="#2d436e" stroke-width="2.5" />
          <rect x="51.5" y="80.5" width="16.5" height="8.5" rx="4.2" fill="url(#${accentId})" stroke="#8c2323" stroke-width="2.2" />
          <line x1="54.5" y1="86.5" x2="65" y2="86.5" stroke="#fff4f4" stroke-width="1.8" stroke-linecap="round" />
        </g>

        <!-- Back Arm -->
        <g class="arm-left">
          <rect x="24.5" y="51" width="11" height="18.5" rx="5.5" fill="url(#${suitBackId})" stroke="#2d436e" stroke-width="2.4" />
          <circle cx="30" cy="69" r="4.6" fill="url(#${accentId})" stroke="#8c2323" stroke-width="2" />
        </g>

        <!-- Spacesuit Torso & Control Panel -->
        <rect x="33" y="48" width="34" height="26.5" rx="13" fill="url(#${suitId})" stroke="#2d436e" stroke-width="2.8" />
        <rect x="40.5" y="54" width="19" height="11.5" rx="4" fill="#d8e6fc" stroke="#4f6796" stroke-width="2" />
        <circle cx="45.5" cy="59.8" r="2.2" fill="#ff5c5c" />
        <circle cx="50.5" cy="59.8" r="2.2" fill="#ffd23f" />
        <circle cx="55.5" cy="59.8" r="2.2" fill="#2ec4b6" />

        <!-- Front Arm -->
        <g class="arm-right">
          <rect x="64.5" y="51" width="11" height="18.5" rx="5.5" fill="url(#${suitId})" stroke="#2d436e" stroke-width="2.4" />
          <circle cx="70" cy="69" r="4.6" fill="url(#${accentId})" stroke="#8c2323" stroke-width="2" />
        </g>

        <!-- Helmet, Antenna & Visor HUD Faces -->
        <g class="head-group">
          <g class="ears-group antenna-group">
            <line x1="50" y1="16" x2="50" y2="8" stroke="#4f6796" stroke-width="3" stroke-linecap="round" />
            <circle cx="50" cy="6.8" r="4.2" fill="#ffd23f" stroke="#b87908" stroke-width="2" />
            <circle cx="48.8" cy="5.6" r="1.2" fill="#ffffff" />
          </g>

          <!-- Helmet Side Ear Pods -->
          <rect x="27" y="29" width="5.5" height="10" rx="2.7" fill="url(#${accentId})" stroke="#2d436e" stroke-width="2" />
          <rect x="67.5" y="29" width="5.5" height="10" rx="2.7" fill="url(#${accentId})" stroke="#2d436e" stroke-width="2" />

          <!-- Main Helmet Shell -->
          <circle cx="50" cy="34" r="20" fill="url(#${suitId})" stroke="#2d436e" stroke-width="2.8" />
          <!-- Cosmic Visor -->
          <rect x="34" y="22.5" width="33" height="21.5" rx="10.5" fill="url(#${visorId})" stroke="#132042" stroke-width="2.4" />
          <g class="visor-glint">
            <path d="M39 26.8 Q44 24.5 50 25.8" fill="none" stroke="#9ad4ff" stroke-width="2.5" stroke-linecap="round" opacity="0.78" />
            <circle cx="61" cy="26.5" r="1.4" fill="#d9f0ff" opacity="0.85" />
          </g>

          <!-- Face: Idle -->
          <g class="face-idle">
            <ellipse cx="40.5" cy="37.5" rx="3.3" ry="2" fill="#ff8fab" opacity="0.58" />
            <ellipse cx="62" cy="37.5" rx="3.3" ry="2" fill="#ff8fab" opacity="0.58" />
            <g class="eye-blink">
              <circle cx="44.5" cy="33" r="3.2" fill="#ffffff" />
              <circle cx="45.4" cy="32" r="1.1" fill="#9de8ff" />
              <circle cx="57.5" cy="33" r="3.2" fill="#ffffff" />
              <circle cx="58.4" cy="32" r="1.1" fill="#9de8ff" />
            </g>
            <path d="M46.5 38.2 Q51 42 55.5 38.2" fill="none" stroke="#ffd644" stroke-width="2.4" stroke-linecap="round" />
          </g>

          <!-- Face: Walking (excited star-gazing expression) -->
          <g class="face-walking" display="none">
            <ellipse cx="40.5" cy="37.5" rx="3.4" ry="2.1" fill="#ff8fab" opacity="0.65" />
            <ellipse cx="62" cy="37.5" rx="3.4" ry="2.1" fill="#ff8fab" opacity="0.65" />
            <circle cx="45" cy="32.5" r="3.5" fill="#ffffff" />
            <circle cx="46.2" cy="31.4" r="1.3" fill="#ffe66d" />
            <circle cx="58" cy="32.5" r="3.5" fill="#ffffff" />
            <circle cx="59.2" cy="31.4" r="1.3" fill="#ffe66d" />
            <path d="M46 37.5 Q51.5 43.2 57 37.5 Z" fill="#ffd644" stroke="#ffae24" stroke-width="1.4" stroke-linejoin="round" />
          </g>

          <!-- Face: Bonk (squeezed HUD > < eyes + o mouth) -->
          <g class="face-bonk" display="none">
            <ellipse cx="40" cy="37.8" rx="3.6" ry="2.2" fill="#ff7d9e" opacity="0.72" />
            <ellipse cx="62.5" cy="37.8" rx="3.6" ry="2.2" fill="#ff7d9e" opacity="0.72" />
            <polyline points="41.5,30.5 46.5,33.2 41.5,36" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
            <polyline points="60.5,30.5 55.5,33.2 60.5,36" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
            <circle cx="51" cy="39.2" r="2.5" fill="none" stroke="#ffd644" stroke-width="2.3" />
          </g>

          <!-- Face: Celebrate (joyful ^ ^ HUD arcs) -->
          <g class="face-celebrate" display="none">
            <ellipse cx="40" cy="37.5" rx="3.8" ry="2.2" fill="#ff8fab" opacity="0.78" />
            <ellipse cx="62.5" cy="37.5" rx="3.8" ry="2.2" fill="#ff8fab" opacity="0.78" />
            <path d="M41 34.2 Q44.5 29.2 48 34.2" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" />
            <path d="M54 34.2 Q57.5 29.2 61 34.2" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" />
            <path d="M45.5 37.2 Q51 43.8 56.5 37.2 Z" fill="#ffd644" stroke="#fff3a8" stroke-width="1.3" stroke-linejoin="round" />
          </g>
        </g>
      </g>
    </svg>
  `.trim();
}

const NUMBERBLOCK_LAYOUTS = Object.freeze({
  2: {
    blocks: [
      { x: 34, y: 32, w: 32, h: 21, fill: '#ff8f2b', stroke: '#a34900' },
      { x: 34, y: 53, w: 32, h: 21, fill: '#ffb703', stroke: '#9e6d00' },
    ],
    face: { cx: 50, eyeY: 42, mouthY: 60 },
    arms: { leftX: 22, rightX: 65, armY: 49, fill: '#ff8f2b', stroke: '#a34900' },
    legs: { fill: '#ffb703', backFill: '#e69500', stroke: '#9e6d00' },
    numberColor: '#e86a00',
  },
  3: {
    blocks: [
      { x: 34, y: 23, w: 32, h: 17, fill: '#ff4d4d', stroke: '#9c2222' },
      { x: 34, y: 40, w: 32, h: 17, fill: '#ff8c2b', stroke: '#a34900' },
      { x: 34, y: 57, w: 32, h: 17, fill: '#ffd23f', stroke: '#9e6d00' },
    ],
    face: { cx: 50, eyeY: 31.5, mouthY: 48 },
    arms: { leftX: 22, rightX: 65, armY: 45, fill: '#ff8c2b', stroke: '#a34900' },
    legs: { fill: '#ffd23f', backFill: '#e6a817', stroke: '#9e6d00' },
    numberColor: '#e63939',
  },
  4: {
    blocks: [
      { x: 29, y: 32, w: 21, h: 21, fill: '#57cf62', stroke: '#1f6e29' },
      { x: 50, y: 32, w: 21, h: 21, fill: '#6ad974', stroke: '#1f6e29' },
      { x: 29, y: 53, w: 21, h: 21, fill: '#46bd51', stroke: '#1f6e29' },
      { x: 50, y: 53, w: 21, h: 21, fill: '#57cf62', stroke: '#1f6e29' },
    ],
    face: { cx: 50, eyeY: 42, mouthY: 60 },
    arms: { leftX: 17, rightX: 70, armY: 49, fill: '#57cf62', stroke: '#1f6e29' },
    legs: { fill: '#57cf62', backFill: '#3ea848', stroke: '#1f6e29' },
    numberColor: '#249431',
  },
  5: {
    blocks: [
      { x: 33, y: 38, w: 17, h: 18, fill: '#4bb0ff', stroke: '#17599c' },
      { x: 50, y: 38, w: 17, h: 18, fill: '#369bf0', stroke: '#17599c' },
      { x: 24.5, y: 56, w: 17, h: 18, fill: '#369bf0', stroke: '#17599c' },
      { x: 41.5, y: 56, w: 17, h: 18, fill: '#5ec0ff', stroke: '#17599c' },
      { x: 58.5, y: 56, w: 17, h: 18, fill: '#369bf0', stroke: '#17599c' },
    ],
    face: { cx: 50, eyeY: 46, mouthY: 63 },
    arms: { leftX: 13, rightX: 74, armY: 58, fill: '#4bb0ff', stroke: '#17599c' },
    legs: { fill: '#4bb0ff', backFill: '#2f8ad9', stroke: '#17599c' },
    numberColor: '#1875cc',
  },
  6: {
    blocks: [
      { x: 30, y: 23, w: 20, h: 17, fill: '#a566f0', stroke: '#572591' },
      { x: 50, y: 23, w: 20, h: 17, fill: '#924ee0', stroke: '#572591' },
      { x: 30, y: 40, w: 20, h: 17, fill: '#924ee0', stroke: '#572591' },
      { x: 50, y: 40, w: 20, h: 17, fill: '#a566f0', stroke: '#572591' },
      { x: 30, y: 57, w: 20, h: 17, fill: '#823fd1', stroke: '#572591' },
      { x: 50, y: 57, w: 20, h: 17, fill: '#924ee0', stroke: '#572591' },
    ],
    face: { cx: 50, eyeY: 31.5, mouthY: 48 },
    arms: { leftX: 18, rightX: 69, armY: 45, fill: '#a566f0', stroke: '#572591' },
    legs: { fill: '#a566f0', backFill: '#7f3ec9', stroke: '#572591' },
    numberColor: '#7532c4',
  },
  7: {
    blocks: [
      { x: 33, y: 23, w: 17, h: 17, fill: '#ff4d4d', stroke: '#9c2222' },
      { x: 50, y: 23, w: 17, h: 17, fill: '#9b5de5', stroke: '#572591' },
      { x: 33, y: 40, w: 17, h: 17, fill: '#ff8c2b', stroke: '#a34900' },
      { x: 50, y: 40, w: 17, h: 17, fill: '#ffd23f', stroke: '#9e6d00' },
      { x: 24.5, y: 57, w: 17, h: 17, fill: '#52c95c', stroke: '#1f6e29' },
      { x: 41.5, y: 57, w: 17, h: 17, fill: '#38a3ff', stroke: '#17599c' },
      { x: 58.5, y: 57, w: 17, h: 17, fill: '#5e60ce', stroke: '#34368c' },
    ],
    face: { cx: 50, eyeY: 31.5, mouthY: 48 },
    arms: { leftX: 21, rightX: 66, armY: 45, fill: '#ff8c2b', stroke: '#a34900' },
    legs: { fill: '#38a3ff', backFill: '#247ec9', stroke: '#17599c' },
    numberColor: '#7532c4',
  },
});

function buildNumberblockSprite(numberValue, prefix) {
  const n = resolveNumberValue(numberValue);
  const layout = NUMBERBLOCK_LAYOUTS[n];
  const shineId = `${prefix}-shine`;
  const limbId = `${prefix}-limb`;
  const { cx, eyeY, mouthY } = layout.face;
  const leftEyeX = cx - 6.5;
  const rightEyeX = cx + 6.5;

  const blocksMarkup = layout.blocks
    .map(
      (b, idx) => `
          <g class="nb-block" data-block-index="${idx}">
            <rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="3.6" fill="${b.fill}" stroke="${b.stroke}" stroke-width="2.4" />
            <rect x="${b.x + 2}" y="${b.y + 1.8}" width="${b.w - 4}" height="${Math.max(4, b.h * 0.34)}" rx="2" fill="url(#${shineId})" />
            <line x1="${b.x + 3}" y1="${b.y + b.h - 2.2}" x2="${b.x + b.w - 3}" y2="${b.y + b.h - 2.2}" stroke="rgba(0,0,0,0.12)" stroke-width="1.6" stroke-linecap="round" />
          </g>`
    )
    .join('');

  return `
    <svg class="sprite-svg sprite-numberblock" data-number-value="${n}" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id="${shineId}" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.46" />
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="${limbId}" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="${layout.legs.fill}" />
          <stop offset="100%" stop-color="${layout.legs.backFill}" />
        </linearGradient>
      </defs>

      <ellipse class="ground-shadow" cx="50" cy="91" rx="21" ry="5.5" fill="rgba(26, 22, 34, 0.22)" />

      <g class="body-group">
        <!-- Floating Numberling (counter-flipped on left facing via .numberling-flip) -->
        <g class="ears-group numberling">
          <g class="numberling-flip">
            <text class="numberling-text" x="50" y="16" text-anchor="middle" font-family="Fredoka, 'Nunito', sans-serif" font-size="18" font-weight="700" fill="${layout.numberColor}" stroke="#ffffff" stroke-width="4" paint-order="stroke">${n}</text>
          </g>
        </g>

        <!-- Legs -->
        <g class="leg-left">
          <rect x="38" y="72" width="10" height="16" rx="5" fill="${layout.legs.backFill}" stroke="${layout.legs.stroke}" stroke-width="2.4" />
          <ellipse cx="44" cy="87" rx="7.2" ry="4.1" fill="url(#${limbId})" stroke="${layout.legs.stroke}" stroke-width="2.2" />
        </g>
        <g class="leg-right">
          <rect x="52" y="72" width="10" height="16" rx="5" fill="url(#${limbId})" stroke="${layout.legs.stroke}" stroke-width="2.4" />
          <ellipse cx="58" cy="87" rx="7.2" ry="4.1" fill="url(#${limbId})" stroke="${layout.legs.stroke}" stroke-width="2.2" />
        </g>

        <!-- Arms -->
        <g class="arm-left">
          <rect x="${layout.arms.leftX}" y="${layout.arms.armY}" width="13" height="9" rx="4.5" fill="${layout.arms.fill}" stroke="${layout.arms.stroke}" stroke-width="2.2" />
        </g>
        <g class="arm-right">
          <rect x="${layout.arms.rightX}" y="${layout.arms.armY}" width="13" height="9" rx="4.5" fill="${layout.arms.fill}" stroke="${layout.arms.stroke}" stroke-width="2.2" />
        </g>

        <!-- Dynamic Stacked/Clustered Blocks -->
        <g class="blocks-group" data-number="${n}">
          ${blocksMarkup}
        </g>

        <!-- Face: Idle -->
        <g class="face-idle">
          <g class="eye-blink">
            <circle cx="${leftEyeX}" cy="${eyeY}" r="5.1" fill="#ffffff" stroke="#2c1d2e" stroke-width="1.9" />
            <circle cx="${leftEyeX + 1.2}" cy="${eyeY}" r="2.4" fill="#1b2030" />
            <circle cx="${leftEyeX + 2}" cy="${eyeY - 1}" r="0.9" fill="#ffffff" />
            <circle cx="${rightEyeX}" cy="${eyeY}" r="5.1" fill="#ffffff" stroke="#2c1d2e" stroke-width="1.9" />
            <circle cx="${rightEyeX + 1.2}" cy="${eyeY}" r="2.4" fill="#1b2030" />
            <circle cx="${rightEyeX + 2}" cy="${eyeY - 1}" r="0.9" fill="#ffffff" />
          </g>
          <path d="M${cx - 8.5} ${mouthY - 1.5} Q${cx} ${mouthY + 6.5} ${cx + 8.5} ${mouthY - 1.5} Z" fill="#ffffff" stroke="#2c1d2e" stroke-width="2" stroke-linejoin="round" />
        </g>

        <!-- Face: Walking (excited bright grin) -->
        <g class="face-walking" display="none">
          <circle cx="${leftEyeX}" cy="${eyeY}" r="5.3" fill="#ffffff" stroke="#2c1d2e" stroke-width="1.9" />
          <circle cx="${leftEyeX + 1.6}" cy="${eyeY - 0.3}" r="2.5" fill="#1b2030" />
          <circle cx="${leftEyeX + 2.4}" cy="${eyeY - 1.2}" r="1" fill="#ffffff" />
          <circle cx="${rightEyeX}" cy="${eyeY}" r="5.3" fill="#ffffff" stroke="#2c1d2e" stroke-width="1.9" />
          <circle cx="${rightEyeX + 1.6}" cy="${eyeY - 0.3}" r="2.5" fill="#1b2030" />
          <circle cx="${rightEyeX + 2.4}" cy="${eyeY - 1.2}" r="1" fill="#ffffff" />
          <path d="M${cx - 9} ${mouthY - 2} Q${cx} ${mouthY + 8.5} ${cx + 9} ${mouthY - 2} Z" fill="#ff6b8d" stroke="#2c1d2e" stroke-width="2" stroke-linejoin="round" />
          <path d="M${cx - 6.5} ${mouthY - 1.5} H${cx + 6.5}" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round" />
        </g>

        <!-- Face: Bonk (squeezed cartoon > < eyes + surprised o) -->
        <g class="face-bonk" display="none">
          <circle cx="${leftEyeX}" cy="${eyeY}" r="5" fill="#ffffff" stroke="#2c1d2e" stroke-width="1.8" />
          <polyline points="${leftEyeX - 2.3},${eyeY - 2.2} ${leftEyeX + 1.6},${eyeY} ${leftEyeX - 2.3},${eyeY + 2.2}" fill="none" stroke="#1b2030" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" />
          <circle cx="${rightEyeX}" cy="${eyeY}" r="5" fill="#ffffff" stroke="#2c1d2e" stroke-width="1.8" />
          <polyline points="${rightEyeX + 2.3},${eyeY - 2.2} ${rightEyeX - 1.6},${eyeY} ${rightEyeX + 2.3},${eyeY + 2.2}" fill="none" stroke="#1b2030" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" />
          <circle cx="${cx}" cy="${mouthY + 1.5}" r="3.4" fill="#ffffff" stroke="#2c1d2e" stroke-width="2.1" />
        </g>

        <!-- Face: Celebrate (laughing ^ ^ eyes + big happy smile) -->
        <g class="face-celebrate" display="none">
          <circle cx="${leftEyeX}" cy="${eyeY}" r="5.1" fill="#ffffff" stroke="#2c1d2e" stroke-width="1.8" />
          <path d="M${leftEyeX - 2.6} ${eyeY + 1} Q${leftEyeX} ${eyeY - 2.8} ${leftEyeX + 2.6} ${eyeY + 1}" fill="none" stroke="#1b2030" stroke-width="2.2" stroke-linecap="round" />
          <circle cx="${rightEyeX}" cy="${eyeY}" r="5.1" fill="#ffffff" stroke="#2c1d2e" stroke-width="1.8" />
          <path d="M${rightEyeX - 2.6} ${eyeY + 1} Q${rightEyeX} ${eyeY - 2.8} ${rightEyeX + 2.6} ${eyeY + 1}" fill="none" stroke="#1b2030" stroke-width="2.2" stroke-linecap="round" />
          <path d="M${cx - 9.5} ${mouthY - 2} Q${cx} ${mouthY + 9} ${cx + 9.5} ${mouthY - 2} Z" fill="#ff6b8d" stroke="#2c1d2e" stroke-width="2" stroke-linejoin="round" />
        </g>
      </g>
    </svg>
  `.trim();
}

function buildCharacterSvg(charId, options = {}) {
  const id = resolveCharId(charId);
  const prefix = options.prefix || `sprite-${id}`;
  switch (id) {
    case 'bunny':
      return buildBunnySprite(prefix);
    case 'dino':
      return buildDinoSprite(prefix);
    case 'astronaut':
      return buildAstronautSprite(prefix);
    case 'numberblock':
      return buildNumberblockSprite(options.numberValue, prefix);
    default:
      return buildBunnySprite(prefix);
  }
}

/* ==========================================================================
   Goal Treat Builders (viewBox="0 0 100 100", prefixed goal-<char>-*)
   ========================================================================== */

function buildBunnyGoal(prefix) {
  const carrotId = `${prefix}-carrot`;
  const leafId = `${prefix}-leaf`;

  return `
    <svg class="goal-svg goal-bunny" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id="${carrotId}" x1="20%" y1="10%" x2="80%" y2="90%">
          <stop offset="0%" stop-color="#ffa63b" />
          <stop offset="100%" stop-color="#f06410" />
        </linearGradient>
        <linearGradient id="${leafId}" x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stop-color="#76e37f" />
          <stop offset="100%" stop-color="#35a846" />
        </linearGradient>
      </defs>
      <ellipse cx="50" cy="89" rx="22" ry="5.5" fill="rgba(0, 0, 0, 0.16)" />
      <g transform="rotate(18 50 52)">
        <!-- Lush Leaves -->
        <path d="M50 28 C43 10 30 11 37 27" fill="url(#${leafId})" stroke="#246e2e" stroke-width="2.8" stroke-linejoin="round" />
        <path d="M50 28 C49 6 59 6 54 27" fill="#6ee07b" stroke="#246e2e" stroke-width="2.8" stroke-linejoin="round" />
        <path d="M50 28 C59 11 71 14 61 29" fill="url(#${leafId})" stroke="#246e2e" stroke-width="2.8" stroke-linejoin="round" />
        <!-- Plump Carrot Body -->
        <path d="M34 32 Q50 23 66 32 L54 84 Q50 92 46 84 Z" fill="url(#${carrotId})" stroke="#a64308" stroke-width="3.2" stroke-linejoin="round" />
        <!-- Ridges & Gloss -->
        <path d="M40 44 H53" stroke="#cf530a" stroke-width="3" stroke-linecap="round" />
        <path d="M46 56 H57" stroke="#cf530a" stroke-width="3" stroke-linecap="round" />
        <path d="M44 68 H53" stroke="#cf530a" stroke-width="3" stroke-linecap="round" />
        <path d="M40.5 36 L43.5 47.5" stroke="#ffd29c" stroke-width="3.2" stroke-linecap="round" />
      </g>
      <!-- Cozy Golden Sparkles -->
      <path d="M22 30 L24 25 L26 30 L31 32 L26 34 L24 39 L22 34 L17 32 Z" fill="#ffe169" />
      <circle cx="80" cy="28" r="3" fill="#ffe169" />
    </svg>
  `.trim();
}

function buildDinoGoal(prefix) {
  const nestId = `${prefix}-nest`;
  const eggId = `${prefix}-egg`;

  return `
    <svg class="goal-svg goal-dino" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id="${nestId}" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#d89d58" />
          <stop offset="100%" stop-color="#9e6528" />
        </linearGradient>
        <linearGradient id="${eggId}" x1="25%" y1="5%" x2="75%" y2="95%">
          <stop offset="0%" stop-color="#fffdf2" />
          <stop offset="100%" stop-color="#f3e0b8" />
        </linearGradient>
      </defs>
      <ellipse cx="50" cy="87" rx="31" ry="6.5" fill="rgba(0, 0, 0, 0.16)" />
      <!-- Sprout Leaves on Nest -->
      <path d="M24 72 C14 66 14 57 25 63" fill="#63d670" stroke="#246e2e" stroke-width="2.4" stroke-linejoin="round" />
      <path d="M76 72 C86 66 86 57 75 63" fill="#63d670" stroke="#246e2e" stroke-width="2.4" stroke-linejoin="round" />
      <!-- Back Nest Rim -->
      <ellipse cx="50" cy="76" rx="31" ry="11" fill="url(#${nestId})" stroke="#6e4112" stroke-width="3" />
      <!-- Spotted Storybook Dino Egg -->
      <path d="M50 15 C32 15 24 43 26 62 C28 76 38 82 50 82 C62 82 72 76 74 62 C76 43 68 15 50 15 Z" fill="url(#${eggId})" stroke="#b57d34" stroke-width="3.2" />
      <circle cx="40" cy="44" r="6" fill="#5ec468" />
      <circle cx="60" cy="38" r="5.2" fill="#ffad29" />
      <circle cx="56" cy="60" r="6.8" fill="#5ec468" />
      <circle cx="38" cy="63" r="4.6" fill="#ff7d95" />
      <path d="M40 25 Q34.5 34 36 40.5" fill="none" stroke="#ffffff" stroke-width="3.6" stroke-linecap="round" opacity="0.9" />
      <!-- Front Woven Nest Lip -->
      <path d="M21 75 Q50 89 79 75 Q76 85 50 86 Q24 85 21 75 Z" fill="url(#${nestId})" stroke="#6e4112" stroke-width="2.6" stroke-linejoin="round" />
      <path d="M33 80 Q50 84 67 80" fill="none" stroke="#f0be7d" stroke-width="2" stroke-linecap="round" opacity="0.7" />
    </svg>
  `.trim();
}

function buildAstronautGoal(prefix) {
  const starGlowId = `${prefix}-starGlow`;
  const starBodyId = `${prefix}-starBody`;

  return `
    <svg class="goal-svg goal-astronaut" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id="${starGlowId}" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#fff4ad" stop-opacity="0.95" />
          <stop offset="65%" stop-color="#ffd23f" stop-opacity="0.38" />
          <stop offset="100%" stop-color="#ffcf40" stop-opacity="0" />
        </radialGradient>
        <linearGradient id="${starBodyId}" x1="25%" y1="10%" x2="75%" y2="90%">
          <stop offset="0%" stop-color="#fff07c" />
          <stop offset="55%" stop-color="#ffd43b" />
          <stop offset="100%" stop-color="#ffa924" />
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r="45" fill="url(#${starGlowId})" />
      <polygon
        points="50,11 61,35 87,39 68,57 73,83 50,70 27,83 32,57 13,39 39,35"
        fill="url(#${starBodyId})"
        stroke="#b87406"
        stroke-width="3.2"
        stroke-linejoin="round"
      />
      <!-- Cute Star Face -->
      <ellipse cx="38" cy="54" rx="3.4" ry="2.1" fill="#ff8fa3" opacity="0.78" />
      <ellipse cx="62" cy="54" rx="3.4" ry="2.1" fill="#ff8fa3" opacity="0.78" />
      <circle cx="43" cy="49" r="3.2" fill="#4f2f00" />
      <circle cx="44" cy="47.8" r="1.1" fill="#ffffff" />
      <circle cx="57" cy="49" r="3.2" fill="#4f2f00" />
      <circle cx="58" cy="47.8" r="1.1" fill="#ffffff" />
      <path d="M45.5 56 Q50 60.5 54.5 56" fill="none" stroke="#4f2f00" stroke-width="2.5" stroke-linecap="round" />
      <!-- Mini Twinkles -->
      <path d="M18 22 L20 17 L22 22 L27 24 L22 26 L20 31 L18 26 L13 24 Z" fill="#fff4ad" />
      <circle cx="82" cy="22" r="3" fill="#fff4ad" />
    </svg>
  `.trim();
}

function buildNumberblockGoal(prefix) {
  const goldId = `${prefix}-gold`;
  const bandId = `${prefix}-band`;

  return `
    <svg class="goal-svg goal-numberblock" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id="${goldId}" x1="20%" y1="10%" x2="80%" y2="90%">
          <stop offset="0%" stop-color="#fff085" />
          <stop offset="55%" stop-color="#ffd23f" />
          <stop offset="100%" stop-color="#f29f11" />
        </linearGradient>
        <linearGradient id="${bandId}" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#ffbe26" />
          <stop offset="50%" stop-color="#ffe169" />
          <stop offset="100%" stop-color="#f09a0c" />
        </linearGradient>
      </defs>
      <ellipse cx="50" cy="86" rx="30" ry="6" fill="rgba(0, 0, 0, 0.16)" />
      <!-- Radiant Golden Crown -->
      <path d="M18 72 L14 34 L34 50 L50 23 L66 50 L86 34 L82 72 Z" fill="url(#${goldId})" stroke="#a66804" stroke-width="3.4" stroke-linejoin="round" />
      <rect x="18" y="67" width="64" height="13" rx="5.5" fill="url(#${bandId})" stroke="#a66804" stroke-width="3.2" />
      <!-- Jewels -->
      <circle cx="50" cy="55" r="5.8" fill="#ff4d6d" stroke="#8f142e" stroke-width="2" />
      <circle cx="48.5" cy="53.4" r="1.6" fill="#ffc4d0" />
      <circle cx="32" cy="59.5" r="4.4" fill="#3b9eff" stroke="#154d8c" stroke-width="1.9" />
      <circle cx="31" cy="58.3" r="1.2" fill="#cce7ff" />
      <circle cx="68" cy="59.5" r="4.4" fill="#2ec4b6" stroke="#126961" stroke-width="1.9" />
      <circle cx="67" cy="58.3" r="1.2" fill="#c7faf5" />
      <!-- Crown Tip Pearls -->
      <circle cx="14" cy="31" r="4.6" fill="#fff6cc" stroke="#a66804" stroke-width="2.2" />
      <circle cx="50" cy="20" r="5.6" fill="#fff6cc" stroke="#a66804" stroke-width="2.2" />
      <circle cx="86" cy="31" r="4.6" fill="#fff6cc" stroke="#a66804" stroke-width="2.2" />
      <!-- Sparkles -->
      <path d="M24 22 L25.5 18 L27 22 L31 23.5 L27 25 L25.5 29 L24 25 L20 23.5 Z" fill="#fff085" />
      <circle cx="77" cy="21" r="2.8" fill="#fff085" />
    </svg>
  `.trim();
}

/* ==========================================================================
   Directional Footprint / Trail Builders (viewBox="0 0 40 40", ZERO IDs)
   ========================================================================== */

function getTrailInnerShapes(charId) {
  switch (charId) {
    case 'bunny':
      return `
        <ellipse cx="20" cy="25.5" rx="8.5" ry="6.8" fill="#f7b7c8" stroke="#664935" stroke-width="2.1" />
        <ellipse cx="10.8" cy="14.5" rx="3.4" ry="4.8" transform="rotate(-18 10.8 14.5)" fill="#f7b7c8" stroke="#664935" stroke-width="2" />
        <ellipse cx="20" cy="10.2" rx="3.5" ry="5.1" fill="#f7b7c8" stroke="#664935" stroke-width="2" />
        <ellipse cx="29.2" cy="14.5" rx="3.4" ry="4.8" transform="rotate(18 29.2 14.5)" fill="#f7b7c8" stroke="#664935" stroke-width="2" />
        <ellipse cx="20" cy="25" rx="4.2" ry="3.1" fill="#ffe6ee" />
      `.trim();

    case 'dino':
      return `
        <ellipse cx="20" cy="27" rx="8.5" ry="6" fill="#59c765" stroke="#1f5929" stroke-width="2.1" />
        <path d="M12.5 22 L8 10.5 Q12 8 16 12.5 L16.5 21 Z" fill="#59c765" stroke="#1f5929" stroke-width="2" stroke-linejoin="round" />
        <path d="M17.2 20.5 L20 6.5 L22.8 20.5 Z" fill="#59c765" stroke="#1f5929" stroke-width="2" stroke-linejoin="round" />
        <path d="M23.5 21 L24 12.5 Q28 8 32 10.5 L27.5 22 Z" fill="#59c765" stroke="#1f5929" stroke-width="2" stroke-linejoin="round" />
        <ellipse cx="20" cy="27" rx="4" ry="2.5" fill="#9cf0a3" />
      `.trim();

    case 'astronaut':
      return `
        <rect x="11" y="7" width="18" height="26" rx="8.5" fill="#7aa4f0" stroke="#263c6b" stroke-width="2.1" />
        <path d="M13 13 Q20 10.5 27 13" fill="none" stroke="#dceaff" stroke-width="2.2" stroke-linecap="round" />
        <line x1="14" y1="18.5" x2="26" y2="18.5" stroke="#263c6b" stroke-width="2.1" stroke-linecap="round" />
        <line x1="14" y1="23.5" x2="26" y2="23.5" stroke="#263c6b" stroke-width="2.1" stroke-linecap="round" />
        <line x1="15.5" y1="28.5" x2="24.5" y2="28.5" stroke="#263c6b" stroke-width="2.1" stroke-linecap="round" />
      `.trim();

    case 'numberblock':
      return `
        <path d="M16 12 L20 6 L24 12 Z" fill="#ff7a29" stroke="#8f4506" stroke-width="1.9" stroke-linejoin="round" />
        <rect x="10.5" y="12" width="19" height="19" rx="4.2" fill="#ffd23f" stroke="#996106" stroke-width="2.2" />
        <rect x="13.5" y="14.8" width="13" height="4.5" rx="2" fill="#fff2b2" />
        <circle cx="20" cy="24.2" r="2.6" fill="#ff5959" />
      `.trim();

    default:
      return getTrailInnerShapes('bunny');
  }
}

/* ==========================================================================
   Public Exports (Interface Contract #1)
   ========================================================================== */

export function getTrailMarkup(charId, dir = 'up') {
  const id = resolveCharId(charId);
  const safeDir = resolveDir(dir);
  const angle = DIR_ANGLES[safeDir];
  const shapes = getTrailInnerShapes(id);

  return `<svg class="trail-svg trail-${id}" data-char="${id}" data-dir="${safeDir}" viewBox="0 0 40 40" aria-hidden="true"><g class="trail-orient" transform="rotate(${angle} 20 20)">${shapes}</g></svg>`;
}

export const CHARACTERS = {
  bunny: {
    id: 'bunny',
    name: 'Bunny',
    shortName: 'Bunny',
    goalName: 'carrot',
    winText: 'Yum! Bunny got the carrot!',
    voiceIntroKey: 'char_bunny',
    voiceWinKey: 'win_bunny',
    sprite: buildBunnySprite('sprite-bunny'),
    goal: buildBunnyGoal('goal-bunny'),
    trailSvg: getTrailMarkup('bunny', 'up'),
  },

  dino: {
    id: 'dino',
    name: 'Dino',
    shortName: 'Dino',
    goalName: 'dino egg',
    winText: 'Roar! Dino found the egg!',
    voiceIntroKey: 'char_dino',
    voiceWinKey: 'win_dino',
    sprite: buildDinoSprite('sprite-dino'),
    goal: buildDinoGoal('goal-dino'),
    trailSvg: getTrailMarkup('dino', 'up'),
  },

  astronaut: {
    id: 'astronaut',
    name: 'Astronaut',
    shortName: 'Astro',
    goalName: 'star',
    winText: 'Blast off! You caught the star!',
    voiceIntroKey: 'char_astronaut',
    voiceWinKey: 'win_astronaut',
    sprite: buildAstronautSprite('sprite-astronaut'),
    goal: buildAstronautGoal('goal-astronaut'),
    trailSvg: getTrailMarkup('astronaut', 'up'),
  },

  numberblock: {
    id: 'numberblock',
    name: 'Numberblock',
    shortName: 'Blocks',
    goalName: 'crown',
    winText: '1, 2, 3 — You won the crown!',
    voiceIntroKey: 'char_numberblock',
    voiceWinKey: 'win_numberblock',
    sprite: buildNumberblockSprite(3, 'sprite-numberblock'),
    goal: buildNumberblockGoal('goal-numberblock'),
    trailSvg: getTrailMarkup('numberblock', 'up'),
  },
};

export function getSpriteMarkup(charId, options = {}) {
  const id = resolveCharId(charId);
  const opts = options && typeof options === 'object' ? options : {};
  const prefix = resolveInstancePrefix(id, opts);
  const svg = buildCharacterSvg(id, {
    prefix,
    numberValue: opts.numberValue,
  });

  return `<div class="sprite-inner" data-char="${id}"><div class="bonk-stars" aria-hidden="true"><span class="bonk-star bonk-star-1">★</span><span class="bonk-star bonk-star-2">✦</span><span class="bonk-star bonk-star-3">★</span></div>${svg}</div>`;
}

function buildGoalSvg(charId, prefix) {
  switch (charId) {
    case 'bunny':
      return buildBunnyGoal(prefix);
    case 'dino':
      return buildDinoGoal(prefix);
    case 'astronaut':
      return buildAstronautGoal(prefix);
    case 'numberblock':
      return buildNumberblockGoal(prefix);
    default:
      return buildBunnyGoal(prefix);
  }
}

export function getGoalMarkup(charId, options = {}) {
  const id = resolveCharId(charId);
  const opts = options && typeof options === 'object' ? options : {};
  if (typeof opts.idPrefix === 'string') {
    const cleaned = opts.idPrefix.trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (/[a-zA-Z0-9]/.test(cleaned)) {
      const safePrefix = /^[a-zA-Z]/.test(cleaned) ? cleaned : `g-${cleaned}`;
      return buildGoalSvg(id, safePrefix);
    }
  }
  return CHARACTERS[id].goal;
}

export function getArrowIconSvg(dir, size = 28) {
  const safeDir = resolveDir(dir);
  const safeSize = resolveArrowSize(size);
  return `<svg viewBox="0 0 24 24" width="${safeSize}" height="${safeSize}" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ARROW_PATHS[safeDir]}</svg>`;
}
