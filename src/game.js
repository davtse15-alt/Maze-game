import {
  CHARACTER_ORDER,
  CHARACTERS,
  getSpriteMarkup,
  getGoalMarkup,
  getTrailMarkup,
  getArrowIconSvg,
} from './sprites.js';
import {
  WORLD_ORDER,
  WORLDS,
  getWorld,
  getWorldForLevel,
  getWorldBackdropSvg,
  getWallDecorSvg,
} from './themes.js';
import { getMazeForLevel, computeShortestPath } from './levels.js';
import { sound } from './audio.js';

const STORAGE_KEY = 'littleStepsMaze.v1';
const CHECKPOINT_MIN_MOVES = 5;

const VALID_DIFFICULTIES = new Set(['auto', 'easy', 'medium', 'hard']);
const VALID_WORLD_MODES = new Set(['auto', ...WORLD_ORDER]);
const VALID_CHARACTERS = new Set(CHARACTER_ORDER);

const DIR_DELTAS = Object.freeze({
  up: Object.freeze({ dr: -1, dc: 0 }),
  down: Object.freeze({ dr: 1, dc: 0 }),
  left: Object.freeze({ dr: 0, dc: -1 }),
  right: Object.freeze({ dr: 0, dc: 1 }),
});

const INTERACTIVE_SELECTOR =
  'button, input, select, textarea, a[href], [role="button"], [tabindex]:not([tabindex="-1"])';

