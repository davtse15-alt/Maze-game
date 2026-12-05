import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  CURATED_LEVELS,
  computeShortestPath,
  findShortestPathDirs,
  generateProceduralMaze,
  getMazeForLevel,
} from '../../src/levels.js';
import { WORLD_ORDER, WORLDS, getWorldForLevel } from '../../src/themes.js';

const DIR_DELTAS = {
  up: { dr: -1, dc: 0 },
  down: { dr: 1, dc: 0 },
  left: { dr: 0, dc: -1 },
  right: { dr: 0, dc: 1 },
};

function parseRowsIndependently(rows) {
  assert.ok(Array.isArray(rows) && rows.length > 0, 'rows must be a non-empty array');
  const height = rows.length;
  const width = rows[0].length;
  let startCount = 0;
  let goalCount = 0;
  let start = null;
  let goal = null;

  const grid = rows.map((row, r) => {
    assert.equal(typeof row, 'string');
    assert.equal(row.length, width, `row ${r} must match grid width ${width}`);
    return row.split('').map((ch, c) => {
      assert.ok('#.SG'.includes(ch), `invalid tile character "${ch}" at (${r},${c})`);
      if (ch === 'S') {
        startCount++;
        start = { r, c };
        return 0;
      }
      if (ch === 'G') {
        goalCount++;
        goal = { r, c };
        return 0;
      }
      return ch === '#' ? 1 : 0;
    });
  });

  assert.equal(startCount, 1, 'maze must have exactly one S');
  assert.equal(goalCount, 1, 'maze must have exactly one G');
  return { grid, width, height, start, goal };
}

function assertSingleNonSelfTouchingCorridor(maze, label = 'maze') {
  const { grid, width, height, start, goal, targetMoves } = maze;
  let openCount = 0;

  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      if (grid[r][c] !== 0) continue;
      openCount++;
      let deg = 0;
      for (const { dr, dc } of Object.values(DIR_DELTAS)) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < height && nc >= 0 && nc < width && grid[nr][nc] === 0) {
          deg++;
        }
      }
      const isEndpoint =
        (r === start.r && c === start.c) || (r === goal.r && c === goal.c);
      assert.equal(
        deg,
        isEndpoint ? 1 : 2,
        `${label}: cell (${r},${c}) expected degree ${isEndpoint ? 1 : 2}, got ${deg}`
      );
    }
  }

  assert.equal(
    openCount,
    targetMoves + 1,
    `${label}: open cells (${openCount}) must equal targetMoves + 1 (${targetMoves + 1})`
  );
}

function simulatePath(maze, dirs, label = 'maze') {
  assert.ok(Array.isArray(dirs), `${label}: dirs must be an array`);
  let r = maze.start.r;
  let c = maze.start.c;

  for (let i = 0; i < dirs.length; i++) {
    const d = DIR_DELTAS[dirs[i]];
    assert.ok(d, `${label}: invalid direction "${dirs[i]}" at step ${i}`);
    r += d.dr;
    c += d.dc;
    assert.ok(
      r >= 0 && r < maze.height && c >= 0 && c < maze.width,
      `${label}: step ${i} went out of bounds to (${r},${c})`
    );
    assert.equal(
      maze.grid[r][c],
      0,
      `${label}: step ${i} hit a wall at (${r},${c})`
    );
  }

  assert.deepEqual(
    { r, c },
    maze.goal,
    `${label}: simulated end (${r},${c}) must reach goal (${maze.goal.r},${maze.goal.c})`
  );
}

function countTurns(dirs) {
  let turns = 0;
  for (let i = 1; i < dirs.length; i++) {
    if (dirs[i] !== dirs[i - 1]) turns++;
  }
  return turns;
}

function mazeSignature(maze) {
  const rows = maze.grid.map((row) => row.join('')).join('|');
  return `${maze.start.r},${maze.start.c}->${maze.goal.r},${maze.goal.c}:${rows}`;
}

