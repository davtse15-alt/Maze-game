import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  DEFAULT_WORLD_ID,
  WORLD_ORDER,
  WORLDS,
  getWorld,
  getWorldForLevel,
  getWorldBackdropSvg,
  getWallDecorSvg,
} from '../../src/themes.js';

const EXPECTED_WORLD_ORDER = [
  'london',
  'san-francisco',
  'new-york',
  'singapore',
  'north-pole',
];

const REQUIRED_CSS_TOKENS = [
  '--bg-top',
  '--bg-bottom',
  '--surface',
  '--accent',
  '--accent-soft',
  '--board-frame',
  '--board-frame-shadow',
  '--tile-path',
  '--tile-path-alt',
  '--tile-wall-top',
  '--tile-wall-side',
  '--tile-wall-border',
  '--tile-start',
  '--tile-goal',
  '--trail-dot',
  '--world-badge-bg',
  '--world-badge-text',
];

const LEGACY_CSS_ALIASES = [
  '--bg-page',
  '--bg-accent-blob-1',
  '--bg-accent-blob-2',
  '--surface-card',
  '--surface-card-border',
  '--surface-shadow',
  '--text-primary',
  '--text-secondary',
  '--tile-path-a',
  '--tile-path-b',
  '--wall-top',
  '--wall-side',
  '--wall-highlight',
  '--wall-detail',
];

const FORBIDDEN_MOTOR_MEMORY_TOKENS = [
  '--dir-up',
  '--dir-up-shadow',
  '--dir-down',
  '--dir-down-shadow',
  '--dir-left',
  '--dir-left-shadow',
  '--dir-right',
  '--dir-right-shadow',
  '--go-bg',
  '--go-bg-hover',
  '--go-shadow',
];

const FORBIDDEN_SPRITE_SELECTORS = [
  '#player-sprite',
  '.sprite-inner',
  '.sprite-svg',
  '.body-group',
  '.leg-left',
  '.leg-right',
  '.arm-left',
  '.arm-right',
  '.ears-group',
  '.tail-group',
  '.face-idle',
  '.face-walking',
  '.face-bonk',
  '.face-celebrate',
  '.bonk-stars',
];