const TEXT_INPUT_SELECTOR = 'input, textarea, select, [contenteditable="true"], [contenteditable=""]';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* ==========================================================================
   Resilient LocalStorage Persistence (Bug #9)
   ========================================================================== */

const DEFAULT_PREFS = Object.freeze({
  stars: 0,
  characterId: 'bunny',
  worldMode: 'auto',
  difficulty: 'auto',
  soundEnabled: true,
});

function loadPersistedState() {
  const result = { ...DEFAULT_PREFS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return result;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return result;

    if (Number.isSafeInteger(parsed.stars) && parsed.stars >= 0 && parsed.stars <= 999999) {
      result.stars = parsed.stars;
    }
    if (typeof parsed.characterId === 'string' && VALID_CHARACTERS.has(parsed.characterId)) {
      result.characterId = parsed.characterId;
    }
    if (typeof parsed.worldMode === 'string' && VALID_WORLD_MODES.has(parsed.worldMode)) {
      result.worldMode = parsed.worldMode;
    }
    if (typeof parsed.difficulty === 'string' && VALID_DIFFICULTIES.has(parsed.difficulty)) {
      result.difficulty = parsed.difficulty;
    }
    if (typeof parsed.soundEnabled === 'boolean') {
      result.soundEnabled = parsed.soundEnabled;
    }
  } catch {
    // Gracefully ignore blocked, private-mode, or corrupted localStorage
  }
  return result;
}

function savePersistedState() {
  try {
    const payload = {
      stars: state.stars,
      characterId: state.characterId,
      worldMode: state.worldMode,
      difficulty: state.difficulty,
      soundEnabled: sound.enabled,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Gracefully ignore blocked or quota-exceeded localStorage
  }
}

/* ==========================================================================
   Game State & Cached DOM References
   ========================================================================== */

const state = {
  characterId: DEFAULT_PREFS.characterId,
  worldMode: DEFAULT_PREFS.worldMode,
  activeWorldId: 'london',
  lastAnnouncedWorldId: null,
  difficulty: DEFAULT_PREFS.difficulty,
  levelNumber: 1,
  stars: DEFAULT_PREFS.stars,
  maze: null,
  playerPos: { r: 0, c: 0 },
  turnStartPos: { r: 0, c: 0 },
  remainingMoves: 0,
  moveQueue: [],
  trailEntries: [], // Array of { r, c, dir, el } for resize repositioning (Bug #2)
  phase: 'PLANNING', // 'PLANNING' | 'RUNNING' | 'BONK' | 'CELEBRATING'
  runToken: 0,
  queueToken: 0,
};

function isCheckpointMode() {
  return Boolean(state.maze && state.maze.targetMoves >= CHECKPOINT_MIN_MOVES);
}

const dom = {
  body: document.body,
  ambientLayer: document.getElementById('ambient-layer'),
  worldBackdrop: document.getElementById('world-backdrop'),
  starCount: document.getElementById('star-count'),
  levelLabel: document.getElementById('level-label'),
  worldLabel: document.getElementById('world-label'),
  statusMessage: document.getElementById('status-message'),
  mazeBoard: document.getElementById('maze-board'),
  trailLayer: document.getElementById('trail-layer'),
  playerSprite: document.getElementById('player-sprite'),
  confettiCanvas: document.getElementById('confetti-canvas'),
  winOverlay: document.getElementById('win-overlay'),
  winGraphic: document.getElementById('win-graphic'),
  winTitle: document.getElementById('win-title'),
  btnNextLevel: document.getElementById('btn-next-level'),
  goalCue: document.getElementById('goal-cue'),
  cueChar: document.getElementById('cue-char'),
  cueGoal: document.getElementById('cue-goal'),
  moveSlots: document.getElementById('move-slots'),
  btnUndo: document.getElementById('btn-undo'),
  btnClear: document.getElementById('btn-clear'),
  btnGo: document.getElementById('btn-go'),
  btnNewMaze: document.getElementById('btn-new-maze'),
  btnSound: document.getElementById('btn-sound'),
  btnSpeak: document.getElementById('btn-speak'),
  iconSoundOn: document.getElementById('icon-sound-on'),
  iconSoundOff: document.getElementById('icon-sound-off'),
  arrowButtons: Array.from(document.querySelectorAll('.arrow-btn')),
  charButtons: Array.from(document.querySelectorAll('.char-btn')),
  worldButtons: Array.from(document.querySelectorAll('.world-btn')),
  diffButtons: Array.from(document.querySelectorAll('.diff-btn')),
};

let repositionRaf = null;
let boardResizeObserver = null;

/* ==========================================================================
   Initialization
   ========================================================================== */

function init() {
  const persisted = loadPersistedState();
  state.stars = persisted.stars;
  state.characterId = persisted.characterId;
  state.worldMode = persisted.worldMode;
  state.difficulty = persisted.difficulty;

  // Sync persisted stars & sound UI
  dom.starCount.textContent = String(state.stars);
  sound.setEnabled(persisted.soundEnabled);
  syncSoundButtonUi();
  syncDifficultyButtonsUi();

  // Populate character preview icons once using static CHARACTERS[id].sprite (unique sprite-<id>-* IDs)
  document.querySelectorAll('.char-preview').forEach((el) => {
    const id = el.dataset.preview;
    if (CHARACTERS[id]) {
      el.innerHTML = CHARACTERS[id].sprite;
    }
  });

  bindEvents();

  // Initial level load is silent so no pre-gesture autoplay runs before user interaction
  loadLevel(1, { forceShuffle: false, speakPrompt: false });
}

function syncSoundButtonUi() {
  const enabled = Boolean(sound.enabled);
  dom.btnSound.setAttribute('aria-pressed', String(enabled));
  dom.iconSoundOn.toggleAttribute('hidden', !enabled);
  dom.iconSoundOn.classList.toggle('hidden', !enabled);
  dom.iconSoundOff.toggleAttribute('hidden', enabled);
  dom.iconSoundOff.classList.toggle('hidden', enabled);
}

function syncDifficultyButtonsUi() {
  dom.diffButtons.forEach((btn) => {
    const active = btn.dataset.diff === state.difficulty;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
}

function syncCharacterButtonsUi() {
  dom.charButtons.forEach((btn) => {
    const active = btn.dataset.char === state.characterId;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
}

function syncWorldButtonsUi() {
  dom.worldButtons.forEach((btn) => {
    const active = btn.dataset.world === state.worldMode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
}

/* ==========================================================================
   Event Binding & Focus-Safe Keyboard Controls (Bug #3)
   ========================================================================== */

function bindInstantTap(el, handler) {
  if (!el) return;
  let lastTouchAt = 0;

  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    if (el.disabled) return;
    e.preventDefault();
    lastTouchAt = Date.now();
    try {
      window.focus();
    } catch {
      // Ignore cross-origin focus restrictions
    }
    flashButton(el);
    handler();
  });

  el.addEventListener('click', () => {
    if (el.disabled) return;
    if (Date.now() - lastTouchAt < 500) return;
    handler();
  });
}

function bindEvents() {
  // First-gesture iframe audio unlock (idempotent & non-blocking)
  const unlockAudio = () => sound.unlock();
  window.addEventListener('pointerdown', unlockAudio, { capture: true, passive: true });
  window.addEventListener('keydown', unlockAudio, { capture: true, passive: true });

  // Arrow D-pad buttons (instant touch response on iPad + standard click on desktop)
  dom.arrowButtons.forEach((btn) => {
    bindInstantTap(btn, () => queueMove(btn.dataset.dir));
  });

  // Planning & execution action buttons
  bindInstantTap(dom.btnUndo, undoMove);
  bindInstantTap(dom.btnClear, clearMoves);
  bindInstantTap(dom.btnGo, runMoves);
  bindInstantTap(dom.btnNextLevel, advanceLevel);

  // Shuffle / New Maze button (Bug #6: preserves targetMoves in auto mode)
  dom.btnNewMaze.addEventListener('click', () => {
    sound.unlock();
    sound.playUiPop();
    loadLevel(state.levelNumber, { forceShuffle: true, speakPrompt: true });
  });

  // Repeat spoken instruction button
  dom.btnSpeak.addEventListener('click', handleSpeakPrompt);

  // Sound mute toggle
  dom.btnSound.addEventListener('click', () => {
    const nextEnabled = !sound.enabled;
    sound.setEnabled(nextEnabled);
    syncSoundButtonUi();
    savePersistedState();
    if (nextEnabled) {
      sound.unlock();
      sound.playTap(2, state.activeWorldId);
    }
  });

  // Character picker buttons (Bug #4: safe mid-run & celebrating handling)
  dom.charButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      selectCharacter(btn.dataset.char);
    });
  });

  // World picker buttons (Bug #4: safe mid-run & celebrating handling)
  dom.worldButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      selectWorld(btn.dataset.world);
    });
  });

  // Parent difficulty picker
  dom.diffButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextDiff = btn.dataset.diff;
      if (!VALID_DIFFICULTIES.has(nextDiff) || state.difficulty === nextDiff) return;
      sound.unlock();
      state.difficulty = nextDiff;
      syncDifficultyButtonsUi();
      savePersistedState();
      state.levelNumber = 1;
      loadLevel(1, { forceShuffle: false, speakPrompt: true });
    });
  });

  // Keyboard controls (Arrows / WASD / Backspace / Escape / focus-safe Enter & Space)
  window.addEventListener('keydown', handleKeyDown);

  // Receive forwarded keyboard events from the Playroom hub (fixes iPad Magic Keyboard inside iframe)
  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    const data = event.data;
    if (!data || data.type !== 'playroom-keydown') return;
    handleKeyDown({
      key: typeof data.key === 'string' ? data.key : '',
      code: typeof data.code === 'string' ? data.code : '',
      keyCode: Number.isInteger(data.keyCode) ? data.keyCode : 0,
      repeat: Boolean(data.repeat),
      metaKey: Boolean(data.metaKey),
      ctrlKey: Boolean(data.ctrlKey),
      altKey: Boolean(data.altKey),
      preventDefault() {},
    });
  });

  // Resize & ResizeObserver trail + sprite repositioning (Bug #2)
  window.addEventListener('resize', scheduleStageReposition);
  if (typeof ResizeObserver === 'function' && dom.mazeBoard) {
    boardResizeObserver = new ResizeObserver(() => {
      scheduleStageReposition();
    });
    boardResizeObserver.observe(dom.mazeBoard);
  }
}

