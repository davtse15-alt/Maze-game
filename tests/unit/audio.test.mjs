import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  VOICE_CLIPS,
  SFX_CLIPS,
  ELEVENLABS_CONFIG,
  VOICE_CLIP_KEYS,
  SFX_CLIP_KEYS,
  getWorldClipKey,
  getPromptTapClipKey,
  getCharacterWinClipKey,
  getDirectionClipKey,
} from '../../src/audio-manifest.js';
import { SoundEngine, sound } from '../../src/audio.js';
import {
  validateManifestEntry,
  resolveOutputPath,
  isValidMp3Buffer,
  parseRetryAfterMs,
  runGenerator,
} from '../../scripts/generate-audio.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const GENERATOR_SCRIPT = path.join(REPO_ROOT, 'scripts', 'generate-audio.mjs');

const CANONICAL_VOICE_KEYS = [
  'action_go',
  'action_go_2',
  'action_go_3',
  'action_go_4',
  'bonk_short',
  'bonk_short_2',
  'bonk_short_3',
  'bonk_wall',
  'bonk_wall_2',
  'bonk_wall_3',
  'bonk_wall_4',
  'char_astronaut',
  'char_bunny',
  'char_dino',
  'char_numberblock',
  'dir_down',
  'dir_left',
  'dir_right',
  'dir_up',
  'prompt_press_go',
  'prompt_press_go_2',
  'prompt_press_go_3',
  'prompt_tap_2',
  'prompt_tap_3',
  'prompt_tap_4',
  'prompt_tap_5',
  'prompt_tap_6',
  'prompt_tap_7',
  'welcome',
  'win_astronaut',
  'win_astronaut_2',
  'win_bunny',
  'win_bunny_2',
  'win_cheer_1',
  'win_cheer_2',
  'win_cheer_3',
  'win_cheer_4',
  'win_cheer_5',
  'win_cheer_6',
  'win_dino',
  'win_dino_2',
  'win_generic',
  'win_numberblock',
  'win_numberblock_2',
  'world_london',
  'world_new_york',
  'world_north_pole',
  'world_san_francisco',
  'world_singapore',
].sort();

const CANONICAL_SFX_KEYS = ['boing', 'go', 'step', 'win'];

function makeFakeMp3Buffer(size = 256, kind = 'id3') {
  const buf = Buffer.alloc(size, 0x11);
  if (kind === 'id3') {
    buf[0] = 0x49;
    buf[1] = 0x44;
    buf[2] = 0x33;
  } else {
    buf[0] = 0xff;
    buf[1] = 0xfb;
  }
  return buf;
}

function createMockAudioClass({ mode = 'manual', failMatcher = null, rejectWith = null } = {}) {
  const instances = [];
  const playLog = [];
  let currentMode = mode;
  let currentRejectWith = rejectWith;

  class MockAudio {
    constructor(src = '') {
      this._src = src;
      this.srcHistory = src ? [src] : [];
      this.preload = '';
      this.currentTime = 0;
      this.paused = true;
      this.playCount = 0;
      this.pauseCount = 0;
      this.listeners = { ended: new Set(), error: new Set() };
      instances.push(this);
    }

    get src() {
      return this._src;
    }

    set src(value) {
      this._src = value;
      this.srcHistory.push(value);
    }

    addEventListener(type, fn) {
      if (!this.listeners[type]) this.listeners[type] = new Set();
      this.listeners[type].add(fn);
    }

    removeEventListener(type, fn) {
      this.listeners[type]?.delete(fn);
    }

    listenerCount(type) {
      return this.listeners[type]?.size || 0;
    }

    emitEnded() {
      this.paused = true;
      for (const fn of [...(this.listeners.ended || [])]) {
        fn({ type: 'ended' });
      }
    }

    emitError(err = new Error('Media load error')) {
      this.paused = true;
      for (const fn of [...(this.listeners.error || [])]) {
        fn({ type: 'error', error: err });
      }
    }

    pause() {
      this.paused = true;
      this.pauseCount += 1;
    }

    play() {
      this.playCount += 1;
      this.paused = false;
      playLog.push({ src: this._src, instance: this });

      if (currentRejectWith) {
        this.paused = true;
        return Promise.reject(currentRejectWith);
      }

      if (typeof failMatcher === 'function' && failMatcher(this._src)) {
        queueMicrotask(() => this.emitError());
        return Promise.resolve();
      }

      if (currentMode === 'error') {
        queueMicrotask(() => this.emitError());
        return Promise.resolve();
      }

      if (currentMode === 'auto-end') {
        queueMicrotask(() => {
          if (!this.paused) this.emitEnded();
        });
        return Promise.resolve();
      }

      return Promise.resolve();
    }
  }

  return {
    MockAudio,
    instances,
    playLog,
    setMode(next) {
      currentMode = next;
    },
    setRejectWith(err) {
      currentRejectWith = err;
    },
  };
}

function createMockAudioContextClass({ initialState = 'suspended' } = {}) {
  const instances = [];
  const oscillators = [];
  const gains = [];
  const filters = [];
  const buffersCreated = [];

  class MockAudioParam {
    constructor(name) {
      this.name = name;
      this.calls = [];
    }

    setValueAtTime(value, time) {
      this.calls.push({ op: 'setValueAtTime', value, time });
    }

    linearRampToValueAtTime(value, time) {
      this.calls.push({ op: 'linearRampToValueAtTime', value, time });
    }

    exponentialRampToValueAtTime(value, time) {
      assert.ok(value > 0, `exponentialRampToValueAtTime must be > 0, got ${value} for ${this.name}`);
      this.calls.push({ op: 'exponentialRampToValueAtTime', value, time });
    }
  }

  class MockAudioContext {
    constructor() {
      this.state = initialState;
      this.currentTime = 1.0;
      this.sampleRate = 44100;
      this.destination = { kind: 'destination' };
      this.resumeCalls = 0;
      instances.push(this);
    }

    resume() {
      this.resumeCalls += 1;
      this.state = 'running';
      return Promise.resolve();
    }

    createOscillator() {
      const osc = {
        type: 'sine',
        frequency: new MockAudioParam('frequency'),
        connectedTo: [],
        startedAt: null,
        stoppedAt: null,
        connect(target) {
          this.connectedTo.push(target);
        },
        start(t) {
          this.startedAt = t;
        },
        stop(t) {
          this.stoppedAt = t;
        },
      };
      oscillators.push(osc);
      return osc;
    }

    createGain() {
      const node = {
        gain: new MockAudioParam('gain'),
        connectedTo: [],
        connect(target) {
          this.connectedTo.push(target);
        },
      };
      gains.push(node);
      return node;
    }

    createBiquadFilter() {
      const node = {
        type: 'lowpass',
        frequency: new MockAudioParam('filterFrequency'),
        connectedTo: [],
        connect(target) {
          this.connectedTo.push(target);
        },
      };
      filters.push(node);
      return node;
    }

    createBuffer(channels, length, sampleRate) {
      const buf = { channels, length, sampleRate };
      buffersCreated.push(buf);
      return buf;
    }

    createBufferSource() {
      return {
        buffer: null,
        connect() {},
        start() {},
      };
    }
  }

  return { MockAudioContext, instances, oscillators, gains, filters, buffersCreated };
}

function createMockSpeechSynthesis({ autoEnd = true } = {}) {
  const spoken = [];
  let cancelCalls = 0;

  class MockSpeechSynthesisUtterance {
    constructor(text) {
      this.text = text;
      this.lang = '';
      this.rate = 1;
      this.pitch = 1;
      this.volume = 1;
      this.onend = null;
      this.onerror = null;
    }
  }

  const synth = {
    speak(utterance) {
      spoken.push(utterance);
      if (autoEnd) {
        queueMicrotask(() => {
          utterance.onend?.();
        });
      }
    },
    cancel() {
      cancelCalls += 1;
    },
  };

  return {
    synth,
    MockSpeechSynthesisUtterance,
    spoken,
    getCancelCalls: () => cancelCalls,
  };
}

function createMemoryWriter() {
  let buf = '';
  return {
    write(chunk) {
      buf += String(chunk);
    },
    toString() {
      return buf;
    },
  };
}