function hexToRgb(hex) {
  const clean = hex.trim().replace(/^#/, '');
  assert.match(clean, /^[0-9a-fA-F]{6}$/, `Expected 6-digit hex color, got "${hex}"`);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function rgbDistance(hexA, hexB) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function parseCssDeclarations(body) {
  const map = {};
  const cleaned = body.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const match of cleaned.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    map[match[1]] = match[2].trim();
  }
  return map;
}

function extractCssBlock(css, selectorRegex) {
  const match = css.match(selectorRegex);
  assert.ok(match, `Missing CSS block matching ${selectorRegex}`);
  return parseCssDeclarations(match[1]);
}

function assertBalancedTag(svg, tagName) {
  const openMatches = svg.match(new RegExp(`<${tagName}\\b[^>]*>`, 'g')) || [];
  const selfClosing = openMatches.filter((t) => /\/>$/.test(t)).length;
  const openCount = openMatches.length - selfClosing;
  const closeCount = (svg.match(new RegExp(`</${tagName}>`, 'g')) || []).length;
  assert.equal(
    openCount,
    closeCount,
    `Unbalanced <${tagName}> tags: ${openCount} open vs ${closeCount} close`
  );
}

/* ==========================================================================
   Suite 1: WORLD_ORDER & WORLDS Contract Schema
   ========================================================================== */
describe('Suite 1: WORLD_ORDER & WORLDS contract schema', () => {
  test('DEFAULT_WORLD_ID and WORLD_ORDER match Interface Contract #2 and are frozen', () => {
    assert.equal(DEFAULT_WORLD_ID, 'london');
    assert.ok(Array.isArray(WORLD_ORDER));
    assert.deepEqual(WORLD_ORDER, EXPECTED_WORLD_ORDER);
    assert.ok(Object.isFrozen(WORLD_ORDER));
    assert.ok(Object.isFrozen(WORLDS));
  });

  test('WORLDS keys match WORLD_ORDER 1:1 with frozen entries and valid schema', () => {
    assert.deepEqual(Object.keys(WORLDS), EXPECTED_WORLD_ORDER);
    const validAmbient = new Set(['none', 'snow', 'sparkles', 'clouds']);

    for (const id of WORLD_ORDER) {
      const world = WORLDS[id];
      assert.ok(Object.isFrozen(world), `WORLDS['${id}'] must be frozen`);
      assert.equal(world.id, id);
      assert.equal(typeof world.name, 'string');
      assert.ok(world.name.trim().length > 0);
      assert.equal(typeof world.emoji, 'string');
      assert.ok(world.emoji.trim().length > 0);
      assert.equal(typeof world.tagline, 'string');
      assert.ok(world.tagline.trim().length > 0);
      assert.equal(world.voiceWelcomeKey, `world_${id.replace(/-/g, '_')}`);
      assert.ok(
        validAmbient.has(world.ambientEffect),
        `Invalid ambientEffect "${world.ambientEffect}" for ${id}`
      );
      assert.ok(Array.isArray(world.confettiColors));
      assert.ok(Object.isFrozen(world.confettiColors), `confettiColors for ${id} must be frozen`);
      assert.ok(world.confettiColors.length >= 6);
      for (const color of world.confettiColors) {
        assert.match(color, /^#[0-9a-fA-F]{6}$/, `Invalid confetti color ${color} in ${id}`);
      }
    }
  });

  test('expected world ambient effects and cross-world uniqueness', () => {
    assert.equal(WORLDS['london'].ambientEffect, 'clouds');
    assert.equal(WORLDS['san-francisco'].ambientEffect, 'clouds');
    assert.equal(WORLDS['new-york'].ambientEffect, 'none');
    assert.equal(WORLDS['singapore'].ambientEffect, 'sparkles');
    assert.equal(WORLDS['north-pole'].ambientEffect, 'snow');

    const names = new Set(WORLD_ORDER.map((id) => WORLDS[id].name));
    const emojis = new Set(WORLD_ORDER.map((id) => WORLDS[id].emoji));
    const taglines = new Set(WORLD_ORDER.map((id) => WORLDS[id].tagline));
    const voiceKeys = new Set(WORLD_ORDER.map((id) => WORLDS[id].voiceWelcomeKey));

    assert.equal(names.size, 5);
    assert.equal(emojis.size, 5);
    assert.equal(taglines.size, 5);
    assert.equal(voiceKeys.size, 5);
  });
});

/* ==========================================================================
   Suite 2: getWorld & getWorldForLevel Mapping & Edge Cases
   ========================================================================== */
describe('Suite 2: getWorld & getWorldForLevel mapping and edge cases', () => {
  test('getWorld resolves strings, world objects, and safe fallbacks', () => {
    for (const id of WORLD_ORDER) {
      assert.equal(getWorld(id), WORLDS[id]);
      assert.equal(getWorld(WORLDS[id]), WORLDS[id]);
      assert.equal(getWorld({ id }), WORLDS[id]);
    }
    for (const invalid of [
      'paris',
      'LONDON',
      '',
      'toString',
      'constructor',
      '__proto__',
      null,
      undefined,
      42,
      {},
      { id: 'unknown' },
    ]) {
      assert.equal(getWorld(invalid), WORLDS['london']);
    }
  });

  test('maps all 15 curated levels (3 per world) to exact frozen World objects', () => {
    const expectedByLevel = [
      [1, 'london'],
      [2, 'london'],
      [3, 'london'],
      [4, 'san-francisco'],
      [5, 'san-francisco'],
      [6, 'san-francisco'],
      [7, 'new-york'],
      [8, 'new-york'],
      [9, 'new-york'],
      [10, 'singapore'],
      [11, 'singapore'],
      [12, 'singapore'],
      [13, 'north-pole'],
      [14, 'north-pole'],
      [15, 'north-pole'],
    ];

    for (const [level, expectedId] of expectedByLevel) {
      const world = getWorldForLevel(level);
      assert.equal(world, WORLDS[expectedId], `Level ${level} should map to ${expectedId}`);
      assert.equal(world.id, expectedId);
    }
  });

  test('wraps cleanly via modulo beyond level 15', () => {
    assert.equal(getWorldForLevel(16), WORLDS['london']);
    assert.equal(getWorldForLevel(17), WORLDS['london']);
    assert.equal(getWorldForLevel(18), WORLDS['london']);
    assert.equal(getWorldForLevel(19), WORLDS['san-francisco']);
    assert.equal(getWorldForLevel(21), WORLDS['san-francisco']);
    assert.equal(getWorldForLevel(22), WORLDS['new-york']);
    assert.equal(getWorldForLevel(25), WORLDS['singapore']);
    assert.equal(getWorldForLevel(28), WORLDS['north-pole']);
    assert.equal(getWorldForLevel(30), WORLDS['north-pole']);
    assert.equal(getWorldForLevel(31), WORLDS['london']);
    assert.equal(getWorldForLevel(1000), WORLDS['singapore']);
    assert.equal(getWorldForLevel(Number.MAX_SAFE_INTEGER), WORLDS['london']);
  });

  test('handles positive floats and numeric strings cleanly', () => {
    assert.equal(getWorldForLevel(3.7), WORLDS['london']);
    assert.equal(getWorldForLevel(4.1), WORLDS['san-francisco']);
    assert.equal(getWorldForLevel(4.9), WORLDS['san-francisco']);
    assert.equal(getWorldForLevel('13'), WORLDS['north-pole']);
    assert.equal(getWorldForLevel(' 10 '), WORLDS['singapore']);
  });

  test('safely falls back to london for invalid/non-positive inputs without throwing', () => {
    const invalidInputs = [
      0,
      -1,
      -100,
      0.5,
      0.99,
      NaN,
      Infinity,
      -Infinity,
      undefined,
      null,
      '',
      '   ',
      'abc',
      {},
      [],
      true,
      false,
      Symbol('level'),
    ];

    for (const input of invalidInputs) {
      assert.equal(getWorldForLevel(input), WORLDS['london']);
    }
  });
});

/* ==========================================================================
   Suite 3: getWorldBackdropSvg Hygiene & Unique Prefixed IDs
   ========================================================================== */
describe('Suite 3: getWorldBackdropSvg hygiene and unique prefixed IDs', () => {
  test('every world returns valid, accessible, balanced, safe SVG with unique world-prefixed IDs', () => {
    const allIds = [];
    const seenSvgs = new Set();

    for (const id of WORLD_ORDER) {
      const svg = getWorldBackdropSvg(id);
      assert.equal(typeof svg, 'string');
      const trimmed = svg.trim();
      assert.ok(trimmed.startsWith('<svg'), `${id} backdrop must start with <svg`);
      assert.ok(trimmed.endsWith('</svg>'), `${id} backdrop must end with </svg>`);
      assert.ok(trimmed.includes('viewBox="0 0 800 140"'), `${id} missing viewBox="0 0 800 140"`);
      assert.ok(trimmed.includes('class="world-backdrop-svg"'), `${id} missing class`);
      assert.ok(
        trimmed.includes('preserveAspectRatio="xMidYMax slice"'),
        `${id} missing preserveAspectRatio`
      );
      assert.ok(trimmed.includes('role="presentation"'), `${id} missing role="presentation"`);
      assert.ok(trimmed.includes('aria-hidden="true"'), `${id} missing aria-hidden="true"`);
      assert.ok(trimmed.includes('focusable="false"'), `${id} missing focusable="false"`);

      // Exactly 1 root <svg> and balanced container tags
      assert.equal((trimmed.match(/<svg\b/g) || []).length, 1);
      assert.equal((trimmed.match(/<\/svg>/g) || []).length, 1);
      assertBalancedTag(trimmed, 'svg');
      assertBalancedTag(trimmed, 'defs');
      assertBalancedTag(trimmed, 'g');
      assertBalancedTag(trimmed, 'linearGradient');
      assertBalancedTag(trimmed, 'radialGradient');

      // XML & security hygiene
      assert.doesNotMatch(
        trimmed,
        /&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/,
        `${id} backdrop has unescaped &`
      );
      assert.doesNotMatch(trimmed, /<script\b/i);
      assert.doesNotMatch(trimmed, /\bon[a-z]+\s*=/i);
      assert.doesNotMatch(trimmed, /<foreignObject\b/i);
      assert.doesNotMatch(trimmed, /javascript:/i);
      assert.doesNotMatch(trimmed, /https?:\/\//i);
      assert.doesNotMatch(trimmed, /url\(\s*['"]?\//i);

      // Extract & validate all IDs
      const idPrefixRegex = new RegExp(`^world-${id}-[a-z0-9-]+$`);
      const definedIds = [];
      for (const match of trimmed.matchAll(/\bid="([^"]+)"/g)) {
        definedIds.push(match[1]);
      }
      assert.ok(definedIds.length >= 3, `${id} backdrop should define gradient IDs`);
      assert.equal(
        definedIds.length,
        new Set(definedIds).size,
        `Duplicate IDs inside ${id} backdrop`
      );

      const definedSet = new Set(definedIds);
      for (const defId of definedIds) {
        assert.match(defId, idPrefixRegex, `ID "${defId}" does not match ^world-${id}-...`);
        assert.notEqual(defId, 'starGlow');
        assert.ok(!defId.startsWith('goal-'));
        allIds.push(defId);
      }

      // Every url(#...) and href="#..." must resolve to a defined ID in the same SVG
      const refs = [
        ...Array.from(trimmed.matchAll(/url\(#([^)]+)\)/g), (m) => m[1]),
        ...Array.from(trimmed.matchAll(/\b(?:xlink:)?href="#([^"]+)"/g), (m) => m[1]),
      ];
      assert.ok(refs.length > 0, `${id} backdrop should reference its defined gradients`);
      for (const ref of refs) {
        assert.ok(
          definedSet.has(ref),
          `Dangling SVG reference "#${ref}" in ${id} backdrop`
        );
      }

      seenSvgs.add(trimmed);
    }

    assert.equal(allIds.length, new Set(allIds).size, 'Cross-world SVG ID collision detected');
    assert.equal(seenSvgs.size, 5, 'All 5 world backdrops must be distinct');
  });

  test('accepts World objects and falls back safely to London for unknown inputs', () => {
    for (const id of WORLD_ORDER) {
      assert.equal(getWorldBackdropSvg(WORLDS[id]), getWorldBackdropSvg(id));
    }
    const londonSvg = getWorldBackdropSvg('london');
    for (const invalid of ['unknown', '', 'toString', '__proto__', null, undefined, 123, {}]) {
      assert.equal(getWorldBackdropSvg(invalid), londonSvg);
    }
  });

  const solveQuadBezierY = (seg, xTarget) => {
    const a = seg.p0[0] - 2 * seg.p1[0] + seg.p2[0];
    const b = 2 * (seg.p1[0] - seg.p0[0]);
    const c = seg.p0[0] - xTarget;
    let t;
    if (Math.abs(a) < 1e-9) {
      t = -c / b;
    } else {
      const disc = b * b - 4 * a * c;
      const t1 = (-b + Math.sqrt(disc)) / (2 * a);
      const t2 = (-b - Math.sqrt(disc)) / (2 * a);
      t = t1 >= 0 && t1 <= 1 ? t1 : t2;
    }
    return (1 - t) * (1 - t) * seg.p0[1] + 2 * (1 - t) * t * seg.p1[1] + t * t * seg.p2[1];
  };

  test('Golden Gate Bridge suspenders align to exact quadratic Bezier catenary cable and Statue of Liberty renders 7 crown rays', () => {
    const sfSvg = getWorldBackdropSvg('san-francisco');
    const cableMatch = sfSvg.match(
      /<!-- Main Catenary Cable -->\s*<path d="M(\d+)\s+(\d+)\s+Q(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+Q(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+Q(\d+)\s+(\d+)\s+(\d+)\s+(\d+)"/
    );
    assert.ok(cableMatch, 'San Francisco backdrop must include Golden Gate main catenary cable');
    const nums = cableMatch.slice(1).map(Number);
    const segments = [
      { p0: [nums[0], nums[1]], p1: [nums[2], nums[3]], p2: [nums[4], nums[5]] },
      { p0: [nums[4], nums[5]], p1: [nums[6], nums[7]], p2: [nums[8], nums[9]] },
      { p0: [nums[8], nums[9]], p1: [nums[10], nums[11]], p2: [nums[12], nums[13]] },
    ];

    const suspenderGroupMatch = sfSvg.match(
      /<!-- Vertical Suspender Cables[\s\S]*?<g[^>]*>([\s\S]*?)<\/g>/
    );
    assert.ok(suspenderGroupMatch, 'San Francisco backdrop must include vertical suspender group');
    const suspenderLines = Array.from(
      suspenderGroupMatch[1].matchAll(
        /<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"\s*\/>/g
      ),
      (m) => ({ x1: Number(m[1]), y1: Number(m[2]), x2: Number(m[3]), y2: Number(m[4]) })
    );
    assert.equal(suspenderLines.length, 16, 'Expected 16 Golden Gate Bridge vertical suspenders');

    // Painter's order: suspenders drawn before main cable so thick cable stroke cleanly caps tops
    assert.ok(
      sfSvg.indexOf('<!-- Vertical Suspender Cables') < sfSvg.indexOf('<!-- Main Catenary Cable -->'),
      'Suspenders must be drawn before main catenary cable'
    );

    for (const line of suspenderLines) {
      assert.equal(line.x1, line.x2, `Suspender at x=${line.x1} must be vertical`);
      const seg = segments.find((s) => line.x1 >= s.p0[0] && line.x1 <= s.p2[0]);
      assert.ok(seg, `Suspender x=${line.x1} outside catenary cable spans`);
      const cableY = solveQuadBezierY(seg, line.x1);
      const diff = Math.abs(line.y1 - cableY);
      assert.ok(
        diff <= 0.5,
        `Suspender x=${line.x1} misaligned: y1=${line.y1}, cableY=${cableY.toFixed(2)}, |diff|=${diff.toFixed(2)} > 0.5`
      );
    }

    // New York Statue of Liberty renders 7 distinct crown rays matching comment
    const nySvg = getWorldBackdropSvg('new-york');
    const crownMatch = nySvg.match(/<!-- Head and 7-Ray Crown -->\s*<g[^>]*>([\s\S]*?)<\/g>/);
    assert.ok(crownMatch, 'New York backdrop must include Statue of Liberty 7-ray crown');
    const crownRays = crownMatch[1].match(/<line\b[^>]*\/>/g) || [];
    assert.equal(crownRays.length, 7, 'Statue of Liberty crown must render exactly 7 rays');
  });

  test('London Tower Bridge hangers precede main suspension cables in painter order and align to exact quadratic Bezier curves', () => {
    const londonSvg = getWorldBackdropSvg('london');

    const hangerGroupRegex = /<g stroke="#6cb4e6" stroke-width="1\.5">([\s\S]*?)<\/g>/;
    const hangerGroupMatch = londonSvg.match(hangerGroupRegex);
    assert.ok(hangerGroupMatch, 'London backdrop must include Tower Bridge vertical hanger group');

    const cableMatches = Array.from(
      londonSvg.matchAll(
        /<path d="M(\d+)\s+(\d+)\s+Q(\d+)\s+(\d+)\s+(\d+)\s+(\d+)" fill="none" stroke="#4998d1" stroke-width="3\.2"\s*\/>/g
      )
    );
    assert.equal(cableMatches.length, 2, 'Expected 2 Tower Bridge main suspension cable paths');

    // Painter's order: entire hanger <g> must precede BOTH main suspension cable <path> elements
    const hangerEndIdx = hangerGroupMatch.index + hangerGroupMatch[0].length;
    for (const [idx, cableMatch] of cableMatches.entries()) {
      assert.ok(
        hangerEndIdx < cableMatch.index,
        `Tower Bridge hangers <g> must precede main suspension cable #${idx + 1} in SVG painter order`
      );
    }

    const segments = cableMatches.map((m) => {
      const nums = m.slice(1).map(Number);
      return {
        p0: [nums[0], nums[1]],
        p1: [nums[2], nums[3]],
        p2: [nums[4], nums[5]],
      };
    });

    const hangerLines = Array.from(
      hangerGroupMatch[1].matchAll(
        /<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"\s*\/>/g
      ),
      (m) => ({ x1: Number(m[1]), y1: Number(m[2]), x2: Number(m[3]), y2: Number(m[4]) })
    );
    assert.equal(hangerLines.length, 6, 'Expected 6 Tower Bridge vertical hangers');

    for (const line of hangerLines) {
      assert.equal(line.x1, line.x2, `Tower Bridge hanger at x=${line.x1} must be vertical`);
      const seg = segments.find((s) => line.x1 >= s.p0[0] && line.x1 <= s.p2[0]);
      assert.ok(seg, `Tower Bridge hanger x=${line.x1} outside suspension cable spans`);
      const cableY = solveQuadBezierY(seg, line.x1);
      const diff = Math.abs(line.y1 - cableY);
      assert.ok(
        diff <= 0.5,
        `Tower Bridge hanger x=${line.x1} misaligned: y1=${line.y1}, cableY=${cableY.toFixed(3)}, |diff|=${diff.toFixed(3)} > 0.5`
      );
    }
  });
});

/* ==========================================================================
   Suite 4: getWallDecorSvg Determinism, Density, Variety & Safety
   ========================================================================== */
describe('Suite 4: getWallDecorSvg determinism, density, variety, and safety', () => {
  test('is strictly deterministic and produces valid zero-ID SVGs or null', () => {
    for (const id of WORLD_ORDER) {
      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < 6; c++) {
          const first = getWallDecorSvg(id, r, c);
          const second = getWallDecorSvg(id, r, c);
          assert.equal(first, second, `Non-deterministic result at (${id}, ${r}, ${c})`);

          if (first !== null) {
            const trimmed = first.trim();
            assert.ok(trimmed.startsWith('<svg'));
            assert.ok(trimmed.endsWith('</svg>'));
            assert.ok(trimmed.includes('class="wall-decor-svg"'));
            assert.ok(trimmed.includes('viewBox="0 0 64 64"'));
            assert.ok(trimmed.includes('role="presentation"'));
            assert.ok(trimmed.includes('aria-hidden="true"'));
            assert.ok(trimmed.includes('focusable="false"'));
            assertBalancedTag(trimmed, 'svg');
            assertBalancedTag(trimmed, 'g');
            assert.doesNotMatch(trimmed, /<defs\b/i, 'Wall decor must not contain <defs>');
            assert.doesNotMatch(trimmed, /\bid\s*=/i, 'Wall decor must contain zero id attributes');
            assert.doesNotMatch(
              trimmed,
              /&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/
            );
            assert.doesNotMatch(trimmed, /<script\b/i);
            assert.doesNotMatch(trimmed, /\bon[a-z]+\s*=/i);
            assert.doesNotMatch(trimmed, /<foreignObject\b/i);
            assert.doesNotMatch(trimmed, /javascript:/i);
          }
        }
      }
    }
  });

  test('matches verified density (40-43.8%), zero orthogonal clumping, and balanced 4-prop variety', () => {
    const level1Walls = [
      [0, 0], [0, 1], [0, 2], [0, 3],
      [1, 3],
      [2, 0], [2, 1], [2, 2], [2, 3],
      [3, 0], [3, 1], [3, 2], [3, 3],
    ];

    const allWorldProps = new Set();

    for (const id of WORLD_ORDER) {
      // Exact grid counts verified by mathematical blueprint
      const countFor = (size) => {
        let count = 0;
        const distinct = new Set();
        for (let r = 0; r < size; r++) {
          for (let c = 0; c < size; c++) {
            const svg = getWallDecorSvg(id, r, c);
            if (svg !== null) {
              count++;
              distinct.add(svg);
            }
          }
        }
        return { count, distinct };
      };

      const g4 = countFor(4);
      const g5 = countFor(5);
      const g6 = countFor(6);
      const g10 = countFor(10);

      assert.equal(g4.count, 7, `${id} 4x4 should have 7/16 decorated tiles (43.8%)`);
      assert.equal(g5.count, 10, `${id} 5x5 should have 10/25 decorated tiles (40.0%)`);
      assert.equal(g6.count, 15, `${id} 6x6 should have 15/36 decorated tiles (41.7%)`);
      assert.equal(g10.count, 40, `${id} 10x10 should have 40/100 decorated tiles (40.0%)`);

      assert.equal(g4.distinct.size, 4, `${id} should display all 4 props on 4x4`);
      assert.equal(g5.distinct.size, 4, `${id} should display all 4 props on 5x5`);
      assert.equal(g6.distinct.size, 4, `${id} should display all 4 props on 6x6`);

      for (const svg of g6.distinct) {
        allWorldProps.add(svg);
      }

      // Zero orthogonally adjacent decorated pairs on 6x6
      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < 6; c++) {
          const cur = getWallDecorSvg(id, r, c);
          if (cur === null) continue;
          if (r + 1 < 6) {
            assert.equal(
              getWallDecorSvg(id, r + 1, c),
              null,
              `Orthogonal collision at (${r},${c}) and (${r + 1},${c})`
            );
          }
          if (c + 1 < 6) {
            assert.equal(
              getWallDecorSvg(id, r, c + 1),
              null,
              `Orthogonal collision at (${r},${c}) and (${r},${c + 1})`
            );
          }
        }
      }

      // Level 1 walls always showcase decor
      const l1Count = level1Walls.filter(([r, c]) => getWallDecorSvg(id, r, c) !== null).length;
      assert.ok(l1Count >= 1, `${id} should decorate at least 1 wall on Level 1`);
    }

    // All 20 wall props (5 worlds x 4 props) are completely unique
    assert.equal(allWorldProps.size, 20, 'All 20 wall decor props across 5 worlds must be distinct');
  });

  test('handles world objects, unknown world fallback, coordinate guards, strings, floats, and large coords', () => {
    // World object input
    assert.equal(
      getWallDecorSvg(WORLDS['north-pole'], 0, 0),
      getWallDecorSvg('north-pole', 0, 0)
    );

    // Unknown worldId falls back to london
    for (const invalidWorld of ['mars', '__proto__', 'toString', null, undefined, 99]) {
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          assert.equal(
            getWallDecorSvg(invalidWorld, r, c),
            getWallDecorSvg('london', r, c)
          );
        }
      }
    }

    // Invalid coordinates (including negative fractions that Math.trunc turns into -0) return null
    const badCoords = [
      [-1, 0],
      [0, -2],
      [-5, -5],
      [-0.5, 0],
      [0, -0.1],
      ['-0.5', '0'],
      [-0.999, 2],
      [2, '-0.001'],
      [NaN, 1],
      [1, NaN],
      [undefined, 0],
      [0, null],
      ['', 1],
      ['   ', 1],
      [0, ''],
      [Infinity, 0],
      [0, -Infinity],
      [true, 0],
      [0, false],
      ['bad', 2],
      [{}, 0],
    ];
    for (const [r, c] of badCoords) {
      assert.equal(getWallDecorSvg('london', r, c), null);
    }

    // Numeric strings & positive floats truncate cleanly
    assert.equal(getWallDecorSvg('london', '0', '0'), getWallDecorSvg('london', 0, 0));
    assert.equal(getWallDecorSvg('london', '1', '2'), getWallDecorSvg('london', 1, 2));
    assert.equal(getWallDecorSvg('london', 0.9, 0.4), getWallDecorSvg('london', 0, 0));
    assert.equal(getWallDecorSvg('london', 2.8, 2.2), getWallDecorSvg('london', 2, 2));

    // Large coordinates safely return null or valid SVG
    const large = getWallDecorSvg('singapore', 100, 250);
    assert.ok(large === null || (large.startsWith('<svg') && large.endsWith('</svg>')));
  });
});

/* ==========================================================================
   Suite 5: styles/themes.css Token Coverage, Isolation, Ambient & WCAG 2.1
   ========================================================================== */
describe('Suite 5: styles/themes.css token coverage, isolation, ambient rules, and WCAG 2.1 contrast', () => {
  const css = readFileSync(new URL('../../styles/themes.css', import.meta.url), 'utf8');

  test(':root and all 5 body[data-world] blocks define all 17 Contract #2 tokens and legacy aliases', () => {
    const rootTokens = extractCssBlock(css, /:root\s*\{([^}]+)\}/);
    for (const token of [...REQUIRED_CSS_TOKENS, ...LEGACY_CSS_ALIASES]) {
      assert.ok(
        Object.hasOwn(rootTokens, token),
        `:root is missing required token ${token}`
      );
    }

    for (const id of WORLD_ORDER) {
      const worldTokens = extractCssBlock(
        css,
        new RegExp(`body\\[data-world="${id}"\\]\\s*\\{([^}]+)\\}`)
      );
      for (const token of [...REQUIRED_CSS_TOKENS, ...LEGACY_CSS_ALIASES]) {
        assert.ok(
          Object.hasOwn(worldTokens, token),
          `body[data-world="${id}"] is missing required token ${token}`
        );
      }
    }
  });

  test('never overrides motor-memory tokens, never styles sprites, prefixes all @keyframes, and uses zero root-relative URLs', () => {
    const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, '');

    for (const forbidden of FORBIDDEN_MOTOR_MEMORY_TOKENS) {
      assert.doesNotMatch(
        cssNoComments,
        new RegExp(`${forbidden}\\s*:`),
        `styles/themes.css must NOT redefine motor-memory token ${forbidden}`
      );
    }

    for (const spriteSelector of FORBIDDEN_SPRITE_SELECTORS) {
      assert.ok(
        !cssNoComments.includes(spriteSelector),
        `styles/themes.css must NOT style sprite selector ${spriteSelector}`
      );
    }

    const keyframes = Array.from(
      cssNoComments.matchAll(/@keyframes\s+([a-zA-Z0-9_-]+)/g),
      (m) => m[1]
    );
    assert.ok(keyframes.length >= 3, 'Expected ambient @keyframes animations');
    for (const name of keyframes) {
      assert.ok(
        name.startsWith('theme-'),
        `@keyframes "${name}" must be prefixed with "theme-"`
      );
    }

    // Essential selectors & reduced motion
    assert.ok(cssNoComments.includes('.world-backdrop'));
    assert.ok(cssNoComments.includes('.wall-decor'));
    assert.ok(cssNoComments.includes('pointer-events: none'));
    assert.ok(cssNoComments.includes('.ambient-layer'));
    assert.ok(cssNoComments.includes('.ambient-snow'));
    assert.ok(cssNoComments.includes('.ambient-sparkles'));
    assert.ok(cssNoComments.includes('.ambient-clouds'));
    assert.ok(cssNoComments.includes('.ambient-none'));
    assert.ok(cssNoComments.includes('prefers-reduced-motion: reduce'));
    assert.ok(cssNoComments.includes('var(--tile-wall-border)'));

    // Strictly relative URLs only
    assert.doesNotMatch(cssNoComments, /url\(\s*['"]?\//i);
  });

  test('passes WCAG 2.1 contrast and character-pop thresholds across all 5 worlds', () => {
    const bgTops = new Set();
    const wallTops = new Set();

    for (const id of WORLD_ORDER) {
      const t = extractCssBlock(
        css,
        new RegExp(`body\\[data-world="${id}"\\]\\s*\\{([^}]+)\\}`)
      );

      bgTops.add(t['--bg-top'].toLowerCase());
      wallTops.add(t['--tile-wall-top'].toLowerCase());

      // Wall vs Walkable Path contrast (toddler visual clarity)
      const pathVsWall = contrastRatio(t['--tile-path'], t['--tile-wall-top']);
      const altVsWall = contrastRatio(t['--tile-path-alt'], t['--tile-wall-top']);
      const startVsWall = contrastRatio(t['--tile-start'], t['--tile-wall-top']);
      const goalVsWall = contrastRatio(t['--tile-goal'], t['--tile-wall-top']);

      assert.ok(pathVsWall >= 3.5, `${id} path:wall contrast ${pathVsWall.toFixed(2)} < 3.5`);
      assert.ok(altVsWall >= 3.0, `${id} alt:wall contrast ${altVsWall.toFixed(2)} < 3.0`);
      assert.ok(startVsWall >= 3.5, `${id} start:wall contrast ${startVsWall.toFixed(2)} < 3.5`);
      assert.ok(goalVsWall >= 3.5, `${id} goal:wall contrast ${goalVsWall.toFixed(2)} < 3.5`);

      // WCAG AA text readability (>= 4.5:1)
      const badgeContrast = contrastRatio(t['--world-badge-text'], t['--world-badge-bg']);
      const textPriContrast = contrastRatio(t['--text-primary'], t['--surface']);
      const textSecContrast = contrastRatio(t['--text-secondary'], t['--surface']);

      assert.ok(badgeContrast >= 4.5, `${id} badge contrast ${badgeContrast.toFixed(2)} < 4.5`);
      assert.ok(textPriContrast >= 4.5, `${id} primary text contrast ${textPriContrast.toFixed(2)} < 4.5`);
      assert.ok(textSecContrast >= 4.5, `${id} secondary text contrast ${textSecContrast.toFixed(2)} < 4.5`);

      // White Bunny (#FFFAF2) & Astronaut (#F4F8FF) pop: paths must never be snow-white
      const pathLum = relativeLuminance(t['--tile-path']);
      const altLum = relativeLuminance(t['--tile-path-alt']);
      assert.ok(pathLum <= 0.62, `${id} path luminance ${pathLum.toFixed(3)} > 0.62 (washout risk)`);
      assert.ok(altLum <= 0.62, `${id} alt luminance ${altLum.toFixed(3)} > 0.62 (washout risk)`);

      // Dino (#5EC468 / #4CAF50) clear separation from walls & paths
      const dinoVsWall = contrastRatio('#4CAF50', t['--tile-wall-top']);
      const dinoVsPathDist = rgbDistance('#5EC468', t['--tile-path']);
      assert.ok(dinoVsWall >= 2.5, `${id} Dino:wall contrast ${dinoVsWall.toFixed(2)} < 2.5`);
      assert.ok(dinoVsPathDist >= 120, `${id} Dino:path RGB distance ${dinoVsPathDist.toFixed(1)} < 120`);
    }

    assert.equal(bgTops.size, 5, 'All 5 worlds must have distinct --bg-top values');
    assert.equal(wallTops.size, 5, 'All 5 worlds must have distinct --tile-wall-top values');
  });

  test('ambient cloud and snow @keyframes loop seamlessly with exact tile periods and zero sideways snap', () => {
    const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, '');

    // Clouds tile horizontally at 640px, bleed >= 640px on the left, and translate exactly 640px
    assert.match(cssNoComments, /\.ambient-clouds::before[\s\S]*?left:\s*-640px;/);
    assert.match(cssNoComments, /\.ambient-clouds::before[\s\S]*?background-size:\s*640px\s+140px;/);
    assert.match(cssNoComments, /\.ambient-clouds::after[\s\S]*?background-size:\s*640px\s+120px;/);

    const cloudSlowMatch = cssNoComments.match(/@keyframes\s+theme-cloud-drift-slow\s*\{([\s\S]*?\}\s*)\}/);
    const cloudFastMatch = cssNoComments.match(/@keyframes\s+theme-cloud-drift-fast\s*\{([\s\S]*?\}\s*)\}/);
    assert.ok(cloudSlowMatch, 'Missing @keyframes theme-cloud-drift-slow');
    assert.ok(cloudFastMatch, 'Missing @keyframes theme-cloud-drift-fast');
    assert.match(cloudSlowMatch[1], /translate3d\(\s*640px\s*,\s*0\s*,\s*0\s*\)/);
    assert.match(cloudFastMatch[1], /translate3d\(\s*640px\s*,\s*0\s*,\s*0\s*\)/);

    // Snow sways at 50% and returns X to 0 at 100% across exact 240px / 170px vertical tile periods
    const snowSlowMatch = cssNoComments.match(/@keyframes\s+theme-snow-slow\s*\{([\s\S]*?\}\s*)\}/);
    const snowFastMatch = cssNoComments.match(/@keyframes\s+theme-snow-fast\s*\{([\s\S]*?\}\s*)\}/);
    assert.ok(snowSlowMatch, 'Missing @keyframes theme-snow-slow');
    assert.ok(snowFastMatch, 'Missing @keyframes theme-snow-fast');
    assert.match(snowSlowMatch[1], /0%\s*\{[^}]*translate3d\(\s*0\s*,\s*0\s*,\s*0\s*\)/);
    assert.match(snowSlowMatch[1], /50%\s*\{[^}]*translate3d\(\s*16px\s*,\s*120px\s*,\s*0\s*\)/);
    assert.match(snowSlowMatch[1], /100%\s*\{[^}]*translate3d\(\s*0\s*,\s*240px\s*,\s*0\s*\)/);
    assert.match(snowFastMatch[1], /0%\s*\{[^}]*translate3d\(\s*0\s*,\s*0\s*,\s*0\s*\)/);
    assert.match(snowFastMatch[1], /50%\s*\{[^}]*translate3d\(\s*-12px\s*,\s*85px\s*,\s*0\s*\)/);
    assert.match(snowFastMatch[1], /100%\s*\{[^}]*translate3d\(\s*0\s*,\s*170px\s*,\s*0\s*\)/);

    // Defensive clipping on standalone ambient modifier classes without overriding .ambient-layer positioning
    const ambientClipMatch = cssNoComments.match(
      /(?:^|[}\s])\.ambient-snow,\s*\.ambient-sparkles,\s*\.ambient-clouds\s*\{([^}]+)\}/
    );
    assert.ok(ambientClipMatch, 'Standalone ambient modifier classes must define shared overflow clipping');
    assert.match(ambientClipMatch[1], /overflow:\s*hidden;/);
    assert.match(ambientClipMatch[1], /pointer-events:\s*none;/);
    assert.doesNotMatch(
      ambientClipMatch[1],
      /\bposition\s*:/,
      'Class-specificity ambient rule must not declare position: (would override .ambient-layer)'
    );

    // Zero-specificity :where() containing block ensures standalone ambient elements actually clip ::before/::after
    const ambientContainingBlockMatch = cssNoComments.match(
      /:where\(\s*\.ambient-snow\s*,\s*\.ambient-sparkles\s*,\s*\.ambient-clouds\s*\)\s*\{([^}]+)\}/
    );
    assert.ok(
      ambientContainingBlockMatch,
      'Standalone ambient modifier classes must define a zero-specificity :where() containing block'
    );
    assert.match(ambientContainingBlockMatch[1], /\bposition:\s*relative;/);
  });
});

/* ==========================================================================
   Suite 6: Pure Browser-ESM Static Hygiene (src/themes.js)
   ========================================================================== */
describe('Suite 6: Pure browser-ESM static hygiene for src/themes.js', () => {
  const src = readFileSync(new URL('../../src/themes.js', import.meta.url), 'utf8');

  test('contains zero Node-only imports, zero DOM globals, and zero Math.random', () => {
    assert.doesNotMatch(src, /from\s+['"]node:/);
    assert.doesNotMatch(src, /\brequire\s*\(/);
    assert.doesNotMatch(src, /\b(window|document|DOMParser)\b/);
    assert.doesNotMatch(src, /\bMath\.random\s*\(/);
  });
});
