/**
 * Curated World Tour levels and BFS-verified procedural short-maze generator
 * for Little Steps Maze.
 *
 * Every maze is a clean, non-self-touching corridor surrounded by solid walls
 * so a 3–4-year-old can visually trace the path and count the exact moves needed.
 *
 * Grid legend:
 *   '#' = wall (1)
 *   '.' = open path (0)
 *   'S' = start (0)
 *   'G' = goal (0)
 */

import { WORLDS, getWorldForLevel } from './themes.js';

const MIN_MOVES = 2;
const MAX_MOVES = 7;

const VALID_DIFFICULTIES = new Set(['auto', 'easy', 'medium', 'hard']);

const DIRS = Object.freeze([
  Object.freeze({ name: 'up', dr: -1, dc: 0 }),
  Object.freeze({ name: 'down', dr: 1, dc: 0 }),
  Object.freeze({ name: 'left', dr: 0, dc: -1 }),
  Object.freeze({ name: 'right', dr: 0, dc: 1 }),
]);

/**
 * 15 handcrafted World Tour levels:
 * 3 levels per world across London, San Francisco, New York, Singapore, and North Pole,
 * strictly progressing 2 -> 3 -> 4 -> 5 -> 6 -> 7 moves.
 */
export const CURATED_LEVELS = Object.freeze([
  // World 1: London (Levels 1–3) — 4x4, 2 -> 2 -> 3 moves
  Object.freeze({
    level: 1,
    worldId: 'london',
    targetMoves: 2,
    rows: Object.freeze([
      '####',
      'S.G#',
      '####',
      '####',
    ]),
  }),
  Object.freeze({
    level: 2,
    worldId: 'london',
    targetMoves: 2,
    rows: Object.freeze([
      '####',
      '#S.#',
      '##G#',
      '####',
    ]),
  }),
  Object.freeze({
    level: 3,
    worldId: 'london',
    targetMoves: 3,
    rows: Object.freeze([
      '####',
      '##G#',
      'S..#',
      '####',
    ]),
  }),

  // World 2: San Francisco (Levels 4–6) — 4x4 -> 5x5, 3 -> 3 -> 4 moves
  Object.freeze({
    level: 4,
    worldId: 'san-francisco',
    targetMoves: 3,
    rows: Object.freeze([
      '#S##',
      '#..#',
      '##G#',
      '####',
    ]),
  }),
  Object.freeze({
    level: 5,
    worldId: 'san-francisco',
    targetMoves: 3,
    rows: Object.freeze([
      '####',
      '#G##',
      '#..S',
      '####',
    ]),
  }),
  Object.freeze({
    level: 6,
    worldId: 'san-francisco',
    targetMoves: 4,
    rows: Object.freeze([
      '#####',
      'S..##',
      '##.G#',
      '#####',
      '#####',
    ]),
  }),

  // World 3: New York (Levels 7–9) — 5x5, 4 -> 4 -> 5 moves
  Object.freeze({
    level: 7,
    worldId: 'new-york',
    targetMoves: 4,
    rows: Object.freeze([
      '#####',
      '###G#',
      '#...#',
      '#S###',
      '#####',
    ]),
  }),
  Object.freeze({
    level: 8,
    worldId: 'new-york',
    targetMoves: 4,
    rows: Object.freeze([
      '#####',
      '##.S#',
      '##.##',
      '#G.##',
      '#####',
    ]),
  }),
  Object.freeze({
    level: 9,
    worldId: 'new-york',
    targetMoves: 5,
    rows: Object.freeze([
      '#####',
      'S.###',
      '#.###',
      '#..G#',
      '#####',
    ]),
  }),

  // World 4: Singapore (Levels 10–12) — 5x5 -> 6x6, 5 -> 5 -> 6 moves
  Object.freeze({
    level: 10,
    worldId: 'singapore',
    targetMoves: 5,
    rows: Object.freeze([
      '#G###',
      '#..##',
      '##.##',
      '#S.##',
      '#####',
    ]),
  }),
  Object.freeze({
    level: 11,
    worldId: 'singapore',
    targetMoves: 5,
    rows: Object.freeze([
      '#####',
      '#..S#',
      '#.###',
      '#.G##',
      '#####',
    ]),
  }),
  Object.freeze({
    level: 12,
    worldId: 'singapore',
    targetMoves: 6,
    rows: Object.freeze([
      '######',
      'S..###',
      '##.###',
      '##..##',
      '###G##',
      '######',
    ]),
  }),

  // World 5: North Pole (Levels 13–15) — 6x6, 6 -> 7 -> 7 moves
  Object.freeze({
    level: 13,
    worldId: 'north-pole',
    targetMoves: 6,
    rows: Object.freeze([
      '######',
      '#.G###',
      '#.####',
      '#...##',
      '###S##',
      '######',
    ]),
  }),
  Object.freeze({
    level: 14,
    worldId: 'north-pole',
    targetMoves: 7,
    rows: Object.freeze([
      '######',
      '#S..##',
      '###.##',
      '#...##',
      '#G####',
      '######',
    ]),
  }),
  Object.freeze({
    level: 15,
    worldId: 'north-pole',
    targetMoves: 7,
    rows: Object.freeze([
      '######',
      '##G.##',
      '###.##',
      '#S#.##',
      '#...##',
      '######',
    ]),
  }),
]);