function resolveDirectionFromKey(e) {
  const keyMap = {
    ArrowUp: 'up',
    Up: 'up',
    UIKeyInputUpArrow: 'up',
    w: 'up',
    W: 'up',
    ArrowDown: 'down',
    Down: 'down',
    UIKeyInputDownArrow: 'down',
    s: 'down',
    S: 'down',
    ArrowLeft: 'left',
    Left: 'left',
    UIKeyInputLeftArrow: 'left',
    a: 'left',
    A: 'left',
    ArrowRight: 'right',
    Right: 'right',
    UIKeyInputRightArrow: 'right',
    d: 'right',
    D: 'right',
  };
  if (keyMap[e.key]) return keyMap[e.key];

  const codeMap = {
    ArrowUp: 'up',
    KeyW: 'up',
    ArrowDown: 'down',
    KeyS: 'down',
    ArrowLeft: 'left',
    KeyA: 'left',
    ArrowRight: 'right',
    KeyD: 'right',
  };
  if (codeMap[e.code]) return codeMap[e.code];

  const keyCodeMap = {
    38: 'up',
    40: 'down',
    37: 'left',
    39: 'right',
  };
  return keyCodeMap[e.keyCode] || null;
}

function handleKeyDown(e) {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;

  const active = document.activeElement;
  const isTextInput = Boolean(
    active && (active.matches?.(TEXT_INPUT_SELECTOR) || active.isContentEditable)
  );

  const dir = resolveDirectionFromKey(e);
  if (dir) {
    if (isTextInput) return;
    e.preventDefault();
    if (
      state.phase === 'PLANNING' &&
      active &&
      active !== document.body &&
      active !== dom.btnGo &&
      active.matches?.(INTERACTIVE_SELECTOR)
    ) {
      active.blur();
    }
    flashButton(document.getElementById(`btn-${dir}`));
    queueMove(dir);
    return;
  }

  if (e.key === 'Backspace' || e.code === 'Backspace' || e.keyCode === 8) {
    if (isTextInput) return;
    e.preventDefault();
    undoMove();
    return;
  }

  if (e.key === 'Escape' || e.key === 'Esc' || e.code === 'Escape' || e.keyCode === 27) {
    if (isTextInput) return;
    if (state.phase === 'PLANNING' && state.moveQueue.length > 0) {
      e.preventDefault();
      clearMoves();
    }
    return;
  }

  if (
    e.key === 'Enter' ||
    e.key === ' ' ||
    e.key === 'Spacebar' ||
    e.code === 'Enter' ||
    e.code === 'Space' ||
    e.keyCode === 13 ||
    e.keyCode === 32
  ) {
    if (isTextInput) return;

    // Bug #3 Fix: Do NOT hijack Enter/Space when another interactive control is focused
    const isOtherInteractive = Boolean(
      active &&
        active !== document.body &&
        active !== dom.btnGo &&
        active !== dom.btnNextLevel &&
        active.matches?.(INTERACTIVE_SELECTOR)
    );
    if (isOtherInteractive) {
      return;
    }

    if (state.phase === 'CELEBRATING') {
      if (!dom.winOverlay.hidden) {
        e.preventDefault();
        advanceLevel();
      } else if (e.key === ' ') {
        e.preventDefault();
      }
    } else if (state.phase === 'PLANNING' && state.moveQueue.length > 0) {
      e.preventDefault();
      flashButton(dom.btnGo);
      runMoves();
    }
  }
}

