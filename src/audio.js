/**
 * Audio engine for Little Steps Maze.
 *
 * Combines:
 *  - Pre-generated static ElevenLabs MP3 spoken instructions (single-channel
 *    interruption, iframe/mobile gesture unlock, 404 caching, speechSynthesis fallback)
 *  - Dedicated SFX MP3 channel (never interrupting voice) with instant Web Audio fallback
 *  - Warm, toddler-friendly Web Audio API synthesis (pentatonic marimba taps,
 *    character-distinct footsteps, rubbery spring boing, joyful victory fanfare)
 *
 * Safe to import and invoke in headless Node.js without browser globals.
 */

import {
  VOICE_CLIPS,
  SFX_CLIPS,
  SFX_ASSETS_GENERATED,
  getWorldClipKey,
  getPromptTapClipKey,
  getCharacterWinClipKey,
  getDirectionClipKey,
} from './audio-manifest.js';

function getDefaultAudioCtor() {
  return typeof globalThis !== 'undefined' && typeof globalThis.Audio === 'function'
    ? globalThis.Audio
    : null;
}

function getDefaultAudioContextCtor() {
  if (typeof globalThis === 'undefined') return null;
  return globalThis.AudioContext || globalThis.webkitAudioContext || null;
}

function getDefaultSpeechSynthesis() {
  return typeof globalThis !== 'undefined' && globalThis.speechSynthesis
    ? globalThis.speechSynthesis
    : null;
}

function getDefaultSpeechUtteranceCtor() {
  return typeof globalThis !== 'undefined' && typeof globalThis.SpeechSynthesisUtterance === 'function'
    ? globalThis.SpeechSynthesisUtterance
    : null;
}

function normalizeOptions(options) {
  return options && typeof options === 'object' ? options : {};
}

function safeNonNegativeIndex(value) {
  let numeric = NaN;
  if (typeof value === 'number') {
    numeric = value;
  } else if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed !== '') {
      numeric = Number(trimmed);
    }
  }
  if (!Number.isFinite(numeric)) {
    return 0;
  }
  const truncated = Math.trunc(numeric);
  return Math.abs(truncated === 0 ? 0 : truncated);
}

export class SoundEngine {
  constructor(options = {}) {
    const opts = normalizeOptions(options);

    this.ctx = null;
    this.enabled = true;
    this.voiceEnabled = true;

    // C major pentatonic scale for warm ascending marimba taps
    this.scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];

    // Injectable configuration & dependencies for clean testing and Node safety
    this.voiceClips = opts.voiceClips && typeof opts.voiceClips === 'object' ? opts.voiceClips : VOICE_CLIPS;
    this.sfxClips = opts.sfxClips && typeof opts.sfxClips === 'object' ? opts.sfxClips : SFX_CLIPS;
    this._AudioCtor = opts.Audio !== undefined ? opts.Audio : undefined;
    this._AudioContextCtor = opts.AudioContext !== undefined ? opts.AudioContext : undefined;
    this._speechSynthesis = opts.speechSynthesis !== undefined ? opts.speechSynthesis : undefined;
    this._SpeechUtteranceCtor =
      opts.SpeechSynthesisUtterance !== undefined ? opts.SpeechSynthesisUtterance : undefined;

    this._useSpeechFallback = opts.useSpeechFallback !== false;
    this._useSfxAudioFiles =
      opts.useSfxAudioFiles !== undefined ? Boolean(opts.useSfxAudioFiles) : SFX_ASSETS_GENERATED;
    this._sequenceGapMs =
      typeof opts.sequenceGapMs === 'number' && Number.isFinite(opts.sequenceGapMs)
        ? Math.max(0, opts.sequenceGapMs)
        : 140;
    this._maxClipTimeoutMs =
      typeof opts.maxClipTimeoutMs === 'number' && Number.isFinite(opts.maxClipTimeoutMs)
        ? Math.max(0, opts.maxClipTimeoutMs)
        : 12_000;
    this._maxSpeechTimeoutMs =
      typeof opts.maxSpeechTimeoutMs === 'number' && Number.isFinite(opts.maxSpeechTimeoutMs)
        ? Math.max(0, opts.maxSpeechTimeoutMs)
        : 6_000;

    // Single-channel voice state
    this._voiceToken = 0;
    this._isSpeaking = false;
    this._activeCleanup = null;
    this._audioEl = null;
    this._lastAudioSrc = null;
    this._missingClips = new Set();

