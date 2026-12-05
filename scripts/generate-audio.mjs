#!/usr/bin/env node
/**
 * Offline ElevenLabs audio asset generator for Little Steps Maze.
 *
 * Reads the canonical manifest from `src/audio-manifest.js` and generates
 * static MP3 files under `assets/audio/voice/` (and optionally `assets/audio/sfx/`
 * when `--sfx` is passed).
 *
 * Usage:
 *   node scripts/generate-audio.mjs --dry-run
 *   node scripts/generate-audio.mjs --dry-run --sfx
 *   ELEVENLABS_API_KEY=... node scripts/generate-audio.mjs
 *   ELEVENLABS_API_KEY=... node scripts/generate-audio.mjs --sfx --force
 *   ELEVENLABS_API_KEY=... node scripts/generate-audio.mjs --only=welcome,dir_up
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { VOICE_CLIPS, SFX_CLIPS, ELEVENLABS_CONFIG } from '../src/audio-manifest.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const REPO_ROOT = path.resolve(__dirname, '..');
export const AUDIO_ROOT = path.resolve(REPO_ROOT, 'assets', 'audio');

const ELEVENLABS_API_BASE = 'https://api.elevenlabs.io/v1';
const DEFAULT_VOICE_ID = ELEVENLABS_CONFIG.defaultVoiceId || 'cgSgspJ2msm6clMCkdW9';
const DEFAULT_MODEL_ID = ELEVENLABS_CONFIG.modelId || 'eleven_multilingual_v2';
const DEFAULT_OUTPUT_FORMAT = ELEVENLABS_CONFIG.outputFormat || 'mp3_44100_128';
const DEFAULT_VOICE_SETTINGS = Object.freeze({
  stability: 0.48,
  similarity_boost: 0.78,
  style: 0.42,
  use_speaker_boost: true,
  ...(ELEVENLABS_CONFIG.voiceSettings || {}),
});

const REQUEST_TIMEOUT_MS = 30_000;
const MIN_MP3_BYTES = 101;

const USAGE_TEXT = `Little Steps Maze — ElevenLabs Audio Generator

Usage:
  node scripts/generate-audio.mjs [options]

Options:
  --dry-run            Validate manifest & print generation plan without API calls or writes
  --sfx                Also generate sound effects from SFX_CLIPS (assets/audio/sfx/*.mp3)
  --force              Regenerate and overwrite existing valid MP3 files
  --only=<k1,k2>       Comma-separated subset of clip keys to process
  --voice-id=<id>      Override the default ElevenLabs voice ID
  --help, -h           Show this help message

Environment:
  ELEVENLABS_API_KEY   Required for live generation (not needed with --dry-run)

Examples:
  node scripts/generate-audio.mjs --dry-run
  node scripts/generate-audio.mjs --dry-run --sfx
  ELEVENLABS_API_KEY=... node scripts/generate-audio.mjs --sfx
  ELEVENLABS_API_KEY=... node scripts/generate-audio.mjs --only=dir_up,dir_down --force
`;

/**
 * Parse CLI arguments strictly using node:util parseArgs.
 */
export function parseCliArgs(argv = []) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      strict: true,
      allowPositionals: false,
      options: {
        'dry-run': { type: 'boolean', default: false },
        force: { type: 'boolean', default: false },
        sfx: { type: 'boolean', default: false },
        only: { type: 'string' },
        'voice-id': { type: 'string' },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
  } catch (err) {
    return { ok: false, exitCode: 2, error: err.message };
  }

  const values = parsed.values;
  let onlyKeys = null;
  if (values.only !== undefined) {
    onlyKeys = values.only
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    if (onlyKeys.length === 0) {
      return { ok: false, exitCode: 2, error: '--only requires at least one clip key.' };
    }
  }

  let voiceId = null;
  if (values['voice-id'] !== undefined) {
    const trimmed = values['voice-id'].trim();
    if (!/^[A-Za-z0-9_-]{4,64}$/.test(trimmed)) {
      return {
        ok: false,
        exitCode: 2,
        error: `Invalid --voice-id "${trimmed}". Expected 4-64 alphanumeric, underscore, or hyphen characters.`,
      };
    }
    voiceId = trimmed;
  }

  return {
    ok: true,
    options: {
      dryRun: Boolean(values['dry-run']),
      force: Boolean(values.force),
      sfx: Boolean(values.sfx),
      only: onlyKeys,
      voiceId,
      help: Boolean(values.help),
    },
  };
}