describe('CURATED_LEVELS', () => {
  it('defines exactly 15 deeply frozen levels aligned 3-per-world with WORLD_ORDER', () => {
    assert.equal(CURATED_LEVELS.length, 15);
    assert.ok(Object.isFrozen(CURATED_LEVELS));

    const worldCounts = new Map();
    CURATED_LEVELS.forEach((entry, idx) => {
      const expectedLevel = idx + 1;
      assert.ok(Object.isFrozen(entry), `level ${expectedLevel} must be frozen`);
      assert.ok(Object.isFrozen(entry.rows), `level ${expectedLevel} rows must be frozen`);
      assert.equal(entry.level, expectedLevel);
      assert.ok(Object.hasOwn(WORLDS, entry.worldId));
      assert.equal(
        entry.worldId,
        getWorldForLevel(expectedLevel).id,
        `level ${expectedLevel} worldId must match getWorldForLevel`
      );
      worldCounts.set(entry.worldId, (worldCounts.get(entry.worldId) || 0) + 1);
    });

    for (const worldId of WORLD_ORDER) {
      assert.equal(worldCounts.get(worldId), 3, `world ${worldId} must have 3 curated levels`);
    }
  });

  it('progresses monotonically from 2 to 7 moves with genuine 7-move levels and valid corridors', () => {
    const expectedRamp = [2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 7, 7];
    const seenSignatures = new Set();
    const usedDirs = new Set();

    CURATED_LEVELS.forEach((entry, idx) => {
      assert.equal(entry.targetMoves, expectedRamp[idx], `level ${entry.level} ramp mismatch`);

      const parsed = parseRowsIndependently(entry.rows);
      const expectedSize = entry.targetMoves <= 3 ? 4 : entry.targetMoves <= 5 ? 5 : 6;
      assert.equal(parsed.width, expectedSize, `level ${entry.level} width`);
      assert.equal(parsed.height, expectedSize, `level ${entry.level} height`);

      const shortest = computeShortestPath(parsed.grid, parsed.start, parsed.goal);
      const dirs = findShortestPathDirs(parsed.grid, parsed.start, parsed.goal);
      assert.equal(shortest, entry.targetMoves, `level ${entry.level} BFS length`);
      assert.ok(Array.isArray(dirs) && dirs.length === entry.targetMoves);

      const fullMaze = { ...parsed, targetMoves: entry.targetMoves };
      assertSingleNonSelfTouchingCorridor(fullMaze, `curated L${entry.level}`);
      simulatePath(fullMaze, dirs, `curated L${entry.level}`);

      const sig = mazeSignature(fullMaze);
      assert.ok(!seenSignatures.has(sig), `level ${entry.level} layout must be unique`);
      seenSignatures.add(sig);

      dirs.forEach((d) => usedDirs.add(d));
    });

    assert.equal(seenSignatures.size, 15);
    assert.deepEqual([...usedDirs].sort(), ['down', 'left', 'right', 'up']);

    // Grand finale Level 15 uses all 4 directions
    const l15 = parseRowsIndependently(CURATED_LEVELS[14].rows);
    const l15Dirs = findShortestPathDirs(l15.grid, l15.start, l15.goal);
    assert.equal(l15Dirs.length, 7);
    assert.deepEqual([...new Set(l15Dirs)].sort(), ['down', 'left', 'right', 'up']);
  });
});

describe('computeShortestPath & findShortestPathDirs', () => {
  it('finds exact shortest path on straight, L-turn, zigzag, and multi-route grids', () => {
    // Multi-route grid: 2-step direct path vs 6-step detour
    const multiGrid = [
      [0, 0, 0, 0],
      [0, 1, 1, 0],
      [0, 0, 0, 0],
    ];
    const dirs = findShortestPathDirs(multiGrid, { r: 0, c: 0 }, { r: 0, c: 2 });
    assert.deepEqual(dirs, ['right', 'right']);
    assert.equal(computeShortestPath(multiGrid, { r: 0, c: 0 }, { r: 0, c: 2 }), 2);

    // L-turn
    const lGrid = [
      [1, 1, 1],
      [0, 0, 1],
      [1, 0, 0],
    ];
    const lDirs = findShortestPathDirs(lGrid, { r: 1, c: 0 }, { r: 2, c: 2 });
    assert.deepEqual(lDirs, ['right', 'down', 'right']);
    assert.equal(computeShortestPath(lGrid, { r: 1, c: 0 }, { r: 2, c: 2 }), 3);
  });

  it('handles start === goal, unreachable goals, and malformed inputs defensively', () => {
    const grid = [
      [0, 1, 0],
      [0, 1, 0],
      [0, 1, 0],
    ];

    assert.deepEqual(findShortestPathDirs(grid, { r: 0, c: 0 }, { r: 0, c: 0 }), []);
    assert.equal(computeShortestPath(grid, { r: 0, c: 0 }, { r: 0, c: 0 }), 0);

    // Unreachable across wall column
    assert.equal(findShortestPathDirs(grid, { r: 0, c: 0 }, { r: 0, c: 2 }), null);
    assert.equal(computeShortestPath(grid, { r: 0, c: 0 }, { r: 0, c: 2 }), -1);

    // Defensive edge cases
    const invalidCases = [
      [grid, { r: 0, c: 1 }, { r: 0, c: 0 }], // start on wall
      [grid, { r: 0, c: 0 }, { r: 1, c: 1 }], // goal on wall
      [grid, { r: -1, c: 0 }, { r: 0, c: 0 }], // out of bounds
      [grid, { r: 0, c: 0 }, { r: 0, c: 9 }], // out of bounds
      [grid, { r: 0.5, c: 0 }, { r: 0, c: 0 }], // non-integer
      [[], { r: 0, c: 0 }, { r: 0, c: 0 }], // empty grid
      [null, { r: 0, c: 0 }, { r: 0, c: 0 }], // null grid
      [grid, null, { r: 0, c: 0 }], // null start
    ];

    for (const [g, s, t] of invalidCases) {
      const d = findShortestPathDirs(g, s, t);
      const len = computeShortestPath(g, s, t);
      assert.equal(d, null);
      assert.equal(len, -1);
      assert.equal(len, d ? d.length : -1);
    }
  });
});