function flashButton(btn) {
  if (!btn || btn.disabled) return;
  btn.classList.add('pressed');
  setTimeout(() => btn.classList.remove('pressed'), 140);
}

function handleSpeakPrompt() {
  sound.unlock();
  if (!state.maze) return;

  if (state.phase === 'CELEBRATING') {
    sound.playWinCelebration(state.characterId, state.activeWorldId);
    return;
  }

  if (state.phase === 'PLANNING') {
    const slotTotal = state.remainingMoves || state.maze.targetMoves;
    if (state.moveQueue.length >= slotTotal) {
      sound.speakPressGo({ interrupt: true });
    } else {
      sound.playLevelPrompt({
        moveCount: slotTotal,
        charId: state.characterId,
        worldId: state.activeWorldId,
        isWorldIntro: false,
      });
    }
  }
}

/* ==========================================================================
   Character & World Theme Controllers (M1 + M2 Integration + Bug #4)
   ========================================================================== */

function getDefaultFacing(maze) {
  if (!maze) return 'right';
  return maze.goal.c < maze.start.c ? 'left' : 'right';
}

function renderPlayerSprite() {
  const numberValue = state.maze?.targetMoves ?? 3;
  dom.playerSprite.innerHTML = getSpriteMarkup(state.characterId, { numberValue });
  dom.playerSprite.dataset.char = state.characterId;
}

function updateGoalItemMarkup() {
  const char = CHARACTERS[state.characterId];
  const goalEl = dom.mazeBoard.querySelector('.goal-item');
  if (goalEl && char) {
    goalEl.innerHTML = getGoalMarkup(state.characterId);
    goalEl.setAttribute('aria-label', char.goalName);
  }
}

function updatePictorialCues() {
  const char = CHARACTERS[state.characterId];
  if (!char) return;
  const numberValue = state.maze?.targetMoves ?? 3;

  if (dom.cueChar) {
    dom.cueChar.innerHTML = getSpriteMarkup(state.characterId, {
      idPrefix: 'cue-char',
      numberValue,
    });
  }
  if (dom.cueGoal) {
    dom.cueGoal.innerHTML = getGoalMarkup(state.characterId, {
      idPrefix: 'cue-goal',
    });
  }
  if (dom.goalCue) {
    dom.goalCue.setAttribute('aria-label', `Help ${char.name} find the ${char.goalName}`);
  }
  if (dom.winGraphic) {
    const winCharSvg = getSpriteMarkup(state.characterId, {
      idPrefix: 'win-char',
      numberValue,
    });
    const winGoalSvg = getGoalMarkup(state.characterId, {
      idPrefix: 'win-goal',
    });
    dom.winGraphic.innerHTML = `<span class="win-graphic-icon">${winCharSvg}</span><span class="win-graphic-icon">${winGoalSvg}</span>`;
  }
}

function updateTrailFootprintsForCharacter() {
  for (const entry of state.trailEntries) {
    entry.el.innerHTML = getTrailMarkup(state.characterId, entry.dir);
  }
}

function selectCharacter(charId) {
  if (state.phase === 'RUNNING' || state.phase === 'BONK') return;
  const char = CHARACTERS[charId];
  if (!char) return;
  sound.unlock();
  sound.playUiPop();

  state.characterId = charId;
  applyCharacterVisuals();
  savePersistedState();

  if (state.phase === 'CELEBRATING') {
    dom.playerSprite.dataset.state = 'celebrate';
    dom.winTitle.textContent = char.winText;
    dom.statusMessage.textContent = char.winText;
    updateTrailFootprintsForCharacter();
  } else if (state.phase === 'PLANNING' && state.maze) {
    updateStatusPrompt();
  }

  sound.speak(char.voiceIntroKey, { interrupt: true });
}

function applyCharacterVisuals() {
  syncCharacterButtonsUi();
  renderPlayerSprite();
  updateGoalItemMarkup();
  updatePictorialCues();
}

function resolveActiveWorld(levelNumber) {
  if (state.worldMode !== 'auto' && Object.hasOwn(WORLDS, state.worldMode)) {
    return getWorld(state.worldMode);
  }
  return getWorld(getWorldForLevel(levelNumber));
}

function refreshWallDecor(worldId) {
  const wallTiles = dom.mazeBoard.querySelectorAll('.maze-tile[data-type="wall"]');
  wallTiles.forEach((tile) => {
    const r = Number(tile.dataset.r);
    const c = Number(tile.dataset.c);
    const decor = getWallDecorSvg(worldId, r, c);
    if (decor) {
      tile.classList.add('has-decor');
      tile.innerHTML = `<div class="wall-decor" aria-hidden="true">${decor}</div>`;
    } else {
      tile.classList.remove('has-decor');
      tile.innerHTML = '';
    }
  });
}

function applyWorldTheme(worldOrId, { updateWalls = false } = {}) {
  const world = getWorld(worldOrId);
  state.activeWorldId = world.id;

  dom.body.dataset.world = world.id;
  dom.worldLabel.innerHTML = `${world.emoji} <span class="sr-only">${world.name}</span>`;
  dom.worldLabel.title = world.tagline;
  dom.worldBackdrop.innerHTML = getWorldBackdropSvg(world.id);

  if (dom.ambientLayer) {
    dom.ambientLayer.dataset.ambient = world.ambientEffect;
    dom.ambientLayer.className = `ambient-layer ambient-${world.ambientEffect}`;
  }

  syncWorldButtonsUi();

  if (updateWalls) {
    refreshWallDecor(world.id);
  }
}