/**
 * Resolve a strictly relative manifest file path under `<repoRoot>/assets/audio/`.
 * Throws if path escapes `assets/audio/` or violates relative-path hygiene.
 */
export function resolveOutputPath(relFile, repoRoot = REPO_ROOT) {
  if (typeof relFile !== 'string' || !relFile.trim()) {
    throw new Error('Manifest file path must be a non-empty string.');
  }
  if (relFile.startsWith('/')) {
    throw new Error(`Path "${relFile}" must be strictly relative (no leading "/").`);
  }
  if (relFile.includes('://') || /^[A-Za-z]:/.test(relFile) || relFile.includes('\\') || relFile.includes('\0')) {
    throw new Error(`Path "${relFile}" contains disallowed protocol, drive letter, or separator.`);
  }
  if (relFile.split('/').includes('..')) {
    throw new Error(`Path "${relFile}" must not contain ".." traversal segments.`);
  }
  if (!relFile.startsWith('./assets/audio/')) {
    throw new Error(`Path "${relFile}" must start with "./assets/audio/".`);
  }
  if (!relFile.endsWith('.mp3')) {
    throw new Error(`Path "${relFile}" must end with ".mp3".`);
  }

  const audioRoot = path.resolve(repoRoot, 'assets', 'audio');
  const absPath = path.resolve(repoRoot, relFile);
  if (!absPath.startsWith(audioRoot + path.sep)) {
    throw new Error(`Resolved path "${absPath}" escapes "${audioRoot}".`);
  }
  return absPath;
}

/**
 * Validate a single voice or SFX manifest entry. Returns an array of error strings.
 */
export function validateManifestEntry(kind, key, entry, repoRoot = REPO_ROOT) {
  const errors = [];
  if (!entry || typeof entry !== 'object') {
    return [`${kind} "${key}": entry must be an object.`];
  }

  const spokenText = kind === 'sfx' ? (entry.prompt ?? entry.text) : entry.text;
  if (typeof spokenText !== 'string' || !spokenText.trim()) {
    errors.push(`${kind} "${key}": missing non-empty ${kind === 'sfx' ? 'prompt' : 'text'}.`);
  }

  try {
    resolveOutputPath(entry.file, repoRoot);
  } catch (err) {
    errors.push(`${kind} "${key}": ${err.message}`);
  }

  if (kind === 'sfx') {
    const duration = entry.durationSeconds ?? entry.duration_seconds;
    if (duration !== undefined && duration !== null) {
      if (typeof duration !== 'number' || !Number.isFinite(duration) || duration < 0.5 || duration > 22) {
        errors.push(`${kind} "${key}": durationSeconds must be a finite number in [0.5, 22].`);
      }
    }
    const influence = entry.promptInfluence ?? entry.prompt_influence;
    if (influence !== undefined && influence !== null) {
      if (typeof influence !== 'number' || !Number.isFinite(influence) || influence < 0 || influence > 1) {
        errors.push(`${kind} "${key}": promptInfluence must be a finite number in [0, 1].`);
      }
    }
  }

  return errors;
}

/**
 * Check whether an in-memory buffer is a valid non-empty MP3 (ID3v2 tag or MPEG frame sync).
 */
export function isValidMp3Buffer(buf) {
  if (!buf || typeof buf.length !== 'number' || buf.length < MIN_MP3_BYTES) {
    return false;
  }
  const hasId3 = buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33; // "ID3"
  const hasMpegSync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
  return hasId3 || hasMpegSync;
}

/**
 * Check whether an existing file on disk is a valid non-empty MP3 (> 100 bytes + valid header).
 */
export async function isValidMp3File(filePath) {
  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    return false;
  }
  if (!stat.isFile() || stat.size < MIN_MP3_BYTES) {
    return false;
  }

  let handle;
  try {
    handle = await fsp.open(filePath, 'r');
    const header = Buffer.alloc(16);
    const { bytesRead } = await handle.read(header, 0, 16, 0);
    if (bytesRead < 3) return false;
    const hasId3 = header[0] === 0x49 && header[1] === 0x44 && header[2] === 0x33;
    const hasMpegSync = header[0] === 0xff && (header[1] & 0xe0) === 0xe0;
    return hasId3 || hasMpegSync;
  } catch {
    return false;
  } finally {
    if (handle) {
      await handle.close().catch(() => {});
    }
  }
}