describe('generateProceduralMaze', () => {
  it('generates 300 valid non-self-touching mazes across all move counts 2..7', () => {
    for (let moves = 2; moves <= 7; moves++) {
      const expectedSize = moves <= 3 ? 4 : moves <= 5 ? 5 : 6;
      const minTurns = moves <= 2 ? 0 : moves <= 4 ? 1 : 2;

      for (let i = 0; i < 50; i++) {
        const maze = generateProceduralMaze(moves);
        assert.equal(maze.targetMoves, moves);
        assert.equal(maze.width, expectedSize);
        assert.equal(maze.height, expectedSize);
        assert.equal(computeShortestPath(maze.grid, maze.start, maze.goal), moves);

        const bfsDirs = findShortestPathDirs(maze.grid, maze.start, maze.goal);
        assert.deepEqual(maze.solutionPath, bfsDirs);
        assertSingleNonSelfTouchingCorridor(maze, `proc(${moves})#${i}`);
        simulatePath(maze, maze.solutionPath, `proc(${moves})#${i}`);
        assert.ok(
          countTurns(maze.solutionPath) >= minTurns,
          `proc(${moves})#${i} must have >= ${minTurns} turns`
        );
      }
    }
  });

  it('guarantees exact BFS-valid fallback (including 7-move bug regression) and anti-repeat', () => {
    for (let moves = 2; moves <= 7; moves++) {
      const first = generateProceduralMaze(moves, { maxAttempts: 0 });
      assert.equal(first.targetMoves, moves);
      assert.equal(computeShortestPath(first.grid, first.start, first.goal), moves);
      assertSingleNonSelfTouchingCorridor(first, `fallback1(${moves})`);
      simulatePath(first, first.solutionPath, `fallback1(${moves})`);

      const second = generateProceduralMaze(moves, { maxAttempts: 0, previousMaze: first });
      assert.equal(second.targetMoves, moves);
      assert.equal(computeShortestPath(second.grid, second.start, second.goal), moves);
      assertSingleNonSelfTouchingCorridor(second, `fallback2(${moves})`);
      simulatePath(second, second.solutionPath, `fallback2(${moves})`);
      assert.notEqual(
        mazeSignature(second),
        mazeSignature(first),
        `fallback for ${moves} moves should provide a distinct alternate layout`
      );
    }
  });

  it('clamps invalid or out-of-range targetMoves safely into 2..7', () => {
    for (const raw of [0, 1, -5, NaN, undefined, null, '']) {
      const maze = generateProceduralMaze(raw);
      assert.equal(maze.targetMoves, 2);
      assert.equal(computeShortestPath(maze.grid, maze.start, maze.goal), 2);
    }
    for (const raw of [8, 12, 99]) {
      const maze = generateProceduralMaze(raw);
      assert.equal(maze.targetMoves, 7);
      assert.equal(computeShortestPath(maze.grid, maze.start, maze.goal), 7);
    }
    const rounded = generateProceduralMaze(4.6);
    assert.equal(rounded.targetMoves, 5);
    assert.equal(computeShortestPath(rounded.grid, rounded.start, rounded.goal), 5);
  });

  it('avoids consecutive duplicate layouts when previousMaze is supplied', () => {
    for (let moves = 2; moves <= 7; moves++) {
      let prev = generateProceduralMaze(moves);
      for (let i = 0; i < 30; i++) {
        const next = generateProceduralMaze(moves, { previousMaze: prev });
        assert.notEqual(
          mazeSignature(next),
          mazeSignature(prev),
          `consecutive shuffle repeat detected for ${moves} moves on iteration ${i}`
        );
        prev = next;
      }
    }
  });
});