// =============================================================================
// Suite 1: Manifest Completeness & Hygiene
// =============================================================================
describe('audio-manifest.js completeness & hygiene', () => {
  it('exports all 49 canonical VOICE_CLIPS keys and 4 SFX_CLIPS keys', () => {
    assert.deepEqual([...Object.keys(VOICE_CLIPS)].sort(), CANONICAL_VOICE_KEYS);
    assert.equal(VOICE_CLIP_KEYS.length, 49);
    assert.deepEqual([...Object.keys(SFX_CLIPS)].sort(), CANONICAL_SFX_KEYS);
    assert.equal(SFX_CLIP_KEYS.length, 4);
  });

  it('uses strictly relative ./assets/audio/... paths with zero duplicates', () => {
    const allFiles = new Set();

    for (const [key, clip] of Object.entries(VOICE_CLIPS)) {
      const expected = `./assets/audio/voice/${key}.mp3`;
      assert.equal(clip.file, expected, `Unexpected voice path for ${key}`);
      assert.ok(!clip.file.startsWith('/'), `Path must not start with /: ${clip.file}`);
      assert.ok(!allFiles.has(clip.file), `Duplicate file path: ${clip.file}`);
      allFiles.add(clip.file);
    }

    for (const [key, clip] of Object.entries(SFX_CLIPS)) {
      const expected = `./assets/audio/sfx/${key}.mp3`;
      assert.equal(clip.file, expected, `Unexpected sfx path for ${key}`);
      assert.ok(!clip.file.startsWith('/'), `Path must not start with /: ${clip.file}`);
      assert.ok(!allFiles.has(clip.file), `Duplicate file path: ${clip.file}`);
      allFiles.add(clip.file);
    }

    assert.equal(allFiles.size, 53);
  });

  it('has concise toddler-friendly scripts with no all-caps GO trap and character goal alignment', () => {
    for (const [key, clip] of Object.entries(VOICE_CLIPS)) {
      assert.equal(typeof clip.text, 'string');
      const trimmed = clip.text.trim();
      assert.ok(trimmed.length > 0, `Empty script for ${key}`);
      assert.ok(trimmed.length <= 120, `Script too long for ${key}: ${trimmed}`);
      assert.ok(!/\bGO\b/.test(trimmed), `Avoid all-caps GO in TTS script for ${key}: ${trimmed}`);
      if (key.startsWith('dir_')) {
        assert.ok(trimmed.split(/\s+/).length <= 2, `Direction clip should be concise: ${key}`);
      }
    }

    assert.match(VOICE_CLIPS.char_bunny.text.toLowerCase(), /carrot/);
    assert.match(VOICE_CLIPS.win_bunny.text.toLowerCase(), /carrot/);
    assert.match(VOICE_CLIPS.char_dino.text.toLowerCase(), /egg/);
    assert.match(VOICE_CLIPS.win_dino.text.toLowerCase(), /egg/);
    assert.match(VOICE_CLIPS.char_astronaut.text.toLowerCase(), /star/);
    assert.match(VOICE_CLIPS.win_astronaut.text.toLowerCase(), /star/);
    assert.match(VOICE_CLIPS.char_numberblock.text.toLowerCase(), /crown/);
    assert.match(VOICE_CLIPS.win_numberblock.text.toLowerCase(), /crown/);
  });

  it('defines valid ElevenLabs config and SFX parameters', () => {
    assert.equal(ELEVENLABS_CONFIG.defaultVoiceId, 'cgSgspJ2msm6clMCkdW9');
    assert.equal(ELEVENLABS_CONFIG.modelId, 'eleven_multilingual_v2');
    assert.equal(ELEVENLABS_CONFIG.outputFormat, 'mp3_44100_128');
    assert.equal(typeof ELEVENLABS_CONFIG.voiceSettings.use_speaker_boost, 'boolean');
    for (const metric of ['stability', 'similarity_boost', 'style']) {
      const val = ELEVENLABS_CONFIG.voiceSettings[metric];
      assert.ok(typeof val === 'number' && val >= 0 && val <= 1, `Invalid ${metric}`);
    }

    for (const [key, sfx] of Object.entries(SFX_CLIPS)) {
      assert.ok(typeof sfx.prompt === 'string' && sfx.prompt.trim().length > 10, `Weak prompt for ${key}`);
      assert.ok(
        typeof sfx.durationSeconds === 'number' && sfx.durationSeconds >= 0.5 && sfx.durationSeconds <= 1.8,
        `SFX duration out of [0.5, 1.8] for ${key}: ${sfx.durationSeconds}`
      );
      assert.ok(
        typeof sfx.promptInfluence === 'number' && sfx.promptInfluence >= 0 && sfx.promptInfluence <= 1,
        `Invalid promptInfluence for ${key}`
      );
    }
  });

  it('normalizes world IDs, move counts, characters, and directions accurately', () => {
    assert.equal(getWorldClipKey('london'), 'world_london');
    assert.equal(getWorldClipKey('san-francisco'), 'world_san_francisco');
    assert.equal(getWorldClipKey('new-york'), 'world_new_york');
    assert.equal(getWorldClipKey('singapore'), 'world_singapore');
    assert.equal(getWorldClipKey('north-pole'), 'world_north_pole');
    assert.equal(getWorldClipKey('world_north_pole'), 'world_north_pole');
    assert.equal(getWorldClipKey('atlantis'), null);

    assert.equal(getPromptTapClipKey(1), 'prompt_tap_2');
    assert.equal(getPromptTapClipKey(2), 'prompt_tap_2');
    assert.equal(getPromptTapClipKey(5), 'prompt_tap_5');
    assert.equal(getPromptTapClipKey(9), 'prompt_tap_7');
    assert.equal(getPromptTapClipKey(undefined), 'welcome');
    assert.equal(getPromptTapClipKey(NaN), 'welcome');

    assert.equal(getCharacterWinClipKey('bunny'), 'win_bunny');
    assert.equal(getCharacterWinClipKey('unknown'), 'win_generic');
    assert.equal(getDirectionClipKey('up'), 'dir_up');
    assert.equal(getDirectionClipKey('diagonal'), null);
  });
});

// =============================================================================
// Suite 2: Generated MP3 Assets Integrity on Disk
// =============================================================================
describe('generated MP3 assets integrity', () => {
  it('has all 49 valid non-empty voice MP3 files on disk', async () => {
    for (const [key, clip] of Object.entries(VOICE_CLIPS)) {
      const absPath = path.resolve(REPO_ROOT, clip.file);
      assert.ok(fs.existsSync(absPath), `Missing generated voice MP3: ${clip.file}`);
      const buf = await fsp.readFile(absPath);
      assert.ok(buf.length > 100, `Voice MP3 too small (${buf.length} bytes): ${key}`);
      assert.ok(isValidMp3Buffer(buf), `Invalid MP3/ID3 header for voice clip: ${key}`);
    }
  });

  it('validates generated SFX MP3 files on disk', async () => {
    const sfxDir = path.join(REPO_ROOT, 'assets', 'audio', 'sfx');
    if (!fs.existsSync(sfxDir)) {
      return;
    }
    for (const [key, clip] of Object.entries(SFX_CLIPS)) {
      const absPath = path.resolve(REPO_ROOT, clip.file);
      if (fs.existsSync(absPath)) {
        const buf = await fsp.readFile(absPath);
        assert.ok(buf.length > 100, `SFX MP3 too small (${buf.length} bytes): ${key}`);
        assert.ok(isValidMp3Buffer(buf), `Invalid MP3/ID3 header for SFX clip: ${key}`);
      }
    }
  });
});