function selectWorld(worldMode) {
  if (state.phase === 'RUNNING' || state.phase === 'BONK') return;
  if (!VALID_WORLD_MODES.has(worldMode)) return;
  sound.unlock();
  sound.playUiPop();

  const previousWorldId = state.activeWorldId;
  state.worldMode = worldMode;
  const resolved = resolveActiveWorld(state.levelNumber);
  if (state.maze) {
    state.maze.worldId = resolved.id;
  }
  applyWorldTheme(resolved, { updateWalls: true });
  state.lastAnnouncedWorldId = resolved.id;
  savePersistedState();

  if (worldMode !== 'auto' || resolved.id !== previousWorldId) {
    sound.speak(resolved.voiceWelcomeKey, { interrupt: true });
  }
}

/* ==========================================================================
   Trails & Stage Positioning (Bug #2)
   ========================================================================== */

function clearTrails() {
  state.trailEntries = [];
  dom.trailLayer.innerHTML = '';
}

function getTileRect(r, c) {
  const tile = dom.mazeBoard.querySelector(`.maze-tile[data-r="${r}"][data-c="${c}"]`);
  if (!tile) return null;
  return {
    left: tile.offsetLeft,
    top: tile.offsetTop,
    width: tile.offsetWidth,
    height: tile.offsetHeight,
  };
}

function positionSpriteAt(r, c, instant = false, nudge = null) {
  dom.playerSprite.dataset.r = String(r);
  dom.playerSprite.dataset.c = String(c);

  const rect = getTileRect(r, c);
  if (!rect) return;

  dom.playerSprite.classList.toggle('instant', instant);
  dom.playerSprite.classList.toggle('bonk-nudge', Boolean(nudge));

  dom.playerSprite.style.width = `${rect.width}px`;
  dom.playerSprite.style.height = `${rect.height}px`;

  const offsetX = nudge ? nudge.dc * rect.width * 0.3 : 0;
  const offsetY = nudge ? nudge.dr * rect.height * 0.3 : 0;
  dom.playerSprite.style.transform = `translate3d(${rect.left + offsetX}px, ${rect.top + offsetY}px, 0)`;

  if (instant) {
    // Force reflow so subsequent normal steps animate cleanly
    void dom.playerSprite.offsetWidth;
    dom.playerSprite.classList.remove('instant');
  }
}

function positionTrailElement(el, r, c) {
  const rect = getTileRect(r, c);
  if (!rect) return;
  el.style.left = `${rect.left + rect.width / 2}px`;
  el.style.top = `${rect.top + rect.height / 2}px`;
}

function addTrailMark(r, c, dir) {
  const rect = getTileRect(r, c);
  if (!rect) return;

  const mark = document.createElement('div');
  mark.className = 'trail-mark has-svg';
  mark.innerHTML = getTrailMarkup(state.characterId, dir);
  positionTrailElement(mark, r, c);
  dom.trailLayer.appendChild(mark);
  state.trailEntries.push({ r, c, dir, el: mark });
}

function repositionStageOverlays() {
  if (!state.maze) return;
  positionSpriteAt(state.playerPos.r, state.playerPos.c, true);
  for (const entry of state.trailEntries) {
    positionTrailElement(entry.el, entry.r, entry.c);
  }
}

function scheduleStageReposition() {
  if (repositionRaf !== null) return;
  repositionRaf = requestAnimationFrame(() => {
    repositionRaf = null;
    repositionStageOverlays();
  });
}

/* ==========================================================================
   Level Setup, Board Rendering & Slot Tray
   ========================================================================== */