/**
 * Two distinct BFS-verified fallback templates per move count (2..7).
 * Guarantees an exact-length valid corridor even if random search exhausts attempts
 * AND still avoids repeating the previous maze layout.
 */
const FALLBACK_TEMPLATES = Object.freeze({
  2: Object.freeze([CURATED_LEVELS[0].rows, CURATED_LEVELS[1].rows]),
  3: Object.freeze([CURATED_LEVELS[2].rows, CURATED_LEVELS[4].rows]),
  4: Object.freeze([CURATED_LEVELS[5].rows, CURATED_LEVELS[6].rows]),
  5: Object.freeze([CURATED_LEVELS[8].rows, CURATED_LEVELS[10].rows]),
  6: Object.freeze([CURATED_LEVELS[11].rows, CURATED_LEVELS[12].rows]),
  7: Object.freeze([CURATED_LEVELS[13].rows, CURATED_LEVELS[14].rows]),
});

function safeFiniteNumber(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : NaN;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return NaN;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : NaN;
  }
  return NaN;
}

function clampTargetMoves(raw) {
  const num = safeFiniteNumber(raw);
  if (!Number.isFinite(num)) return MIN_MOVES;
  return Math.max(MIN_MOVES, Math.min(MAX_MOVES, Math.round(num)));
}

function getMazeSignature(maze) {
  if (
    !maze ||
    typeof maze !== 'object' ||
    !Array.isArray(maze.grid) ||
    !maze.grid.every(
      (row) => Array.isArray(row) && row.every((cell) => typeof cell === 'number' || typeof cell === 'string')
    ) ||
    !maze.start ||
    typeof maze.start !== 'object' ||
    !maze.goal ||
    typeof maze.goal !== 'object' ||
    !Number.isInteger(maze.start.r) ||
    !Number.isInteger(maze.start.c) ||
    !Number.isInteger(maze.goal.r) ||
    !Number.isInteger(maze.goal.c)
  ) {
    return null;
  }
  const rows = maze.grid.map((row) => row.join('')).join('|');
  return `${maze.start.r},${maze.start.c}->${maze.goal.r},${maze.goal.c}:${rows}`;
}

/**
 * Compute the exact shortest path direction sequence from start to goal via BFS.
 * Returns an array of 'up' | 'down' | 'left' | 'right', or null if unreachable/invalid.
 */
