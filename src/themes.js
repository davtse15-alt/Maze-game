/**
 * World & Holiday Level Themes for Little Steps Maze
 * Pure, zero-dependency browser ES module providing:
 * - 5 themed worlds (London, San Francisco, New York, Singapore, North Pole)
 * - Deterministic level-to-world cycling (3 levels per world)
 * - Hand-crafted storybook SVG skyline backdrops (viewBox="0 0 800 140")
 * - Deterministic miniature SVG wall decorations (viewBox="0 0 64 64")
 */

export const DEFAULT_WORLD_ID = 'london';

export const WORLD_ORDER = Object.freeze([
  'london',
  'san-francisco',
  'new-york',
  'singapore',
  'north-pole',
]);

export const WORLDS = Object.freeze({
  london: Object.freeze({
    id: 'london',
    name: 'London',
    emoji: '🎡',
    tagline: 'Big Ben & Red Buses',
    voiceWelcomeKey: 'world_london',
    ambientEffect: 'clouds',
    confettiColors: Object.freeze([
      '#d92638',
      '#f5c23b',
      '#345173',
      '#3b9eff',
      '#ffd966',
      '#ffffff',
    ]),
  }),
  'san-francisco': Object.freeze({
    id: 'san-francisco',
    name: 'San Francisco',
    emoji: '🌉',
    tagline: 'Golden Gate & Cable Cars',
    voiceWelcomeKey: 'world_san_francisco',
    ambientEffect: 'clouds',
    confettiColors: Object.freeze([
      '#e04e26',
      '#ffad29',
      '#3f7387',
      '#5ec4b8',
      '#ff8fa3',
      '#fff4d6',
    ]),
  }),
  'new-york': Object.freeze({
    id: 'new-york',
    name: 'New York',
    emoji: '🗽',
    tagline: 'Lady Liberty & Yellow Cabs',
    voiceWelcomeKey: 'world_new_york',
    ambientEffect: 'none',
    confettiColors: Object.freeze([
      '#f5be0b',
      '#2b9c8f',
      '#ff6b81',
      '#3b9eff',
      '#ffd84d',
      '#ffffff',
    ]),
  }),
  singapore: Object.freeze({
    id: 'singapore',
    name: 'Singapore',
    emoji: '🌺',
    tagline: 'Supertrees & Sunny Gardens',
    voiceWelcomeKey: 'world_singapore',
    ambientEffect: 'sparkles',
    confettiColors: Object.freeze([
      '#e63986',
      '#ffd166',
      '#2ec4b6',
      '#8b5cf6',
      '#ff8c61',
      '#ffffff',
    ]),
  }),
  'north-pole': Object.freeze({
    id: 'north-pole',
    name: 'North Pole',
    emoji: '🎅',
    tagline: "Santa's Snowy Workshop",
    voiceWelcomeKey: 'world_north_pole',
    ambientEffect: 'snow',
    confettiColors: Object.freeze([
      '#d92638',
      '#22a06b',
      '#ffd23f',
      '#6ec1ff',
      '#ff8fa3',
      '#ffffff',
    ]),
  }),
});

const LEVELS_PER_WORLD = 3;

/**
 * Safely resolves either a worldId string or a World object ({ id }) to a
 * valid canonical world ID, falling back to DEFAULT_WORLD_ID ('london').
 */
function resolveWorldId(worldOrId) {
  if (typeof worldOrId === 'string' && Object.hasOwn(WORLDS, worldOrId)) {
    return worldOrId;
  }
  if (
    worldOrId !== null &&
    typeof worldOrId === 'object' &&
    typeof worldOrId.id === 'string' &&
    Object.hasOwn(WORLDS, worldOrId.id)
  ) {
    return worldOrId.id;
  }
  return DEFAULT_WORLD_ID;
}

/**
 * Returns the canonical frozen World object for a worldId string or world
 * object, safely falling back to London if unknown.
 */
export function getWorld(worldOrId) {
  return WORLDS[resolveWorldId(worldOrId)];
}

/**
 * Deterministic level-to-world mapping: 3 levels per world cycling cleanly
 * through WORLD_ORDER (L1-3 London, L4-6 San Francisco, L7-9 New York,
 * L10-12 Singapore, L13-15 North Pole, wrapping cleanly via modulo for 16+).
 */
export function getWorldForLevel(levelNumber) {
  if (typeof levelNumber !== 'number' && typeof levelNumber !== 'string') {
    return WORLDS[DEFAULT_WORLD_ID];
  }
  if (typeof levelNumber === 'string' && levelNumber.trim() === '') {
    return WORLDS[DEFAULT_WORLD_ID];
  }
  const num = Number(levelNumber);
  if (!Number.isFinite(num) || num < 1) {
    return WORLDS[DEFAULT_WORLD_ID];
  }
  const normalizedLevel = Math.floor(num);
  const worldIndex =
    Math.floor((normalizedLevel - 1) / LEVELS_PER_WORLD) % WORLD_ORDER.length;
  return WORLDS[WORLD_ORDER[worldIndex]];
}

/* ==========================================================================
   Storybook World Skyline Backdrops (viewBox="0 0 800 140")
   Every SVG <defs> ID is strictly prefixed with `world-<worldId>-`.
   ========================================================================== */