// =============================================================================
// Suite 3: scripts/generate-audio.mjs CLI & Generator Logic
// =============================================================================
describe('scripts/generate-audio.mjs CLI and unit logic', () => {
  it('runs --dry-run and --dry-run --sfx cleanly without ELEVENLABS_API_KEY', () => {
    const envWithoutKey = { ...process.env };
    delete envWithoutKey.ELEVENLABS_API_KEY;

    const voiceDry = spawnSync(process.execPath, [GENERATOR_SCRIPT, '--dry-run'], {
      cwd: REPO_ROOT,
      env: envWithoutKey,
      encoding: 'utf8',
    });
    assert.equal(voiceDry.status, 0, voiceDry.stderr);
    assert.match(voiceDry.stdout, /cgSgspJ2msm6clMCkdW9/);
    assert.match(voiceDry.stdout, /eleven_multilingual_v2/);
    assert.match(voiceDry.stdout, /49 voice, 0 sfx/);
    assert.match(voiceDry.stdout, /\.\/assets\/audio\/voice\/world_north_pole\.mp3/);

    const sfxDry = spawnSync(process.execPath, [GENERATOR_SCRIPT, '--dry-run', '--sfx'], {
      cwd: REPO_ROOT,
      env: envWithoutKey,
      encoding: 'utf8',
    });
    assert.equal(sfxDry.status, 0, sfxDry.stderr);
    assert.match(sfxDry.stdout, /49 voice, 4 sfx \(53 total\)/);
    assert.match(sfxDry.stdout, /\.\/assets\/audio\/sfx\/boing\.mp3/);
  });

  it('exits non-zero cleanly when ELEVENLABS_API_KEY is missing in live mode and never leaks secrets', () => {
    const envWithoutKey = { ...process.env };
    delete envWithoutKey.ELEVENLABS_API_KEY;

    const res = spawnSync(process.execPath, [GENERATOR_SCRIPT], {
      cwd: REPO_ROOT,
      env: envWithoutKey,
      encoding: 'utf8',
    });
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /ELEVENLABS_API_KEY/);
    assert.doesNotMatch(res.stderr, /ReferenceError|TypeError/);

    const fakeSecret = 'sk_test_NEVER_PRINT_SECRET_999';
    const dryWithSecret = spawnSync(process.execPath, [GENERATOR_SCRIPT, '--dry-run'], {
      cwd: REPO_ROOT,
      env: { ...process.env, ELEVENLABS_API_KEY: fakeSecret },
      encoding: 'utf8',
    });
    assert.equal(dryWithSecret.status, 0);
    assert.ok(!(dryWithSecret.stdout + dryWithSecret.stderr).includes(fakeSecret));
  });

  it('validates manifest paths, MP3 buffers, and Retry-After headers', () => {
    assert.throws(() => resolveOutputPath('/assets/audio/voice/a.mp3', REPO_ROOT));
    assert.throws(() => resolveOutputPath('./assets/audio/../escape.mp3', REPO_ROOT));
    assert.throws(() => resolveOutputPath('./assets/audio/voice/a.wav', REPO_ROOT));
    assert.ok(validateManifestEntry('voice', 'bad', { file: '/abs.mp3', text: '' }, REPO_ROOT).length >= 2);
    assert.ok(
      validateManifestEntry(
        'sfx',
        'bad_dur',
        { file: './assets/audio/sfx/a.mp3', prompt: 'hi', durationSeconds: 0.1 },
        REPO_ROOT
      ).length >= 1
    );

    assert.equal(isValidMp3Buffer(makeFakeMp3Buffer(200, 'id3')), true);
    assert.equal(isValidMp3Buffer(makeFakeMp3Buffer(200, 'mpeg')), true);
    assert.equal(isValidMp3Buffer(makeFakeMp3Buffer(50, 'id3')), false);
    assert.equal(isValidMp3Buffer(Buffer.from('{"error":"not mp3"}'.repeat(20))), false);

    assert.equal(parseRetryAfterMs('3'), 3000);
    assert.equal(parseRetryAfterMs('0'), 500);
    assert.equal(parseRetryAfterMs('120'), 30000);
  });

  it('supports mocked fetch generation, skip/force, --only, --voice-id, 429 retry, and 401 abort', async () => {
    const tmpRoot = await fsp.mkdtemp(path.join(os.tmpdir(), 'maze-audio-test-'));
    try {
      const requests = [];
      let callCount = 0;
      const mp3Bytes = makeFakeMp3Buffer(512, 'id3');

      const mockFetch = async (url, init) => {
        callCount += 1;
        requests.push({ url, init });
        if (callCount === 1) {
          return {
            ok: false,
            status: 429,
            headers: new Headers({ 'retry-after': '1' }),
            text: async () => JSON.stringify({ detail: { message: 'Rate limited' } }),
          };
        }
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'audio/mpeg' }),
          arrayBuffer: async () => mp3Bytes.buffer.slice(mp3Bytes.byteOffset, mp3Bytes.byteOffset + mp3Bytes.byteLength),
        };
      };

      const stdout = createMemoryWriter();
      const stderr = createMemoryWriter();
      const res1 = await runGenerator(['--sfx', '--only=dir_up,boing', '--voice-id=CustomVoice123'], {
        env: { ELEVENLABS_API_KEY: 'dummy-test-key' },
        stdout,
        stderr,
        repoRoot: tmpRoot,
        fetchImpl: mockFetch,
        sleep: async () => {},
        pacingMs: 0,
      });

      assert.equal(res1.exitCode, 0, stderr.toString());
      assert.equal(res1.generated, 2);
      assert.equal(res1.skipped, 0);
      assert.equal(requests.length, 3); // 1 retry on 429 + 2 successes
      assert.match(requests[0].url, /\/v1\/text-to-speech\/CustomVoice123\?output_format=mp3_44100_128$/);
      assert.match(requests[2].url, /\/v1\/sound-generation\?output_format=mp3_44100_128$/);

      const voiceFile = path.join(tmpRoot, 'assets', 'audio', 'voice', 'dir_up.mp3');
      const sfxFile = path.join(tmpRoot, 'assets', 'audio', 'sfx', 'boing.mp3');
      assert.ok(fs.existsSync(voiceFile));
      assert.ok(fs.existsSync(sfxFile));
      // Ensure zero leftover temp files
      const leftover = fs.readdirSync(path.dirname(voiceFile)).filter((f) => f.includes('.tmp.'));
      assert.equal(leftover.length, 0);

      // Re-run without --force: both valid MP3s must be skipped (0 fetch calls)
      const beforeCount = requests.length;
      const res2 = await runGenerator(['--sfx', '--only=dir_up,boing'], {
        env: { ELEVENLABS_API_KEY: 'dummy-test-key' },
        stdout: createMemoryWriter(),
        stderr: createMemoryWriter(),
        repoRoot: tmpRoot,
        fetchImpl: mockFetch,
        sleep: async () => {},
        pacingMs: 0,
      });
      assert.equal(res2.exitCode, 0);
      assert.equal(res2.skipped, 2);
      assert.equal(res2.generated, 0);
      assert.equal(requests.length, beforeCount);

      // Unknown --only key exits 2
      const badOnly = await runGenerator(['--only=nonexistent_clip'], {
        env: { ELEVENLABS_API_KEY: 'dummy-test-key' },
        stdout: createMemoryWriter(),
        stderr: createMemoryWriter(),
        repoRoot: tmpRoot,
        fetchImpl: mockFetch,
        sleep: async () => {},
        pacingMs: 0,
      });
      assert.equal(badOnly.exitCode, 2);

      // HTTP 401 aborts immediately after 1 attempt
      let authCalls = 0;
      const authRes = await runGenerator(['--force', '--only=dir_up,dir_down'], {
        env: { ELEVENLABS_API_KEY: 'bad-key' },
        stdout: createMemoryWriter(),
        stderr: createMemoryWriter(),
        repoRoot: tmpRoot,
        fetchImpl: async () => {
          authCalls += 1;
          return {
            ok: false,
            status: 401,
            headers: new Headers(),
            text: async () => '{"detail":{"message":"Invalid API key"}}',
          };
        },
        sleep: async () => {},
        pacingMs: 0,
      });
      assert.equal(authRes.exitCode, 1);
      assert.equal(authCalls, 1);
    } finally {
      await fsp.rm(tmpRoot, { recursive: true, force: true });
    }
  });
});