export function findShortestPathDirs(grid, start, goal) {
  if (!Array.isArray(grid) || grid.length === 0) return null;
  const height = grid.length;
  const width = Array.isArray(grid[0]) ? grid[0].length : 0;
  if (width === 0) return null;
  if (!start || !goal) return null;
  if (
    !Number.isInteger(start.r) ||
    !Number.isInteger(start.c) ||
    !Number.isInteger(goal.r) ||
    !Number.isInteger(goal.c)
  ) {
    return null;
  }
  if (
    start.r < 0 ||
    start.r >= height ||
    start.c < 0 ||
    start.c >= width ||
    goal.r < 0 ||
    goal.r >= height ||
    goal.c < 0 ||
    goal.c >= width
  ) {
    return null;
  }
  if (grid[start.r]?.[start.c] !== 0 || grid[goal.r]?.[goal.c] !== 0) {
    return null;
  }
  if (start.r === goal.r && start.c === goal.c) {
    return [];
  }

  const visited = Array.from({ length: height }, () => Array(width).fill(false));
  const parent = Array.from({ length: height }, () => Array(width).fill(null));
  const queue = [{ r: start.r, c: start.c }];
  let head = 0;
  visited[start.r][start.c] = true;

  while (head < queue.length) {
    const cur = queue[head++];
    if (cur.r === goal.r && cur.c === goal.c) {
      const dirs = [];
      let node = cur;
      while (node.r !== start.r || node.c !== start.c) {
        const prev = parent[node.r][node.c];
        dirs.push(prev.dir);
        node = { r: prev.r, c: prev.c };
      }
      dirs.reverse();
      return dirs;
    }

    for (const d of DIRS) {
      const nr = cur.r + d.dr;
      const nc = cur.c + d.dc;
      if (
        nr >= 0 &&
        nr < height &&
        nc >= 0 &&
        nc < width &&
        !visited[nr][nc] &&
        grid[nr]?.[nc] === 0
      ) {
        visited[nr][nc] = true;
        parent[nr][nc] = { r: cur.r, c: cur.c, dir: d.name };
        queue.push({ r: nr, c: nc });
      }
    }
  }

  return null;
}

/**
 * Compute shortest path length using BFS. Returns integer step count or -1 if unreachable/invalid.
 */
export function computeShortestPath(grid, start, goal) {
  const dirs = findShortestPathDirs(grid, start, goal);
  return dirs === null ? -1 : dirs.length;
}

/**
 * Parse a string-array level into a fresh, mutable structured maze object verified by BFS.
 */
function parseLevel(rows, worldId) {
  const height = rows.length;
  const width = rows[0].length;
  let start = null;
  let goal = null;

  const grid = rows.map((row, r) =>
    row.split('').map((ch, c) => {
      if (ch === 'S') {
        start = { r, c };
        return 0;
      }
      if (ch === 'G') {
        goal = { r, c };
        return 0;
      }
      return ch === '#' ? 1 : 0;
    })
  );

  const solutionPath = findShortestPathDirs(grid, start, goal) || [];
  const maze = {
    grid,
    width,
    height,
    start,
    goal,
    targetMoves: solutionPath.length,
    solutionPath,
  };

  if (worldId !== undefined) {
    maze.worldId = worldId;
  }

  return maze;
}

/**
 * Carve 1..maxBranches short dead-end fork branches off interior cells of `mainPath`.
 * Every newly carved cell must touch ONLY its single parent cell (`openNeighbors === 1`),
 * guaranteeing zero loops, zero shortcuts, and a unique shortest path from start to goal.
 */
function carveDeadEndBranches(grid, mainPath, { maxBranches = 3, maxBranchLen = 2 } = {}) {
  const height = grid.length;
  const width = grid[0].length;
  if (!Array.isArray(mainPath) || mainPath.length < 3) return 0;

  // Candidate fork origins: start + interior corridor cells (never the goal tile itself)
  const origins = mainPath.slice(0, mainPath.length - 1).slice();
  // Shuffle origins so forks appear in varied spots along the route
  for (let i = origins.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [origins[i], origins[j]] = [origins[j], origins[i]];
  }

  let branchesCarved = 0;

  for (const origin of origins) {
    if (branchesCarved >= maxBranches) break;

    const shuffledDirs = DIRS.slice();
    for (let i = shuffledDirs.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffledDirs[i], shuffledDirs[j]] = [shuffledDirs[j], shuffledDirs[i]];
    }

    const firstDir = shuffledDirs.find((d) => {
      const nr = origin.r + d.dr;
      const nc = origin.c + d.dc;
      if (nr < 0 || nr >= height || nc < 0 || nc >= width) return false;
      if (grid[nr][nc] === 0) return false;
      let openNeighbors = 0;
      for (const nd of DIRS) {
        const ar = nr + nd.dr;
        const ac = nc + nd.dc;
        if (ar >= 0 && ar < height && ac >= 0 && ac < width && grid[ar][ac] === 0) {
          openNeighbors++;
        }
      }
      return openNeighbors === 1;
    });

    if (!firstDir) continue;

    let cur = { r: origin.r + firstDir.dr, c: origin.c + firstDir.dc };
    grid[cur.r][cur.c] = 0;
    branchesCarved++;

    // Optionally extend the dead end by 1 more tile so it looks like a convincing fork
    const targetLen = 1 + Math.floor(Math.random() * maxBranchLen);
    for (let step = 1; step < targetLen; step++) {
      const nextCandidates = DIRS.filter((d) => {
        const nr = cur.r + d.dr;
        const nc = cur.c + d.dc;
        if (nr < 0 || nr >= height || nc < 0 || nc >= width) return false;
        if (grid[nr][nc] === 0) return false;
        let openNeighbors = 0;
        for (const nd of DIRS) {
          const ar = nr + nd.dr;
          const ac = nc + nd.dc;
          if (ar >= 0 && ar < height && ac >= 0 && ac < width && grid[ar][ac] === 0) {
            openNeighbors++;
          }
        }
        return openNeighbors === 1;
      });
      if (nextCandidates.length === 0) break;
      const chosen = nextCandidates[Math.floor(Math.random() * nextCandidates.length)];
      cur = { r: cur.r + chosen.dr, c: cur.c + chosen.dc };
      grid[cur.r][cur.c] = 0;
    }
  }

  return branchesCarved;
}