const WORLD_BACKDROP_SVGS = Object.freeze({
  london: `<svg class="world-backdrop-svg" viewBox="0 0 800 140" preserveAspectRatio="xMidYMax slice" role="presentation" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="world-london-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#b8dcf7" />
      <stop offset="62%" stop-color="#dff0ff" />
      <stop offset="100%" stop-color="#fff3dc" />
    </linearGradient>
    <linearGradient id="world-london-river" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#5da8dc" />
      <stop offset="100%" stop-color="#3a7eb5" />
    </linearGradient>
    <linearGradient id="world-london-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ffe794" />
      <stop offset="100%" stop-color="#e3ad42" />
    </linearGradient>
    <linearGradient id="world-london-bus" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ef4444" />
      <stop offset="100%" stop-color="#c81e2b" />
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="800" height="140" fill="url(#world-london-sky)" />
  <!-- Warm Sun -->
  <circle cx="92" cy="32" r="22" fill="#ffe999" opacity="0.45" />
  <circle cx="92" cy="32" r="15" fill="#ffd859" />
  <!-- Fluffy Clouds -->
  <g fill="#ffffff">
    <path d="M168 38 C168 30 176 25 184 27 C189 20 202 20 207 28 C215 27 222 33 221 40 C221 43 218 45 214 45 L174 45 C170 45 168 42 168 38 Z" />
    <path d="M174 43 L214 43 C218 43 220 45 215 46 L173 46 C170 46 170 43 174 43 Z" fill="#dbeafe" />
    <path d="M398 30 C398 22 407 18 415 20 C421 13 434 14 439 22 C448 21 455 27 454 34 C454 37 450 39 446 39 L404 39 C400 39 398 35 398 30 Z" />
    <path d="M404 37 L446 37 C450 37 452 39 447 40 L403 40 C400 40 400 37 404 37 Z" fill="#dbeafe" />
    <path d="M668 34 C668 27 675 23 682 25 C687 19 699 20 703 27 C711 26 717 31 716 37 C716 40 713 42 709 42 L674 42 C670 42 668 38 668 34 Z" />
    <path d="M674 40 L709 40 C713 40 715 42 710 43 L673 43 C670 43 670 40 674 40 Z" fill="#dbeafe" />
  </g>
  <!-- Distant London Eye -->
  <g opacity="0.55" stroke="#6b9cc4" stroke-linecap="round" stroke-linejoin="round" fill="none">
    <circle cx="320" cy="88" r="35" stroke-width="2.4" />
    <circle cx="320" cy="88" r="28" stroke-width="1.2" />
    <line x1="320" y1="53" x2="320" y2="123" stroke-width="1.2" />
    <line x1="285" y1="88" x2="355" y2="88" stroke-width="1.2" />
    <line x1="295" y1="63" x2="345" y2="113" stroke-width="1.2" />
    <line x1="345" y1="63" x2="295" y2="113" stroke-width="1.2" />
    <path d="M306 118 L320 88 L334 118" stroke-width="2.4" />
    <circle cx="320" cy="53" r="3" fill="#ffffff" stroke-width="1.4" />
    <circle cx="345" cy="63" r="3" fill="#ffffff" stroke-width="1.4" />
    <circle cx="355" cy="88" r="3" fill="#ffffff" stroke-width="1.4" />
    <circle cx="295" cy="63" r="3" fill="#ffffff" stroke-width="1.4" />
    <circle cx="285" cy="88" r="3" fill="#ffffff" stroke-width="1.4" />
  </g>
  <!-- Parliament and Big Ben (Elizabeth Tower) -->
  <g stroke="#8c6430" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
    <!-- Miniature Parliament Wing -->
    <rect x="76" y="86" width="60" height="32" rx="3" fill="#edd095" />
    <path d="M76 86 L82 76 L88 86 L98 76 L104 86 L116 76 L122 86 L136 86" fill="#3e637a" stroke="#2c4859" stroke-width="1.8" />
    <g fill="#fff5cc" stroke="none">
      <rect x="84" y="94" width="6" height="12" rx="3" />
      <rect x="96" y="94" width="6" height="12" rx="3" />
      <rect x="108" y="94" width="6" height="12" rx="3" />
      <rect x="120" y="94" width="6" height="12" rx="3" />
    </g>
    <!-- Big Ben Tower Shaft -->
    <rect x="136" y="48" width="36" height="72" rx="3" fill="#f3d595" />
    <line x1="145" y1="78" x2="145" y2="114" stroke="#c89f56" stroke-width="1.6" />
    <line x1="154" y1="78" x2="154" y2="114" stroke="#c89f56" stroke-width="1.6" />
    <line x1="163" y1="78" x2="163" y2="114" stroke="#c89f56" stroke-width="1.6" />
    <!-- Gothic Spire -->
    <polygon points="134,42 154,18 174,42" fill="#3e637a" stroke="#274354" />
    <polygon points="142,42 154,23 166,42" fill="#527d96" stroke="none" />
    <line x1="154" y1="11" x2="154" y2="19" stroke="#d99a26" stroke-width="2.6" />
    <circle cx="154" cy="11" r="2.6" fill="url(#world-london-gold)" stroke="#946b32" stroke-width="1.4" />
    <!-- Belfry Clock Box -->
    <rect x="130" y="42" width="48" height="34" rx="4" fill="#f5dba1" />
    <circle cx="154" cy="59" r="12.5" fill="#fffdf5" stroke="url(#world-london-gold)" stroke-width="3" />
    <circle cx="154" cy="59" r="10.5" fill="none" stroke="#946b32" stroke-width="1" />
    <!-- Clock Dots and Hands (3:00) -->
    <circle cx="154" cy="50.5" r="1.2" fill="#4a3720" stroke="none" />
    <circle cx="162.5" cy="59" r="1.2" fill="#4a3720" stroke="none" />
    <circle cx="154" cy="67.5" r="1.2" fill="#4a3720" stroke="none" />
    <circle cx="145.5" cy="59" r="1.2" fill="#4a3720" stroke="none" />
    <path d="M154 52 L154 59 L160 59" fill="none" stroke="#3a2c1c" stroke-width="2.2" />
  </g>
  <!-- Tower Bridge -->
  <g stroke-linecap="round" stroke-linejoin="round">
    <!-- Vertical Suspension Hangers (drawn before main cables so thick strokes cleanly cap each top) -->
    <g stroke="#6cb4e6" stroke-width="1.5">
      <line x1="464" y1="96" x2="464" y2="104" />
      <line x1="478" y1="85" x2="478" y2="104" />
      <line x1="492" y1="69" x2="492" y2="104" />
      <line x1="662" y1="69" x2="662" y2="104" />
      <line x1="676" y1="85" x2="676" y2="104" />
      <line x1="690" y1="96" x2="690" y2="104" />
    </g>
    <!-- Main Suspension Cables -->
    <path d="M445 104 Q478 96 508 46" fill="none" stroke="#4998d1" stroke-width="3.2" />
    <path d="M646 46 Q676 96 709 104" fill="none" stroke="#4998d1" stroke-width="3.2" />
    <!-- Upper Twin Walkways -->
    <rect x="536" y="45" width="82" height="5" rx="2" fill="#63b0e6" stroke="#2d648c" stroke-width="1.6" />
    <rect x="536" y="53" width="82" height="5" rx="2" fill="#63b0e6" stroke="#2d648c" stroke-width="1.6" />
    <!-- Roadway -->
    <rect x="440" y="99" width="274" height="8" rx="3" fill="#4998d1" stroke="#27587d" stroke-width="1.8" />
    <!-- Left Victorian Tower -->
    <rect x="505" y="44" width="34" height="74" rx="3" fill="#efe2c6" stroke="#8c6d46" stroke-width="2.2" />
    <polygon points="505,44 522,24 539,44" fill="#3e637a" stroke="#274354" stroke-width="2" />
    <circle cx="522" cy="23" r="2.4" fill="url(#world-london-gold)" stroke="#8c6d46" stroke-width="1.2" />
    <rect x="515" y="57" width="14" height="14" rx="7" fill="#527d96" />
    <rect x="515" y="79" width="14" height="14" rx="7" fill="#527d96" />
    <!-- Right Victorian Tower -->
    <rect x="615" y="44" width="34" height="74" rx="3" fill="#efe2c6" stroke="#8c6d46" stroke-width="2.2" />
    <polygon points="615,44 632,24 649,44" fill="#3e637a" stroke="#274354" stroke-width="2" />
    <circle cx="632" cy="23" r="2.4" fill="url(#world-london-gold)" stroke="#8c6d46" stroke-width="1.2" />
    <rect x="625" y="57" width="14" height="14" rx="7" fill="#527d96" />
    <rect x="625" y="79" width="14" height="14" rx="7" fill="#527d96" />
  </g>
  <!-- River Thames -->
  <rect x="0" y="114" width="800" height="26" fill="url(#world-london-river)" />
  <g stroke="#b8e4ff" stroke-width="2.4" stroke-linecap="round" opacity="0.72">
    <line x1="48" y1="124" x2="96" y2="124" />
    <line x1="168" y1="131" x2="216" y2="131" />
    <line x1="432" y1="124" x2="486" y2="124" />
    <line x1="556" y1="130" x2="612" y2="130" />
    <line x1="686" y1="123" x2="738" y2="123" />
  </g>
  <!-- Stone Embankment Strip -->
  <rect x="214" y="113" width="184" height="10" rx="4" fill="#d9cbb3" stroke="#8c7a61" stroke-width="2" />
  <!-- Hero Red Double-Decker Bus -->
  <g stroke-linecap="round" stroke-linejoin="round">
    <ellipse cx="308" cy="126" rx="54" ry="4" fill="rgba(26, 43, 66, 0.25)" />
    <rect x="252" y="78" width="110" height="44" rx="10" fill="url(#world-london-bus)" stroke="#8f141e" stroke-width="2.5" />
    <rect x="253" y="98" width="108" height="4.5" fill="#fff5d6" />
    <!-- Upper Deck Windows -->
    <g fill="#dff4ff" stroke="#8f141e" stroke-width="1.6">
      <rect x="260" y="84" width="20" height="12" rx="3" />
      <rect x="284" y="84" width="20" height="12" rx="3" />
      <rect x="308" y="84" width="20" height="12" rx="3" />
      <rect x="332" y="84" width="22" height="12" rx="3" />
    </g>
    <!-- Lower Deck Windows and Rear Arch -->
    <g fill="#dff4ff" stroke="#8f141e" stroke-width="1.6">
      <rect x="284" y="104" width="20" height="11" rx="3" />
      <rect x="308" y="104" width="20" height="11" rx="3" />
      <rect x="332" y="104" width="20" height="11" rx="3" />
    </g>
    <path d="M260 120 L260 107 C260 104 263 103 267 103 L273 103 C276 103 278 104 278 107 L278 120 Z" fill="#5e131a" stroke="#8f141e" stroke-width="1.5" />
    <!-- Headlight -->
    <circle cx="359" cy="113" r="3.4" fill="#ffe66d" stroke="#8f141e" stroke-width="1.5" />
    <!-- Chunky Wheels -->
    <circle cx="282" cy="122" r="8.5" fill="#2b3340" stroke="#1a202c" stroke-width="2" />
    <circle cx="282" cy="122" r="3.6" fill="#dce4f0" />
    <circle cx="338" cy="122" r="8.5" fill="#2b3340" stroke="#1a202c" stroke-width="2" />
    <circle cx="338" cy="122" r="3.6" fill="#dce4f0" />
  </g>
</svg>`,

  'san-francisco': `<svg class="world-backdrop-svg" viewBox="0 0 800 140" preserveAspectRatio="xMidYMax slice" role="presentation" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="world-san-francisco-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#8cd3f8" />
      <stop offset="58%" stop-color="#d5f1ff" />
      <stop offset="100%" stop-color="#fff2d4" />
    </linearGradient>
    <linearGradient id="world-san-francisco-bay" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#38a8d8" />
      <stop offset="100%" stop-color="#1e76ad" />
    </linearGradient>
    <linearGradient id="world-san-francisco-bridge" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f25c3b" />
      <stop offset="100%" stop-color="#c9381c" />
    </linearGradient>
    <linearGradient id="world-san-francisco-hill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#7bc47f" />
      <stop offset="100%" stop-color="#4b9454" />
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="800" height="140" fill="url(#world-san-francisco-sky)" />
  <!-- Golden California Sun -->
  <circle cx="668" cy="30" r="24" fill="#ffe680" opacity="0.45" />
  <circle cx="668" cy="30" r="16" fill="#ffd859" />
  <!-- Coastal Fog Wisps and Cloud -->
  <g fill="#ffffff" opacity="0.9">
    <path d="M430 32 C430 25 438 20 446 22 C452 15 466 16 471 24 C479 23 486 28 485 35 C485 38 481 40 476 40 L436 40 C432 40 430 36 430 32 Z" />
    <path d="M62 76 C62 69 72 65 82 67 C90 60 108 61 116 69 C128 67 138 72 137 79 C137 83 132 85 126 85 L70 85 C65 85 62 81 62 76 Z" opacity="0.72" />
  </g>
  <!-- Marin Headlands -->
  <path d="M0 112 Q78 72 178 96 Q268 74 396 112 L396 122 L0 122 Z" fill="#93c78e" />
  <path d="M0 116 Q114 86 226 108 Q304 92 418 116 L418 124 L0 124 Z" fill="#7ab378" />
  <!-- Golden Gate Bridge -->
  <g stroke-linecap="round" stroke-linejoin="round">
    <!-- Vertical Suspender Cables (drawn before main cable so thick stroke cleanly caps each top) -->
    <g stroke="#e35a3d" stroke-width="1.4">
      <line x1="78" y1="87" x2="78" y2="98" />
      <line x1="100" y1="75" x2="100" y2="98" />
      <line x1="122" y1="59" x2="122" y2="98" />
      <line x1="142" y1="41" x2="142" y2="98" />
      <line x1="184" y1="39" x2="184" y2="98" />
      <line x1="206" y1="51" x2="206" y2="98" />
      <line x1="228" y1="59" x2="228" y2="98" />
      <line x1="250" y1="63" x2="250" y2="98" />
      <line x1="272" y1="64" x2="272" y2="98" />
      <line x1="294" y1="61" x2="294" y2="98" />
      <line x1="316" y1="54" x2="316" y2="98" />
      <line x1="338" y1="44" x2="338" y2="98" />
      <line x1="392" y1="45" x2="392" y2="98" />
      <line x1="414" y1="64" x2="414" y2="98" />
      <line x1="436" y1="78" x2="436" y2="98" />
      <line x1="458" y1="89" x2="458" y2="98" />
    </g>
    <!-- Main Catenary Cable -->
    <path d="M46 96 Q102 88 160 22 Q265 106 370 22 Q428 88 486 96" fill="none" stroke="#d94326" stroke-width="3.6" />
    <!-- Roadway -->
    <rect x="44" y="96" width="444" height="8" rx="3" fill="url(#world-san-francisco-bridge)" stroke="#8c2411" stroke-width="2" />
    <!-- Left Art-Deco Tower -->
    <g fill="url(#world-san-francisco-bridge)" stroke="#8c2411" stroke-width="2.1">
      <rect x="148" y="20" width="9" height="98" rx="2" />
      <rect x="163" y="20" width="9" height="98" rx="2" />
      <rect x="147" y="26" width="26" height="6" rx="1.5" />
      <rect x="147" y="45" width="26" height="6" rx="1.5" />
      <rect x="147" y="64" width="26" height="6" rx="1.5" />
      <rect x="147" y="83" width="26" height="6" rx="1.5" />
    </g>
    <!-- Right Art-Deco Tower -->
    <g fill="url(#world-san-francisco-bridge)" stroke="#8c2411" stroke-width="2.1">
      <rect x="358" y="20" width="9" height="98" rx="2" />
      <rect x="373" y="20" width="9" height="98" rx="2" />
      <rect x="357" y="26" width="26" height="6" rx="1.5" />
      <rect x="357" y="45" width="26" height="6" rx="1.5" />
      <rect x="357" y="64" width="26" height="6" rx="1.5" />
      <rect x="357" y="83" width="26" height="6" rx="1.5" />
    </g>
  </g>
  <!-- San Francisco Bay -->
  <rect x="0" y="110" width="800" height="30" fill="url(#world-san-francisco-bay)" />
  <g stroke="#bae8ff" stroke-width="2.2" stroke-linecap="round" opacity="0.78">
    <line x1="56" y1="122" x2="108" y2="122" />
    <line x1="194" y1="129" x2="248" y2="129" />
    <line x1="316" y1="121" x2="364" y2="121" />
    <line x1="418" y1="130" x2="466" y2="130" />
  </g>
  <!-- Cheerful Sailboat Under Span -->
  <g stroke-linecap="round" stroke-linejoin="round">
    <path d="M244 114 L270 114 L265 120 L249 120 Z" fill="#e04e26" stroke="#7a200b" stroke-width="1.6" />
    <polygon points="256,113 256,95 268,113" fill="#fffdf5" stroke="#5b7c99" stroke-width="1.5" />
    <polygon points="254,113 254,100 245,113" fill="#ffe699" stroke="#5b7c99" stroke-width="1.4" />
  </g>
  <!-- Painted Ladies Victorian Row Houses on Sloped Hill -->
  <g stroke-linecap="round" stroke-linejoin="round">
    <path d="M472 140 Q568 88 800 72 L800 140 Z" fill="url(#world-san-francisco-hill)" stroke="#336e3b" stroke-width="2.2" />
    <!-- House 1: Buttercup Yellow -->
    <g transform="translate(520, 62)">
      <rect x="0" y="14" width="42" height="38" rx="3" fill="#ffd966" stroke="#8a6110" stroke-width="2" />
      <polygon points="-2,14 21,0 44,14" fill="#d97742" stroke="#7a3b14" stroke-width="2" />
      <rect x="6" y="20" width="12" height="14" rx="2" fill="#e8f7ff" stroke="#ffffff" stroke-width="2" />
      <rect x="24" y="20" width="12" height="14" rx="2" fill="#e8f7ff" stroke="#ffffff" stroke-width="2" />
      <rect x="16" y="38" width="10" height="14" rx="2" fill="#c9381c" stroke="#ffffff" stroke-width="1.6" />
    </g>
    <!-- House 2: Mint Teal -->
    <g transform="translate(566, 54)">
      <rect x="0" y="14" width="42" height="40" rx="3" fill="#76d7c4" stroke="#246e60" stroke-width="2" />
      <polygon points="-2,14 21,0 44,14" fill="#3f7387" stroke="#234957" stroke-width="2" />
      <rect x="6" y="20" width="12" height="14" rx="2" fill="#fffdf5" stroke="#ffffff" stroke-width="2" />
      <rect x="24" y="20" width="12" height="14" rx="2" fill="#fffdf5" stroke="#ffffff" stroke-width="2" />
      <rect x="16" y="39" width="10" height="15" rx="2" fill="#ffd966" stroke="#ffffff" stroke-width="1.6" />
    </g>
    <!-- House 3: Coral Pink -->
    <g transform="translate(612, 46)">
      <rect x="0" y="14" width="42" height="42" rx="3" fill="#ff99ac" stroke="#8f2940" stroke-width="2" />
      <polygon points="-2,14 21,0 44,14" fill="#7a4c6e" stroke="#4a2842" stroke-width="2" />
      <rect x="6" y="20" width="12" height="14" rx="2" fill="#e8f7ff" stroke="#ffffff" stroke-width="2" />
      <rect x="24" y="20" width="12" height="14" rx="2" fill="#e8f7ff" stroke="#ffffff" stroke-width="2" />
      <rect x="16" y="40" width="10" height="16" rx="2" fill="#4b9454" stroke="#ffffff" stroke-width="1.6" />
    </g>
    <!-- House 4: Periwinkle Lavender -->
    <g transform="translate(658, 38)">
      <rect x="0" y="14" width="42" height="44" rx="3" fill="#a7b8ff" stroke="#3c4c8f" stroke-width="2" />
      <polygon points="-2,14 21,0 44,14" fill="#5b67a8" stroke="#343d70" stroke-width="2" />
      <rect x="6" y="20" width="12" height="14" rx="2" fill="#fffdf5" stroke="#ffffff" stroke-width="2" />
      <rect x="24" y="20" width="12" height="14" rx="2" fill="#fffdf5" stroke="#ffffff" stroke-width="2" />
      <rect x="16" y="42" width="10" height="16" rx="2" fill="#f25c3b" stroke="#ffffff" stroke-width="1.6" />
    </g>
  </g>
  <!-- Red and Gold Cable Car Climbing Hill -->
  <g transform="rotate(-5 574 114)" stroke-linecap="round" stroke-linejoin="round">
    <ellipse cx="574" cy="132" rx="46" ry="4" fill="rgba(26, 48, 34, 0.28)" />
    <path d="M532 98 C544 92 604 92 616 98 L612 104 L536 104 Z" fill="#f2b938" stroke="#8c5c0c" stroke-width="2" />
    <rect x="528" y="103" width="92" height="24" rx="5" fill="#d9363e" stroke="#7f1d1d" stroke-width="2.2" />
    <rect x="536" y="105" width="76" height="11" rx="2" fill="#fff4d6" stroke="#7f1d1d" stroke-width="1.4" />
    <g fill="#bfe8ff" stroke="#7f1d1d" stroke-width="1.2">
      <rect x="541" y="107" width="14" height="8" rx="1.5" />
      <rect x="559" y="107" width="14" height="8" rx="1.5" />
      <rect x="577" y="107" width="14" height="8" rx="1.5" />
      <rect x="595" y="107" width="12" height="8" rx="1.5" />
    </g>
    <circle cx="530" cy="120" r="3.4" fill="#ffe66d" stroke="#7f1d1d" stroke-width="1.4" />
    <circle cx="540" cy="95" r="2.8" fill="#ffd23f" stroke="#8c5c0c" stroke-width="1.2" />
    <circle cx="550" cy="129" r="5.5" fill="#2b3340" stroke="#18202c" stroke-width="1.8" />
    <circle cx="598" cy="129" r="5.5" fill="#2b3340" stroke="#18202c" stroke-width="1.8" />
  </g>
</svg>`,

  'new-york': `<svg class="world-backdrop-svg" viewBox="0 0 800 140" preserveAspectRatio="xMidYMax slice" role="presentation" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="world-new-york-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#7cc3f7" />
      <stop offset="60%" stop-color="#cde9ff" />
      <stop offset="100%" stop-color="#ffe9c9" />
    </linearGradient>
    <linearGradient id="world-new-york-liberty" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#8ce0c8" />
      <stop offset="100%" stop-color="#4ca892" />
    </linearGradient>
    <linearGradient id="world-new-york-empire" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#edf3fa" />
      <stop offset="100%" stop-color="#b6c7dc" />
    </linearGradient>
    <linearGradient id="world-new-york-taxi" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ffd83d" />
      <stop offset="100%" stop-color="#f5a60a" />
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="800" height="140" fill="url(#world-new-york-sky)" />
  <!-- Friendly Clouds -->
  <g fill="#ffffff">
    <path d="M174 34 C174 27 182 22 190 24 C196 17 209 18 214 26 C222 25 229 31 228 38 C228 41 224 43 219 43 L180 43 C176 43 174 39 174 34 Z" />
    <path d="M460 28 C460 21 468 17 476 19 C482 12 496 13 501 21 C509 20 516 26 515 33 C515 36 511 38 506 38 L466 38 C462 38 460 34 460 28 Z" />
    <path d="M654 34 C654 27 662 23 669 25 C675 19 687 20 692 27 C700 26 706 31 705 37 C705 40 701 42 697 42 L660 42 C656 42 654 38 654 34 Z" />
  </g>
  <!-- Manhattan Art-Deco Skyline and Empire State Building -->
  <g stroke-linecap="round" stroke-linejoin="round">
    <!-- Background Terracotta and Blue Towers -->
    <rect x="228" y="64" width="38" height="58" rx="3" fill="#d98c6c" stroke="#7d4935" stroke-width="2" />
    <g fill="#fff2b2">
      <rect x="235" y="72" width="6" height="8" rx="1" />
      <rect x="245" y="72" width="6" height="8" rx="1" />
      <rect x="255" y="72" width="6" height="8" rx="1" />
      <rect x="235" y="86" width="6" height="8" rx="1" />
      <rect x="245" y="86" width="6" height="8" rx="1" />
      <rect x="255" y="86" width="6" height="8" rx="1" />
    </g>
    <!-- Chrysler-Inspired Spire Tower -->
    <rect x="272" y="54" width="34" height="68" rx="3" fill="#c7d8eb" stroke="#586d8a" stroke-width="2" />
    <path d="M276 54 Q289 34 302 54 Z" fill="#e6edf5" stroke="#586d8a" stroke-width="1.8" />
    <line x1="289" y1="28" x2="289" y2="42" stroke="#586d8a" stroke-width="2.2" />
    <!-- Right Supporting Skyline -->
    <rect x="424" y="58" width="40" height="64" rx="3" fill="#9fb8d6" stroke="#4d6380" stroke-width="2" />
    <rect x="468" y="72" width="38" height="50" rx="3" fill="#e3a678" stroke="#855232" stroke-width="2" />
    <g fill="#fff4c4">
      <rect x="432" y="66" width="7" height="8" rx="1" />
      <rect x="446" y="66" width="7" height="8" rx="1" />
      <rect x="432" y="80" width="7" height="8" rx="1" />
      <rect x="446" y="80" width="7" height="8" rx="1" />
      <rect x="476" y="80" width="7" height="7" rx="1" />
      <rect x="490" y="80" width="7" height="7" rx="1" />
    </g>
    <!-- Centerpiece Empire State Building -->
    <line x1="378" y1="12" x2="378" y2="28" stroke="#586d8a" stroke-width="2.6" />
    <rect x="369" y="26" width="18" height="14" rx="2" fill="url(#world-new-york-empire)" stroke="#586d8a" stroke-width="2.2" />
    <rect x="358" y="38" width="40" height="20" rx="2.5" fill="url(#world-new-york-empire)" stroke="#586d8a" stroke-width="2.2" />
    <rect x="346" y="56" width="64" height="66" rx="3" fill="url(#world-new-york-empire)" stroke="#586d8a" stroke-width="2.3" />
    <g stroke="#8ba2bf" stroke-width="1.6">
      <line x1="362" y1="62" x2="362" y2="116" />
      <line x1="378" y1="42" x2="378" y2="116" />
      <line x1="394" y1="62" x2="394" y2="116" />
    </g>
    <g fill="#ffe670">
      <rect x="352" y="64" width="6" height="8" rx="1" />
      <rect x="367" y="64" width="6" height="8" rx="1" />
      <rect x="383" y="64" width="6" height="8" rx="1" />
      <rect x="398" y="64" width="6" height="8" rx="1" />
      <rect x="352" y="79" width="6" height="8" rx="1" />
      <rect x="367" y="79" width="6" height="8" rx="1" />
      <rect x="383" y="79" width="6" height="8" rx="1" />
      <rect x="398" y="79" width="6" height="8" rx="1" />
      <rect x="352" y="94" width="6" height="8" rx="1" />
      <rect x="367" y="94" width="6" height="8" rx="1" />
      <rect x="383" y="94" width="6" height="8" rx="1" />
      <rect x="398" y="94" width="6" height="8" rx="1" />
    </g>
  </g>
  <!-- Statue of Liberty -->
  <g stroke-linecap="round" stroke-linejoin="round">
    <!-- Sandstone Pedestal -->
    <rect x="94" y="102" width="54" height="24" rx="3" fill="#d8c5a8" stroke="#7a664c" stroke-width="2.2" />
    <rect x="102" y="94" width="38" height="10" rx="2" fill="#e5d5bc" stroke="#7a664c" stroke-width="2" />
    <!-- Torch Arm and Glowing Flame -->
    <path d="M132 64 L144 36" stroke="#2c6e60" stroke-width="6.5" />
    <path d="M132 64 L144 36" stroke="#75d4ba" stroke-width="3.2" />
    <rect x="139" y="30" width="10" height="7" rx="2" fill="#d99a26" stroke="#7a520c" stroke-width="1.6" />
    <path d="M144 15 C149 20 150 26 144 30 C138 26 139 20 144 15 Z" fill="#ff9f1c" stroke="#c9560a" stroke-width="1.6" />
    <path d="M144 20 C147 23 147 26 144 28 C141 26 141 23 144 20 Z" fill="#fff3a1" />
    <!-- Flowing Robe and Crown -->
    <path d="M104 94 L112 62 C115 58 127 58 130 62 L138 94 Z" fill="url(#world-new-york-liberty)" stroke="#2c6e60" stroke-width="2.2" />
    <!-- Tablet -->
    <rect x="102" y="68" width="10" height="14" rx="2" fill="#9de6d1" stroke="#2c6e60" stroke-width="1.8" transform="rotate(-10 107 75)" />
    <!-- Head and 7-Ray Crown -->
    <g stroke="#2c6e60" stroke-width="1.6">
      <line x1="121" y1="46" x2="121" y2="40" />
      <line x1="118" y1="46.6" x2="115.8" y2="41.2" />
      <line x1="124" y1="46.6" x2="126.2" y2="41.2" />
      <line x1="115.4" y1="48.2" x2="111.4" y2="44.1" />
      <line x1="126.6" y1="48.2" x2="130.6" y2="44.1" />
      <line x1="113.7" y1="50.7" x2="108.4" y2="48.4" />
      <line x1="128.3" y1="50.7" x2="133.6" y2="48.4" />
    </g>
    <circle cx="121" cy="54" r="7.5" fill="url(#world-new-york-liberty)" stroke="#2c6e60" stroke-width="2.1" />
    <path d="M113 52 Q121 47 129 52" fill="none" stroke="#2c6e60" stroke-width="2" />
  </g>
  <!-- Central Park Lush Trees -->
  <g stroke-linecap="round" stroke-linejoin="round">
    <path d="M524 124 Q640 94 780 116 L780 130 L524 130 Z" fill="#63c76b" stroke="#2d7a36" stroke-width="2" />
    <!-- Tree Trunks -->
    <rect x="562" y="96" width="8" height="24" rx="2" fill="#8c542c" stroke="#522e14" stroke-width="1.8" />
    <rect x="614" y="90" width="9" height="28" rx="2" fill="#8c542c" stroke="#522e14" stroke-width="1.8" />
    <rect x="668" y="94" width="8" height="24" rx="2" fill="#8c542c" stroke="#522e14" stroke-width="1.8" />
    <rect x="720" y="96" width="8" height="24" rx="2" fill="#8c542c" stroke="#522e14" stroke-width="1.8" />
    <!-- Rounded Storybook Tree Canopies -->
    <circle cx="566" cy="84" r="18" fill="#5ec468" stroke="#266630" stroke-width="2.4" />
    <circle cx="618" cy="76" r="22" fill="#44a652" stroke="#266630" stroke-width="2.4" />
    <circle cx="672" cy="82" r="19" fill="#7ed975" stroke="#266630" stroke-width="2.4" />
    <circle cx="724" cy="85" r="17" fill="#5ec468" stroke="#266630" stroke-width="2.4" />
    <!-- Mini Park Lantern -->
    <line x1="644" y1="98" x2="644" y2="118" stroke="#2b3648" stroke-width="2.4" />
    <circle cx="644" cy="96" r="4.5" fill="#fff2a6" stroke="#8a6110" stroke-width="1.5" />
  </g>
  <!-- Avenue Street Foreground -->
  <rect x="0" y="118" width="800" height="22" fill="#5c6b7e" />
  <g stroke="#fff3d1" stroke-width="2.8" stroke-linecap="round" opacity="0.82">
    <line x1="40" y1="129" x2="88" y2="129" />
    <line x1="150" y1="129" x2="198" y2="129" />
    <line x1="260" y1="129" x2="308" y2="129" />
    <line x1="560" y1="129" x2="608" y2="129" />
    <line x1="670" y1="129" x2="718" y2="129" />
  </g>
  <!-- Hero Yellow Taxi Cab -->
  <g stroke-linecap="round" stroke-linejoin="round">
    <ellipse cx="472" cy="133" rx="48" ry="4" fill="rgba(20, 28, 38, 0.3)" />
    <!-- Roof TAXI Light -->
    <rect x="461" y="92" width="22" height="7" rx="3" fill="#fffdf5" stroke="#946000" stroke-width="1.8" />
    <!-- Cab Cabin and Body -->
    <path d="M438 110 L448 98 L496 98 L508 110 Z" fill="url(#world-new-york-taxi)" stroke="#946000" stroke-width="2.3" />
    <rect x="422" y="109" width="100" height="20" rx="8" fill="url(#world-new-york-taxi)" stroke="#946000" stroke-width="2.4" />
    <!-- Windows -->
    <path d="M444 109 L451 101 L469 101 L469 109 Z" fill="#bfe8ff" stroke="#946000" stroke-width="1.5" />
    <path d="M474 109 L474 101 L492 101 L500 109 Z" fill="#bfe8ff" stroke="#946000" stroke-width="1.5" />
    <!-- Checkered Door Stripe -->
    <g>
      <rect x="454" y="116" width="6" height="4" fill="#232830" />
      <rect x="460" y="116" width="6" height="4" fill="#ffffff" />
      <rect x="466" y="116" width="6" height="4" fill="#232830" />
      <rect x="472" y="116" width="6" height="4" fill="#ffffff" />
      <rect x="478" y="116" width="6" height="4" fill="#232830" />
      <rect x="484" y="116" width="6" height="4" fill="#ffffff" />
    </g>
    <!-- Headlight and Wheels -->
    <circle cx="518" cy="118" r="3.5" fill="#fff9c4" stroke="#946000" stroke-width="1.4" />
    <circle cx="446" cy="129" r="8" fill="#2b3340" stroke="#18202c" stroke-width="2" />
    <circle cx="446" cy="129" r="3.4" fill="#dce4f0" />
    <circle cx="498" cy="129" r="8" fill="#2b3340" stroke="#18202c" stroke-width="2" />
    <circle cx="498" cy="129" r="3.4" fill="#dce4f0" />
  </g>
</svg>`,

  singapore: `<svg class="world-backdrop-svg" viewBox="0 0 800 140" preserveAspectRatio="xMidYMax slice" role="presentation" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="world-singapore-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#5369b8" />
      <stop offset="52%" stop-color="#9f7aea" />
      <stop offset="100%" stop-color="#ffbe98" />
    </linearGradient>
    <linearGradient id="world-singapore-bay" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#2cb8c9" />
      <stop offset="100%" stop-color="#16748f" />
    </linearGradient>
    <linearGradient id="world-singapore-mbs" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#e8f1fb" />
      <stop offset="100%" stop-color="#9bb4d4" />
    </linearGradient>
    <linearGradient id="world-singapore-tree" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ff79c6" />
      <stop offset="100%" stop-color="#8b5cf6" />
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="800" height="140" fill="url(#world-singapore-sky)" />
  <!-- Twinkling Twilight Stars -->
  <g fill="#fff2b2">
    <circle cx="78" cy="24" r="2.2" />
    <circle cx="152" cy="18" r="1.8" />
    <circle cx="242" cy="20" r="2.4" />
    <circle cx="384" cy="16" r="2" />
    <circle cx="458" cy="24" r="2.5" />
    <circle cx="556" cy="18" r="1.8" />
    <circle cx="662" cy="20" r="2.3" />
    <circle cx="736" cy="28" r="2" />
  </g>
  <!-- Marina Bay Sands (3 Flared Towers + SkyPark Boat) -->
  <g stroke="#465a7e" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M214 118 L224 46 L246 46 L254 118 Z" fill="url(#world-singapore-mbs)" />
    <path d="M274 118 L284 46 L306 46 L314 118 Z" fill="url(#world-singapore-mbs)" />
    <path d="M334 118 L344 46 L366 46 L374 118 Z" fill="url(#world-singapore-mbs)" />
    <!-- Warm Lit Pane Bands -->
    <g stroke="#fff1b8" stroke-width="2.2" opacity="0.85">
      <line x1="227" y1="62" x2="243" y2="62" />
      <line x1="225" y1="76" x2="245" y2="76" />
      <line x1="223" y1="90" x2="247" y2="90" />
      <line x1="287" y1="62" x2="303" y2="62" />
      <line x1="285" y1="76" x2="305" y2="76" />
      <line x1="283" y1="90" x2="307" y2="90" />
      <line x1="347" y1="62" x2="363" y2="62" />
      <line x1="345" y1="76" x2="365" y2="76" />
      <line x1="343" y1="90" x2="367" y2="90" />
    </g>
    <!-- Rooftop Palms -->
    <g fill="#45c476" stroke="#1f6e3f" stroke-width="1.4">
      <circle cx="242" cy="34" r="4.5" />
      <circle cx="294" cy="34" r="4.5" />
      <circle cx="348" cy="34" r="4.5" />
    </g>
    <!-- Boat-Shaped SkyPark Deck -->
    <path d="M194 42 Q296 36 404 34 Q396 47 374 48 L206 48 Q194 47 194 42 Z" fill="#f5f8fd" />
  </g>
  <!-- Gardens by the Bay Supertrees and OCBC Skyway -->
  <g stroke-linecap="round" stroke-linejoin="round">
    <!-- Curved OCBC Skyway -->
    <path d="M522 76 Q564 84 606 72" fill="none" stroke="#ffe680" stroke-width="3.6" />
    <!-- Left Supertree -->
    <path d="M510 118 Q518 82 508 58 L532 58 Q522 82 530 118 Z" fill="#2ec4b6" stroke="#1a5e63" stroke-width="2" />
    <ellipse cx="520" cy="54" rx="28" ry="11" fill="url(#world-singapore-tree)" stroke="#5b21b6" stroke-width="2.2" />
    <!-- Center Hero Supertree -->
    <path d="M592 118 Q602 74 590 42 L620 42 Q608 74 618 118 Z" fill="#6d4aff" stroke="#3b1d8c" stroke-width="2.2" />
    <ellipse cx="605" cy="38" rx="38" ry="13" fill="url(#world-singapore-tree)" stroke="#5b21b6" stroke-width="2.3" />
    <!-- Right Supertree -->
    <path d="M682 118 Q690 84 680 62 L704 62 Q694 84 702 118 Z" fill="#2ec4b6" stroke="#1a5e63" stroke-width="2" />
    <ellipse cx="692" cy="58" rx="27" ry="10" fill="url(#world-singapore-tree)" stroke="#5b21b6" stroke-width="2.2" />
    <!-- Glowing Fairy Light Dots -->
    <g fill="#bdf4ff">
      <circle cx="504" cy="54" r="2.2" />
      <circle cx="520" cy="52" r="2.4" fill="#ffe66d" />
      <circle cx="536" cy="54" r="2.2" />
      <circle cx="582" cy="38" r="2.4" />
      <circle cx="598" cy="35" r="2.5" fill="#ffe66d" />
      <circle cx="614" cy="35" r="2.5" />
      <circle cx="628" cy="38" r="2.4" fill="#ffe66d" />
      <circle cx="678" cy="58" r="2.1" />
      <circle cx="692" cy="56" r="2.4" fill="#ffe66d" />
      <circle cx="706" cy="58" r="2.1" />
    </g>
  </g>
  <!-- Tropical Bay Shimmer -->
  <rect x="0" y="114" width="800" height="26" fill="url(#world-singapore-bay)" />
  <g stroke-width="2.4" stroke-linecap="round" opacity="0.72">
    <line x1="210" y1="124" x2="274" y2="124" stroke="#ffd88a" />
    <line x1="320" y1="131" x2="378" y2="131" stroke="#ffd88a" />
    <line x1="496" y1="125" x2="554" y2="125" stroke="#ff99d6" />
    <line x1="600" y1="131" x2="664" y2="131" stroke="#bdf4ff" />
  </g>
  <!-- Playful Merlion Fountain -->
  <g stroke-linecap="round" stroke-linejoin="round">
    <rect x="70" y="110" width="54" height="14" rx="6" fill="#dcebf7" stroke="#5a7494" stroke-width="2" />
    <!-- Curved Mermaid Fish Tail and Lion Head -->
    <path d="M84 112 C80 94 86 78 96 72 C104 66 116 70 116 82 C116 90 108 94 106 102 C104 108 112 112 114 112 Z" fill="#fffdf8" stroke="#657d99" stroke-width="2.3" />
    <circle cx="96" cy="76" r="10" fill="#fff4d6" stroke="#657d99" stroke-width="2" />
    <circle cx="102" cy="76" r="8" fill="#fffdf8" stroke="#657d99" stroke-width="2" />
    <circle cx="105" cy="74" r="1.5" fill="#3a4c63" />
    <!-- Arcing Water Spout and Splash -->
    <path d="M111 79 Q142 74 164 118" fill="none" stroke="#bdf4ff" stroke-width="4" />
    <circle cx="160" cy="112" r="2.6" fill="#ffffff" />
    <circle cx="171" cy="116" r="2.4" fill="#bdf4ff" />
    <circle cx="152" cy="118" r="2.2" fill="#bdf4ff" />
  </g>
  <!-- Singapore Orchid Blossoms in Foreground Leaves -->
  <g stroke-linecap="round" stroke-linejoin="round">
    <ellipse cx="722" cy="132" rx="18" ry="8" fill="#2ea86b" stroke="#165e3b" stroke-width="1.8" transform="rotate(-14 722 132)" />
    <ellipse cx="764" cy="132" rx="18" ry="8" fill="#2ea86b" stroke="#165e3b" stroke-width="1.8" transform="rotate(14 764 132)" />
    <!-- Orchid 1 -->
    <g transform="translate(734, 122)">
      <circle cx="0" cy="-7" r="5" fill="#f43f97" stroke="#8a1450" stroke-width="1.4" />
      <circle cx="7" cy="-2" r="5" fill="#ff70b8" stroke="#8a1450" stroke-width="1.4" />
      <circle cx="-7" cy="-2" r="5" fill="#ff70b8" stroke="#8a1450" stroke-width="1.4" />
      <circle cx="4" cy="6" r="5" fill="#f43f97" stroke="#8a1450" stroke-width="1.4" />
      <circle cx="-4" cy="6" r="5" fill="#f43f97" stroke="#8a1450" stroke-width="1.4" />
      <circle cx="0" cy="0" r="3.6" fill="#ffd23f" />
    </g>
    <!-- Orchid 2 -->
    <g transform="translate(766, 127) scale(0.85)">
      <circle cx="0" cy="-7" r="5" fill="#e63986" stroke="#8a1450" stroke-width="1.5" />
      <circle cx="7" cy="-2" r="5" fill="#ff80bf" stroke="#8a1450" stroke-width="1.5" />
      <circle cx="-7" cy="-2" r="5" fill="#ff80bf" stroke="#8a1450" stroke-width="1.5" />
      <circle cx="4" cy="6" r="5" fill="#e63986" stroke="#8a1450" stroke-width="1.5" />
      <circle cx="-4" cy="6" r="5" fill="#e63986" stroke="#8a1450" stroke-width="1.5" />
      <circle cx="0" cy="0" r="3.6" fill="#ffd23f" />
    </g>
  </g>
</svg>`,

  'north-pole': `<svg class="world-backdrop-svg" viewBox="0 0 800 140" preserveAspectRatio="xMidYMax slice" role="presentation" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="world-north-pole-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#12204a" />
      <stop offset="56%" stop-color="#1e3a6e" />
      <stop offset="100%" stop-color="#2b5485" />
    </linearGradient>
    <linearGradient id="world-north-pole-aurora-a" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#34f5c5" stop-opacity="0.1" />
      <stop offset="32%" stop-color="#34f5c5" stop-opacity="0.85" />
      <stop offset="68%" stop-color="#38bdf8" stop-opacity="0.8" />
      <stop offset="100%" stop-color="#a855f7" stop-opacity="0.15" />
    </linearGradient>
    <linearGradient id="world-north-pole-aurora-b" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#a855f7" stop-opacity="0.15" />
      <stop offset="45%" stop-color="#5eead4" stop-opacity="0.75" />
      <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.1" />
    </linearGradient>
    <linearGradient id="world-north-pole-glow" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fff8c2" />
      <stop offset="100%" stop-color="#ffbe3b" />
    </linearGradient>
    <linearGradient id="world-north-pole-snow" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ffffff" />
      <stop offset="100%" stop-color="#d8ecff" />
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="800" height="140" fill="url(#world-north-pole-sky)" />
  <!-- Aurora Borealis Ribbons -->
  <path d="M24 44 C150 6 260 66 410 26 C550 -6 660 58 780 18 L780 38 C660 74 550 16 410 46 C260 84 150 28 24 62 Z" fill="url(#world-north-pole-aurora-a)" opacity="0.55" />
  <path d="M60 60 C210 26 330 78 490 36 C610 8 690 54 776 34 L776 48 C690 68 610 24 490 52 C330 92 210 42 60 72 Z" fill="url(#world-north-pole-aurora-b)" opacity="0.4" />
  <!-- Crescent Moon and Starry Sky -->
  <path d="M104 16 C95 17 89 24 90 33 C91 41 99 46 108 44 C101 41 98 34 99 27 C100 22 102 18 104 16 Z" fill="#ffe680" />
  <g fill="#fff8d6">
    <circle cx="56" cy="24" r="1.8" />
    <circle cx="154" cy="20" r="2.2" />
    <circle cx="218" cy="34" r="1.6" />
    <circle cx="282" cy="18" r="2" />
    <circle cx="352" cy="24" r="1.8" />
    <circle cx="446" cy="16" r="2.3" />
    <circle cx="526" cy="26" r="1.8" />
    <circle cx="602" cy="18" r="2.2" />
    <circle cx="678" cy="28" r="1.9" />
    <circle cx="742" cy="20" r="2.1" />
  </g>
  <!-- Snow-Dusted Pine Forest (Left and Right) -->
  <g stroke="#124a38" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
    <!-- Left Pines -->
    <g transform="translate(82, 54)">
      <polygon points="22,0 4,34 40,34" fill="#289470" />
      <polygon points="22,18 0,58 44,58" fill="#1f7a5c" />
      <path d="M22 0 L13 17 Q22 14 31 17 Z" fill="#ffffff" stroke="none" />
      <circle cx="17" cy="40" r="2.5" fill="#e63946" stroke="none" />
      <circle cx="28" cy="48" r="2.5" fill="#ffd23f" stroke="none" />
    </g>
    <g transform="translate(148, 44)">
      <polygon points="26,0 6,38 46,38" fill="#289470" />
      <polygon points="26,20 0,68 52,68" fill="#1f7a5c" />
      <path d="M26 0 L15 20 Q26 16 37 20 Z" fill="#ffffff" stroke="none" />
      <circle cx="20" cy="46" r="2.6" fill="#ffd23f" stroke="none" />
      <circle cx="33" cy="54" r="2.6" fill="#e63946" stroke="none" />
    </g>
    <g transform="translate(206, 66)">
      <polygon points="18,0 2,28 34,28" fill="#289470" />
      <polygon points="18,16 0,48 36,48" fill="#1f7a5c" />
      <path d="M18 0 L10 14 Q18 11 26 14 Z" fill="#ffffff" stroke="none" />
    </g>
    <!-- Right Pines -->
    <g transform="translate(574, 58)">
      <polygon points="20,0 2,32 38,32" fill="#289470" />
      <polygon points="20,18 0,56 40,56" fill="#1f7a5c" />
      <path d="M20 0 L11 16 Q20 13 29 16 Z" fill="#ffffff" stroke="none" />
      <circle cx="16" cy="42" r="2.4" fill="#e63946" stroke="none" />
      <circle cx="26" cy="46" r="2.4" fill="#ffd23f" stroke="none" />
    </g>
    <g transform="translate(634, 44)">
      <polygon points="26,0 6,38 46,38" fill="#289470" />
      <polygon points="26,20 0,68 52,68" fill="#1f7a5c" />
      <path d="M26 0 L15 20 Q26 16 37 20 Z" fill="#ffffff" stroke="none" />
      <circle cx="18" cy="44" r="2.6" fill="#ffd23f" stroke="none" />
      <circle cx="34" cy="52" r="2.6" fill="#e63946" stroke="none" />
    </g>
    <g transform="translate(700, 56)">
      <polygon points="22,0 4,34 40,34" fill="#289470" />
      <polygon points="22,18 0,58 44,58" fill="#1f7a5c" />
      <path d="M22 0 L13 17 Q22 14 31 17 Z" fill="#ffffff" stroke="none" />
    </g>
  </g>
  <!-- Cozy Santa's Workshop Cottage -->
  <g stroke-linecap="round" stroke-linejoin="round">
    <!-- Chimney and Smoke Puffs -->
    <circle cx="456" cy="34" r="5" fill="#e6f2ff" opacity="0.72" />
    <circle cx="464" cy="24" r="6.5" fill="#e6f2ff" opacity="0.58" />
    <circle cx="474" cy="15" r="8" fill="#e6f2ff" opacity="0.42" />
    <rect x="442" y="42" width="22" height="32" rx="3" fill="#9c3333" stroke="#591818" stroke-width="2.2" />
    <rect x="439" y="40" width="28" height="6" rx="3" fill="#ffffff" stroke="#6d8eb5" stroke-width="1.6" />
    <!-- Red Log Cabin Walls -->
    <rect x="314" y="68" width="152" height="52" rx="5" fill="#c93838" stroke="#6e1919" stroke-width="2.5" />
    <g stroke="#a32626" stroke-width="1.6">
      <line x1="316" y1="80" x2="464" y2="80" />
      <line x1="316" y1="92" x2="464" y2="92" />
      <line x1="316" y1="104" x2="464" y2="104" />
    </g>
    <!-- Glowing Paned Windows -->
    <g stroke="#7a3f12" stroke-width="2">
      <rect x="328" y="80" width="32" height="26" rx="4" fill="url(#world-north-pole-glow)" />
      <line x1="344" y1="80" x2="344" y2="106" />
      <line x1="328" y1="93" x2="360" y2="93" />
      <rect x="420" y="80" width="32" height="26" rx="4" fill="url(#world-north-pole-glow)" />
      <line x1="436" y1="80" x2="436" y2="106" />
      <line x1="420" y1="93" x2="452" y2="93" />
    </g>
    <!-- Arched Wooden Door and Holly Wreath -->
    <path d="M376 120 L376 88 C376 78 404 78 404 88 L404 120 Z" fill="#7a4424" stroke="#472410" stroke-width="2.2" />
    <circle cx="390" cy="96" r="7" fill="none" stroke="#22a06b" stroke-width="4" />
    <circle cx="390" cy="90" r="2.2" fill="#e63946" />
    <circle cx="398" cy="106" r="2" fill="#ffd23f" />
    <!-- Steep Gabled Snowy Roof -->
    <polygon points="300,72 390,34 480,72" fill="#ffffff" stroke="#6d8eb5" stroke-width="2.4" />
    <path d="M300 72 Q314 82 328 73 Q342 82 358 73 Q374 82 390 73 Q406 82 422 73 Q438 82 454 73 Q468 82 480 72" fill="#ffffff" stroke="#6d8eb5" stroke-width="2.2" />
    <!-- Festive Eaves Garland and Fairy Bulbs -->
    <path d="M312 73 Q338 81 364 73 Q390 81 416 73 Q442 81 468 73" fill="none" stroke="#1f7a5c" stroke-width="2.6" />
    <circle cx="326" cy="77" r="2.8" fill="#ffd23f" />
    <circle cx="350" cy="77" r="2.8" fill="#ff5964" />
    <circle cx="378" cy="77" r="2.8" fill="#4cc9f0" />
    <circle cx="404" cy="77" r="2.8" fill="#ffd23f" />
    <circle cx="430" cy="77" r="2.8" fill="#ff5964" />
    <circle cx="454" cy="77" r="2.8" fill="#4cc9f0" />
  </g>
  <!-- Rolling Snowdrifts -->
  <path d="M0 116 Q135 102 270 116 Q420 104 570 118 Q695 104 800 116 L800 140 L0 140 Z" fill="url(#world-north-pole-snow)" stroke="#9abce0" stroke-width="2" />
  <!-- Twin Candy Canes and North Pole Post -->
  <g stroke-linecap="round" stroke-linejoin="round">
    <!-- Left Candy Cane -->
    <path d="M266 124 L266 96 C266 86 280 86 280 96" fill="none" stroke="#8c1622" stroke-width="9" />
    <path d="M266 124 L266 96 C266 86 280 86 280 96" fill="none" stroke="#ffffff" stroke-width="5.6" />
    <path d="M266 124 L266 96 C266 86 280 86 280 96" fill="none" stroke="#e62e3d" stroke-width="5.6" stroke-dasharray="5 5" />
    <!-- Right Candy Cane -->
    <path d="M512 124 L512 96 C512 86 498 86 498 96" fill="none" stroke="#8c1622" stroke-width="9" />
    <path d="M512 124 L512 96 C512 86 498 86 498 96" fill="none" stroke="#ffffff" stroke-width="5.6" />
    <path d="M512 124 L512 96 C512 86 498 86 498 96" fill="none" stroke="#e62e3d" stroke-width="5.6" stroke-dasharray="5 5" />
    <!-- Striped North Pole Signpost -->
    <line x1="544" y1="84" x2="544" y2="124" stroke="#8c1622" stroke-width="8.5" />
    <line x1="544" y1="84" x2="544" y2="124" stroke="#ffffff" stroke-width="5.2" />
    <line x1="544" y1="84" x2="544" y2="124" stroke="#e62e3d" stroke-width="5.2" stroke-dasharray="5 5" />
    <circle cx="544" cy="80" r="6" fill="#ffd23f" stroke="#945b06" stroke-width="2" />
    <rect x="528" y="92" width="32" height="10" rx="3" fill="#fffdf5" stroke="#6e1919" stroke-width="1.8" />
  </g>
</svg>`,
});

