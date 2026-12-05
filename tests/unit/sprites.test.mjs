import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  CHARACTER_ORDER,
  CHARACTERS,
  getSpriteMarkup,
  getGoalMarkup,
  getTrailMarkup,
  getArrowIconSvg,
} from '../../src/sprites.js';

const EXPECTED_CHARS = ['bunny', 'dino', 'astronaut', 'numberblock'];
const EXPECTED_DIRS = ['up', 'right', 'down', 'left'];
const EXPECTED_DIR_ANGLES = { up: 0, right: 90, down: 180, left: 270 };

const EXPECTED_METADATA = {
  bunny: {
    id: 'bunny',
    name: 'Bunny',
    shortName: 'Bunny',
    goalName: 'carrot',
    voiceIntroKey: 'char_bunny',
    voiceWinKey: 'win_bunny',
  },
  dino: {
    id: 'dino',
    name: 'Dino',
    shortName: 'Dino',
    goalName: 'dino egg',
    voiceIntroKey: 'char_dino',
    voiceWinKey: 'win_dino',
  },
  astronaut: {
    id: 'astronaut',
    name: 'Astronaut',
    shortName: 'Astro',
    goalName: 'star',
    voiceIntroKey: 'char_astronaut',
    voiceWinKey: 'win_astronaut',
  },
  numberblock: {
    id: 'numberblock',
    name: 'Numberblock',
    shortName: 'Blocks',
    goalName: 'crown',
    voiceIntroKey: 'char_numberblock',
    voiceWinKey: 'win_numberblock',
  },
};

function extractIds(markup) {
  const ids = [];
  const regex = /\bid="([^"]+)"/g;
  let match;
  while ((match = regex.exec(markup)) !== null) {
    ids.push(match[1]);
  }
  return ids;
}

function extractSvgBlock(markup, label) {
  const start = markup.indexOf('<svg');
  const end = markup.lastIndexOf('</svg>');
  assert.ok(start !== -1 && end !== -1 && end > start, `${label}: missing <svg>...</svg> block`);
  return markup.slice(start, end + '</svg>'.length);
}