// =============================================================================
// Suite 4: SoundEngine Headless Node Resilience
// =============================================================================
describe('SoundEngine headless Node resilience', () => {
  it('exports SoundEngine class and singleton sound with safe defaults', () => {
    assert.equal(typeof SoundEngine, 'function');
    assert.ok(sound instanceof SoundEngine);
    assert.equal(sound.enabled, true);
    assert.equal(sound.voiceEnabled, true);
  });

  it('runs every method cleanly with zero browser globals', async () => {
    const engine = new SoundEngine({
      Audio: null,
      AudioContext: null,
      speechSynthesis: null,
      SpeechSynthesisUtterance: null,
      sequenceGapMs: 0,
    });

    engine.unlock();
    engine.playTap(0);
    engine.playTap(-3);
    engine.playTap(NaN);
    engine.playUndo();
    engine.playGo();
    engine.playStep(0, 'bunny');
    engine.playStep(1, 'dino');
    engine.playStep(2, 'astronaut');
    engine.playStep(3, 'numberblock');
    engine.playStep(-2, 'unknown');
    engine.playBoing();
    engine.playWin();

    assert.equal(await engine.speak('welcome'), false);
    assert.equal(await engine.speak('unknown_key'), false);
    assert.equal(await engine.playDirection('up', 0), false);
    assert.equal(
      await engine.playLevelPrompt({ moveCount: 4, charId: 'bunny', worldId: 'san-francisco', isWorldIntro: true }),
      false
    );
    assert.equal(await engine.playWinCelebration('dino', 'london'), false);
    assert.equal(await engine.playBonkFeedback('wall'), false);
    assert.equal(await engine.playBonkFeedback('short'), false);

    engine.stopVoice();
    engine.setVoiceEnabled(false);
    engine.setEnabled(false);
    engine.setEnabled(true);
    assert.equal(engine.voiceEnabled, false);
  });
});

// =============================================================================
// Suite 5: Single-Channel Voice, Fallbacks, SFX Channel, Mute & Unlock
// =============================================================================
describe('SoundEngine mocked Audio, AudioContext & speechSynthesis', () => {
  it('interrupts active voice cleanly on rapid speak() calls with zero listener leaks', async () => {
    const audioMock = createMockAudioClass({ mode: 'manual' });
    const engine = new SoundEngine({
      Audio: audioMock.MockAudio,
      AudioContext: null,
      speechSynthesis: null,
      SpeechSynthesisUtterance: null,
    });

    const p1 = engine.speak('dir_up');
    const p2 = engine.speak('dir_right');
    const p3 = engine.speak('dir_down');
    const p4 = engine.speak('dir_left');

    assert.equal(await p1, false);
    assert.equal(await p2, false);
    assert.equal(await p3, false);

    assert.equal(audioMock.instances.length, 1); // Single reusable voice Audio element
    const el = audioMock.instances[0];
    assert.equal(el.src, './assets/audio/voice/dir_left.mp3');
    assert.ok(el.pauseCount >= 3);
    assert.equal(el.listenerCount('ended'), 1);
    assert.equal(el.listenerCount('error'), 1);

    el.emitEnded();
    assert.equal(await p4, true);
    assert.equal(el.listenerCount('ended'), 0);
    assert.equal(el.listenerCount('error'), 0);
  });

  it('replays same clip cleanly by resetting currentTime without reassigning src', async () => {
    const audioMock = createMockAudioClass({ mode: 'auto-end' });
    const engine = new SoundEngine({
      Audio: audioMock.MockAudio,
      AudioContext: null,
      speechSynthesis: null,
    });

    assert.equal(await engine.speak('dir_right'), true);
    const el = audioMock.instances[0];
    el.currentTime = 0.4;
    const srcAssignsBefore = el.srcHistory.length;

    assert.equal(await engine.speak('dir_right'), true);
    assert.equal(el.currentTime, 0);
    assert.equal(el.srcHistory.length, srcAssignsBefore);
  });

  it('respects interrupt: false when another voice clip is already speaking', async () => {
    const audioMock = createMockAudioClass({ mode: 'manual' });
    const engine = new SoundEngine({
      Audio: audioMock.MockAudio,
      AudioContext: null,
      speechSynthesis: null,
    });

    const p1 = engine.speak('welcome');
    const p2 = engine.speak('dir_up', { interrupt: false });

    assert.equal(await p2, false);
    const el = audioMock.instances[0];
    assert.equal(el.src, './assets/audio/voice/welcome.mp3');
    assert.equal(el.pauseCount, 0);

    el.emitEnded();
    assert.equal(await p1, true);
  });

  it('caches 404/error clips in _missingClips and falls back to speechSynthesis, while NEVER caching NotAllowedError', async () => {
    const audioMock = createMockAudioClass({ mode: 'error' });
    const speechMock = createMockSpeechSynthesis({ autoEnd: true });
    const engine = new SoundEngine({
      Audio: audioMock.MockAudio,
      AudioContext: null,
      speechSynthesis: speechMock.synth,
      SpeechSynthesisUtterance: speechMock.MockSpeechSynthesisUtterance,
    });

    // First call errors -> caches missing + falls back to speechSynthesis
    assert.equal(await engine.speak('bonk_wall'), true);
    assert.equal(audioMock.playLog.length, 1);
    assert.equal(speechMock.spoken.length, 1);
    assert.equal(speechMock.spoken[0].text, VOICE_CLIPS.bonk_wall.text);

    // Second call skips Audio probe completely and goes straight to speechSynthesis
    assert.equal(await engine.speak('bonk_wall'), true);
    assert.equal(audioMock.playLog.length, 1);
    assert.equal(speechMock.spoken.length, 2);

    // Now test NotAllowedError is NOT cached
    const notAllowedErr = Object.assign(new Error('Autoplay blocked'), { name: 'NotAllowedError' });
    audioMock.setMode('auto-end');
    audioMock.setRejectWith(notAllowedErr);

    assert.equal(await engine.speak('welcome'), false);
    assert.equal(audioMock.playLog.length, 2);

    // After user gesture, retry succeeds!
    audioMock.setRejectWith(null);
    assert.equal(await engine.speak('welcome'), true);
    assert.equal(audioMock.playLog.length, 3);
  });

  it('stopVoice() cancels active speechSynthesis utterance and mid-sequence playLevelPrompt', async () => {
    const audioMock = createMockAudioClass({ mode: 'manual' });
    const speechMock = createMockSpeechSynthesis({ autoEnd: false });
    const engine = new SoundEngine({
      Audio: audioMock.MockAudio,
      AudioContext: null,
      speechSynthesis: speechMock.synth,
      SpeechSynthesisUtterance: speechMock.MockSpeechSynthesisUtterance,
      sequenceGapMs: 50,
    });

    // Start 2-clip sequence and cancel during clip 1
    const seqPromise = engine.playLevelPrompt({
      moveCount: 4,
      worldId: 'london',
      isWorldIntro: true,
    });
    assert.equal(audioMock.playLog.length, 1);
    assert.equal(audioMock.playLog[0].src, './assets/audio/voice/world_london.mp3');

    engine.stopVoice();
    assert.equal(await seqPromise, false);
    assert.equal(audioMock.playLog.length, 1); // prompt_tap_4 NEVER played

    // Cancel during inter-clip gap
    const seqPromise2 = engine.playLevelPrompt({
      moveCount: 5,
      worldId: 'north-pole',
      isWorldIntro: true,
    });
    const el = audioMock.instances[0];
    el.emitEnded(); // enters 50ms inter-clip gap
    await new Promise((r) => setTimeout(r, 10));
    engine.stopVoice();
    assert.equal(await seqPromise2, false);
    await new Promise((r) => setTimeout(r, 60));
    // Verify prompt_tap_5 never started after gap cancellation
    assert.ok(!audioMock.playLog.some((p) => p.src.includes('prompt_tap_5')));

    // Cancel active speechSynthesis fallback
    audioMock.setMode('error');
    const speechPromise = engine.speak('win_generic');
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(speechMock.spoken.length, 1);
    engine.stopVoice();
    assert.equal(await speechPromise, false);
    assert.ok(speechMock.getCancelCalls() >= 1);
  });

  it('plays SFX MP3 on separate channel without interrupting voice and falls back to Web Audio on SFX failure', async () => {
    const audioMock = createMockAudioClass({
      mode: 'manual',
      failMatcher: (src) => src.includes('/sfx/boing.mp3'),
    });
    const ctxMock = createMockAudioContextClass({ initialState: 'running' });
    const engine = new SoundEngine({
      Audio: audioMock.MockAudio,
      AudioContext: ctxMock.MockAudioContext,
      speechSynthesis: null,
      useSfxAudioFiles: true,
    });

    // Start voice clip
    const voicePromise = engine.speak('welcome');
    assert.equal(audioMock.instances.length, 1);
    const voiceEl = audioMock.instances[0];

    // Play working SFX ('go') -> uses separate SFX Audio element, voice is NOT paused
    engine.playGo();
    assert.equal(audioMock.instances.length, 2);
    const sfxEl = audioMock.instances[1];
    assert.equal(sfxEl.src, './assets/audio/sfx/go.mp3');
    assert.equal(voiceEl.pauseCount, 0);

    // Play failing SFX ('boing') -> instantly falls back to Web Audio synthesis!
    const oscBefore = ctxMock.oscillators.length;
    engine.playBoing();
    await new Promise((r) => setTimeout(r, 10));
    assert.ok(ctxMock.oscillators.length > oscBefore, 'Expected Web Audio fallback oscillators on boing SFX failure');
    assert.equal(voiceEl.pauseCount, 0, 'SFX fallback must never interrupt active voice');

    voiceEl.emitEnded();
    assert.equal(await voicePromise, true);
  });

  it('setEnabled(false) silences both voice and playing SFX without mutating voiceEnabled; setVoiceEnabled(false) keeps SFX active', async () => {
    const audioMock = createMockAudioClass({ mode: 'manual' });
    const ctxMock = createMockAudioContextClass({ initialState: 'running' });
    const engine = new SoundEngine({
      Audio: audioMock.MockAudio,
      AudioContext: ctxMock.MockAudioContext,
      speechSynthesis: null,
      useSfxAudioFiles: true,
    });

    const voicePromise = engine.speak('welcome');
    engine.playWin();
    const voiceEl = audioMock.instances[0];
    const sfxEl = audioMock.instances[1];

    engine.setEnabled(false);
    assert.equal(await voicePromise, false);
    assert.equal(engine.voiceEnabled, true); // preserved!
    assert.ok(voiceEl.pauseCount >= 1);
    assert.ok(sfxEl.pauseCount >= 1);

    // While disabled, neither SFX nor voice plays
    const oscBefore = ctxMock.oscillators.length;
    const playsBefore = audioMock.playLog.length;
    engine.playTap(0);
    engine.playStep(0, 'dino');
    engine.playBoing();
    assert.equal(await engine.speak('dir_up'), false);
    assert.equal(ctxMock.oscillators.length, oscBefore);
    assert.equal(audioMock.playLog.length, playsBefore);

    // Re-enable master audio, disable voice only
    engine.setEnabled(true);
    engine.setVoiceEnabled(false);
    engine.playTap(1);
    engine.playStep(0, 'astronaut');
    assert.ok(ctxMock.oscillators.length > oscBefore);
    assert.equal(await engine.speak('dir_up'), false);
  });

  it('unlock() resumes a suspended AudioContext and primes audio', () => {
    const audioMock = createMockAudioClass({ mode: 'auto-end' });
    const ctxMock = createMockAudioContextClass({ initialState: 'suspended' });
    const engine = new SoundEngine({
      Audio: audioMock.MockAudio,
      AudioContext: ctxMock.MockAudioContext,
    });

    engine.unlock();
    assert.equal(ctxMock.instances.length, 1);
    assert.ok(ctxMock.instances[0].resumeCalls >= 1);
    assert.equal(ctxMock.instances[0].state, 'running');
    assert.equal(ctxMock.buffersCreated.length, 1);
  });

  it('synthesizes character-distinct footsteps for bunny, dino, astronaut, and numberblock', () => {
    const ctxMock = createMockAudioContextClass({ initialState: 'running' });
    const engine = new SoundEngine({
      Audio: null,
      AudioContext: ctxMock.MockAudioContext,
    });

    const startCounts = {};
    for (const charId of ['bunny', 'dino', 'astronaut', 'numberblock']) {
      const before = ctxMock.oscillators.length;
      engine.playStep(0, charId);
      engine.playStep(1, charId);
      startCounts[charId] = ctxMock.oscillators.length - before;
      assert.ok(startCounts[charId] >= 4, `Expected >=4 oscillators for 2 steps of ${charId}`);
    }
    assert.ok(ctxMock.filters.length >= 2, 'Expected lowpass filter for dino stomp');
  });
});