/**
 * Procedurally generate a clean, non-self-touching corridor maze
 * with an exact BFS shortest path of `targetMoves` steps (clamped to 2..7).
 * When `options.withForks` is true (Challenge / hard mode), carves 1–3 short
 * dead-end fork branches off the main path while preserving a unique shortest path.
 */
export function generateProceduralMaze(targetMoves, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const moves = clampTargetMoves(targetMoves);
  const size = moves <= 3 ? 4 : moves <= 5 ? 5 : 6;
  const minTurns = moves <= 2 ? 0 : moves <= 4 ? 1 : 2;
  const withForks = Boolean(opts.withForks);
  const maxAttempts =
    Number.isInteger(opts.maxAttempts) && opts.maxAttempts >= 0 ? opts.maxAttempts : 250;
  const avoidSig =
    typeof opts.avoidSignature === 'string'
      ? opts.avoidSignature
      : opts.previousMaze
        ? getMazeSignature(opts.previousMaze)
        : null;

  let matchingBackup = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const grid = Array.from({ length: size }, () => Array(size).fill(1));
    const start = {
      r: Math.floor(Math.random() * size),
      c: Math.floor(Math.random() * size),
    };
    const path = [start];
    grid[start.r][start.c] = 0;

    let turns = 0;
    let lastDir = null;
    let stuck = false;

    for (let step = 0; step < moves; step++) {
      const cur = path[path.length - 1];
      const candidates = DIRS.filter((d) => {
        const nr = cur.r + d.dr;
        const nc = cur.c + d.dc;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) return false;
        if (grid[nr][nc] === 0) return false;

        // Ensure the new cell only touches the current cell (no shortcuts or loops)
        let openNeighbors = 0;
        for (const nd of DIRS) {
          const ar = nr + nd.dr;
          const ac = nc + nd.dc;
          if (ar >= 0 && ar < size && ac >= 0 && ac < size && grid[ar][ac] === 0) {
            openNeighbors++;
          }
        }
        return openNeighbors === 1;
      });

      if (candidates.length === 0) {
        stuck = true;
        break;
      }

      // Gently encourage turns on longer levels so mazes feel varied and interesting
      let chosen;
      if (lastDir && turns < minTurns) {
        const turning = candidates.filter((d) => d.name !== lastDir);
        const pool = turning.length > 0 && Math.random() < 0.72 ? turning : candidates;
        chosen = pool[Math.floor(Math.random() * pool.length)];
      } else {
        chosen = candidates[Math.floor(Math.random() * candidates.length)];
      }

      if (lastDir && chosen.name !== lastDir) {
        turns++;
      }
      lastDir = chosen.name;

      const next = { r: cur.r + chosen.dr, c: cur.c + chosen.dc };
      grid[next.r][next.c] = 0;
      path.push(next);
    }

    if (!stuck && turns >= minTurns) {
      const goal = path[path.length - 1];
      let branchCount = 0;
      if (withForks) {
        branchCount = carveDeadEndBranches(grid, path, { maxBranches: 3, maxBranchLen: 2 });
        if (branchCount < 1) {
          continue;
        }
      }
      const solutionPath = findShortestPathDirs(grid, start, goal);
      if (solutionPath && solutionPath.length === moves) {
        const candidate = {
          grid,
          width: size,
          height: size,
          start,
          goal,
          targetMoves: moves,
          solutionPath,
          hasForks: branchCount > 0,
          branchCount,
        };
        if (avoidSig && getMazeSignature(candidate) === avoidSig) {
          if (!matchingBackup) matchingBackup = candidate;
          continue;
        }
        return candidate;
      }
    }
  }

  // Guaranteed BFS-verified fallback table for EVERY move count 2..7
  const templates = FALLBACK_TEMPLATES[moves] || FALLBACK_TEMPLATES[MIN_MOVES];
  for (const rows of templates) {
    const parsed = parseLevel(rows);
    if (withForks) {
      const mainPath = [parsed.start];
      let r = parsed.start.r;
      let c = parsed.start.c;
      for (const dir of parsed.solutionPath) {
        const d = DIRS.find((entry) => entry.name === dir);
        r += d.dr;
        c += d.dc;
        mainPath.push({ r, c });
      }
      const branchCount = carveDeadEndBranches(parsed.grid, mainPath, {
        maxBranches: 2,
        maxBranchLen: 2,
      });
      parsed.hasForks = branchCount > 0;
      parsed.branchCount = branchCount;
    }
    if (!avoidSig || getMazeSignature(parsed) !== avoidSig) {
      return parsed;
    }
  }

  return matchingBackup || parseLevel(templates[0]);
}