function loadLevel(levelNumber, { forceShuffle = false, speakPrompt = true } = {}) {
  const loadToken = ++state.runToken; // Cancel any in-flight animation
  state.queueToken += 1;
  sound.stopVoice();

  state.levelNumber = levelNumber;
  state.phase = 'PLANNING';
  state.moveQueue = [];
  stopConfetti();
  dom.winOverlay.hidden = true;
  clearTrails();

  const worldOverride = state.worldMode === 'auto' ? undefined : state.worldMode;
  const previousMaze = state.maze;

  if (forceShuffle) {
    // Bug #6 Fix: preserve exact targetMoves in auto mode when shuffling
    state.maze = getMazeForLevel(levelNumber, state.difficulty, {
      forceProcedural: true,
      targetMoves: state.difficulty === 'auto' ? previousMaze?.targetMoves : undefined,
      previousMaze,
      worldId: worldOverride,
    });
  } else {
    state.maze = getMazeForLevel(levelNumber, state.difficulty, {
      worldId: worldOverride,
    });
  }

  state.playerPos = { ...state.maze.start };
  state.turnStartPos = { ...state.maze.start };
  state.remainingMoves = state.maze.targetMoves;

  const resolvedWorld = resolveActiveWorld(levelNumber);
  const isWorldIntro =
    state.worldMode === 'auto' &&
    state.lastAnnouncedWorldId !== null &&
    resolvedWorld.id !== state.lastAnnouncedWorldId;
  state.lastAnnouncedWorldId = resolvedWorld.id;

  applyWorldTheme(resolvedWorld, { updateWalls: false });
  applyCharacterVisuals();

  dom.levelLabel.textContent = `🏁 ${levelNumber}`;
  renderBoard();
  renderSlots();
  updateControlsState();
  updateStatusPrompt();

  const defaultFacing = getDefaultFacing(state.maze);
  dom.playerSprite.classList.remove('bonk-nudge');
  dom.playerSprite.dataset.state = 'idle';
  dom.playerSprite.dataset.facing = defaultFacing;
  dom.playerSprite.dataset.dir = defaultFacing;
  dom.playerSprite.dataset.r = String(state.playerPos.r);
  dom.playerSprite.dataset.c = String(state.playerPos.c);

  // Position sprite immediately and re-confirm once layout settles if still on this load
  positionSpriteAt(state.playerPos.r, state.playerPos.c, true);
  requestAnimationFrame(() => {
    if (loadToken !== state.runToken || state.phase !== 'PLANNING') return;
    positionSpriteAt(state.playerPos.r, state.playerPos.c, true);
  });

  if (speakPrompt) {
    sound.playLevelPrompt({
      moveCount: state.maze.targetMoves,
      charId: state.characterId,
      worldId: resolvedWorld.id,
      isWorldIntro,
    });
  }
}

function advanceLevel() {
  if (state.phase !== 'CELEBRATING' || dom.winOverlay.hidden) return;
  sound.unlock();
  sound.playNextLevel();
  state.levelNumber += 1;
  loadLevel(state.levelNumber, { forceShuffle: false, speakPrompt: true });
}

function renderBoard() {
  const { grid, width, height, start, goal } = state.maze;
  const char = CHARACTERS[state.characterId];
  const worldId = state.activeWorldId;

  dom.mazeBoard.style.gridTemplateColumns = `repeat(${width}, 1fr)`;
  dom.mazeBoard.style.gridTemplateRows = `repeat(${height}, 1fr)`;
  dom.mazeBoard.innerHTML = '';

  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const tile = document.createElement('div');
      tile.classList.add('maze-tile');
      tile.dataset.r = String(r);
      tile.dataset.c = String(c);

      if (grid[r][c] === 1) {
        tile.classList.add('wall');
        tile.dataset.type = 'wall';
        const decor = getWallDecorSvg(worldId, r, c);
        if (decor) {
          tile.classList.add('has-decor');
          tile.innerHTML = `<div class="wall-decor" aria-hidden="true">${decor}</div>`;
        }
      } else if (r === start.r && c === start.c) {
        tile.classList.add('path', 'start');
        tile.dataset.type = 'start';
        tile.innerHTML = '<span class="start-dot" aria-hidden="true"></span>';
      } else if (r === goal.r && c === goal.c) {
        tile.classList.add('path', 'goal');
        tile.dataset.type = 'goal';
        tile.innerHTML = `<div class="goal-item" role="img" aria-label="${char.goalName}">${getGoalMarkup(state.characterId)}</div>`;
      } else {
        tile.classList.add('path');
        if ((r + c) % 2 === 1) {
          tile.classList.add('alt');
        }
        tile.dataset.type = 'path';
      }

      dom.mazeBoard.appendChild(tile);
    }
  }
}

function renderSlots() {
  const total = state.remainingMoves || state.maze.targetMoves;
  const nextIndex = state.phase === 'PLANNING' ? state.moveQueue.length : -1;
  dom.moveSlots.innerHTML = '';

  for (let i = 0; i < total; i++) {
    const slot = document.createElement('div');
    slot.className = 'move-slot';
    slot.setAttribute('role', 'listitem');
    slot.dataset.index = String(i);

    const dir = state.moveQueue[i];
    if (dir) {
      slot.classList.add('filled');
      slot.dataset.dir = dir;
      slot.innerHTML = getArrowIconSvg(dir, 28);
      slot.setAttribute('aria-label', `Step ${i + 1}: ${dir}`);
    } else {
      if (i === nextIndex) {
        slot.classList.add('next');
      }
      slot.textContent = String(i + 1);
      slot.setAttribute('aria-label', `Step ${i + 1}: empty`);
    }

    dom.moveSlots.appendChild(slot);
  }
}

function updateControlsState() {
  const slotTotal = state.remainingMoves || state.maze.targetMoves;
  const isPlanning = state.phase === 'PLANNING';
  const isBusy = state.phase === 'RUNNING' || state.phase === 'BONK';
  const isFull = state.moveQueue.length >= slotTotal;
  const hasMoves = state.moveQueue.length > 0;

  dom.arrowButtons.forEach((btn) => {
    btn.disabled = !isPlanning || isFull;
  });

  dom.charButtons.forEach((btn) => {
    btn.disabled = isBusy;
  });

  dom.worldButtons.forEach((btn) => {
    btn.disabled = isBusy;
  });

  dom.btnUndo.disabled = !isPlanning || !hasMoves;
  dom.btnClear.disabled = !isPlanning || !hasMoves;
  dom.btnGo.disabled = !isPlanning || !hasMoves;
  dom.btnGo.classList.toggle('ready-pulse', isPlanning && isFull);
}