// =============================================================================
// Suite 6: High-Level Helpers Matrix
// =============================================================================
describe('SoundEngine high-level game helpers', () => {
  it('playDirection plays marimba tap and direction clip', async () => {
    const audioMock = createMockAudioClass({ mode: 'auto-end' });
    const ctxMock = createMockAudioContextClass({ initialState: 'running' });
    const engine = new SoundEngine({
      Audio: audioMock.MockAudio,
      AudioContext: ctxMock.MockAudioContext,
      speechSynthesis: null,
    });

    for (const [idx, dir] of ['up', 'down', 'left', 'right'].entries()) {
      const oscBefore = ctxMock.oscillators.length;
      assert.equal(await engine.playDirection(dir, idx), true);
      assert.ok(ctxMock.oscillators.length > oscBefore);
      assert.equal(audioMock.playLog.at(-1).src, `./assets/audio/voice/dir_${dir}.mp3`);
    }

    const playsBefore = audioMock.playLog.length;
    assert.equal(await engine.playDirection('diagonal', 0), false);
    assert.equal(audioMock.playLog.length, playsBefore);
  });

  it('playLevelPrompt handles hyphenated worlds, isWorldIntro sequencing, and moveCount bounds', async () => {
    const audioMock = createMockAudioClass({ mode: 'auto-end' });
    const engine = new SoundEngine({
      Audio: audioMock.MockAudio,
      AudioContext: null,
      speechSynthesis: null,
      sequenceGapMs: 0,
    });

    // Without world intro -> only prompt_tap_3
    await engine.playLevelPrompt({ moveCount: 3, worldId: 'san-francisco', isWorldIntro: false });
    assert.deepEqual(
      audioMock.playLog.map((e) => e.src),
      ['./assets/audio/voice/prompt_tap_3.mp3']
    );

    // With hyphenated world intro -> world_san_francisco then prompt_tap_5
    audioMock.playLog.length = 0;
    await engine.playLevelPrompt({ moveCount: 5, worldId: 'san-francisco', isWorldIntro: true });
    assert.deepEqual(
      audioMock.playLog.map((e) => e.src),
      ['./assets/audio/voice/world_san_francisco.mp3', './assets/audio/voice/prompt_tap_5.mp3']
    );

    // North Pole + clamped moveCount > 7
    audioMock.playLog.length = 0;
    await engine.playLevelPrompt({ moveCount: 9, worldId: 'north-pole', isWorldIntro: true });
    assert.deepEqual(
      audioMock.playLog.map((e) => e.src),
      ['./assets/audio/voice/world_north_pole.mp3', './assets/audio/voice/prompt_tap_7.mp3']
    );

    // Unknown world + missing moveCount -> welcome
    audioMock.playLog.length = 0;
    await engine.playLevelPrompt({ worldId: 'unknown-world', isWorldIntro: true });
    assert.deepEqual(
      audioMock.playLog.map((e) => e.src),
      ['./assets/audio/voice/welcome.mp3']
    );
  });

  it('playWinCelebration plays win SFX + full 9-clip non-repeating win pool (0 nulls)', async () => {
    const audioMock = createMockAudioClass({ mode: 'auto-end' });
    const ctxMock = createMockAudioContextClass({ initialState: 'running' });
    const engine = new SoundEngine({
      Audio: audioMock.MockAudio,
      AudioContext: ctxMock.MockAudioContext,
      speechSynthesis: null,
    });

    const expectedAstronautPool = [
      './assets/audio/voice/win_astronaut.mp3',
      './assets/audio/voice/win_astronaut_2.mp3',
      './assets/audio/voice/win_generic.mp3',
      './assets/audio/voice/win_cheer_1.mp3',
      './assets/audio/voice/win_cheer_2.mp3',
      './assets/audio/voice/win_cheer_3.mp3',
      './assets/audio/voice/win_cheer_4.mp3',
      './assets/audio/voice/win_cheer_5.mp3',
      './assets/audio/voice/win_cheer_6.mp3',
    ].sort();

    // Across one full 9-item bag cycle for 'astronaut', every clip plays once with 0 repeats and 0 nulls
    const oscBefore = ctxMock.oscillators.length;
    const astroPlayed = [];
    for (let i = 0; i < 9; i += 1) {
      const before = audioMock.playLog.length;
      await engine.playWinCelebration('astronaut', 'singapore');
      assert.equal(audioMock.playLog.length, before + 1, `Win ${i} must play a voice clip (0 nulls)`);
      astroPlayed.push(audioMock.playLog.at(-1).src);
    }
    assert.ok(ctxMock.oscillators.length > oscBefore, 'Expected Web Audio victory fanfare');
    assert.deepEqual([...astroPlayed].sort(), expectedAstronautPool);

    // Unknown character falls back to 7-clip general win pool (win_generic + win_cheer_1..6, 0 nulls)
    const expectedUnknownPool = [
      './assets/audio/voice/win_generic.mp3',
      './assets/audio/voice/win_cheer_1.mp3',
      './assets/audio/voice/win_cheer_2.mp3',
      './assets/audio/voice/win_cheer_3.mp3',
      './assets/audio/voice/win_cheer_4.mp3',
      './assets/audio/voice/win_cheer_5.mp3',
      './assets/audio/voice/win_cheer_6.mp3',
    ].sort();
    audioMock.playLog.length = 0;
    for (let i = 0; i < 7; i += 1) {
      await engine.playWinCelebration('dragon', 'london');
    }
    assert.deepEqual(
      audioMock.playLog.map((e) => e.src).sort(),
      expectedUnknownPool
    );

    // Also verify SFX MP3 playback when useSfxAudioFiles is enabled
    const sfxEngine = new SoundEngine({
      Audio: audioMock.MockAudio,
      AudioContext: ctxMock.MockAudioContext,
      speechSynthesis: null,
      useSfxAudioFiles: true,
    });
    audioMock.playLog.length = 0;
    for (let i = 0; i < 9; i += 1) {
      await sfxEngine.playWinCelebration('bunny', 'london');
    }
    assert.ok(audioMock.playLog.some((e) => e.src === './assets/audio/sfx/win.mp3'));
    assert.ok(audioMock.playLog.some((e) => e.src === './assets/audio/voice/win_bunny.mp3'));
    assert.ok(audioMock.playLog.some((e) => e.src === './assets/audio/voice/win_bunny_2.mp3'));
  });

  it('playBonkFeedback plays boing SFX + full non-repeating bonk_wall (4) and bonk_short (3) pools', async () => {
    const audioMock = createMockAudioClass({ mode: 'auto-end' });
    const ctxMock = createMockAudioContextClass({ initialState: 'running' });
    const engine = new SoundEngine({
      Audio: audioMock.MockAudio,
      AudioContext: ctxMock.MockAudioContext,
      speechSynthesis: null,
    });

    const oscBefore = ctxMock.oscillators.length;
    for (let i = 0; i < 4; i += 1) {
      await engine.playBonkFeedback('wall');
    }
    assert.ok(ctxMock.oscillators.length > oscBefore, 'Expected Web Audio boing synthesis');
    assert.deepEqual(
      audioMock.playLog.map((e) => e.src).sort(),
      [
        './assets/audio/voice/bonk_wall.mp3',
        './assets/audio/voice/bonk_wall_2.mp3',
        './assets/audio/voice/bonk_wall_3.mp3',
        './assets/audio/voice/bonk_wall_4.mp3',
      ].sort()
    );

    audioMock.playLog.length = 0;
    for (let i = 0; i < 3; i += 1) {
      await engine.playBonkFeedback('short');
    }
    assert.deepEqual(
      audioMock.playLog.map((e) => e.src).sort(),
      [
        './assets/audio/voice/bonk_short.mp3',
        './assets/audio/voice/bonk_short_2.mp3',
        './assets/audio/voice/bonk_short_3.mp3',
      ].sort()
    );
  });
});