    // Separate SFX audio channel state (never interrupts voice)
    this._sfxToken = 0;
    this._sfxAudioEl = null;
    this._lastSfxSrc = null;
    this._activeSfxCleanup = null;
    this._missingSfxClips = new Set();

    // Gesture unlock flags
    this._unlocked = false;
    this._ctxUnlocked = false;
    this._audioPrimed = false;
  }

  _resolveAudioCtor() {
    if (this._AudioCtor !== undefined) return this._AudioCtor;
    return getDefaultAudioCtor();
  }

  _resolveAudioContextCtor() {
    if (this._AudioContextCtor !== undefined) return this._AudioContextCtor;
    return getDefaultAudioContextCtor();
  }

  _resolveSpeechSynthesis() {
    if (this._speechSynthesis !== undefined) return this._speechSynthesis;
    return getDefaultSpeechSynthesis();
  }

  _resolveSpeechUtteranceCtor() {
    if (this._SpeechUtteranceCtor !== undefined) return this._SpeechUtteranceCtor;
    return getDefaultSpeechUtteranceCtor();
  }

  _ensureContext() {
    if (!this.enabled) return null;
    try {
      if (this.ctx && this.ctx.state === 'closed') {
        this.ctx = null;
        this._ctxUnlocked = false;
      }
      if (!this.ctx) {
        const AudioCtx = this._resolveAudioContextCtor();
        if (typeof AudioCtx !== 'function') return null;
        this.ctx = new AudioCtx();
      }
      if (!this.ctx || typeof this.ctx !== 'object') {
        this.ctx = null;
        return null;
      }
      if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
        try {
          Promise.resolve(this.ctx.resume()).catch(() => {});
        } catch {
          // Ignore resume errors in restricted environments
        }
      }
      if (
        typeof this.ctx.createOscillator !== 'function' ||
        typeof this.ctx.createGain !== 'function'
      ) {
        return null;
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  /**
   * Unlock Web Audio API & prime HTMLAudioElement on the first user gesture.
   * Safe to call repeatedly and inside Playroom iframes or headless Node.
   */
  unlock() {
    try {
      if (this.enabled) {
        const ctx = this._ensureContext();
        if (ctx && !this._ctxUnlocked) {
          if (typeof ctx.createBuffer === 'function' && typeof ctx.createBufferSource === 'function') {
            try {
              const silentBuffer = ctx.createBuffer(1, 1, ctx.sampleRate || 22050);
              const source = ctx.createBufferSource();
              source.buffer = silentBuffer;
              source.connect(ctx.destination);
              source.start(0);
            } catch {
              // Ignore silent buffer errors on minimal mocks
            }
          }
          this._ctxUnlocked = true;
        }
      }

      const AudioCtor = this._resolveAudioCtor();
      if (typeof AudioCtor === 'function' && !this._audioPrimed) {
        if (!this._audioEl) {
          this._audioEl = new AudioCtor();
          this._audioEl.preload = 'auto';
        }
        if (!this._sfxAudioEl) {
          this._sfxAudioEl = new AudioCtor();
          this._sfxAudioEl.preload = 'auto';
        }
        this._audioPrimed = true;
      }

      this._unlocked = true;
    } catch {
      // Never throw during audio unlock
    }
  }

  /**
   * Master audio mute toggle. Controls both SFX and spoken voice without
   * overwriting the user's separate `voiceEnabled` preference.
   */
  setEnabled(value) {
    this.enabled = Boolean(value);
    if (!this.enabled) {
      this.stopVoice();
      this.stopSfx();
    }
  }

  /**
   * Voice-only mute toggle. Silences spoken prompts while keeping SFX active
   * when `enabled` is true.
   */
  setVoiceEnabled(value) {
    this.voiceEnabled = Boolean(value);
    if (!this.voiceEnabled) {
      this.stopVoice();
    }
  }

  // ---------------------------------------------------------------------------
  // Separate SFX MP3 Channel + Instant Web Audio Fallback
  // ---------------------------------------------------------------------------

  stopSfx() {
    this._sfxToken += 1;
    const cleanup = this._activeSfxCleanup;
    this._activeSfxCleanup = null;
    if (cleanup) {
      try {
        cleanup();
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  /**
   * Play a pre-generated SFX clip on a dedicated SFX channel (never interrupting
   * spoken voice), falling back instantly to `fallbackFn` if the clip fails to
   * load/play, is cached as missing, or `Audio` is unavailable.
   */
  playSfx(sfxKey, fallbackFn) {
    if (!this.enabled) return Promise.resolve(false);

    if (typeof sfxKey !== 'string') {
      if (typeof fallbackFn === 'function') fallbackFn();
      return Promise.resolve(false);
    }

    const clip =
      this.sfxClips && Object.prototype.hasOwnProperty.call(this.sfxClips, sfxKey)
        ? this.sfxClips[sfxKey]
        : null;
    const AudioCtor = this._resolveAudioCtor();

    if (
      !this._useSfxAudioFiles ||
      !clip ||
      typeof clip.file !== 'string' ||
      !clip.file ||
      this._missingSfxClips.has(sfxKey) ||
      typeof AudioCtor !== 'function'
    ) {
      if (typeof fallbackFn === 'function') fallbackFn();
      return;
    }

    const token = ++this._sfxToken;
    const prevCleanup = this._activeSfxCleanup;
    this._activeSfxCleanup = null;
    if (prevCleanup) {
      try {
        prevCleanup();
      } catch {
        // Ignore cleanup errors
      }
    }

    let audio;
    try {
      if (!this._sfxAudioEl) {
        this._sfxAudioEl = new AudioCtor();
        this._sfxAudioEl.preload = 'auto';
      }
      audio = this._sfxAudioEl;
    } catch {
      if (typeof fallbackFn === 'function') fallbackFn();
      return;
    }

    let finished = false;
    let fallbackTriggered = false;

    const triggerFallback = () => {
      if (fallbackTriggered) return;
      fallbackTriggered = true;
      if (this.enabled && token === this._sfxToken && typeof fallbackFn === 'function') {
        fallbackFn();
      }
    };

    const detach = () => {
      if (typeof audio.removeEventListener === 'function') {
        audio.removeEventListener('ended', onEnded);
        audio.removeEventListener('error', onError);
      }
    };

    const finish = () => {
      if (finished) return;
      finished = true;
      detach();
      if (this._activeSfxCleanup === cancelCleanup) {
        this._activeSfxCleanup = null;
      }
    };

    const cancelCleanup = () => {
      detach();
      try {
        if (typeof audio.pause === 'function') audio.pause();
        audio.currentTime = 0;
      } catch {
        // Ignore reset errors
      }
      finish();
    };

    const onEnded = () => {
      finish();
    };

    const onError = () => {
      if (finished || token !== this._sfxToken) {
        finish();
        return;
      }
      this._missingSfxClips.add(sfxKey);
      this._lastSfxSrc = null;
      finish();
      triggerFallback();
    };

    this._activeSfxCleanup = cancelCleanup;
    if (typeof audio.addEventListener === 'function') {
      audio.addEventListener('ended', onEnded);
      audio.addEventListener('error', onError);
    }

    try {
      if (this._lastSfxSrc === clip.file) {
        try {
          audio.currentTime = 0;
        } catch {
          // Ignore seek error before metadata
        }
      } else {
        this._lastSfxSrc = clip.file;
        audio.src = clip.file;
      }

      if (finished || token !== this._sfxToken) {
        return;
      }

      const playPromise = typeof audio.play === 'function' ? audio.play() : undefined;
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise.catch((err) => {
          if (finished || token !== this._sfxToken) {
            finish();
            return;
          }
          const name = err?.name || '';
          if (name === 'AbortError') {
            finish();
            return;
          }
          if (name !== 'NotAllowedError') {
            this._missingSfxClips.add(sfxKey);
            this._lastSfxSrc = null;
          }
          finish();
          triggerFallback();
        });
      }
    } catch (err) {
      if (finished || token !== this._sfxToken) {
        finish();
        return;
      }
      const name = err?.name || '';
      if (name !== 'AbortError' && name !== 'NotAllowedError') {
        this._missingSfxClips.add(sfxKey);
        this._lastSfxSrc = null;
      }
      finish();
      if (name !== 'AbortError') {
        triggerFallback();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Toddler-Friendly Web Audio API SFX Synthesis
  // ---------------------------------------------------------------------------

  playTap(slotIndex = 0) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      if (!Number.isFinite(now)) return;
      const safeIndex = safeNonNegativeIndex(slotIndex);
      const freq = this.scale[safeIndex % this.scale.length];

      // Layer 1: Warm wooden marimba body
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.02, now + 0.08);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);

      // Layer 2: Gentle mallet overtone shimmer
      const overtone = ctx.createOscillator();
      const overtoneGain = ctx.createGain();
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(freq * 2, now);

      overtoneGain.gain.setValueAtTime(0.001, now);
      overtoneGain.gain.linearRampToValueAtTime(0.05, now + 0.006);
      overtoneGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

      overtone.connect(overtoneGain);
      overtoneGain.connect(ctx.destination);
      overtone.start(now);
      overtone.stop(now + 0.075);
    } catch {
      // Ignore broken or policy-restricted Web Audio synthesis errors
    }
  }

  playUndo() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      if (!Number.isFinite(now)) return;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(293.66, now + 0.11);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.13, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.135);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.145);
    } catch {
      // Ignore broken or policy-restricted Web Audio synthesis errors
    }
  }

  _synthGo() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      if (!Number.isFinite(now)) return;
      const notes = [523.25, 659.25, 783.99];

      notes.forEach((freq, i) => {
        const t = now + i * 0.065;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.16, t + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.19);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.21);
      });

      // Subtle octave sparkle on final note
      const sparkleStart = now + 0.13;
      const sparkle = ctx.createOscillator();
      const sparkleGain = ctx.createGain();
      sparkle.type = 'sine';
      sparkle.frequency.setValueAtTime(1046.5, sparkleStart);
      sparkleGain.gain.setValueAtTime(0.001, sparkleStart);
      sparkleGain.gain.linearRampToValueAtTime(0.05, sparkleStart + 0.015);
      sparkleGain.gain.exponentialRampToValueAtTime(0.001, sparkleStart + 0.2);

      sparkle.connect(sparkleGain);
      sparkleGain.connect(ctx.destination);
      sparkle.start(sparkleStart);
      sparkle.stop(sparkleStart + 0.22);
    } catch {
      // Ignore broken or policy-restricted Web Audio synthesis errors
    }
  }

  playGo() {
    this.playSfx('go', () => this._synthGo());
  }

  /**
   * Character-flavored playful footsteps (`bunny`, `dino`, `astronaut`, `numberblock`).
   */
  playStep(stepIndex = 0, charId = 'bunny') {
    const ctx = this._ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      if (!Number.isFinite(now)) return;
      const safeStep = safeNonNegativeIndex(stepIndex);
      const even = safeStep % 2 === 0;
      const id = typeof charId === 'string' ? charId.trim().toLowerCase() : 'bunny';

      if (id === 'dino') {
        // Playful low cartoon stomp
        const sub = ctx.createOscillator();
        const subGain = ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(even ? 155 : 132, now);
        sub.frequency.exponentialRampToValueAtTime(58, now + 0.115);

        subGain.gain.setValueAtTime(0.001, now);
        subGain.gain.linearRampToValueAtTime(0.21, now + 0.012);
        subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.165);

        sub.connect(subGain);
        subGain.connect(ctx.destination);
        sub.start(now);
        sub.stop(now + 0.18);

        // Warm lowpass body
        const body = ctx.createOscillator();
        const bodyGain = ctx.createGain();
        body.type = 'triangle';
        body.frequency.setValueAtTime(110, now);
        body.frequency.exponentialRampToValueAtTime(65, now + 0.1);
        bodyGain.gain.setValueAtTime(0.001, now);
        bodyGain.gain.linearRampToValueAtTime(0.07, now + 0.012);
        bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

        if (typeof ctx.createBiquadFilter === 'function') {
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(320, now);
          body.connect(filter);
          filter.connect(bodyGain);
        } else {
          body.connect(bodyGain);
        }
        bodyGain.connect(ctx.destination);
        body.start(now);
        body.stop(now + 0.15);
        return;
      }

      if (id === 'astronaut') {
        // Buoyant low-gravity moon-float shimmer
        const base = even ? 460 : 520;
        const target = even ? 610 : 680;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base, now);
        osc.frequency.exponentialRampToValueAtTime(target, now + 0.14);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.11, now + 0.022);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.19);

        // Airy harmonic chime
        const chime = ctx.createOscillator();
        const chimeGain = ctx.createGain();
        chime.type = 'sine';
        chime.frequency.setValueAtTime(base * 1.5, now);
        chime.frequency.exponentialRampToValueAtTime(target * 1.5, now + 0.14);

        chimeGain.gain.setValueAtTime(0.001, now);
        chimeGain.gain.linearRampToValueAtTime(0.045, now + 0.02);
        chimeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

        chime.connect(chimeGain);
        chimeGain.connect(ctx.destination);
        chime.start(now);
        chime.stop(now + 0.16);
        return;
      }

      if (id === 'numberblock') {
        // Crisp rhythmic wooden toy-block tap
        const freq = this.scale[safeStep % 5];
        const top = ctx.createOscillator();
        const topGain = ctx.createGain();
        top.type = 'triangle';
        top.frequency.setValueAtTime(freq, now);

        topGain.gain.setValueAtTime(0.001, now);
        topGain.gain.linearRampToValueAtTime(0.15, now + 0.006);
        topGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

        top.connect(topGain);
        topGain.connect(ctx.destination);
        top.start(now);
        top.stop(now + 0.09);

        const wood = ctx.createOscillator();
        const woodGain = ctx.createGain();
        wood.type = 'sine';
        wood.frequency.setValueAtTime(freq * 0.5, now);

        woodGain.gain.setValueAtTime(0.001, now);
        woodGain.gain.linearRampToValueAtTime(0.08, now + 0.006);
        woodGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

        wood.connect(woodGain);
        woodGain.connect(ctx.destination);
        wood.start(now);
        wood.stop(now + 0.07);
        return;
      }

      // Default ('bunny'): Light bouncy hop + soft paw cushion
      const base = even ? 340 : 395;
      const hop = ctx.createOscillator();
      const hopGain = ctx.createGain();
      hop.type = 'sine';
      hop.frequency.setValueAtTime(base, now);
      hop.frequency.exponentialRampToValueAtTime(base * 1.55, now + 0.07);

      hopGain.gain.setValueAtTime(0.001, now);
      hopGain.gain.linearRampToValueAtTime(0.14, now + 0.01);
      hopGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

      hop.connect(hopGain);
      hopGain.connect(ctx.destination);
      hop.start(now);
      hop.stop(now + 0.12);

      const paw = ctx.createOscillator();
      const pawGain = ctx.createGain();
      paw.type = 'triangle';
      paw.frequency.setValueAtTime(180, now);

      pawGain.gain.setValueAtTime(0.001, now);
      pawGain.gain.linearRampToValueAtTime(0.05, now + 0.006);
      pawGain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);

      paw.connect(pawGain);
      pawGain.connect(ctx.destination);
      paw.start(now);
      paw.stop(now + 0.045);
    } catch {
      // Ignore broken or policy-restricted Web Audio synthesis errors
    }
  }

  _synthBoing() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      if (!Number.isFinite(now)) return;

      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(390, now + 0.09);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.24);
      osc.frequency.exponentialRampToValueAtTime(275, now + 0.34);
      osc.frequency.exponentialRampToValueAtTime(195, now + 0.5);

      // Expressive rubbery spring wobble LFO
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(18, now);
      lfo.frequency.exponentialRampToValueAtTime(11, now + 0.5);
      lfoGain.gain.setValueAtTime(28, now);
      lfoGain.gain.exponentialRampToValueAtTime(6, now + 0.5);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.21, now + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      lfo.start(now);
      osc.stop(now + 0.54);
      lfo.stop(now + 0.54);

      // Soft cartoon body harmonic
      const body = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      body.type = 'triangle';
      body.frequency.setValueAtTime(330, now);
      body.frequency.exponentialRampToValueAtTime(520, now + 0.11);
      body.frequency.exponentialRampToValueAtTime(360, now + 0.3);

      bodyGain.gain.setValueAtTime(0.001, now);
      bodyGain.gain.linearRampToValueAtTime(0.055, now + 0.015);
      bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

      body.connect(bodyGain);
      bodyGain.connect(ctx.destination);
      body.start(now);
      body.stop(now + 0.32);
    } catch {
      // Ignore broken or policy-restricted Web Audio synthesis errors
    }
  }

  playBoing() {
    this.playSfx('boing', () => this._synthBoing());
  }

  _synthWin() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      if (!Number.isFinite(now)) return;
      const notes = [523.25, 659.25, 783.99, 1046.5];

      notes.forEach((freq, i) => {
        const t = now + i * 0.09;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.19, t + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.38);
      });

      // Sparkling final chord shimmer
      const chordStart = now + 0.27;
      [783.99, 1318.51].forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, chordStart);

        gain.gain.setValueAtTime(0.001, chordStart);
        gain.gain.linearRampToValueAtTime(0.09, chordStart + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.001, chordStart + 0.48);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(chordStart);
        osc.stop(chordStart + 0.5);
      });
    } catch {
      // Ignore broken or policy-restricted Web Audio synthesis errors
    }
  }

  playWin() {
    this.playSfx('win', () => this._synthWin());
  }

  // ---------------------------------------------------------------------------
  // Single-Channel Voice Playback Engine
  // ---------------------------------------------------------------------------

  _stopActivePlayback() {
    const cleanup = this._activeCleanup;
    this._activeCleanup = null;
    this._isSpeaking = false;
    if (cleanup) {
      try {
        cleanup();
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  /**
   * Immediately stop any active voice audio, speechSynthesis utterance, or
   * pending multi-clip sequence delay.
   */
  stopVoice() {
    this._voiceToken += 1;
    this._stopActivePlayback();
    const synth = this._resolveSpeechSynthesis();
    if (synth && typeof synth.cancel === 'function') {
      try {
        synth.cancel();
      } catch {
        // Ignore speechSynthesis cancellation errors
      }
    }
  }

  /**
   * Speak a canonical clip from `VOICE_CLIPS`.
   * Single-channel: interrupts active voice by default (`interrupt: true`),
   * or drops cleanly when `interrupt: false` and voice is already playing.
   * Never throws or produces unhandled Promise rejections.
   */
  speak(clipKey, options = {}) {
    if (!this.enabled || !this.voiceEnabled || typeof clipKey !== 'string') {
      return Promise.resolve(false);
    }
    const opts = normalizeOptions(options);
    const interrupt = opts.interrupt !== undefined ? Boolean(opts.interrupt) : true;
    const clip =
      this.voiceClips && Object.prototype.hasOwnProperty.call(this.voiceClips, clipKey)
        ? this.voiceClips[clipKey]
        : null;
    if (!clip) {
      return Promise.resolve(false);
    }
    if (!interrupt && this._isSpeaking) {
      return Promise.resolve(false);
    }

    const token = ++this._voiceToken;
    this._stopActivePlayback();
    return this._playClipForToken(clipKey, clip, token);
  }

  _playClipForToken(clipKey, clip, token) {
    if (token !== this._voiceToken || !this.enabled || !this.voiceEnabled) {
      return Promise.resolve(false);
    }

    const AudioCtor = this._resolveAudioCtor();
    if (
      this._missingClips.has(clipKey) ||
      typeof clip.file !== 'string' ||
      !clip.file ||
      typeof AudioCtor !== 'function'
    ) {
      return this._speakWithSpeechSynthesis(clip.text, token);
    }

    let audio;
    try {
      if (!this._audioEl) {
        this._audioEl = new AudioCtor();
        this._audioEl.preload = 'auto';
      }
      audio = this._audioEl;
    } catch {
      return this._speakWithSpeechSynthesis(clip.text, token);
    }

    return new Promise((resolve) => {
      let settled = false;
      let timeoutId = null;

      const clearSafetyTimer = () => {
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
      };

      const detach = () => {
        if (typeof audio.removeEventListener === 'function') {
          audio.removeEventListener('ended', onEnded);
          audio.removeEventListener('error', onError);
        }
      };

      const finish = (played) => {
        if (settled) return;
        settled = true;
        clearSafetyTimer();
        detach();
        if (this._activeCleanup === cancelCleanup) {
          this._activeCleanup = null;
          this._isSpeaking = false;
        }
        resolve(Boolean(played));
      };

      const cancelCleanup = () => {
        detach();
        clearSafetyTimer();
        try {
          if (typeof audio.pause === 'function') audio.pause();
          audio.currentTime = 0;
        } catch {
          // Ignore pause/seek errors on detached audio
        }
        finish(false);
      };

      const fallbackToSpeech = () => {
        if (settled) return;
        settled = true;
        clearSafetyTimer();
        detach();
        if (this._activeCleanup === cancelCleanup) {
          this._activeCleanup = null;
          this._isSpeaking = false;
        }
        this._speakWithSpeechSynthesis(clip.text, token).then(resolve, () => resolve(false));
      };

      const onEnded = () => {
        finish(token === this._voiceToken);
      };

      const onError = () => {
        if (settled || token !== this._voiceToken) {
          finish(false);
          return;
        }
        // Genuine 404 or media decode failure: cache clip as missing and fall back
        this._missingClips.add(clipKey);
        this._lastAudioSrc = null;
        fallbackToSpeech();
      };

      this._activeCleanup = cancelCleanup;
      this._isSpeaking = true;

      if (typeof audio.addEventListener === 'function') {
        audio.addEventListener('ended', onEnded);
        audio.addEventListener('error', onError);
      }

      if (this._maxClipTimeoutMs > 0) {
        timeoutId = setTimeout(() => {
          if (!settled && token === this._voiceToken) {
            cancelCleanup();
          } else {
            finish(false);
          }
        }, this._maxClipTimeoutMs);
        timeoutId?.unref?.();
      }

      try {
        if (this._lastAudioSrc === clip.file) {
          try {
            audio.currentTime = 0;
          } catch {
            // Ignore seek before metadata ready
          }
        } else {
          this._lastAudioSrc = clip.file;
          audio.src = clip.file;
        }

        if (settled || token !== this._voiceToken) {
          return;
        }

        const playResult = typeof audio.play === 'function' ? audio.play() : undefined;
        if (playResult && typeof playResult.then === 'function') {
          playResult.catch((err) => {
            if (settled || token !== this._voiceToken) {
              finish(false);
              return;
            }
            const name = err?.name || '';
            if (name === 'AbortError' || name === 'NotAllowedError') {
              // Interruption or pre-gesture autoplay lock: NEVER blacklist the clip!
              finish(false);
              return;
            }
            this._missingClips.add(clipKey);
            this._lastAudioSrc = null;
            fallbackToSpeech();
          });
        }
      } catch (err) {
        if (settled || token !== this._voiceToken) {
          finish(false);
          return;
        }
        const name = err?.name || '';
        if (name === 'AbortError' || name === 'NotAllowedError') {
          finish(false);
          return;
        }
        this._missingClips.add(clipKey);
        this._lastAudioSrc = null;
        fallbackToSpeech();
      }
    });
  }

  _speakWithSpeechSynthesis(text, token) {
    if (
      !this._useSpeechFallback ||
      typeof text !== 'string' ||
      !text ||
      token !== this._voiceToken ||
      !this.enabled ||
      !this.voiceEnabled
    ) {
      return Promise.resolve(false);
    }

    const synth = this._resolveSpeechSynthesis();
    const UtteranceCtor = this._resolveSpeechUtteranceCtor();
    if (!synth || typeof synth.speak !== 'function' || typeof UtteranceCtor !== 'function') {
      return Promise.resolve(false);
    }

    return new Promise((resolve) => {
      let settled = false;
      let timeoutId = null;

      const clearSafetyTimer = () => {
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
      };

      const finish = (played) => {
        if (settled) return;
        settled = true;
        clearSafetyTimer();
        if (this._activeCleanup === cancelCleanup) {
          this._activeCleanup = null;
          this._isSpeaking = false;
        }
        resolve(Boolean(played));
      };

      const cancelCleanup = () => {
        clearSafetyTimer();
        try {
          if (typeof synth.cancel === 'function') synth.cancel();
        } catch {
          // Ignore cancellation errors
        }
        finish(false);
      };

      try {
        if (typeof synth.cancel === 'function') {
          synth.cancel();
        }
        const utter = new UtteranceCtor(text);
        utter.lang = 'en-US';
        utter.rate = 0.95;
        utter.pitch = 1.1;
        utter.volume = 0.9;

        this._activeCleanup = cancelCleanup;
        this._isSpeaking = true;

        utter.onend = () => finish(token === this._voiceToken);
        utter.onerror = () => finish(false);

        if (this._maxSpeechTimeoutMs > 0) {
          timeoutId = setTimeout(() => {
            if (!settled && token === this._voiceToken) {
              cancelCleanup();
            } else {
              finish(false);
            }
          }, this._maxSpeechTimeoutMs);
          timeoutId?.unref?.();
        }

        synth.speak(utter);
      } catch {
        finish(false);
      }
    });
  }

  _cancellableDelay(ms, token) {
    if (ms <= 0 || token !== this._voiceToken || !this.enabled || !this.voiceEnabled) {
      return Promise.resolve(false);
    }
    return new Promise((resolve) => {
      let settled = false;
      const finish = (completed) => {
        if (settled) return;
        settled = true;
        if (this._activeCleanup === cancelCleanup) {
          this._activeCleanup = null;
          this._isSpeaking = false;
        }
        resolve(completed);
      };
      const timeoutId = setTimeout(() => {
        finish(token === this._voiceToken);
      }, ms);
      timeoutId?.unref?.();

      const cancelCleanup = () => {
        clearTimeout(timeoutId);
        finish(false);
      };
      this._activeCleanup = cancelCleanup;
      this._isSpeaking = true;
    });
  }

  async _speakSequence(clipKeys, options = {}) {
    if (!this.enabled || !this.voiceEnabled || !Array.isArray(clipKeys)) return false;
    const opts = normalizeOptions(options);
    const gapMs =
      typeof opts.gapMs === 'number' && Number.isFinite(opts.gapMs)
        ? Math.max(0, opts.gapMs)
        : this._sequenceGapMs;
    const validKeys = clipKeys.filter(
      (key) =>
        typeof key === 'string' &&
        this.voiceClips &&
        Object.prototype.hasOwnProperty.call(this.voiceClips, key)
    );
    if (validKeys.length === 0) return false;

    const token = ++this._voiceToken;
    this._stopActivePlayback();

    let anyPlayed = false;
    for (let i = 0; i < validKeys.length; i += 1) {
      if (token !== this._voiceToken || !this.enabled || !this.voiceEnabled) {
        return false;
      }
      const key = validKeys[i];
      const played = await this._playClipForToken(key, this.voiceClips[key], token);
      if (played) anyPlayed = true;
      if (token !== this._voiceToken || !this.enabled || !this.voiceEnabled) {
        return false;
      }
      if (i < validKeys.length - 1 && gapMs > 0 && played) {
        const waited = await this._cancellableDelay(gapMs, token);
        if (!waited || token !== this._voiceToken || !this.enabled || !this.voiceEnabled) {
          return false;
        }
      }
    }
    return anyPlayed;
  }

  // ---------------------------------------------------------------------------
  // High-Level Game Audio Helpers
  // ---------------------------------------------------------------------------

  /**
   * Play ascending marimba tap + crisp direction voice cue (`dir_up`, etc.).
   */
  playDirection(dir, slotIndex = 0) {
    this.playTap(slotIndex);
    const key = getDirectionClipKey(dir, this.voiceClips);
    if (!key) return Promise.resolve(false);
    return this.speak(key, { interrupt: true });
  }

  /**
   * Speak world welcome (when `isWorldIntro` is true) followed by the level's
   * move-count prompt (`prompt_tap_2`..`prompt_tap_7`), cleanly cancellable
   * mid-clip or mid-gap on any user interaction.
   */
  playLevelPrompt(options = {}) {
    const opts = normalizeOptions(options);
    const { moveCount, charId, worldId, isWorldIntro = false } = opts;
    const keys = [];
    if (isWorldIntro) {
      const worldKey = getWorldClipKey(worldId, this.voiceClips);
      if (worldKey) {
        keys.push(worldKey);
      }
    }
    if (moveCount !== undefined && moveCount !== null) {
      const promptKey = getPromptTapClipKey(moveCount, this.voiceClips);
      if (promptKey) {
        keys.push(promptKey);
      }
    }
    if (keys.length === 0) {
      keys.push('welcome');
    }
    void charId; // Reserved for future character-specific level prompts
    return this._speakSequence(keys);
  }

  /**
   * Play celebratory victory SFX + character win cheer (falling back to `win_generic`).
   */
  playWinCelebration(charId, worldId) {
    void worldId;
    this.playWin();
    const winKey = getCharacterWinClipKey(charId, this.voiceClips);
    return this.speak(winKey, { interrupt: true });
  }

  /**
   * Play playful spring boing SFX + gentle encouragement (`bonk_short` or `bonk_wall`).
   */
  playBonkFeedback(reason = 'wall') {
    this.playBoing();
    const clipKey = reason === 'short' ? 'bonk_short' : 'bonk_wall';
    return this.speak(clipKey, { interrupt: true });
  }
}

export const sound = new SoundEngine();