describe('getMazeForLevel', () => {
  it('returns curated World Tour levels for auto mode L1..L15 and cycles cleanly for L16+', () => {
    for (let level = 1; level <= 15; level++) {
      const expected = CURATED_LEVELS[level - 1];
      const maze = getMazeForLevel(level, 'auto');
      assert.equal(maze.targetMoves, expected.targetMoves);
      assert.equal(maze.worldId, expected.worldId);
      assert.equal(computeShortestPath(maze.grid, maze.start, maze.goal), expected.targetMoves);
      simulatePath(maze, maze.solutionPath, `auto L${level}`);
    }

    const expectedPostCuratedMoves = [4, 5, 6, 7, 4, 5, 6, 7];
    const expectedPostCuratedWorlds = [
      'london',
      'london',
      'london',
      'san-francisco',
      'san-francisco',
      'san-francisco',
      'new-york',
      'new-york',
    ];
    for (let i = 0; i < expectedPostCuratedMoves.length; i++) {
      const level = 16 + i;
      const maze = getMazeForLevel(level, 'auto');
      assert.equal(maze.targetMoves, expectedPostCuratedMoves[i], `L${level} targetMoves`);
      assert.equal(maze.worldId, expectedPostCuratedWorlds[i], `L${level} worldId`);
      assert.equal(computeShortestPath(maze.grid, maze.start, maze.goal), maze.targetMoves);
    }
  });

  it('preserves exact targetMoves and avoids repeats when shuffling in auto mode', () => {
    for (let level = 1; level <= 15; level++) {
      const original = getMazeForLevel(level, 'auto');

      // Explicit shuffle call (as used by game.js #btn-new-maze)
      const shuffled = getMazeForLevel(level, 'auto', {
        forceProcedural: true,
        targetMoves: original.targetMoves,
        previousMaze: original,
      });
      assert.equal(shuffled.targetMoves, original.targetMoves, `L${level} shuffle targetMoves`);
      assert.equal(shuffled.worldId, original.worldId, `L${level} shuffle worldId`);
      assert.notEqual(mazeSignature(shuffled), mazeSignature(original), `L${level} distinct`);
      assert.equal(computeShortestPath(shuffled.grid, shuffled.start, shuffled.goal), original.targetMoves);

      // Minimal shuffle call ({ forceProcedural: true } only)
      const minimalShuffle = getMazeForLevel(level, 'auto', { forceProcedural: true });
      assert.equal(minimalShuffle.targetMoves, original.targetMoves);
      assert.notEqual(mazeSignature(minimalShuffle), mazeSignature(original));
    }
  });

  it('honors easy/medium/hard difficulty bands, explicit targetMoves, and worldId override', () => {
    for (let i = 0; i < 40; i++) {
      const easy = getMazeForLevel(1, 'easy');
      assert.ok(easy.targetMoves === 2 || easy.targetMoves === 3);
      assert.equal(easy.width, 4);

      const med = getMazeForLevel(1, 'medium');
      assert.ok(med.targetMoves === 4 || med.targetMoves === 5);
      assert.equal(med.width, 5);

      const hard = getMazeForLevel(1, 'hard');
      assert.ok(hard.targetMoves === 6 || hard.targetMoves === 7);
      assert.equal(hard.width, 6);
    }

    const explicit = getMazeForLevel(1, 'easy', { targetMoves: 7, worldId: 'north-pole' });
    assert.equal(explicit.targetMoves, 7);
    assert.equal(explicit.worldId, 'north-pole');

    const invalidWorld = getMazeForLevel(4, 'auto', { worldId: 'atlantis' });
    assert.equal(invalidWorld.worldId, 'san-francisco');
  });

  it('safely handles invalid levelNumber/difficultyMode and returns defensively cloned data', () => {
    for (const badLevel of [0, -3, NaN, null, undefined, '']) {
      const maze = getMazeForLevel(badLevel, 'unknown-mode');
      assert.equal(maze.targetMoves, CURATED_LEVELS[0].targetMoves);
      assert.equal(maze.worldId, 'london');
    }

    const first = getMazeForLevel(1, 'auto');
    first.grid[0][0] = 99;
    first.start.r = 99;
    first.goal.c = 99;
    first.solutionPath.push('up');

    const second = getMazeForLevel(1, 'auto');
    assert.equal(second.grid[0][0], 1);
    assert.equal(second.start.r, 1);
    assert.equal(second.goal.c, 2);
    assert.deepEqual(second.solutionPath, ['right', 'right']);
  });

  it('fuzzes getMazeForLevel and generateProceduralMaze with Symbol, Object.create(null), non-finite, extreme, prototype-property, and malformed previousMaze inputs', () => {
    const sym = Symbol('fuzz');
    const nullProto = Object.create(null);
    const badNumerics = [
      sym,
      nullProto,
      Infinity,
      -Infinity,
      NaN,
      -999,
      -1,
      0,
      999999,
      '__proto__',
      'constructor',
      'toString',
      '',
      '   ',
      {},
      [],
      true,
      false,
    ];
    const badModes = [
      sym,
      nullProto,
      '__proto__',
      'constructor',
      'toString',
      'impossible',
      null,
      undefined,
      123,
    ];
    const malformedPreviousMazes = [
      null,
      undefined,
      'not-an-object',
      123,
      sym,
      nullProto,
      { grid: null, start: { r: 0, c: 0 }, goal: { r: 0, c: 1 } },
      { grid: [null], start: { r: 0, c: 0 }, goal: { r: 0, c: 1 } },
      { grid: [[sym]], start: { r: 0, c: 0 }, goal: { r: 0, c: 1 } },
      { grid: [[nullProto]], start: { r: 0, c: 0 }, goal: { r: 0, c: 1 } },
      { grid: [[0, 0]], start: null, goal: { r: 0, c: 1 } },
      { grid: [[0, 0]], start: { r: 0, c: 0 }, goal: null },
      { grid: [[0, 0]], start: { r: sym, c: 0 }, goal: { r: 0, c: 1 } },
    ];

    for (const rawMoves of badNumerics) {
      const maze = generateProceduralMaze(rawMoves);
      assert.ok(maze.targetMoves >= 2 && maze.targetMoves <= 7);
      assert.equal(computeShortestPath(maze.grid, maze.start, maze.goal), maze.targetMoves);
      simulatePath(maze, maze.solutionPath, `fuzz proc(${String(typeof rawMoves)})`);
    }

    for (const badPrev of malformedPreviousMazes) {
      const proc = generateProceduralMaze(3, { previousMaze: badPrev });
      assert.equal(proc.targetMoves, 3);
      assert.equal(computeShortestPath(proc.grid, proc.start, proc.goal), 3);

      const lvl = getMazeForLevel(1, 'auto', {
        forceProcedural: true,
        previousMaze: badPrev,
      });
      assert.equal(lvl.targetMoves, 2);
      assert.equal(computeShortestPath(lvl.grid, lvl.start, lvl.goal), 2);
    }

    for (const rawLevel of badNumerics) {
      for (const mode of badModes) {
        const maze = getMazeForLevel(rawLevel, mode, {
          targetMoves: rawLevel,
          worldId: typeof mode === 'string' ? mode : undefined,
        });
        assert.ok(maze.targetMoves >= 2 && maze.targetMoves <= 7);
        assert.ok(Object.hasOwn(WORLDS, maze.worldId));
        assert.equal(computeShortestPath(maze.grid, maze.start, maze.goal), maze.targetMoves);
        simulatePath(maze, maze.solutionPath, `fuzz level(${typeof rawLevel},${typeof mode})`);
      }
    }
  });

  it('carves genuine dead-end forks in Challenge (hard) mode with tree topology and exact shortest path', () => {
    for (let i = 0; i < 40; i++) {
      const maze = getMazeForLevel(1, 'hard');
      assert.ok(maze.targetMoves === 6 || maze.targetMoves === 7);
      assert.equal(maze.hasForks, true, `hard maze #${i} must have forks`);
      assert.ok(maze.branchCount >= 1 && maze.branchCount <= 3);
      assert.equal(computeShortestPath(maze.grid, maze.start, maze.goal), maze.targetMoves);
      simulatePath(maze, maze.solutionPath, `hard fork #${i}`);

      // Verify tree topology: edges = vertices - 1 (connected, zero cycles/loops)
      let openCells = 0;
      let edgeEndpoints = 0;
      for (let r = 0; r < maze.height; r++) {
        for (let c = 0; c < maze.width; c++) {
          if (maze.grid[r][c] !== 0) continue;
          openCells++;
          for (const { dr, dc } of Object.values(DIR_DELTAS)) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < maze.height && nc >= 0 && nc < maze.width && maze.grid[nr][nc] === 0) {
              edgeEndpoints++;
            }
          }
        }
      }
      const edges = edgeEndpoints / 2;
      assert.ok(
        openCells > maze.targetMoves + 1,
        `hard maze #${i} must have extra dead-end cells beyond main corridor`
      );
      assert.equal(
        edges,
        openCells - 1,
        `hard maze #${i} must be an acyclic tree (edges=${edges}, vertices=${openCells})`
      );
    }
  });
});