/**
 * Build an ElevenLabs Text-to-Speech request descriptor.
 */
export function buildTtsRequest(entry, { apiKey, voiceIdOverride, config = ELEVENLABS_CONFIG } = {}) {
  const voiceId = voiceIdOverride || entry.voiceId || entry.voice_id || config.defaultVoiceId || DEFAULT_VOICE_ID;
  const outputFormat = config.outputFormat || DEFAULT_OUTPUT_FORMAT;
  const modelId = entry.modelId || entry.model_id || config.modelId || DEFAULT_MODEL_ID;
  const voiceSettings = {
    ...DEFAULT_VOICE_SETTINGS,
    ...(config.voiceSettings || config.voice_settings || {}),
    ...(entry.voiceSettings || entry.voice_settings || {}),
  };

  const url = `${ELEVENLABS_API_BASE}/text-to-speech/${encodeURIComponent(voiceId)}?output_format=${encodeURIComponent(outputFormat)}`;
  return {
    url,
    init: {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text: entry.text.trim(),
        model_id: modelId,
        voice_settings: voiceSettings,
      }),
    },
  };
}

/**
 * Build an ElevenLabs Sound Generation request descriptor.
 */
export function buildSfxRequest(entry, { apiKey, config = ELEVENLABS_CONFIG } = {}) {
  const outputFormat = config.outputFormat || DEFAULT_OUTPUT_FORMAT;
  const promptText = (entry.prompt ?? entry.text ?? '').trim();
  const durationSeconds = entry.durationSeconds ?? entry.duration_seconds;
  const promptInfluence = entry.promptInfluence ?? entry.prompt_influence;

  const payload = { text: promptText };
  if (durationSeconds !== undefined && durationSeconds !== null) {
    payload.duration_seconds = durationSeconds;
  }
  if (promptInfluence !== undefined && promptInfluence !== null) {
    payload.prompt_influence = promptInfluence;
  }

  const url = `${ELEVENLABS_API_BASE}/sound-generation?output_format=${encodeURIComponent(outputFormat)}`;
  return {
    url,
    init: {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify(payload),
    },
  };
}

/**
 * Parse a `Retry-After` HTTP header (numeric seconds or HTTP-date) clamped to [500, 30000] ms.
 */