/**
 * Returns a clean, non-blocking SVG skyline/landmark banner (viewBox="0 0 800 140")
 * for `.world-backdrop`. Accepts a worldId string or World object; unknown inputs
 * fall back safely to London.
 */
export function getWorldBackdropSvg(worldId) {
  const id = resolveWorldId(worldId);
  return WORLD_BACKDROP_SVGS[id];
}

/* ==========================================================================
   Deterministic Miniature Wall Decor Props (viewBox="0 0 64 64", 4 × 5 = 20)
   ZERO <defs> and ZERO id="..." attributes to guarantee zero DOM ID collisions.
   ========================================================================== */

const WALL_DECOR_SVGS = Object.freeze({
  london: Object.freeze([
    // 0: Mini Red Telephone Box
    `<svg class="wall-decor-svg" viewBox="0 0 64 64" role="presentation" aria-hidden="true" focusable="false">
  <ellipse cx="32" cy="54" rx="16" ry="4" fill="rgba(0,0,0,0.16)" />
  <rect x="16" y="48" width="32" height="6" rx="2.5" fill="#f5ebd6" stroke="#7f141b" stroke-width="2.2" />
  <path d="M18 18 C18 10 46 10 46 18 L46 49 L18 49 Z" fill="#e02b35" stroke="#7f141b" stroke-width="2.6" stroke-linejoin="round" />
  <circle cx="32" cy="14" r="2.2" fill="#ffd23f" />
  <rect x="22" y="21" width="20" height="24" rx="2" fill="#ffffff" stroke="#7f141b" stroke-width="1.8" />
  <g fill="#cfefff" stroke="#e02b35" stroke-width="1.8">
    <rect x="23" y="22" width="9" height="7" />
    <rect x="32" y="22" width="9" height="7" />
    <rect x="23" y="29" width="9" height="7" />
    <rect x="32" y="29" width="9" height="7" />
    <rect x="23" y="36" width="9" height="8" />
    <rect x="32" y="36" width="9" height="8" />
  </g>
</svg>`,
    // 1: Royal Golden Crown
    `<svg class="wall-decor-svg" viewBox="0 0 64 64" role="presentation" aria-hidden="true" focusable="false">
  <ellipse cx="32" cy="53" rx="18" ry="4" fill="rgba(0,0,0,0.16)" />
  <path d="M16 40 C16 20 48 20 48 40 Z" fill="#d92638" stroke="#7f141b" stroke-width="2.4" />
  <path d="M12 46 L10 24 L23 34 L32 18 L41 34 L54 24 L52 46 Z" fill="#ffd23f" stroke="#945b06" stroke-width="2.6" stroke-linejoin="round" />
  <rect x="12" y="42" width="40" height="8" rx="3" fill="#ffbe26" stroke="#945b06" stroke-width="2.4" />
  <circle cx="10" cy="22" r="3.4" fill="#fff7d6" stroke="#945b06" stroke-width="1.8" />
  <circle cx="32" cy="15" r="3.8" fill="#fff7d6" stroke="#945b06" stroke-width="1.8" />
  <circle cx="54" cy="22" r="3.4" fill="#fff7d6" stroke="#945b06" stroke-width="1.8" />
  <circle cx="32" cy="46" r="2.8" fill="#e63946" />
  <circle cx="21" cy="46" r="2.4" fill="#3b9eff" />
  <circle cx="43" cy="46" r="2.4" fill="#2ec476" />
</svg>`,
    // 2: Vintage London Street Lamp
    `<svg class="wall-decor-svg" viewBox="0 0 64 64" role="presentation" aria-hidden="true" focusable="false">
  <ellipse cx="32" cy="54" rx="13" ry="3.8" fill="rgba(0,0,0,0.16)" />
  <circle cx="32" cy="24" r="16" fill="#ffcf40" opacity="0.34" />
  <path d="M29 34 L29 52 L35 52 L35 34 Z" fill="#2b3648" stroke="#18202c" stroke-width="2.2" stroke-linejoin="round" />
  <rect x="23" y="49" width="18" height="5" rx="2.5" fill="#2b3648" stroke="#18202c" stroke-width="2" />
  <path d="M22 35 C20 35 19 32 22 31 L42 31 C45 32 44 35 42 35" fill="none" stroke="#18202c" stroke-width="2.4" stroke-linecap="round" />
  <polygon points="24,18 40,18 37,33 27,33" fill="#fff2a6" stroke="#18202c" stroke-width="2.4" stroke-linejoin="round" />
  <polygon points="21,18 32,10 43,18" fill="#2b3648" stroke="#18202c" stroke-width="2.2" stroke-linejoin="round" />
  <circle cx="32" cy="25" r="3" fill="#ffffff" opacity="0.85" />
</svg>`,
    // 3: Royal Garden Hedge Bush
    `<svg class="wall-decor-svg" viewBox="0 0 64 64" role="presentation" aria-hidden="true" focusable="false">
  <ellipse cx="32" cy="54" rx="15" ry="3.8" fill="rgba(0,0,0,0.16)" />
  <polygon points="21,40 43,40 39,53 25,53" fill="#d97742" stroke="#7a3b14" stroke-width="2.4" stroke-linejoin="round" />
  <rect x="19" y="37" width="26" height="5" rx="2" fill="#e88c58" stroke="#7a3b14" stroke-width="2.2" />
  <circle cx="22" cy="29" r="10" fill="#3fb562" stroke="#1d6134" stroke-width="2.4" />
  <circle cx="42" cy="29" r="10" fill="#3fb562" stroke="#1d6134" stroke-width="2.4" />
  <circle cx="32" cy="22" r="12" fill="#62d480" stroke="#1d6134" stroke-width="2.4" />
  <circle cx="24" cy="24" r="3.4" fill="#ff7aa2" stroke="#9e2048" stroke-width="1.3" />
  <circle cx="38" cy="21" r="3.2" fill="#ffd23f" stroke="#945b06" stroke-width="1.3" />
  <circle cx="34" cy="31" r="3.2" fill="#ff7aa2" stroke="#9e2048" stroke-width="1.3" />
</svg>`,
  ]),

  'san-francisco': Object.freeze([
    // 0: Mini Cable Car
    `<svg class="wall-decor-svg" viewBox="0 0 64 64" role="presentation" aria-hidden="true" focusable="false">
  <ellipse cx="32" cy="52" rx="21" ry="4" fill="rgba(0,0,0,0.16)" />
  <path d="M14 22 C20 14 44 14 50 22 L48 26 L16 26 Z" fill="#f5c038" stroke="#8c5c0c" stroke-width="2.4" stroke-linejoin="round" />
  <rect x="11" y="25" width="42" height="22" rx="5" fill="#df3038" stroke="#7f141b" stroke-width="2.5" />
  <rect x="15" y="27" width="34" height="10" rx="2" fill="#fff4d6" stroke="#7f141b" stroke-width="1.5" />
  <rect x="18" y="29" width="8" height="7" rx="1" fill="#bfe8ff" />
  <rect x="28" y="29" width="8" height="7" rx="1" fill="#bfe8ff" />
  <rect x="38" y="29" width="8" height="7" rx="1" fill="#bfe8ff" />
  <circle cx="13" cy="41" r="3" fill="#ffe66d" stroke="#7f141b" stroke-width="1.4" />
  <circle cx="22" cy="49" r="5" fill="#2b3340" stroke="#18202c" stroke-width="2" />
  <circle cx="42" cy="49" r="5" fill="#2b3340" stroke="#18202c" stroke-width="2" />
</svg>`,
    // 1: Coastal Cypress / Redwood Tree
    `<svg class="wall-decor-svg" viewBox="0 0 64 64" role="presentation" aria-hidden="true" focusable="false">
  <ellipse cx="32" cy="54" rx="15" ry="3.8" fill="rgba(0,0,0,0.16)" />
  <rect x="28" y="34" width="8" height="19" rx="2.5" fill="#8c4a27" stroke="#522710" stroke-width="2.4" />
  <ellipse cx="23" cy="30" rx="12" ry="8" fill="#2fa869" stroke="#195e3a" stroke-width="2.4" />
  <ellipse cx="42" cy="27" rx="11" ry="8" fill="#2fa869" stroke="#195e3a" stroke-width="2.4" />
  <ellipse cx="32" cy="19" rx="14" ry="9" fill="#58cf8c" stroke="#195e3a" stroke-width="2.4" />
  <ellipse cx="29" cy="16" rx="6" ry="3" fill="#ffffff" opacity="0.28" />
</svg>`,
    // 2: Miniature Golden Gate Arch
    `<svg class="wall-decor-svg" viewBox="0 0 64 64" role="presentation" aria-hidden="true" focusable="false">
  <ellipse cx="32" cy="54" rx="20" ry="3.8" fill="rgba(0,0,0,0.16)" />
  <path d="M10 40 Q16 32 22 18 Q32 42 42 18 Q48 32 54 40" fill="none" stroke="#ff7a59" stroke-width="3" stroke-linecap="round" />
  <rect x="19" y="14" width="6" height="34" rx="2" fill="#f05537" stroke="#8a2210" stroke-width="2.2" />
  <rect x="39" y="14" width="6" height="34" rx="2" fill="#f05537" stroke="#8a2210" stroke-width="2.2" />
  <rect x="10" y="38" width="44" height="6" rx="2.5" fill="#f05537" stroke="#8a2210" stroke-width="2.2" />
  <path d="M10 49 Q21 45 32 49 Q43 53 54 49" fill="none" stroke="#4cc9f0" stroke-width="4" stroke-linecap="round" />
</svg>`,
    // 3: Pastel Painted Lady House
    `<svg class="wall-decor-svg" viewBox="0 0 64 64" role="presentation" aria-hidden="true" focusable="false">
  <ellipse cx="32" cy="54" rx="18" ry="3.8" fill="rgba(0,0,0,0.16)" />
  <rect x="16" y="25" width="32" height="27" rx="3" fill="#ffe066" stroke="#8a6110" stroke-width="2.4" />
  <polygon points="12,26 32,10 52,26" fill="#5ad2be" stroke="#1e6e60" stroke-width="2.5" stroke-linejoin="round" />
  <rect x="21" y="30" width="9" height="10" rx="1.5" fill="#e8f7ff" stroke="#ffffff" stroke-width="2" />
  <rect x="34" y="30" width="9" height="10" rx="1.5" fill="#e8f7ff" stroke="#ffffff" stroke-width="2" />
  <rect x="27" y="42" width="10" height="10" rx="2" fill="#e03a3e" stroke="#ffffff" stroke-width="1.8" />
</svg>`,
  ]),

  'new-york': Object.freeze([
    // 0: Mini Yellow Taxi Cab
    `<svg class="wall-decor-svg" viewBox="0 0 64 64" role="presentation" aria-hidden="true" focusable="false">
  <ellipse cx="32" cy="52" rx="21" ry="4" fill="rgba(0,0,0,0.16)" />
  <rect x="26" y="17" width="12" height="6" rx="2.5" fill="#ffffff" stroke="#915d00" stroke-width="2" />
  <path d="M18 32 L23 22 L41 22 L46 32 Z" fill="#ffd42e" stroke="#915d00" stroke-width="2.4" stroke-linejoin="round" />
  <rect x="10" y="31" width="44" height="16" rx="6" fill="#ffd42e" stroke="#915d00" stroke-width="2.5" />
  <path d="M22 31 L25 25 L39 25 L42 31 Z" fill="#bfe8ff" stroke="#915d00" stroke-width="1.6" />
  <rect x="22" y="37" width="5" height="4" fill="#232830" />
  <rect x="27" y="37" width="5" height="4" fill="#ffffff" />
  <rect x="32" y="37" width="5" height="4" fill="#232830" />
  <rect x="37" y="37" width="5" height="4" fill="#ffffff" />
  <circle cx="21" cy="48" r="5.5" fill="#2b3340" stroke="#18202c" stroke-width="2" />
  <circle cx="43" cy="48" r="5.5" fill="#2b3340" stroke="#18202c" stroke-width="2" />
</svg>`,
    // 1: Big Red Apple
    `<svg class="wall-decor-svg" viewBox="0 0 64 64" role="presentation" aria-hidden="true" focusable="false">
  <ellipse cx="32" cy="54" rx="15" ry="3.8" fill="rgba(0,0,0,0.16)" />
  <path d="M32 22 C24 18 14 23 15 36 C16 48 25 54 32 51 C39 54 48 48 49 36 C50 23 40 18 32 22 Z" fill="#f03a47" stroke="#8c1420" stroke-width="2.6" stroke-linejoin="round" />
  <path d="M22 30 C21 26 24 24 27 24" fill="none" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round" opacity="0.82" />
  <path d="M32 22 C32 16 34 12 37 11" fill="none" stroke="#7a4621" stroke-width="3.2" stroke-linecap="round" />
  <path d="M34 16 C40 11 48 13 46 20 C41 22 36 20 34 16 Z" fill="#4ec95e" stroke="#236e2e" stroke-width="2.2" stroke-linejoin="round" />
</svg>`,
    // 2: Mini Skyline Skyscraper
    `<svg class="wall-decor-svg" viewBox="0 0 64 64" role="presentation" aria-hidden="true" focusable="false">
  <ellipse cx="32" cy="54" rx="16" ry="3.8" fill="rgba(0,0,0,0.16)" />
  <line x1="32" y1="9" x2="32" y2="17" stroke="#ffd23f" stroke-width="3" stroke-linecap="round" />
  <rect x="25" y="16" width="14" height="9" rx="2" fill="#c9ddf5" stroke="#385070" stroke-width="2.2" />
  <rect x="20" y="24" width="24" height="10" rx="2" fill="#b4cef0" stroke="#385070" stroke-width="2.2" />
  <rect x="16" y="33" width="32" height="20" rx="2.5" fill="#9bb7d9" stroke="#385070" stroke-width="2.4" />
  <g fill="#ffe670">
    <rect x="21" y="37" width="5" height="5" rx="1" />
    <rect x="29.5" y="37" width="5" height="5" rx="1" />
    <rect x="38" y="37" width="5" height="5" rx="1" />
    <rect x="21" y="45" width="5" height="5" rx="1" />
    <rect x="29.5" y="45" width="5" height="5" rx="1" />
    <rect x="38" y="45" width="5" height="5" rx="1" />
  </g>
</svg>`,
    // 3: Central Park Tree
    `<svg class="wall-decor-svg" viewBox="0 0 64 64" role="presentation" aria-hidden="true" focusable="false">
  <ellipse cx="32" cy="54" rx="16" ry="3.8" fill="rgba(0,0,0,0.16)" />
  <rect x="28" y="34" width="8" height="19" rx="2.5" fill="#8c542c" stroke="#522e14" stroke-width="2.4" />
  <circle cx="22" cy="29" r="11" fill="#52c460" stroke="#23692e" stroke-width="2.4" />
  <circle cx="42" cy="29" r="11" fill="#52c460" stroke="#23692e" stroke-width="2.4" />
  <circle cx="32" cy="20" r="12" fill="#80e382" stroke="#23692e" stroke-width="2.4" />
  <circle cx="23" cy="50" r="2.6" fill="#ffd23f" />
  <circle cx="41" cy="50" r="2.6" fill="#ff7aa2" />
</svg>`,
  ]),

  singapore: Object.freeze([
    // 0: Mini Glowing Supertree
    `<svg class="wall-decor-svg" viewBox="0 0 64 64" role="presentation" aria-hidden="true" focusable="false">
  <ellipse cx="32" cy="54" rx="16" ry="3.8" fill="rgba(0,0,0,0.16)" />
  <path d="M24 53 Q30 37 24 25 L40 25 Q34 37 40 53 Z" fill="#2ec4b6" stroke="#3f1d8a" stroke-width="2.4" stroke-linejoin="round" />
  <ellipse cx="32" cy="22" rx="21" ry="9.5" fill="#e864d4" stroke="#3f1d8a" stroke-width="2.5" />
  <ellipse cx="32" cy="20" rx="13" ry="5" fill="#a855f7" opacity="0.65" />
  <circle cx="19" cy="22" r="2.4" fill="#bdf4ff" />
  <circle cx="27" cy="19" r="2.5" fill="#ffd23f" />
  <circle cx="37" cy="19" r="2.5" fill="#bdf4ff" />
  <circle cx="45" cy="22" r="2.4" fill="#ffd23f" />
</svg>`,
    // 1: Tropical Palm Tree
    `<svg class="wall-decor-svg" viewBox="0 0 64 64" role="presentation" aria-hidden="true" focusable="false">
  <ellipse cx="32" cy="54" rx="15" ry="3.8" fill="rgba(0,0,0,0.16)" />
  <path d="M29 53 Q32 38 35 25" fill="none" stroke="#734618" stroke-width="9" stroke-linecap="round" />
  <path d="M29 53 Q32 38 35 25" fill="none" stroke="#c98a47" stroke-width="5" stroke-linecap="round" />
  <path d="M34 24 C22 14 12 18 11 26 C18 24 26 25 34 24 Z" fill="#2ec26e" stroke="#156638" stroke-width="2.2" stroke-linejoin="round" />
  <path d="M35 24 C47 14 55 18 54 27 C47 24 41 25 35 24 Z" fill="#2ec26e" stroke="#156638" stroke-width="2.2" stroke-linejoin="round" />
  <path d="M34 23 C26 10 38 8 44 16 C40 19 37 21 34 23 Z" fill="#5ee08c" stroke="#156638" stroke-width="2.2" stroke-linejoin="round" />
  <circle cx="32" cy="27" r="3.4" fill="#7a4621" stroke="#472410" stroke-width="1.5" />
  <circle cx="38" cy="28" r="3.4" fill="#7a4621" stroke="#472410" stroke-width="1.5" />
</svg>`,
    // 2: Golden-Magenta Orchid
    `<svg class="wall-decor-svg" viewBox="0 0 64 64" role="presentation" aria-hidden="true" focusable="false">
  <ellipse cx="32" cy="54" rx="15" ry="3.8" fill="rgba(0,0,0,0.16)" />
  <ellipse cx="22" cy="46" rx="10" ry="5" fill="#2ec26e" stroke="#156638" stroke-width="2" transform="rotate(-18 22 46)" />
  <ellipse cx="42" cy="46" rx="10" ry="5" fill="#2ec26e" stroke="#156638" stroke-width="2" transform="rotate(18 42 46)" />
  <circle cx="32" cy="18" r="9.5" fill="#f43f97" stroke="#8a1450" stroke-width="2.3" />
  <circle cx="19" cy="29" r="9.5" fill="#ff80bf" stroke="#8a1450" stroke-width="2.3" />
  <circle cx="45" cy="29" r="9.5" fill="#ff80bf" stroke="#8a1450" stroke-width="2.3" />
  <circle cx="24" cy="41" r="8.5" fill="#f43f97" stroke="#8a1450" stroke-width="2.3" />
  <circle cx="40" cy="41" r="8.5" fill="#f43f97" stroke="#8a1450" stroke-width="2.3" />
  <circle cx="32" cy="31" r="7.5" fill="#ffd23f" stroke="#945b06" stroke-width="2" />
  <circle cx="32" cy="31" r="2.5" fill="#f43f97" />
</svg>`,
    // 3: Mini Merlion Emblem
    `<svg class="wall-decor-svg" viewBox="0 0 64 64" role="presentation" aria-hidden="true" focusable="false">
  <ellipse cx="32" cy="54" rx="17" ry="3.8" fill="rgba(0,0,0,0.16)" />
  <circle cx="25" cy="28" r="14" fill="#ffe699" stroke="#5a7494" stroke-width="2.4" />
  <path d="M18 49 C16 38 19 20 29 19 C36 18 41 24 40 32 C39 38 33 41 33 49 Z" fill="#fffdf8" stroke="#5a7494" stroke-width="2.4" stroke-linejoin="round" />
  <circle cx="32" cy="27" r="2.2" fill="#324966" />
  <path d="M40 31 Q50 28 53 48" fill="none" stroke="#6ee7f7" stroke-width="4.2" stroke-linecap="round" />
  <circle cx="48" cy="48" r="2.8" fill="#ffffff" />
  <circle cx="55" cy="44" r="2.4" fill="#6ee7f7" />
</svg>`,
  ]),

  'north-pole': Object.freeze([
    // 0: Peppermint Candy Cane
    `<svg class="wall-decor-svg" viewBox="0 0 64 64" role="presentation" aria-hidden="true" focusable="false">
  <ellipse cx="32" cy="54" rx="15" ry="3.8" fill="rgba(0,0,0,0.16)" />
  <path d="M25 51 L25 25 C25 13 43 13 43 24" fill="none" stroke="#8c1622" stroke-width="13" stroke-linecap="round" />
  <path d="M25 51 L25 25 C25 13 43 13 43 24" fill="none" stroke="#ffffff" stroke-width="8.5" stroke-linecap="round" />
  <path d="M25 51 L25 25 C25 13 43 13 43 24" fill="none" stroke="#e62e3d" stroke-width="8.5" stroke-dasharray="6 6" />
  <ellipse cx="36" cy="37" rx="7" ry="4" fill="#22a06b" stroke="#114a35" stroke-width="2" transform="rotate(-22 36 37)" />
  <circle cx="31" cy="39" r="3" fill="#e62e3d" stroke="#8c1622" stroke-width="1.4" />
</svg>`,
    // 1: Wrapped Holiday Gift Box
    `<svg class="wall-decor-svg" viewBox="0 0 64 64" role="presentation" aria-hidden="true" focusable="false">
  <ellipse cx="32" cy="54" rx="18" ry="3.8" fill="rgba(0,0,0,0.16)" />
  <rect x="15" y="25" width="34" height="27" rx="4" fill="#e63946" stroke="#7f1420" stroke-width="2.5" />
  <rect x="13" y="21" width="38" height="8" rx="3" fill="#ff4d5a" stroke="#7f1420" stroke-width="2.4" />
  <rect x="28" y="21" width="8" height="31" fill="#ffd23f" stroke="#a36c08" stroke-width="1.8" />
  <rect x="15" y="35" width="34" height="7" fill="#ffd23f" stroke="#a36c08" stroke-width="1.8" />
  <ellipse cx="25" cy="17" rx="7" ry="4.5" fill="#ffd23f" stroke="#a36c08" stroke-width="2" transform="rotate(-18 25 17)" />
  <ellipse cx="39" cy="17" rx="7" ry="4.5" fill="#ffd23f" stroke="#a36c08" stroke-width="2" transform="rotate(18 39 17)" />
  <circle cx="32" cy="19" r="3.4" fill="#ffbe26" stroke="#a36c08" stroke-width="1.8" />
</svg>`,
    // 2: Snowy Pine Tree
    `<svg class="wall-decor-svg" viewBox="0 0 64 64" role="presentation" aria-hidden="true" focusable="false">
  <ellipse cx="32" cy="54" rx="17" ry="3.8" fill="rgba(0,0,0,0.16)" />
  <rect x="28" y="45" width="8" height="8" rx="1.5" fill="#7a4621" stroke="#472410" stroke-width="2" />
  <polygon points="32,26 12,48 52,48" fill="#228a62" stroke="#114a35" stroke-width="2.4" stroke-linejoin="round" />
  <polygon points="32,16 17,36 47,36" fill="#299e70" stroke="#114a35" stroke-width="2.4" stroke-linejoin="round" />
  <path d="M32 16 L24 26 Q32 23 40 26 Z" fill="#f4faff" />
  <polygon points="32,8 34.4,13 39.8,13.6 35.8,17.2 36.8,22.4 32,19.8 27.2,22.4 28.2,17.2 24.2,13.6 29.6,13" fill="#ffd84d" stroke="#945b06" stroke-width="1.6" stroke-linejoin="round" />
  <circle cx="24" cy="42" r="2.8" fill="#e63946" />
  <circle cx="39" cy="40" r="2.8" fill="#ffd23f" />
  <circle cx="32" cy="31" r="2.6" fill="#6ec1ff" />
</svg>`,
    // 3: Cheerful Little Snowman
    `<svg class="wall-decor-svg" viewBox="0 0 64 64" role="presentation" aria-hidden="true" focusable="false">
  <ellipse cx="32" cy="54" rx="16" ry="3.8" fill="rgba(0,0,0,0.16)" />
  <circle cx="32" cy="42" r="12" fill="#ffffff" stroke="#6488b0" stroke-width="2.4" />
  <circle cx="32" cy="25" r="9.5" fill="#ffffff" stroke="#6488b0" stroke-width="2.4" />
  <rect x="21" y="31" width="22" height="5.5" rx="2.8" fill="#e63946" stroke="#7f1420" stroke-width="1.8" />
  <rect x="35" y="34" width="6" height="10" rx="2.5" fill="#e63946" stroke="#7f1420" stroke-width="1.8" />
  <rect x="21" y="15" width="22" height="4" rx="2" fill="#2c384a" stroke="#18202c" stroke-width="1.8" />
  <rect x="25" y="8" width="14" height="9" rx="2" fill="#2c384a" stroke="#18202c" stroke-width="1.8" />
  <rect x="25" y="13" width="14" height="2.6" fill="#ffd23f" />
  <circle cx="28.5" cy="23.5" r="1.6" fill="#2c384a" />
  <circle cx="35.5" cy="23.5" r="1.6" fill="#2c384a" />
  <polygon points="32,25 40,27 32,29" fill="#ff8426" stroke="#a34908" stroke-width="1.2" stroke-linejoin="round" />
  <circle cx="26" cy="27" r="1.8" fill="#ff99ac" opacity="0.85" />
  <circle cx="32" cy="41" r="1.8" fill="#2c384a" />
  <circle cx="32" cy="47" r="1.8" fill="#2c384a" />
</svg>`,
  ]),
});