function updateStatusPrompt() {
  const slotTotal = state.remainingMoves || state.maze.targetMoves;
  const remaining = slotTotal - state.moveQueue.length;
  const char = CHARACTERS[state.characterId];
  if (remaining === slotTotal) {
    dom.statusMessage.textContent = `Tap ${remaining} arrows to help ${char.name} find the ${char.goalName}!`;
  } else if (remaining > 1) {
    dom.statusMessage.textContent = `${remaining} more arrows, then press GO!`;
  } else if (remaining === 1) {
    dom.statusMessage.textContent = '1 more arrow, then press GO!';
  } else {
    dom.statusMessage.textContent = 'All set! Press the green GO! button!';
  }
}

/* ==========================================================================
   Move Queue & Planning Controls
   ========================================================================== */

function queueMove(dir) {
  const slotTotal = state.remainingMoves || state.maze.targetMoves;
  if (!DIR_DELTAS[dir]) return;
  if (state.phase !== 'PLANNING') return;
  if (state.moveQueue.length >= slotTotal) return;

  sound.unlock();
  state.moveQueue.push(dir);
  state.queueToken += 1;
  const qToken = state.queueToken;

  const dirPromise = sound.playDirection(dir, state.moveQueue.length - 1, state.activeWorldId);
  renderSlots();
  updateControlsState();
  updateStatusPrompt();

  // Gently prompt "Press GO!" after the final direction finishes speaking
  if (state.moveQueue.length === slotTotal) {
    Promise.resolve(dirPromise).then((played) => {
      if (
        played &&
        qToken === state.queueToken &&
        state.phase === 'PLANNING' &&
        state.moveQueue.length === slotTotal
      ) {
        sound.speakPressGo({ interrupt: false });
      }
    });
  }
}

function undoMove() {
  if (state.phase !== 'PLANNING' || state.moveQueue.length === 0) return;
  sound.unlock();
  state.queueToken += 1;
  sound.stopVoice();
  state.moveQueue.pop();
  sound.playUndo();
  renderSlots();
  updateControlsState();
  updateStatusPrompt();
}

function clearMoves() {
  if (state.phase !== 'PLANNING' || state.moveQueue.length === 0) return;
  sound.unlock();
  state.queueToken += 1;
  sound.stopVoice();
  state.moveQueue = [];
  sound.playClear();
  renderSlots();
  updateControlsState();
  updateStatusPrompt();
}

/* ==========================================================================
   Step-by-Step Walking Execution, Bonk & Celebration (Bug #5)
   ========================================================================== */

async function runMoves() {
  if (state.phase !== 'PLANNING' || state.moveQueue.length === 0) return;

  sound.unlock();
  const token = ++state.runToken;
  state.queueToken += 1;
  state.phase = 'RUNNING';
  updateControlsState();

  const checkpointMode = isCheckpointMode();
  if (!checkpointMode) {
    clearTrails();
  }
  const trailCountBeforeTurn = state.trailEntries.length;

  sound.playGoFeedback();

  const char = CHARACTERS[state.characterId];
  dom.statusMessage.textContent = `Go, ${char.name}, go!`;

  const slotEls = Array.from(dom.moveSlots.querySelectorAll('.move-slot'));

  for (let i = 0; i < state.moveQueue.length; i++) {
    if (token !== state.runToken) return;

    const dir = state.moveQueue[i];
    const delta = DIR_DELTAS[dir];
    const slotEl = slotEls[i];

    dom.playerSprite.dataset.dir = dir;
    if (dir === 'left' || dir === 'right') {
      dom.playerSprite.dataset.facing = dir;
    }

    slotEl?.classList.remove('next');
    slotEl?.classList.add('executing');

    const nr = state.playerPos.r + delta.dr;
    const nc = state.playerPos.c + delta.dc;
    const outOfBounds =
      nr < 0 || nr >= state.maze.height || nc < 0 || nc >= state.maze.width;
    const hitWall = outOfBounds || state.maze.grid[nr][nc] === 1;

    if (hitWall) {
      await handleBonk(
        token,
        delta,
        slotEl,
        'wall',
        'Boing! Oops, a wall! Let’s try again!',
        trailCountBeforeTurn
      );
      return;
    }

    // Valid step: leave directional footprint & walk smoothly to next tile
    addTrailMark(state.playerPos.r, state.playerPos.c, dir);
    state.playerPos = { r: nr, c: nc };
    dom.playerSprite.dataset.state = 'walking';
    sound.playStep(i, state.characterId);
    positionSpriteAt(nr, nc, false);

    await sleep(490);
    if (token !== state.runToken) return;

    slotEl?.classList.remove('executing');
    slotEl?.classList.add('done');

    // Reached the goal!
    if (nr === state.maze.goal.r && nc === state.maze.goal.c) {
      handleWin(token);
      return;
    }
  }

  // On longer mazes (5+ moves), stop happily in place and continue from this checkpoint!
  if (checkpointMode) {
    state.turnStartPos = { ...state.playerPos };
    const dist = computeShortestPath(state.maze.grid, state.playerPos, state.maze.goal);
    state.remainingMoves = dist > 0 ? dist : state.remainingMoves;
    dom.playerSprite.dataset.state = 'idle';
    state.moveQueue = [];
    state.phase = 'PLANNING';
    sound.playUiPop();
    renderSlots();
    updateControlsState();
    updateStatusPrompt();
    return;
  }

  // Short mazes (2–4 moves): finished queued moves without reaching the goal -> reset to start
  await handleBonk(
    token,
    null,
    null,
    'short',
    'Almost there! Let’s try again from the start!',
    0
  );
}