export function parseRetryAfterMs(headerValue, nowMs = Date.now()) {
  if (!headerValue || typeof headerValue !== 'string') return null;
  const trimmed = headerValue.trim();
  if (!trimmed) return null;

  const asNum = Number(trimmed);
  if (Number.isFinite(asNum) && asNum >= 0) {
    return Math.max(500, Math.min(30_000, Math.round(asNum * 1000)));
  }

  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate)) {
    const delta = parsedDate - nowMs;
    return Math.max(500, Math.min(30_000, Math.round(delta)));
  }

  return null;
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function extractErrorDetail(res) {
  try {
    const raw = (await res.text()).slice(0, 300).trim();
    if (!raw) return `HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(raw);
      const detail = parsed?.detail;
      if (typeof detail === 'string') return detail;
      if (detail && typeof detail === 'object') {
        return detail.message || detail.status || raw;
      }
      return parsed?.message || raw;
    } catch {
      return raw;
    }
  } catch {
    return `HTTP ${res.status}`;
  }
}

/**
 * Fetch an ElevenLabs audio asset with retry/backoff on HTTP 429, 5xx, and transient network errors.
 * Aborts immediately on HTTP 401/403 (sets `err.fatal = true`).
 */
export async function fetchWithRetry(
  request,
  {
    fetchImpl = globalThis.fetch,
    sleep = defaultSleep,
    maxAttempts = 4,
    timeoutMs = REQUEST_TIMEOUT_MS,
    onRetry = null,
  } = {}
) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('Global fetch API is unavailable in this Node runtime.');
  }

  let lastError = null;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const isLast = attempt === maxAttempts - 1;
    let res;
    try {
      const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(timeoutMs)
        : undefined;
      res = await fetchImpl(request.url, signal ? { ...request.init, signal } : request.init);
    } catch (err) {
      lastError = new Error(`Network error while contacting ElevenLabs: ${err?.message || String(err)}`);
      if (isLast) throw lastError;
      const delayMs = Math.min(1000 * 2 ** attempt, 16_000) + Math.floor(Math.random() * 400);
      if (onRetry) onRetry({ attempt: attempt + 1, delayMs, reason: lastError.message });
      await sleep(delayMs);
      continue;
    }

    if (res.ok) {
      const contentType = res.headers?.get?.('content-type') || '';
      if (contentType && (contentType.includes('application/json') || contentType.startsWith('text/'))) {
        const snippet = await extractErrorDetail(res);
        throw new Error(`Unexpected non-audio response (${contentType}): ${snippet}`);
      }
      const buffer = Buffer.from(await res.arrayBuffer());
      if (!isValidMp3Buffer(buffer)) {
        throw new Error(`Received invalid MP3 payload (${buffer.length} bytes).`);
      }
      return buffer;
    }

    const detail = await extractErrorDetail(res);
    if (res.status === 401 || res.status === 403) {
      const authErr = new Error(`Authentication/authorization failed (HTTP ${res.status}): ${detail}`);
      authErr.status = res.status;
      authErr.fatal = true;
      throw authErr;
    }

    const retryable = res.status === 429 || (res.status >= 500 && res.status <= 599);
    lastError = new Error(`ElevenLabs request failed (HTTP ${res.status}): ${detail}`);
    lastError.status = res.status;

    if (!retryable || isLast) {
      throw lastError;
    }

    const retryAfterHeader = res.headers?.get?.('retry-after');
    const delayMs =
      parseRetryAfterMs(retryAfterHeader) ??
      Math.min(1000 * 2 ** attempt, 16_000) + Math.floor(Math.random() * 400);
    if (onRetry) onRetry({ attempt: attempt + 1, delayMs, reason: `HTTP ${res.status}` });
    await sleep(delayMs);
  }

  throw lastError || new Error('Failed to generate audio.');
}

/**
 * Atomically write a buffer to `targetPath` using a sibling temporary file + rename.
 */
export async function atomicWriteFile(targetPath, buffer, { trackTempPath } = {}) {
  await fsp.mkdir(path.dirname(targetPath), { recursive: true });
  const suffix = crypto.randomBytes(4).toString('hex');
  const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}.${suffix}`;

  if (trackTempPath) trackTempPath(tmpPath);
  try {
    await fsp.writeFile(tmpPath, buffer);
    await fsp.rename(tmpPath, targetPath);
  } catch (err) {
    await fsp.unlink(tmpPath).catch(() => {});
    throw err;
  } finally {
    if (trackTempPath) trackTempPath(null);
  }
}

function buildPlanEntries({ voiceClips, sfxClips, includeSfx, onlyKeys }) {
  const catalog = [];
  for (const [key, entry] of Object.entries(voiceClips)) {
    catalog.push({ kind: 'voice', key, entry });
  }
  if (includeSfx) {
    for (const [key, entry] of Object.entries(sfxClips)) {
      catalog.push({ kind: 'sfx', key, entry });
    }
  }

  if (!onlyKeys) {
    return { ok: true, items: catalog };
  }

  const byKey = new Map(catalog.map((item) => [item.key, item]));
  const selected = [];
  const seen = new Set();
  for (const key of onlyKeys) {
    if (seen.has(key)) continue;
    seen.add(key);
    const match = byKey.get(key);
    if (!match) {
      const isHiddenSfx = !includeSfx && Object.prototype.hasOwnProperty.call(sfxClips, key);
      const hint = isHiddenSfx ? ` Hint: "${key}" is an SFX clip — pass --sfx.` : '';
      return { ok: false, exitCode: 2, error: `Unknown clip key "${key}" in --only.${hint}` };
    }
    selected.push(match);
  }

  return { ok: true, items: selected };
}

/**
 * Main runnable entry point (injectable for deterministic unit testing).
 */
export async function runGenerator(
  argv = [],
  {
    env = process.env,
    stdout = process.stdout,
    stderr = process.stderr,
    repoRoot = REPO_ROOT,
    voiceClips = VOICE_CLIPS,
    sfxClips = SFX_CLIPS,
    config = ELEVENLABS_CONFIG,
    fetchImpl = globalThis.fetch,
    sleep = defaultSleep,
    pacingMs = 250,
  } = {}
) {
  const parsed = parseCliArgs(argv);
  if (!parsed.ok) {
    stderr.write(`Error: ${parsed.error}\nRun with --help for usage.\n`);
    return { exitCode: parsed.exitCode, generated: 0, skipped: 0, failed: 0 };
  }

  const { options } = parsed;
  if (options.help) {
    stdout.write(USAGE_TEXT);
    return { exitCode: 0, generated: 0, skipped: 0, failed: 0 };
  }

  const planRes = buildPlanEntries({
    voiceClips,
    sfxClips,
    includeSfx: options.sfx,
    onlyKeys: options.only,
  });
  if (!planRes.ok) {
    stderr.write(`Error: ${planRes.error}\n`);
    return { exitCode: planRes.exitCode, generated: 0, skipped: 0, failed: 0 };
  }

  const items = planRes.items;
  const validationErrors = [];
  const seenPaths = new Set();
  const resolvedItems = [];

  for (const item of items) {
    const errs = validateManifestEntry(item.kind, item.key, item.entry, repoRoot);
    if (errs.length > 0) {
      validationErrors.push(...errs);
      continue;
    }
    const absPath = resolveOutputPath(item.entry.file, repoRoot);
    if (seenPaths.has(absPath)) {
      validationErrors.push(`Duplicate output path "${item.entry.file}" for ${item.kind} "${item.key}".`);
      continue;
    }
    seenPaths.add(absPath);
    resolvedItems.push({ ...item, absPath });
  }

  if (validationErrors.length > 0) {
    stderr.write('Manifest validation failed:\n');
    for (const msg of validationErrors) {
      stderr.write(`  - ${msg}\n`);
    }
    return { exitCode: 1, generated: 0, skipped: 0, failed: validationErrors.length };
  }

  const effectiveVoiceId = options.voiceId || config.defaultVoiceId || DEFAULT_VOICE_ID;
  const effectiveModelId = config.modelId || DEFAULT_MODEL_ID;
  const effectiveFormat = config.outputFormat || DEFAULT_OUTPUT_FORMAT;
  const voiceCount = resolvedItems.filter((item) => item.kind === 'voice').length;
  const sfxCount = resolvedItems.filter((item) => item.kind === 'sfx').length;

  // Dry run: zero network calls, zero file writes, no API key required.
  if (options.dryRun) {
    stdout.write('Little Steps Maze — ElevenLabs Audio Generator [DRY RUN]\n');
    stdout.write(`Voice ID : ${effectiveVoiceId}\n`);
    stdout.write(`Model ID : ${effectiveModelId}\n`);
    stdout.write(`Format   : ${effectiveFormat}\n`);
    stdout.write(`Clips    : ${voiceCount} voice, ${sfxCount} sfx (${resolvedItems.length} total)\n\n`);

    let wouldGenerate = 0;
    let wouldSkip = 0;
    let wouldOverwrite = 0;

    for (const item of resolvedItems) {
      const validExisting = await isValidMp3File(item.absPath);
      let action = 'GENERATE';
      let note = '';
      if (validExisting && !options.force) {
        action = 'SKIP';
        note = ' (valid MP3)';
        wouldSkip += 1;
      } else if (validExisting && options.force) {
        action = 'OVERWRITE';
        note = ' (--force)';
        wouldOverwrite += 1;
      } else {
        wouldGenerate += 1;
      }
      const paddedAction = `[${action}]`.padEnd(11, ' ');
      const paddedKind = item.kind.padEnd(5, ' ');
      const paddedKey = item.key.padEnd(20, ' ');
      stdout.write(`  ${paddedAction} ${paddedKind} ${paddedKey} -> ${item.entry.file}${note}\n`);
    }

    stdout.write(
      `\nDry-run summary: ${resolvedItems.length} valid | ${wouldGenerate} would generate | ${wouldSkip} would skip | ${wouldOverwrite} would overwrite\n`
    );
    stdout.write('No network requests were made and no files were written.\n');
    return {
      exitCode: 0,
      generated: 0,
      skipped: wouldSkip,
      failed: 0,
      dryRun: true,
      planned: resolvedItems.length,
    };
  }

  // Live mode requires ELEVENLABS_API_KEY in environment (never echoed or logged).
  const apiKey = typeof env.ELEVENLABS_API_KEY === 'string' ? env.ELEVENLABS_API_KEY.trim() : '';
  if (!apiKey) {
    stderr.write(
      'Error: Missing required environment variable ELEVENLABS_API_KEY.\n' +
        'Export ELEVENLABS_API_KEY in your shell to generate audio, or pass --dry-run to validate offline.\n'
    );
    return { exitCode: 1, generated: 0, skipped: 0, failed: 0 };
  }

  stdout.write('Little Steps Maze — ElevenLabs Audio Generator\n');
  stdout.write(`Voice ID : ${effectiveVoiceId}\n`);
  stdout.write(`Model ID : ${effectiveModelId}\n`);
  stdout.write(`Format   : ${effectiveFormat}\n`);
  stdout.write(`Clips    : ${voiceCount} voice, ${sfxCount} sfx (${resolvedItems.length} total)\n\n`);

  let activeTempPath = null;
  const cleanupTempSync = () => {
    if (activeTempPath) {
      try {
        fs.unlinkSync(activeTempPath);
      } catch {
        // Ignore cleanup errors on exit
      }
      activeTempPath = null;
    }
  };
  const onSignal = (sig) => {
    cleanupTempSync();
    process.exit(sig === 'SIGINT' ? 130 : 143);
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);

  const startedAt = Date.now();
  let generated = 0;
  let skipped = 0;
  let failed = 0;
  let totalBytes = 0;
  const failures = [];

  try {
    for (let i = 0; i < resolvedItems.length; i += 1) {
      const item = resolvedItems[i];
      const validExisting = await isValidMp3File(item.absPath);
      if (validExisting && !options.force) {
        const stat = await fsp.stat(item.absPath);
        skipped += 1;
        stdout.write(`  [SKIP]     ${item.kind.padEnd(5, ' ')} ${item.key.padEnd(20, ' ')} -> ${item.entry.file} (${stat.size} bytes)\n`);
        continue;
      }

      const request =
        item.kind === 'sfx'
          ? buildSfxRequest(item.entry, { apiKey, config })
          : buildTtsRequest(item.entry, {
              apiKey,
              voiceIdOverride: options.voiceId,
              config,
            });

      try {
        const mp3Buffer = await fetchWithRetry(request, {
          fetchImpl,
          sleep,
          onRetry: ({ attempt, delayMs, reason }) => {
            stderr.write(`  [RETRY ${attempt}]  ${item.key}: ${reason}; waiting ${delayMs}ms...\n`);
          },
        });
        await atomicWriteFile(item.absPath, mp3Buffer, {
          trackTempPath: (p) => {
            activeTempPath = p;
          },
        });
        generated += 1;
        totalBytes += mp3Buffer.length;
        stdout.write(
          `  [OK]       ${item.kind.padEnd(5, ' ')} ${item.key.padEnd(20, ' ')} -> ${item.entry.file} (${mp3Buffer.length} bytes)\n`
        );
      } catch (err) {
        failed += 1;
        failures.push({ key: item.key, kind: item.kind, message: err.message });
        stderr.write(`  [FAIL]     ${item.kind.padEnd(5, ' ')} ${item.key.padEnd(20, ' ')} : ${err.message}\n`);
        if (err.fatal) {
          stderr.write('Aborting remaining clips due to authentication/authorization error.\n');
          break;
        }
      }

      if (pacingMs > 0 && i < resolvedItems.length - 1) {
        await sleep(pacingMs);
      }
    }
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    cleanupTempSync();
  }

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  const totalKb = (totalBytes / 1024).toFixed(1);
  stdout.write(
    `\nSummary: ${generated} generated | ${skipped} skipped | ${failed} failed | ${totalKb} KB written | ${elapsedSec}s\n`
  );

  return {
    exitCode: failed > 0 ? 1 : 0,
    generated,
    skipped,
    failed,
    totalBytes,
    failures,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  runGenerator(process.argv.slice(2))
    .then((result) => {
      process.exit(result.exitCode);
    })
    .catch((err) => {
      process.stderr.write(`Error: ${err?.message || String(err)}\n`);
      process.exit(1);
    });
}