/**
 * Deterministically returns either `null` (~60% of tiles) or a miniature
 * themed SVG prop (`viewBox="0 0 64 64"`, ~40% of tiles) for a wall cell at
 * `(r, c)`. Uses pure integer arithmetic with zero orthogonal clumping.
 */
export function getWallDecorSvg(worldId, r, c) {
  if (
    r === null ||
    r === undefined ||
    r === '' ||
    c === null ||
    c === undefined ||
    c === '' ||
    typeof r === 'boolean' ||
    typeof c === 'boolean' ||
    (typeof r !== 'number' && typeof r !== 'string') ||
    (typeof c !== 'number' && typeof c !== 'string')
  ) {
    return null;
  }
  if (typeof r === 'string' && r.trim() === '') return null;
  if (typeof c === 'string' && c.trim() === '') return null;

  const row = Number(r);
  const col = Number(c);
  if (!Number.isFinite(row) || !Number.isFinite(col) || row < 0 || col < 0) {
    return null;
  }

  const ir = Math.trunc(row);
  const ic = Math.trunc(col);

  const id = resolveWorldId(worldId);
  const h = (ir * 11 + ic * 19 + ((ir ^ ic) * 5) + 1) >>> 0;
  if (h % 10 >= 4) {
    return null;
  }

  const props = WALL_DECOR_SVGS[id];
  const propIdx = (ir * 3 + ic * 5 + Math.floor(h / 10)) >>> 0;
  return props[propIdx % props.length];
}