// =============================================================================
// Suite 7: Defensive Fuzzing, Boundary Guards & Sync-Error Ordering Regressions
// =============================================================================
describe('SoundEngine & audio-manifest defensive hardening regressions', () => {
  it('handles null and non-object options cleanly in constructor, speak, playLevelPrompt, and _speakSequence', async () => {
    const nullCtorEngine = new SoundEngine(null);
    assert.ok(nullCtorEngine instanceof SoundEngine);
    assert.equal(nullCtorEngine.enabled, true);
    assert.equal(nullCtorEngine.voiceEnabled, true);

    const primCtorEngine = new SoundEngine('invalid-options');
    assert.ok(primCtorEngine instanceof SoundEngine);

    const nullProtoCtorEngine = new SoundEngine(Object.create(null));
    assert.ok(nullProtoCtorEngine instanceof SoundEngine);

    const audioMock = createMockAudioClass({ mode: 'auto-end' });
    const engine = new SoundEngine({
      Audio: audioMock.MockAudio,
      AudioContext: null,
      speechSynthesis: null,
      sequenceGapMs: 0,
    });

    assert.equal(await engine.speak('welcome', null), true);
    assert.equal(audioMock.playLog.at(-1).src, './assets/audio/voice/welcome.mp3');

    audioMock.playLog.length = 0;
    assert.equal(await engine.playLevelPrompt(null), true);
    assert.deepEqual(
      audioMock.playLog.map((e) => e.src),
      ['./assets/audio/voice/welcome.mp3']
    );

    assert.equal(await engine._speakSequence([], null), false);
    assert.equal(await engine._speakSequence(null, null), false);
    assert.equal(await engine._speakSequence([Object.create(null), Symbol('fuzz'), 'dir_up'], null), true);
  });

  it('guards playTap, playStep, and playDirection against ±Infinity, NaN, Symbol, and Object.create(null) on strict AudioContext', async () => {
    const setValueCalls = [];
    class StrictAudioContext {
      constructor() {
        this.state = 'running';
        this.currentTime = 1.0;
        this.sampleRate = 44100;
        this.destination = { kind: 'destination' };
      }

      createOscillator() {
        return {
          type: 'sine',
          frequency: {
            setValueAtTime(v, t) {
              if (!Number.isFinite(v) || !Number.isFinite(t)) {
                throw new TypeError(`Non-finite frequency setValueAtTime(${v}, ${t})`);
              }
              setValueCalls.push(v);
            },
            exponentialRampToValueAtTime(v, t) {
              if (!Number.isFinite(v) || v <= 0 || !Number.isFinite(t)) {
                throw new RangeError(`Invalid frequency exponentialRampToValueAtTime(${v}, ${t})`);
              }
            },
          },
          connect() {},
          start() {},
          stop() {},
        };
      }

      createGain() {
        return {
          gain: {
            setValueAtTime(v, t) {
              if (!Number.isFinite(v) || !Number.isFinite(t)) {
                throw new TypeError(`Non-finite gain setValueAtTime(${v}, ${t})`);
              }
            },
            linearRampToValueAtTime(v, t) {
              if (!Number.isFinite(v) || !Number.isFinite(t)) {
                throw new TypeError(`Non-finite gain linearRampToValueAtTime(${v}, ${t})`);
              }
            },
            exponentialRampToValueAtTime(v, t) {
              if (!Number.isFinite(v) || v <= 0 || !Number.isFinite(t)) {
                throw new RangeError(`Invalid gain exponentialRampToValueAtTime(${v}, ${t})`);
              }
            },
          },
          connect() {},
        };
      }
    }

    const engine = new SoundEngine({
      Audio: null,
      AudioContext: StrictAudioContext,
      speechSynthesis: null,
    });

    const sym = Symbol('fuzz');
    const nullProto = Object.create(null);

    engine.playTap(Infinity);
    engine.playTap(-Infinity);
    engine.playTap(NaN);
    engine.playTap(sym);
    engine.playTap(nullProto);

    engine.playStep(Infinity, 'numberblock');
    engine.playStep(-Infinity, 'numberblock');
    engine.playStep(sym, 'bunny');
    engine.playStep(sym, 'numberblock');
    engine.playStep(nullProto, 'bunny');
    engine.playStep(nullProto, 'numberblock');
    engine.playStep(0, nullProto);
    engine.playStep(0, sym);

    assert.equal(await engine.playDirection('up', Infinity), false);
    assert.equal(await engine.playDirection('up', -Infinity), false);
    assert.equal(await engine.playDirection(Infinity, Infinity), false);
    assert.equal(await engine.playDirection(-Infinity, -Infinity), false);
    assert.equal(await engine.playDirection(sym, sym), false);
    assert.equal(await engine.playDirection(nullProto, nullProto), false);

    assert.ok(setValueCalls.length > 0);
    assert.ok(setValueCalls.every((v) => Number.isFinite(v) && v > 0));
  });

  it('guards manifest helpers and SoundEngine methods against Symbol and Object.create(null) inputs', async () => {
    const sym = Symbol('fuzz');
    const nullProto = Object.create(null);

    for (const bad of [sym, nullProto, Infinity, -Infinity, NaN, null, undefined, '', '   ', true, 123]) {
      assert.equal(getWorldClipKey(bad), null);
      assert.equal(getWorldClipKey(bad, null), null);
      assert.equal(getCharacterWinClipKey(bad), 'win_generic');
      assert.equal(getCharacterWinClipKey(bad, null), 'win_generic');
      assert.equal(getDirectionClipKey(bad), null);
      assert.equal(getDirectionClipKey(bad, null), null);
    }

    for (const badCount of [sym, nullProto, Infinity, -Infinity, NaN, null, undefined, '', '   ', true, false]) {
      assert.equal(getPromptTapClipKey(badCount), 'welcome');
      assert.equal(getPromptTapClipKey(badCount, null), 'welcome');
    }
    assert.equal(getPromptTapClipKey(' 4 '), 'prompt_tap_4');

    const engine = new SoundEngine({
      Audio: null,
      AudioContext: null,
      speechSynthesis: null,
      sequenceGapMs: 0,
    });

    assert.equal(await engine.speak(sym), false);
    assert.equal(await engine.speak(nullProto), false);
    assert.equal(
      await engine.playLevelPrompt({ moveCount: sym, charId: sym, worldId: sym, isWorldIntro: true }),
      false
    );
    assert.equal(
      await engine.playLevelPrompt({ moveCount: nullProto, charId: nullProto, worldId: nullProto, isWorldIntro: true }),
      false
    );
    assert.equal(await engine.playWinCelebration(sym, nullProto), false);
    assert.equal(await engine.playWinCelebration(nullProto, sym), false);
    assert.equal(await engine.playBonkFeedback(sym), false);
    assert.equal(await engine.playBonkFeedback(nullProto), false);

    let fallbackCalls = 0;
    assert.equal(await engine.playSfx(sym, () => { fallbackCalls += 1; }), false);
    assert.equal(fallbackCalls, 1);
    assert.equal(await engine.playSfx(nullProto, nullProto), false);

    // When disabled, invalid sfxKey must NOT invoke fallbackFn
    engine.setEnabled(false);
    assert.equal(await engine.playSfx(sym, () => { fallbackCalls += 1; }), false);
    assert.equal(fallbackCalls, 1);
  });

  it('handles synchronous error fired during audio.src assignment without overwriting _lastAudioSrc or calling play()', async () => {
    const instances = [];

    class SyncErrorAudio {
      constructor() {
        this._src = '';
        this.preload = '';
        this.currentTime = 0;
        this.playCount = 0;
        this.pauseCount = 0;
        this.listeners = { ended: new Set(), error: new Set() };
        instances.push(this);
      }

      get src() {
        return this._src;
      }

      set src(value) {
        this._src = value;
        // Fire error synchronously during src setter
        for (const fn of [...this.listeners.error]) {
          fn({ type: 'error' });
        }
      }

      addEventListener(type, fn) {
        if (!this.listeners[type]) this.listeners[type] = new Set();
        this.listeners[type].add(fn);
      }

      removeEventListener(type, fn) {
        this.listeners[type]?.delete(fn);
      }

      listenerCount(type) {
        return this.listeners[type]?.size || 0;
      }

      pause() {
        this.pauseCount += 1;
      }

      play() {
        this.playCount += 1;
        return Promise.resolve();
      }
    }

    const engine = new SoundEngine({
      Audio: SyncErrorAudio,
      AudioContext: null,
      speechSynthesis: null,
      useSfxAudioFiles: true,
    });

    // Voice channel sync error on audio.src = ...
    const voiceResult = await engine.speak('bonk_wall');
    assert.equal(voiceResult, false);
    assert.equal(engine._lastAudioSrc, null);
    assert.equal(engine._missingClips.has('bonk_wall'), true);
    assert.equal(instances[0].playCount, 0);
    assert.equal(instances[0].listenerCount('ended'), 0);
    assert.equal(instances[0].listenerCount('error'), 0);

    // SFX channel sync error on audio.src = ...
    let sfxFallbackCalls = 0;
    engine.playSfx('boing', () => {
      sfxFallbackCalls += 1;
    });
    assert.equal(engine._lastSfxSrc, null);
    assert.equal(engine._missingSfxClips.has('boing'), true);
    assert.equal(sfxFallbackCalls, 1);
    assert.equal(instances[1].playCount, 0);
    assert.equal(instances[1].listenerCount('ended'), 0);
    assert.equal(instances[1].listenerCount('error'), 0);
  });

  it('pauses and detaches audio cleanly when _maxClipTimeoutMs expires', async () => {
    const audioMock = createMockAudioClass({ mode: 'manual' });
    const engine = new SoundEngine({
      Audio: audioMock.MockAudio,
      AudioContext: null,
      speechSynthesis: null,
      maxClipTimeoutMs: 25,
    });

    const speakPromise = engine.speak('welcome');
    // Internal safety timer intentionally calls unref() to avoid hanging Node;
    // keep the test event loop active long enough for the 25ms timeout to fire.
    const [result] = await Promise.all([speakPromise, new Promise((r) => setTimeout(r, 60))]);
    assert.equal(result, false);
    const el = audioMock.instances[0];
    assert.ok(el.pauseCount >= 1, 'Expected audio.pause() to be called on clip timeout');
    assert.equal(el.listenerCount('ended'), 0);
    assert.equal(el.listenerCount('error'), 0);
    assert.equal(engine._isSpeaking, false);
  });

  it('catches throwing AudioContext (createOscillator/createGain) and non-finite currentTime without throwing across all synthesis methods', async () => {
    class ThrowingAudioContext {
      constructor() {
        this.state = 'running';
        this.currentTime = 1.0;
        this.sampleRate = 44100;
        this.destination = {};
      }
      createOscillator() {
        throw new Error('AudioContext disabled by policy');
      }
      createGain() {
        throw new Error('AudioContext gain disabled by policy');
      }
    }

    class NonFiniteTimeAudioContext {
      constructor() {
        this.state = 'running';
        this.currentTime = Number.NaN;
        this.sampleRate = 44100;
        this.destination = {};
        this.oscCalls = 0;
      }
      createOscillator() {
        this.oscCalls += 1;
        throw new TypeError('Should not create oscillator when currentTime is non-finite');
      }
      createGain() {
        throw new TypeError('Should not create gain when currentTime is non-finite');
      }
    }

    for (const CtxCtor of [ThrowingAudioContext, NonFiniteTimeAudioContext]) {
      const engine = new SoundEngine({
        Audio: null,
        AudioContext: CtxCtor,
        speechSynthesis: null,
        useSfxAudioFiles: false,
      });

      assert.doesNotThrow(() => engine.unlock());
      assert.doesNotThrow(() => engine.playTap(0));
      assert.doesNotThrow(() => engine.playTap(5));
      assert.doesNotThrow(() => engine.playUndo());
      assert.doesNotThrow(() => engine.playGo());
      for (const charId of ['bunny', 'dino', 'astronaut', 'numberblock']) {
        assert.doesNotThrow(() => engine.playStep(0, charId));
        assert.doesNotThrow(() => engine.playStep(1, charId));
      }
      assert.doesNotThrow(() => engine.playBoing());
      assert.doesNotThrow(() => engine.playWin());
      assert.doesNotThrow(() => engine.playClear());
      assert.doesNotThrow(() => engine.playUiPop());
      assert.doesNotThrow(() => engine.playNextLevel());
      for (const worldId of ['london', 'san-francisco', 'new-york', 'singapore', 'north-pole']) {
        assert.doesNotThrow(() => engine.playTap(2, worldId));
      }

      assert.equal(await engine.playDirection('up', 0, 'london'), false);
      assert.equal(await engine.playGoFeedback(), false);
      assert.equal(await engine.speakPressGo({ interrupt: true }), false);
      assert.equal(await engine.playBonkFeedback('wall'), false);
      assert.equal(await engine.playBonkFeedback('short'), false);
      assert.equal(await engine.playWinCelebration('bunny', 'london'), false);

      if (CtxCtor === NonFiniteTimeAudioContext) {
        assert.equal(engine.ctx.oscCalls, 0);
      }
    }
  });
});