function assertWellFormedSvg(markup, label) {
  assert.equal(typeof markup, 'string', `${label}: markup must be a string`);
  const svg = extractSvgBlock(markup, label);

  assert.match(svg, /\bviewBox="[^"]+"/, `${label}: missing viewBox attribute`);
  assert.doesNotMatch(
    svg,
    /\b(?:undefined|NaN|null)\b/,
    `${label}: contains literal undefined/NaN/null artifact`
  );

  // Lightweight LIFO XML tag-balance check (strips comments & self-closing tags)
  const stripped = svg.replace(/<!--[\s\S]*?-->/g, '');
  const tagRegex = /<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g;
  const stack = [];
  let match;
  while ((match = tagRegex.exec(stripped)) !== null) {
    const [, isClosing, tagName, , selfClosing] = match;
    if (selfClosing === '/') {
      continue;
    }
    if (isClosing === '/') {
      assert.ok(stack.length > 0, `${label}: unexpected closing tag </${tagName}>`);
      const opened = stack.pop();
      assert.equal(
        opened,
        tagName,
        `${label}: mismatched closing tag </${tagName}> for <${opened}>`
      );
    } else {
      stack.push(tagName);
    }
  }
  assert.deepEqual(stack, [], `${label}: unclosed XML tags remain: ${stack.join(', ')}`);

  // Verify every url(#...) and href="#..." resolves to an ID declared inside this SVG
  const declaredIds = new Set(extractIds(svg));
  const refRegex = /(?:url\(#([^)]+)\)|(?:xlink:)?href="#([^"]+)")/g;
  let refMatch;
  while ((refMatch = refRegex.exec(svg)) !== null) {
    const targetId = refMatch[1] || refMatch[2];
    assert.ok(
      declaredIds.has(targetId),
      `${label}: reference "#${targetId}" does not match any declared id in SVG`
    );
  }
}

function assertNoDuplicateIds(ids, label) {
  const seen = new Set();
  const duplicates = [];
  for (const id of ids) {
    if (seen.has(id)) {
      duplicates.push(id);
    }
    seen.add(id);
  }
  assert.deepEqual(duplicates, [], `${label}: duplicate SVG IDs found: ${duplicates.join(', ')}`);
}

/* ==========================================================================
   Suite 1: Exports & Character Metadata Contract
   ========================================================================== */

test('1. Exports & character metadata match Interface Contract #1', () => {
  assert.deepEqual([...CHARACTER_ORDER], EXPECTED_CHARS);
  assert.deepEqual(Object.keys(CHARACTERS), EXPECTED_CHARS);

  assert.equal(typeof getSpriteMarkup, 'function');
  assert.equal(typeof getGoalMarkup, 'function');
  assert.equal(typeof getTrailMarkup, 'function');
  assert.equal(typeof getArrowIconSvg, 'function');

  for (const id of EXPECTED_CHARS) {
    const entry = CHARACTERS[id];
    const expected = EXPECTED_METADATA[id];
    assert.ok(entry && typeof entry === 'object', `CHARACTERS.${id} must be an object`);

    assert.equal(entry.id, expected.id);
    assert.equal(entry.name, expected.name);
    assert.equal(entry.shortName, expected.shortName);
    assert.equal(entry.goalName, expected.goalName);
    assert.equal(entry.voiceIntroKey, expected.voiceIntroKey);
    assert.equal(entry.voiceWinKey, expected.voiceWinKey);
    assert.equal(typeof entry.winText, 'string');
    assert.ok(entry.winText.trim().length > 0, `CHARACTERS.${id}.winText must be non-empty`);
    assert.match(entry.sprite, /<svg\b/);
    assert.match(entry.goal, /<svg\b/);
    assert.match(entry.trailSvg, /<svg\b/);
  }
});

/* ==========================================================================
   Suite 2: SVG Well-Formedness & Internal url(#...) Integrity
   ========================================================================== */

test('2. All sprites, goals, trails, Numberblock 2-7, and arrows are well-formed SVGs with valid refs', () => {
  for (const id of EXPECTED_CHARS) {
    assertWellFormedSvg(CHARACTERS[id].sprite, `CHARACTERS.${id}.sprite`);
    assertWellFormedSvg(CHARACTERS[id].goal, `CHARACTERS.${id}.goal`);
    assertWellFormedSvg(CHARACTERS[id].trailSvg, `CHARACTERS.${id}.trailSvg`);
    assertWellFormedSvg(getSpriteMarkup(id), `getSpriteMarkup(${id})`);
    assertWellFormedSvg(getGoalMarkup(id), `getGoalMarkup(${id})`);

    for (const dir of EXPECTED_DIRS) {
      assertWellFormedSvg(getTrailMarkup(id, dir), `getTrailMarkup(${id}, ${dir})`);
    }
  }

  for (let n = 2; n <= 7; n += 1) {
    assertWellFormedSvg(
      getSpriteMarkup('numberblock', { numberValue: n }),
      `getSpriteMarkup(numberblock, { numberValue: ${n} })`
    );
  }

  for (const dir of EXPECTED_DIRS) {
    assertWellFormedSvg(getArrowIconSvg(dir), `getArrowIconSvg(${dir})`);
  }
});

/* ==========================================================================
   Suite 3: Zero Global SVG ID Collisions & Live-DOM Scoping
   ========================================================================== */

test('3. Globally unique prefixed SVG IDs across sprites, goals, trails, live DOM & repeated calls', () => {
  const staticIds = [];

  for (const id of EXPECTED_CHARS) {
    const spriteIds = extractIds(CHARACTERS[id].sprite);
    assert.ok(spriteIds.length > 0, `CHARACTERS.${id}.sprite should have prefixed <defs> IDs`);
    for (const svgId of spriteIds) {
      assert.ok(
        svgId.startsWith(`sprite-${id}-`),
        `CHARACTERS.${id}.sprite ID "${svgId}" must start with "sprite-${id}-"`
      );
    }
    staticIds.push(...spriteIds);

    const goalIds = extractIds(CHARACTERS[id].goal);
    assert.ok(goalIds.length > 0, `CHARACTERS.${id}.goal should have prefixed <defs> IDs`);
    for (const svgId of goalIds) {
      assert.ok(
        svgId.startsWith(`goal-${id}-`),
        `CHARACTERS.${id}.goal ID "${svgId}" must start with "goal-${id}-"`
      );
    }
    staticIds.push(...goalIds);

    const trailIds = extractIds(CHARACTERS[id].trailSvg);
    assert.deepEqual(
      trailIds,
      [],
      `CHARACTERS.${id}.trailSvg must contain ZERO id attributes`
    );
  }

  assertNoDuplicateIds(staticIds, 'All static CHARACTERS sprites/goals/trails');

  // Canonical Astronaut goal ID check (PROJECT.md Contract #1)
  assert.match(CHARACTERS.astronaut.goal, /\bid="goal-astronaut-starGlow"/);
  assert.doesNotMatch(CHARACTERS.astronaut.goal, /\bid="starGlow"/);

  // Full live-DOM simulation per active character:
  // 4 .char-preview icons + 1 #player-sprite + 1 .goal-item + 7 #trail-layer footprints
  for (const activeId of EXPECTED_CHARS) {
    const liveDomIds = [];
    for (const previewId of EXPECTED_CHARS) {
      liveDomIds.push(...extractIds(CHARACTERS[previewId].sprite));
    }
    const stageMarkup = getSpriteMarkup(activeId, { numberValue: 5 });
    const stageIds = extractIds(stageMarkup);
    assert.ok(stageIds.length > 0, `getSpriteMarkup(${activeId}) should have scoped IDs`);
    for (const svgId of stageIds) {
      assert.ok(
        svgId.startsWith(`sprite-${activeId}-`),
        `Stage ID "${svgId}" must preserve "sprite-${activeId}-" prefix`
      );
    }
    liveDomIds.push(...stageIds);
    liveDomIds.push(...extractIds(getGoalMarkup(activeId)));
    for (let step = 0; step < 7; step += 1) {
      const dir = EXPECTED_DIRS[step % EXPECTED_DIRS.length];
      liveDomIds.push(...extractIds(getTrailMarkup(activeId, dir)));
    }
    assertNoDuplicateIds(liveDomIds, `Live DOM simulation for active character "${activeId}"`);
  }

  // Repeated getSpriteMarkup() calls never collide with each other
  const firstCall = getSpriteMarkup('bunny');
  const secondCall = getSpriteMarkup('bunny');
  assertWellFormedSvg(firstCall, 'first getSpriteMarkup(bunny)');
  assertWellFormedSvg(secondCall, 'second getSpriteMarkup(bunny)');
  assertNoDuplicateIds(
    [...extractIds(firstCall), ...extractIds(secondCall)],
    'Repeated getSpriteMarkup(bunny) calls'
  );

  // Custom options.idPrefix is supported cleanly
  const customPrefixMarkup = getSpriteMarkup('astronaut', { idPrefix: 'custom-stage' });
  assertWellFormedSvg(customPrefixMarkup, 'getSpriteMarkup with custom idPrefix');
  const customIds = extractIds(customPrefixMarkup);
  assert.ok(customIds.length > 0);
  for (const svgId of customIds) {
    assert.ok(svgId.startsWith('custom-stage-'), `Expected prefix "custom-stage-", got "${svgId}"`);
    assert.match(svgId, /^[a-zA-Z][a-zA-Z0-9_-]*$/, `ID "${svgId}" must be a valid XML NCName`);
  }

  // Strict XML 1.0 NCName / CSS #id safety for numeric, hyphenated, and punctuation-only idPrefix
  const digitPrefixMarkup = getSpriteMarkup('numberblock', { idPrefix: '123abc' });
  assertWellFormedSvg(digitPrefixMarkup, 'getSpriteMarkup with digit-leading idPrefix');
  const digitIds = extractIds(digitPrefixMarkup);
  assert.ok(digitIds.length > 0);
  for (const svgId of digitIds) {
    assert.ok(
      svgId.startsWith('s-123abc-'),
      `Digit-leading idPrefix must be prefixed with "s-", got "${svgId}"`
    );
    assert.match(svgId, /^[a-zA-Z][a-zA-Z0-9_-]*$/, `ID "${svgId}" must start with [a-zA-Z]`);
  }

  const hyphenOnlyMarkup = getSpriteMarkup('bunny', { idPrefix: '---' });
  assertWellFormedSvg(hyphenOnlyMarkup, 'getSpriteMarkup with hyphen-only idPrefix');
  const hyphenOnlyIds = extractIds(hyphenOnlyMarkup);
  assert.ok(hyphenOnlyIds.length > 0);
  for (const svgId of hyphenOnlyIds) {
    assert.match(
      svgId,
      /^sprite-bunny-i\d+-/,
      `Punctuation-only idPrefix "---" must fall back to default prefix, got "${svgId}"`
    );
    assert.match(svgId, /^[a-zA-Z][a-zA-Z0-9_-]*$/, `ID "${svgId}" must start with [a-zA-Z]`);
  }

  const leadingHyphenMarkup = getSpriteMarkup('dino', { idPrefix: '-dino7' });
  assertWellFormedSvg(leadingHyphenMarkup, 'getSpriteMarkup with leading-hyphen idPrefix');
  const leadingHyphenIds = extractIds(leadingHyphenMarkup);
  assert.ok(leadingHyphenIds.length > 0);
  for (const svgId of leadingHyphenIds) {
    assert.ok(svgId.startsWith('s--dino7-'), `Leading-hyphen idPrefix must get "s-", got "${svgId}"`);
    assert.match(svgId, /^[a-zA-Z][a-zA-Z0-9_-]*$/, `ID "${svgId}" must start with [a-zA-Z]`);
  }

  // getGoalMarkup(charId, { idPrefix }) generates distinct prefixed IDs for pictorial cues & win graphics
  for (const charId of EXPECTED_CHARS) {
    const defaultGoal = getGoalMarkup(charId);
    const cueGoal = getGoalMarkup(charId, { idPrefix: 'cue-goal' });
    const winGoal = getGoalMarkup(charId, { idPrefix: 'win-goal' });
    assertWellFormedSvg(cueGoal, `getGoalMarkup(${charId}, cue-goal)`);
    assertWellFormedSvg(winGoal, `getGoalMarkup(${charId}, win-goal)`);

    const cueIds = extractIds(cueGoal);
    const winIds = extractIds(winGoal);
    assert.ok(cueIds.length > 0, `getGoalMarkup(${charId}, cue-goal) must have defs IDs`);
    assert.ok(winIds.length > 0, `getGoalMarkup(${charId}, win-goal) must have defs IDs`);
    for (const svgId of cueIds) {
      assert.ok(svgId.startsWith('cue-goal-'), `Expected prefix "cue-goal-", got "${svgId}"`);
    }
    for (const svgId of winIds) {
      assert.ok(svgId.startsWith('win-goal-'), `Expected prefix "win-goal-", got "${svgId}"`);
    }
    assertNoDuplicateIds(
      [...extractIds(defaultGoal), ...cueIds, ...winIds],
      `Combined default + cue + win goal SVGs for "${charId}"`
    );
  }
});

/* ==========================================================================
   Suite 4: Articulated Limb Classes, Wrapper & 4 State-Reactive Faces
   ========================================================================== */

test('4. Articulated classes, .sprite-inner/.bonk-stars wrapper, and 4 facial state groups exist', () => {
  const sharedClasses = [
    'sprite-svg',
    'ground-shadow',
    'body-group',
    'leg-left',
    'leg-right',
    'arm-left',
    'arm-right',
    'face-idle',
    'eye-blink',
    'face-walking',
    'face-bonk',
    'face-celebrate',
  ];

  const charSpecificClasses = {
    bunny: ['head-group', 'ears-group', 'ear-left', 'ear-right', 'tail-group'],
    dino: ['head-group', 'tail-group'],
    astronaut: ['head-group', 'ears-group', 'antenna-group', 'jetpack-group', 'jetpack-flame', 'visor-glint'],
    numberblock: ['blocks-group', 'nb-block', 'ears-group', 'numberling', 'numberling-flip', 'numberling-text'],
  };

  for (const id of EXPECTED_CHARS) {
    const sprite = CHARACTERS[id].sprite;
    assert.match(sprite, new RegExp(`class="sprite-svg sprite-${id}"`));

    for (const cls of [...sharedClasses, ...charSpecificClasses[id]]) {
      assert.match(
        sprite,
        new RegExp(`class="[^"]*\\b${cls}\\b[^"]*"`),
        `CHARACTERS.${id}.sprite missing class ".${cls}"`
      );
    }

    // Non-idle faces use SVG presentation attribute display="none" (never inline style="display:none")
    for (const hiddenFace of ['face-walking', 'face-bonk', 'face-celebrate']) {
      assert.match(
        sprite,
        new RegExp(`<g\\s+class="${hiddenFace}"\\s+display="none"`),
        `CHARACTERS.${id}.sprite .${hiddenFace} must use presentation attribute display="none"`
      );
    }
    assert.doesNotMatch(
      sprite,
      /style="[^"]*display\s*:\s*none/i,
      `CHARACTERS.${id}.sprite must not use inline style="display:none"`
    );

    // Wrapper structure from getSpriteMarkup
    const wrapped = getSpriteMarkup(id);
    assert.match(wrapped, new RegExp(`^<div class="sprite-inner" data-char="${id}">`));
    assert.match(wrapped, /<div class="bonk-stars" aria-hidden="true">/);
    assert.match(wrapped, /class="bonk-star bonk-star-1"/);
    assert.match(wrapped, /class="bonk-star bonk-star-2"/);
    assert.match(wrapped, /class="bonk-star bonk-star-3"/);
    assert.match(wrapped, new RegExp(`<svg class="sprite-svg sprite-${id}"`));
  }

  // Astronaut jetpack-flame hidden by presentation attribute opacity="0" by default
  assert.match(
    CHARACTERS.astronaut.sprite,
    /<g\s+class="jetpack-flame"\s+opacity="0"/
  );
});

/* ==========================================================================
   Suite 5: Dynamic Numberblock Rendering (2-7 + Edge Cases)
   ========================================================================== */

test('5. Numberblock renders exact N blocks and numeral for 2..7 plus safe defaults & clamping', () => {
  const seenBlocksSvg = new Set();

  for (let n = 2; n <= 7; n += 1) {
    const markup = getSpriteMarkup('numberblock', { numberValue: n });
    assert.match(markup, new RegExp(`data-number-value="${n}"`));
    assert.match(markup, new RegExp(`data-number="${n}"`));
    assert.match(markup, new RegExp(`<text[^>]*class="numberling-text"[^>]*>${n}</text>`));

    const blockMatches = markup.match(/class="nb-block"/g) || [];
    assert.equal(
      blockMatches.length,
      n,
      `Numberblock ${n} must render exact ${n} .nb-block cubes (got ${blockMatches.length})`
    );

    const blocksSection = markup.match(/<g class="blocks-group"[\s\S]*?<\/g>\s*<!-- Face: Idle -->/);
    assert.ok(blocksSection, `Numberblock ${n} missing blocks-group section`);
    seenBlocksSvg.add(blocksSection[0].replace(/sprite-numberblock-i\d+/g, 'PREFIX'));
  }

  assert.equal(seenBlocksSvg.size, 6, 'Numberblock 2..7 must have 6 distinct block layouts');

  // Defaults -> 3
  const defaultCases = [
    undefined,
    null,
    {},
    { numberValue: undefined },
    { numberValue: null },
    { numberValue: '' },
    { numberValue: '   ' },
    { numberValue: NaN },
    { numberValue: Infinity },
    { numberValue: 'abc' },
    { numberValue: true },
    { numberValue: false },
  ];
  for (const opts of defaultCases) {
    const markup = getSpriteMarkup('numberblock', opts);
    assertWellFormedSvg(markup, `numberblock default ${JSON.stringify(opts)}`);
    assert.match(markup, /data-number-value="3"/);
    assert.equal((markup.match(/class="nb-block"/g) || []).length, 3);
  }

  // Numeric string & rounding
  const strFive = getSpriteMarkup('numberblock', { numberValue: '5' });
  assert.match(strFive, /data-number-value="5"/);
  assert.equal((strFive.match(/class="nb-block"/g) || []).length, 5);

  const roundedFive = getSpriteMarkup('numberblock', { numberValue: 4.6 });
  assert.match(roundedFive, /data-number-value="5"/);

  // Clamping below 2 -> 2, above 7 -> 7
  for (const low of [-3, 0, 1, '1']) {
    const markup = getSpriteMarkup('numberblock', { numberValue: low });
    assertWellFormedSvg(markup, `numberblock clamp low ${low}`);
    assert.match(markup, /data-number-value="2"/);
    assert.equal((markup.match(/class="nb-block"/g) || []).length, 2);
  }
  for (const high of [8, 10, 99, '12']) {
    const markup = getSpriteMarkup('numberblock', { numberValue: high });
    assertWellFormedSvg(markup, `numberblock clamp high ${high}`);
    assert.match(markup, /data-number-value="7"/);
    assert.equal((markup.match(/class="nb-block"/g) || []).length, 7);
  }
});

/* ==========================================================================
   Suite 6: getTrailMarkup (4 Chars x 4 Dirs), getGoalMarkup & Fallbacks
   ========================================================================== */

test('6. getTrailMarkup (4x4), getGoalMarkup, and defensive charId/dir fallbacks', () => {
  const sameDirArt = new Set();

  for (const id of EXPECTED_CHARS) {
    assert.equal(getGoalMarkup(id), CHARACTERS[id].goal);

    const dirTransforms = new Set();
    for (const dir of EXPECTED_DIRS) {
      const trail = getTrailMarkup(id, dir);
      assert.match(trail, new RegExp(`class="trail-svg trail-${id}"`));
      assert.match(trail, new RegExp(`data-char="${id}"`));
      assert.match(trail, new RegExp(`data-dir="${dir}"`));
      assert.match(trail, /viewBox="0 0 40 40"/);
      assert.deepEqual(extractIds(trail), [], `Trail (${id}, ${dir}) must have zero IDs`);

      const expectedAngle = EXPECTED_DIR_ANGLES[dir];
      const expectedTransform = `transform="rotate(${expectedAngle} 20 20)"`;
      assert.ok(
        trail.includes(expectedTransform),
        `Trail (${id}, ${dir}) must include ${expectedTransform}`
      );
      dirTransforms.add(expectedTransform);
    }
    assert.equal(dirTransforms.size, 4, `Trail for ${id} must produce 4 distinct rotations`);

    sameDirArt.add(getTrailMarkup(id, 'up'));
  }

  assert.equal(sameDirArt.size, 4, 'All 4 characters must have distinct trail artwork');

  // Case/whitespace normalization for dir
  assert.match(getTrailMarkup('dino', '  LEFT  '), /data-dir="left"/);
  assert.match(getTrailMarkup('dino', 'Down'), /data-dir="down"/);

  // Invalid/missing dir -> safely defaults to 'up'
  for (const badDir of [undefined, null, '', '   ', 'diagonal', 42, {}]) {
    const trail = getTrailMarkup('bunny', badDir);
    assertWellFormedSvg(trail, `getTrailMarkup fallback dir=${String(badDir)}`);
    assert.match(trail, /data-dir="up"/);
    assert.match(trail, /transform="rotate\(0 20 20\)"/);
  }

  // Unknown/prototype/non-string charId -> safely defaults to 'bunny'
  const badCharIds = ['unknown', 'cat', '', null, undefined, 123, {}, 'toString', '__proto__', 'constructor'];
  for (const badId of badCharIds) {
    const sprite = getSpriteMarkup(badId);
    assertWellFormedSvg(sprite, `getSpriteMarkup fallback charId=${String(badId)}`);
    assert.match(sprite, /data-char="bunny"/);
    assert.match(sprite, /class="sprite-svg sprite-bunny"/);

    assert.equal(getGoalMarkup(badId), CHARACTERS.bunny.goal);

    const trail = getTrailMarkup(badId, 'right');
    assertWellFormedSvg(trail, `getTrailMarkup fallback charId=${String(badId)}`);
    assert.match(trail, /data-char="bunny"/);
    assert.match(trail, /data-dir="right"/);
  }
});

/* ==========================================================================
   Suite 7: getArrowIconSvg Backward Compatibility & Edge Cases
   ========================================================================== */

test('7. getArrowIconSvg preserves backward compatibility and guards invalid inputs', () => {
  const arrowSet = new Set();
  for (const dir of EXPECTED_DIRS) {
    const defaultSvg = getArrowIconSvg(dir);
    assertWellFormedSvg(defaultSvg, `getArrowIconSvg(${dir})`);
    assert.match(defaultSvg, /viewBox="0 0 24 24"/);
    assert.match(defaultSvg, /width="28" height="28"/);
    arrowSet.add(defaultSvg);

    const customSvg = getArrowIconSvg(dir, 36);
    assertWellFormedSvg(customSvg, `getArrowIconSvg(${dir}, 36)`);
    assert.match(customSvg, /width="36" height="36"/);
  }
  assert.equal(arrowSet.size, 4, 'All 4 arrow directions must be distinct');

  // Case/whitespace dir + invalid dir fallback -> 'up'
  assert.equal(getArrowIconSvg('  Right '), getArrowIconSvg('right'));
  for (const badDir of [undefined, null, '', 'diagonal', 99]) {
    const fallback = getArrowIconSvg(badDir);
    assertWellFormedSvg(fallback, `getArrowIconSvg bad dir=${String(badDir)}`);
    assert.equal(fallback, getArrowIconSvg('up'));
  }

  // Invalid size fallback -> 28
  for (const badSize of [0, -5, NaN, Infinity, 'abc', '', null, true, false]) {
    const fallback = getArrowIconSvg('left', badSize);
    assertWellFormedSvg(fallback, `getArrowIconSvg bad size=${String(badSize)}`);
    assert.match(fallback, /width="28" height="28"/);
  }
});

/* ==========================================================================
   Suite 8: styles/sprites.css Selector, 5-Layer Stack, State & Keyframe Coverage
   ========================================================================== */

test('8. styles/sprites.css has balanced braces, 5-layer isolation, all states/chars & keyframes', async () => {
  const cssUrl = new URL('../../styles/sprites.css', import.meta.url);
  const css = await readFile(cssUrl, 'utf8');
  assert.ok(css.length > 1000, 'styles/sprites.css should contain comprehensive rules');

  // Strip comments and verify balanced curly braces
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  for (const ch of noComments) {
    if (ch === '{') depth += 1;
    if (ch === '}') depth -= 1;
    assert.ok(depth >= 0, 'styles/sprites.css has an unmatched closing brace "}"');
  }
  assert.equal(depth, 0, 'styles/sprites.css has unclosed opening brace "{"');

  // Layer 0 isolation: NEVER set transform directly on #player-sprite
  assert.doesNotMatch(
    noComments,
    /#player-sprite(?:\[[^\]]+\])*\s*\{[^}]*\btransform\s*:/,
    'styles/sprites.css must NEVER set transform directly on #player-sprite (reserved for JS)'
  );

  // Neutralize legacy styles.css facing flip on .sprite-inner & apply flip on .sprite-svg
  assert.match(noComments, /#player-sprite\[data-facing="left"\]\s+\.sprite-inner[\s\S]*?transform\s*:\s*none/);
  assert.match(noComments, /#player-sprite\[data-facing="left"\]\s+\.sprite-svg[\s\S]*?transform\s*:\s*scaleX\(-1\)/);

  // Numberblock left-facing digit counter-flip
  assert.match(
    noComments,
    /#player-sprite\[data-char="numberblock"\]\[data-facing="left"\]\s+\.numberling-flip[\s\S]*?scaleX\(-1\)/
  );

  // All 4 data-char values
  for (const charId of EXPECTED_CHARS) {
    assert.match(noComments, new RegExp(`\\[data-char="${charId}"\\]`));
  }

  // All 5 data-state values
  for (const state of ['idle', 'walking', 'bonk', 'celebrate', 'resetting']) {
    assert.match(noComments, new RegExp(`\\[data-state="${state}"\\]`));
  }

  // Both data-facing values & all 4 data-dir values
  for (const facing of ['left', 'right']) {
    assert.match(noComments, new RegExp(`\\[data-facing="${facing}"\\]`));
  }
  for (const dir of EXPECTED_DIRS) {
    assert.match(noComments, new RegExp(`\\[data-dir="${dir}"\\]`));
  }

  // Required class selectors
  for (const cls of [
    '.face-idle',
    '.face-walking',
    '.face-bonk',
    '.face-celebrate',
    '.eye-blink',
    '.ground-shadow',
    '.bonk-stars',
    '.jetpack-flame',
    '.numberling',
    '.numberling-flip',
    '.trail-mark:not(:empty)',
    '.trail-svg',
    '.goal-item',
  ]) {
    assert.ok(noComments.includes(cls), `styles/sprites.css missing selector "${cls}"`);
  }

  // Character-distinct walking & state keyframes
  const requiredKeyframes = [
    'spriteIdleBreath',
    'idleEyeBlink',
    'bunnyHop',
    'bunnyEarsFlop',
    'bunnyTailWiggle',
    'dinoStomp',
    'dinoTailSway',
    'dinoHeadChomp',
    'astroMoonFloat',
    'astroJetpackPuff',
    'astroAntennaBob',
    'blockMarch',
    'numberlingBounce',
    'spriteBoingWobble',
    'bonkStarsOrbit',
    'spriteResetPoofHop',
    'resetPoofRing',
    'spriteCelebrateJump',
    'celebrateArmLeft',
    'celebrateArmRight',
    'celebrateBlockArmLeft',
    'celebrateBlockArmRight',
  ];
  for (const kf of requiredKeyframes) {
    assert.match(
      noComments,
      new RegExp(`@keyframes\\s+${kf}\\b`),
      `styles/sprites.css missing @keyframes ${kf}`
    );
  }

  // Exact keyframe parity: every referenced animation exists and every @keyframes is used (0 missing, 0 unused)
  const definedKeyframes = new Set();
  for (const match of noComments.matchAll(/@keyframes\s+([a-zA-Z0-9_-]+)\s*\{/g)) {
    definedKeyframes.add(match[1]);
  }
  const usedKeyframes = new Set();
  for (const match of noComments.matchAll(/\banimation\s*:\s*([^;]+);/g)) {
    const val = match[1].trim();
    if (val === 'none') continue;
    const name = val.split(/\s+/)[0];
    usedKeyframes.add(name);
  }
  const missingKeyframes = [...usedKeyframes].filter((k) => !definedKeyframes.has(k));
  const unusedKeyframes = [...definedKeyframes].filter((k) => !usedKeyframes.has(k));
  assert.deepEqual(missingKeyframes, [], `Missing @keyframes definitions: ${missingKeyframes.join(', ')}`);
  assert.deepEqual(unusedKeyframes, [], `Unused @keyframes definitions: ${unusedKeyframes.join(', ')}`);

  // Celebrate arm rotation signs (SVG y-down: .arm-left positive -> outward/up; .arm-right negative -> outward/up)
  function extractKeyframeBody(name) {
    const re = new RegExp(`@keyframes\\s+${name}\\s*\\{([\\s\\S]*?\\}\\s*)\\}`);
    const m = noComments.match(re);
    assert.ok(m, `Could not extract body for @keyframes ${name}`);
    return m[1];
  }

  function extractRotateAngles(kfName) {
    const body = extractKeyframeBody(kfName);
    const angles = [...body.matchAll(/rotate\(\s*(-?\d+(?:\.\d+)?)deg\s*\)/g)].map((m) => Number(m[1]));
    assert.ok(angles.length >= 2, `@keyframes ${kfName} must declare at least 2 rotate() angles`);
    return angles;
  }

  for (const leftKf of ['celebrateArmLeft', 'celebrateBlockArmLeft']) {
    const angles = extractRotateAngles(leftKf);
    for (const deg of angles) {
      assert.ok(
        deg > 0,
        `${leftKf} must rotate positively (outward & upward in SVG y-down), got ${deg}deg`
      );
    }
  }
  for (const rightKf of ['celebrateArmRight', 'celebrateBlockArmRight']) {
    const angles = extractRotateAngles(rightKf);
    for (const deg of angles) {
      assert.ok(
        deg < 0,
        `${rightKf} must rotate negatively (outward & upward in SVG y-down), got ${deg}deg`
      );
    }
  }

  // Accessibility: prefers-reduced-motion media query with matching specificity & full sync coverage
  const reducedMotionMatch = noComments.match(
    /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{([\s\S]*)\}\s*$/
  );
  assert.ok(reducedMotionMatch, 'styles/sprites.css missing @media (prefers-reduced-motion: reduce) block');
  const rmBlock = reducedMotionMatch[1];

  const requiredReducedMotionSelectors = [
    '#player-sprite[data-char][data-state="walking"] .body-group',
    '#player-sprite[data-char][data-state="walking"] .ground-shadow',
    '#player-sprite[data-char][data-state="walking"] .leg-left',
    '#player-sprite[data-char][data-state="walking"] .leg-right',
    '#player-sprite[data-char][data-state="walking"] .arm-left',
    '#player-sprite[data-char][data-state="walking"] .arm-right',
    '#player-sprite[data-char][data-state="walking"] .ears-group',
    '#player-sprite[data-char][data-state="walking"] .ear-left',
    '#player-sprite[data-char][data-state="walking"] .ear-right',
    '#player-sprite[data-char][data-state="walking"] .tail-group',
    '#player-sprite[data-char][data-state="walking"] .head-group',
    '#player-sprite[data-char][data-state="walking"] .numberling',
    '#player-sprite[data-char][data-state="walking"] .jetpack-flame',
    '#player-sprite[data-char="astronaut"][data-state="walking"][data-dir="up"] .jetpack-flame',
    '#player-sprite[data-state="bonk"] .ground-shadow',
    '#player-sprite[data-state="bonk"] .ears-group',
    '#player-sprite[data-state="bonk"] .tail-group',
    '#player-sprite[data-state="bonk"] .arm-left',
    '#player-sprite[data-state="bonk"] .arm-right',
    '#player-sprite[data-state="bonk"] .bonk-star-1',
    '#player-sprite[data-state="bonk"] .bonk-star-2',
    '#player-sprite[data-state="bonk"] .bonk-star-3',
    '#player-sprite[data-state="celebrate"] .ground-shadow',
    '#player-sprite[data-state="celebrate"] .ears-group',
    '#player-sprite[data-state="celebrate"] .tail-group',
    '#player-sprite[data-state="celebrate"] .numberling',
    '#player-sprite[data-char="numberblock"][data-state="celebrate"] .arm-left',
    '#player-sprite[data-char="numberblock"][data-state="celebrate"] .arm-right',
    '#player-sprite[data-char="astronaut"][data-state="celebrate"] .jetpack-flame',
    '#player-sprite[data-state="resetting"] .body-group',
    '#player-sprite[data-state="resetting"] .ground-shadow',
  ];

  for (const selector of requiredReducedMotionSelectors) {
    assert.ok(
      rmBlock.includes(selector),
      `@media (prefers-reduced-motion: reduce) missing required selector: ${selector}`
    );
  }
});