function autoTargetMovesForLevel(normalizedLevel) {
  if (normalizedLevel <= CURATED_LEVELS.length) {
    return CURATED_LEVELS[normalizedLevel - 1].targetMoves;
  }
  // Clean repeating 4 -> 5 -> 6 -> 7 cycle after the 15 curated levels
  return 4 + ((normalizedLevel - CURATED_LEVELS.length - 1) % 4);
}

/**
 * Pick the maze for `levelNumber` (1-indexed) and `difficultyMode` ('auto' | 'easy' | 'medium' | 'hard').
 * Supports optional overrides: `{ forceProcedural, targetMoves, worldId, avoidSignature, previousMaze }`.
 */
export function getMazeForLevel(levelNumber, difficultyMode = 'auto', options = {}) {
  const opts = options && typeof options === 'object' ? options : {};

  const num = safeFiniteNumber(levelNumber);
  const normalizedLevel = Number.isFinite(num) && num >= 1 ? Math.floor(num) : 1;

  const mode = VALID_DIFFICULTIES.has(difficultyMode) ? difficultyMode : 'auto';

  const resolvedWorldId =
    typeof opts.worldId === 'string' && Object.hasOwn(WORLDS, opts.worldId)
      ? opts.worldId
      : getWorldForLevel(normalizedLevel).id;

  const explicitNum = safeFiniteNumber(opts.targetMoves);
  const explicitMoves = Number.isFinite(explicitNum) ? clampTargetMoves(explicitNum) : null;

  let avoidSignature =
    typeof opts.avoidSignature === 'string'
      ? opts.avoidSignature
      : opts.previousMaze
        ? getMazeSignature(opts.previousMaze)
        : null;

  // Curated fast path for Levels 1..15 in auto mode
  if (
    mode === 'auto' &&
    !opts.forceProcedural &&
    explicitMoves === null &&
    normalizedLevel <= CURATED_LEVELS.length
  ) {
    const entry = CURATED_LEVELS[normalizedLevel - 1];
    return parseLevel(entry.rows, resolvedWorldId);
  }

  // Determine target move count for procedural generation
  let target;
  if (explicitMoves !== null) {
    target = explicitMoves;
  } else if (mode === 'auto') {
    target = autoTargetMovesForLevel(normalizedLevel);
  } else if (mode === 'easy') {
    target = Math.random() < 0.45 ? 2 : 3;
  } else if (mode === 'medium') {
    target = Math.random() < 0.5 ? 4 : 5;
  } else {
    target = Math.random() < 0.5 ? 6 : 7;
  }

  // Avoid repeating the curated layout when shuffling a curated level without previousMaze
  if (
    !avoidSignature &&
    mode === 'auto' &&
    opts.forceProcedural &&
    normalizedLevel <= CURATED_LEVELS.length
  ) {
    avoidSignature = getMazeSignature(parseLevel(CURATED_LEVELS[normalizedLevel - 1].rows));
  }

  const withForks = opts.withForks !== undefined ? Boolean(opts.withForks) : mode === 'hard';
  const maze = generateProceduralMaze(target, { avoidSignature, withForks });
  return {
    ...maze,
    worldId: resolvedWorldId,
  };
}