// =============================================================================
// Suite 8: Non-Repeating Shuffle-Bag Variety & Multi-Variation Web Audio SFX
// =============================================================================
describe('SoundEngine shuffle-bag variety & multi-variation SFX', () => {
  it('_pickVaried never repeats the same item back-to-back across 30 consecutive draws', () => {
    const engine = new SoundEngine({ Audio: null, AudioContext: null, speechSynthesis: null });
    const items = ['a', 'b', 'c'];
    let prev = Symbol('none');
    const seen = new Set();

    for (let i = 0; i < 30; i += 1) {
      const next = engine._pickVaried('test-pool', items);
      assert.notEqual(next, prev, `Draw ${i} repeated "${String(next)}" consecutively`);
      seen.add(next);
      prev = next;
    }
    assert.deepEqual([...seen].sort(), ['a', 'b', 'c']);
    assert.equal(engine._pickVaried('empty', []), null);
    assert.equal(engine._pickVaried('single', ['only']), 'only');
  });

  it('playWinCelebration plays all 9 clips across 9 wins with 0 repeats and 0 nulls, and never repeats consecutively across 18 wins', async () => {
    const audioMock = createMockAudioClass({ mode: 'auto-end' });
    const ctxMock = createMockAudioContextClass({ initialState: 'running' });
    const engine = new SoundEngine({
      Audio: audioMock.MockAudio,
      AudioContext: ctxMock.MockAudioContext,
      speechSynthesis: null,
    });

    const expectedBunnyPool = [
      './assets/audio/voice/win_bunny.mp3',
      './assets/audio/voice/win_bunny_2.mp3',
      './assets/audio/voice/win_generic.mp3',
      './assets/audio/voice/win_cheer_1.mp3',
      './assets/audio/voice/win_cheer_2.mp3',
      './assets/audio/voice/win_cheer_3.mp3',
      './assets/audio/voice/win_cheer_4.mp3',
      './assets/audio/voice/win_cheer_5.mp3',
      './assets/audio/voice/win_cheer_6.mp3',
    ].sort();

    // Verify all 4 characters expose a 9-clip pool
    for (const charId of ['bunny', 'dino', 'astronaut', 'numberblock']) {
      assert.equal(engine._getWinVoicePool(charId).length, 9, `Expected 9-clip win pool for ${charId}`);
    }

    const outcomes = [];
    for (let i = 0; i < 18; i += 1) {
      const beforeLog = audioMock.playLog.length;
      const beforeOsc = ctxMock.oscillators.length;
      await engine.playWinCelebration('bunny', 'london');
      assert.ok(ctxMock.oscillators.length > beforeOsc, `Win ${i} must always play a victory fanfare`);
      const playedSrc = audioMock.playLog.length > beforeLog ? audioMock.playLog.at(-1).src : null;
      assert.notEqual(playedSrc, null, `Win ${i} must not draw null in 9-clip M2 pool`);
      outcomes.push(playedSrc);
    }

    // First full bag of 9 plays every clip exactly once (0 repeats, 0 nulls)
    const firstBag = outcomes.slice(0, 9);
    assert.equal(new Set(firstBag).size, 9, 'Expected 9 unique clips across first 9 Bunny wins');
    assert.deepEqual([...firstBag].sort(), expectedBunnyPool);

    // Second full bag of 9 also plays every clip exactly once, with 0 consecutive repeats across all 18 wins
    const secondBag = outcomes.slice(9, 18);
    assert.deepEqual([...secondBag].sort(), expectedBunnyPool);
    for (let i = 1; i < outcomes.length; i += 1) {
      assert.notEqual(
        outcomes[i],
        outcomes[i - 1],
        `Consecutive win ${i} repeated "${String(outcomes[i])}"`
      );
    }
  });

  it('playGoFeedback (4-clip), speakPressGo (3-clip), playClear, playUiPop, playNextLevel, world-tinted playTap, and all SFX variants work cleanly', async () => {
    const audioMock = createMockAudioClass({ mode: 'auto-end' });
    const ctxMock = createMockAudioContextClass({ initialState: 'running' });
    const engine = new SoundEngine({
      Audio: audioMock.MockAudio,
      AudioContext: ctxMock.MockAudioContext,
      speechSynthesis: null,
    });

    // Exercise all 5 win fanfares and 4 boings across multiple cycles
    for (let i = 0; i < 10; i += 1) {
      const oscBefore = ctxMock.oscillators.length;
      engine.playWin();
      assert.ok(ctxMock.oscillators.length > oscBefore);
    }
    for (let i = 0; i < 8; i += 1) {
      const oscBefore = ctxMock.oscillators.length;
      engine.playBoing();
      assert.ok(ctxMock.oscillators.length > oscBefore);
    }

    // Exercise 4-clip GO pool across 8 draws (2 full bags, 0 consecutive repeats)
    const expectedGoPool = [
      './assets/audio/voice/action_go.mp3',
      './assets/audio/voice/action_go_2.mp3',
      './assets/audio/voice/action_go_3.mp3',
      './assets/audio/voice/action_go_4.mp3',
    ].sort();
    const goPlayed = [];
    for (let i = 0; i < 8; i += 1) {
      const oscBefore = ctxMock.oscillators.length;
      await engine.playGoFeedback();
      assert.ok(ctxMock.oscillators.length > oscBefore);
      goPlayed.push(audioMock.playLog.at(-1).src);
    }
    assert.deepEqual([...goPlayed.slice(0, 4)].sort(), expectedGoPool);
    assert.deepEqual([...goPlayed.slice(4, 8)].sort(), expectedGoPool);
    for (let i = 1; i < goPlayed.length; i += 1) {
      assert.notEqual(goPlayed[i], goPlayed[i - 1], `Consecutive GO draw ${i} repeated`);
    }

    // Exercise 3-clip press-go pool across 6 draws (2 full bags, 0 consecutive repeats)
    const expectedPressGoPool = [
      './assets/audio/voice/prompt_press_go.mp3',
      './assets/audio/voice/prompt_press_go_2.mp3',
      './assets/audio/voice/prompt_press_go_3.mp3',
    ].sort();
    const pressGoPlayed = [];
    for (let i = 0; i < 6; i += 1) {
      await engine.speakPressGo({ interrupt: true });
      pressGoPlayed.push(audioMock.playLog.at(-1).src);
    }
    assert.deepEqual([...pressGoPlayed.slice(0, 3)].sort(), expectedPressGoPool);
    assert.deepEqual([...pressGoPlayed.slice(3, 6)].sort(), expectedPressGoPool);
    for (let i = 1; i < pressGoPlayed.length; i += 1) {
      assert.notEqual(pressGoPlayed[i], pressGoPlayed[i - 1], `Consecutive press-go draw ${i} repeated`);
    }

    // Distinct playClear, playUiPop, playNextLevel, and world-tinted playTap
    const beforeExtras = ctxMock.oscillators.length;
    engine.playClear();
    engine.playUiPop();
    engine.playNextLevel();
    for (const worldId of ['london', 'san-francisco', 'new-york', 'singapore', 'north-pole']) {
      engine.playTap(3, worldId);
    }
    assert.ok(ctxMock.oscillators.length >= beforeExtras + 16);
  });

  it('playWinCelebration stops any active voice clip when drawing a fanfare-only (null) slot', async () => {
    const audioMock = createMockAudioClass({ mode: 'manual' });
    const ctxMock = createMockAudioContextClass({ initialState: 'running' });
    const engine = new SoundEngine({
      Audio: audioMock.MockAudio,
      AudioContext: ctxMock.MockAudioContext,
      speechSynthesis: null,
    });

    // Start a voice clip that stays active until stopped
    const activeSpeakPromise = engine.speak('win_bunny', { interrupt: true });
    assert.equal(engine._isSpeaking, true);
    const activeAudio = audioMock.instances.at(-1);
    assert.equal(activeAudio.paused, false);

    // Force _pickVaried to return null (fanfare-only slot)
    const origPick = engine._pickVaried.bind(engine);
    engine._pickVaried = (poolId, items) => (poolId.startsWith('win:') ? null : origPick(poolId, items));

    const result = await engine.playWinCelebration('bunny', 'london');
    assert.equal(result, false);
    assert.equal(activeAudio.paused, true, 'Prior active voice clip should be paused on fanfare-only win draw');
    assert.equal(engine._isSpeaking, false);
    await activeSpeakPromise;
  });
});