async function handleBonk(token, wallDelta, failedSlotEl, reason, message, trailCountBeforeTurn = 0) {
  if (token !== state.runToken) return;

  state.phase = 'BONK';
  updateControlsState();
  dom.statusMessage.textContent = message;
  sound.playBonkFeedback(reason);

  if (failedSlotEl) {
    failedSlotEl.classList.remove('executing');
    failedSlotEl.classList.add('failed');
  }

  // Playful nudge toward the wall and bounce back
  if (wallDelta) {
    positionSpriteAt(state.playerPos.r, state.playerPos.c, false, wallDelta);
    await sleep(150);
    if (token !== state.runToken) return;
    positionSpriteAt(state.playerPos.r, state.playerPos.c, false, null);
  }

  // Wobble with dizzy stars
  dom.playerSprite.dataset.state = 'bonk';
  await sleep(820);
  if (token !== state.runToken) return;

  // Return to last checkpoint on longer mazes (5+ moves), or start on shorter mazes (2–4 moves)
  const resetTarget = isCheckpointMode() ? state.turnStartPos : state.maze.start;
  const defaultFacing =
    state.maze.goal.c < resetTarget.c ? 'left' : 'right';
  state.playerPos = { ...resetTarget };
  dom.playerSprite.classList.remove('bonk-nudge');
  dom.playerSprite.dataset.facing = defaultFacing;
  dom.playerSprite.dataset.dir = defaultFacing;
  dom.playerSprite.dataset.state = 'resetting';
  positionSpriteAt(state.playerPos.r, state.playerPos.c, true);

  if (isCheckpointMode()) {
    while (state.trailEntries.length > trailCountBeforeTurn) {
      const removed = state.trailEntries.pop();
      removed?.el?.remove();
    }
  } else {
    clearTrails();
  }

  await sleep(500);
  if (token !== state.runToken) return;

  dom.playerSprite.dataset.state = 'idle';
  state.moveQueue = [];
  state.phase = 'PLANNING';
  renderSlots();
  updateControlsState();
  updateStatusPrompt();
}

function handleWin(token) {
  if (token !== state.runToken) return;

  state.phase = 'CELEBRATING';
  updateControlsState();
  state.stars += 1;
  dom.starCount.textContent = String(state.stars);
  savePersistedState();

  const char = CHARACTERS[state.characterId];
  dom.playerSprite.dataset.state = 'celebrate';
  dom.statusMessage.textContent = char.winText;
  dom.winTitle.textContent = char.winText;
  sound.playWinCelebration(state.characterId, state.activeWorldId);
  launchConfetti();

  setTimeout(() => {
    if (token !== state.runToken) return;
    dom.winOverlay.hidden = false;
    dom.btnNextLevel?.focus({ preventScroll: true });
  }, 550);
}

/* ==========================================================================
   World-Themed Lightweight Confetti Burst
   ========================================================================== */

let confettiRaf = null;

function launchConfetti() {
  stopConfetti();
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return;
  }

  const canvas = dom.confettiCanvas;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const dpr = window.devicePixelRatio || 1;
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const world = getWorld(state.activeWorldId);
  const colors =
    Array.isArray(world.confettiColors) && world.confettiColors.length > 0
      ? world.confettiColors
      : ['#ff6b81', '#ffad29', '#2ec4b6', '#3b9eff', '#ffd23f', '#67d96c'];

  const pieces = Array.from({ length: 58 }, () => ({
    x: rect.width * (0.25 + Math.random() * 0.5),
    y: rect.height * 0.45,
    vx: (Math.random() - 0.5) * 9,
    vy: -4 - Math.random() * 7,
    size: 7 + Math.random() * 7,
    color: colors[Math.floor(Math.random() * colors.length)],
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() - 0.5) * 0.25,
    life: 1,
  }));

  function frame() {
    ctx.clearRect(0, 0, rect.width, rect.height);
    let alive = false;

    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.24;
      p.rot += p.vrot;
      p.life -= 0.012;
      if (p.life > 0 && p.y < rect.height + 20) {
        alive = true;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
        ctx.restore();
      }
    }

    if (alive) {
      confettiRaf = requestAnimationFrame(frame);
    } else {
      ctx.clearRect(0, 0, rect.width, rect.height);
      confettiRaf = null;
    }
  }

  confettiRaf = requestAnimationFrame(frame);
}

function stopConfetti() {
  if (confettiRaf) {
    cancelAnimationFrame(confettiRaf);
    confettiRaf = null;
  }
  const canvas = dom.confettiCanvas;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
}

init();
