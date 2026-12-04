// Nonogram solver: exact line deduction (dynamic programming over block
// placements), constraint propagation to a fixed point, then depth-first
// search branching on the most constrained line. Work is budgeted by a
// deterministic counter of line solves, never by the clock, so two runs of
// the program on the same set write byte-identical answers.
//
// Input:  /input/<id>/puzzle.txt   "<width> <height>", then the block lengths
//         of every row top to bottom, then of every column left to right;
//         an empty line's clue is "0".
// Output: /output/<id>/solution.txt, one line per row of '#' and '.' cells.
// (MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR stand in for the mounts locally,
// the same convention the kit's starter uses.)
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

function parsePuzzle(text) {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0].split(' ').map(Number);
  const clue = (s) => {
    const t = s.trim();
    return t === '0' || t === '' ? [] : t.split(' ').map(Number);
  };
  const rows = [];
  const cols = [];
  for (let y = 0; y < height; y++) rows.push(clue(lines[1 + y]));
  for (let x = 0; x < width; x++) cols.push(clue(lines[1 + height + x]));
  return { width, height, rows, cols };
}

// ---------------------------------------------------------------------------
// Exact line solver
//
// solveLine writes into `out` every cell that all placements of the clue's
// blocks agree on, given the line's current cell states, and answers false
// when no placement fits. It uses a forward table (blocks placed from the
// left), a backward table (blocks placed from the right), and a difference
// array over every feasible placement's filled span, so it runs in
// O(blocks * length) time and never enumerates placements.
// ---------------------------------------------------------------------------

function makeLineScratch(maxLen, maxBlocks) {
  return {
    fwd: new Uint8Array((maxBlocks + 1) * (maxLen + 1)),
    bwd: new Uint8Array((maxBlocks + 1) * (maxLen + 2)),
    emptyPref: new Int32Array(maxLen + 1),
    filledPref: new Int32Array(maxLen + 1),
    fillMark: new Int32Array(maxLen + 1),
    canBeEmpty: new Uint8Array(maxLen),
  };
}

function solveLine(S, line, len, clue, out) {
  const k = clue.length;
  const ep = S.emptyPref;
  const fp = S.filledPref;
  ep[0] = 0;
  fp[0] = 0;
  for (let i = 0; i < len; i++) {
    ep[i + 1] = ep[i] + (line[i] === EMPTY ? 1 : 0);
    fp[i + 1] = fp[i] + (line[i] === FILLED ? 1 : 0);
  }
  const W1 = len + 1;
  const W2 = len + 2;
  const fwd = S.fwd;
  const bwd = S.bwd;

  // fwd[j][i]: the first j blocks fit inside cells [0, i).
  for (let i = 0; i <= len; i++) fwd[i] = fp[i] === 0 ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const blen = clue[j - 1];
    fwd[j * W1] = 0;
    for (let i = 1; i <= len; i++) {
      let ok = fwd[j * W1 + i - 1] === 1 && line[i - 1] !== FILLED;
      if (!ok) {
        const s = i - blen;
        if (s >= 0 && ep[i] - ep[s] === 0) {
          if (j === 1) ok = fwd[s] === 1;
          else ok = s >= 1 && line[s - 1] !== FILLED && fwd[(j - 1) * W1 + s - 1] === 1;
        }
      }
      fwd[j * W1 + i] = ok ? 1 : 0;
    }
  }
  if (fwd[k * W1 + len] !== 1) return false;

  // bwd[j][i]: blocks j..k-1 fit inside cells [i, len).
  for (let i = 0; i <= len; i++) bwd[k * W2 + i] = fp[len] - fp[i] === 0 ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const blen = clue[j];
    bwd[j * W2 + len] = 0;
    for (let i = len - 1; i >= 0; i--) {
      let ok = line[i] !== FILLED && bwd[j * W2 + i + 1] === 1;
      if (!ok) {
        const e = i + blen;
        if (e <= len && ep[e] - ep[i] === 0) {
          if (j === k - 1) ok = bwd[k * W2 + e] === 1;
          else ok = e < len && line[e] !== FILLED && bwd[(j + 1) * W2 + e + 1] === 1;
        }
      }
      bwd[j * W2 + i] = ok ? 1 : 0;
    }
  }

  // A cell can stay empty when some split of the blocks around it is feasible.
  const canBeEmpty = S.canBeEmpty;
  for (let c = 0; c < len; c++) {
    if (line[c] === FILLED) {
      canBeEmpty[c] = 0;
      continue;
    }
    let ok = 0;
    for (let j = 0; j <= k; j++) {
      if (fwd[j * W1 + c] === 1 && bwd[j * W2 + c + 1] === 1) {
        ok = 1;
        break;
      }
    }
    canBeEmpty[c] = ok;
  }

  // A cell can be filled when some feasible placement of some block covers it.
  const mark = S.fillMark;
  mark.fill(0, 0, len + 1);
  for (let j = 0; j < k; j++) {
    const blen = clue[j];
    for (let s = 0; s + blen <= len; s++) {
      const e = s + blen;
      if (ep[e] - ep[s] !== 0) continue;
      const left =
        j === 0 ? fwd[s] === 1 : s >= 1 && line[s - 1] !== FILLED && fwd[j * W1 + s - 1] === 1;
      if (!left) continue;
      const right =
        j === k - 1
          ? bwd[k * W2 + e] === 1
          : e < len && line[e] !== FILLED && bwd[(j + 1) * W2 + e + 1] === 1;
      if (!right) continue;
      mark[s]++;
      mark[e]--;
    }
  }
  let cover = 0;
  for (let c = 0; c < len; c++) {
    cover += mark[c];
    const canFill = cover > 0;
    const canEmpty = canBeEmpty[c] === 1;
    if (!canFill && !canEmpty) return false;
    out[c] = canFill && canEmpty ? UNKNOWN : canFill ? FILLED : EMPTY;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Propagation
//
// A state is the grid plus, for speed, the count of unknown cells in every
// row and column and overall. propagate() re-solves every dirty line until
// no line changes; a changed cell dirties its crossing line.
// ---------------------------------------------------------------------------

function makeContext(puzzle) {
  const { width, height, rows, cols } = puzzle;
  let maxBlocks = 0;
  for (const c of rows) maxBlocks = Math.max(maxBlocks, c.length);
  for (const c of cols) maxBlocks = Math.max(maxBlocks, c.length);
  return {
    puzzle,
    scratch: makeLineScratch(Math.max(width, height), maxBlocks),
    lineCells: new Int8Array(Math.max(width, height)),
    lineOut: new Int8Array(Math.max(width, height)),
    rowDirty: new Uint8Array(height),
    colDirty: new Uint8Array(width),
    stack: new Int32Array(width + height),
  };
}

function freshState(ctx) {
  const { width, height } = ctx.puzzle;
  return {
    grid: new Int8Array(width * height),
    rowUnknown: new Int32Array(height).fill(width),
    colUnknown: new Int32Array(width).fill(height),
    unknown: width * height,
  };
}

function copyState(ctx, st) {
  return {
    grid: st.grid.slice(),
    rowUnknown: st.rowUnknown.slice(),
    colUnknown: st.colUnknown.slice(),
    unknown: st.unknown,
  };
}

function setCell(ctx, st, idx, value) {
  const { width } = ctx.puzzle;
  if (st.grid[idx] !== UNKNOWN) return;
  st.grid[idx] = value;
  st.unknown--;
  st.rowUnknown[(idx / width) | 0]--;
  st.colUnknown[idx % width]--;
}

// seedCell < 0: every line starts dirty. Otherwise only that cell's two lines.
// Returns 'solved' | 'stuck' | 'contradiction' | 'budget'.
function propagate(ctx, st, seedCell, budget) {
  const { width: W, height: H, rows, cols } = ctx.puzzle;
  const rowDirty = ctx.rowDirty;
  const colDirty = ctx.colDirty;
  const stack = ctx.stack;
  rowDirty.fill(0);
  colDirty.fill(0);
  let sp = 0;
  if (seedCell < 0) {
    for (let y = 0; y < H; y++) {
      rowDirty[y] = 1;
      stack[sp++] = y;
    }
    for (let x = 0; x < W; x++) {
      colDirty[x] = 1;
      stack[sp++] = H + x;
    }
  } else {
    const y = (seedCell / W) | 0;
    const x = seedCell % W;
    rowDirty[y] = 1;
    stack[sp++] = y;
    colDirty[x] = 1;
    stack[sp++] = H + x;
  }
  const lineOut = ctx.lineOut;
  while (sp > 0) {
    const code = stack[--sp];
    if (code < H) {
      const y = code;
      if (!rowDirty[y]) continue;
      rowDirty[y] = 0;
      if (st.rowUnknown[y] === 0) continue;
      if (++budget.used > budget.limit) return 'budget';
      const line = st.grid.subarray(y * W, (y + 1) * W);
      if (!solveLine(ctx.scratch, line, W, rows[y], lineOut)) return 'contradiction';
      const base = y * W;
      for (let x = 0; x < W; x++) {
        const v = lineOut[x];
        if (v !== UNKNOWN && st.grid[base + x] === UNKNOWN) {
          st.grid[base + x] = v;
          st.unknown--;
          st.rowUnknown[y]--;
          st.colUnknown[x]--;
          if (!colDirty[x]) {
            colDirty[x] = 1;
            stack[sp++] = H + x;
          }
        }
      }
    } else {
      const x = code - H;
      if (!colDirty[x]) continue;
      colDirty[x] = 0;
      if (st.colUnknown[x] === 0) continue;
      if (++budget.used > budget.limit) return 'budget';
      const line = ctx.lineCells;
      for (let y = 0; y < H; y++) line[y] = st.grid[y * W + x];
      if (!solveLine(ctx.scratch, line, H, cols[x], lineOut)) return 'contradiction';
      for (let y = 0; y < H; y++) {
        const v = lineOut[y];
        if (v !== UNKNOWN && st.grid[y * W + x] === UNKNOWN) {
          st.grid[y * W + x] = v;
          st.unknown--;
          st.rowUnknown[y]--;
          st.colUnknown[x]--;
          if (!rowDirty[y]) {
            rowDirty[y] = 1;
            stack[sp++] = y;
          }
        }
      }
    }
  }
  return st.unknown === 0 ? 'solved' : 'stuck';
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

// The branch cell: the first unknown cell of the line (row or column) that
// has the fewest unknown cells left, rows winning ties.
function branchCell(ctx, st) {
  const { width: W, height: H } = ctx.puzzle;
  let bestCount = Infinity;
  let bestRow = -1;
  let bestCol = -1;
  for (let y = 0; y < H; y++) {
    const n = st.rowUnknown[y];
    if (n > 0 && n < bestCount) {
      bestCount = n;
      bestRow = y;
      bestCol = -1;
    }
  }
  for (let x = 0; x < W; x++) {
    const n = st.colUnknown[x];
    if (n > 0 && n < bestCount) {
      bestCount = n;
      bestRow = -1;
      bestCol = x;
    }
  }
  if (bestRow >= 0) {
    const base = bestRow * W;
    for (let x = 0; x < W; x++) if (st.grid[base + x] === UNKNOWN) return base + x;
  } else if (bestCol >= 0) {
    for (let y = 0; y < H; y++) if (st.grid[y * W + bestCol] === UNKNOWN) return y * W + bestCol;
  }
  return -1;
}

function verify(ctx, grid) {
  const { width: W, height: H, rows, cols } = ctx.puzzle;
  const clueOf = (get, n) => {
    const out = [];
    let run = 0;
    for (let i = 0; i < n; i++) {
      if (get(i) === FILLED) run++;
      else if (run > 0) {
        out.push(run);
        run = 0;
      }
    }
    if (run > 0) out.push(run);
    return out;
  };
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  for (let y = 0; y < H; y++) {
    if (!same(clueOf((x) => grid[y * W + x], W), rows[y])) return false;
  }
  for (let x = 0; x < W; x++) {
    if (!same(clueOf((y) => grid[y * W + x], H), cols[x])) return false;
  }
  return true;
}

// Solves one puzzle within the given line-solve budget. On success returns
// { solved: true, grid }; otherwise { solved: false, grid } where grid is the
// root's propagated state (unknowns become '.' in the answer file).
function solvePuzzle(puzzle, budgetLimit) {
  const ctx = makeContext(puzzle);
  const budget = { used: 0, limit: budgetLimit };
  const root = freshState(ctx);
  const first = propagate(ctx, root, -1, budget);
  const fallback = root.grid.slice();
  if (first === 'solved') return { solved: true, grid: root.grid, used: budget.used };
  if (first !== 'stuck') return { solved: false, grid: fallback, used: budget.used };

  // Try the majority value first: the drawn density decides which that is.
  let filledCells = 0;
  for (const clue of puzzle.rows) for (const b of clue) filledCells += b;
  const order =
    filledCells * 2 >= puzzle.width * puzzle.height ? [FILLED, EMPTY] : [EMPTY, FILLED];
  const stack = [{ st: root, cell: branchCell(ctx, root), stage: 0 }];
  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    if (frame.stage >= 2 || frame.cell < 0) {
      stack.pop();
      continue;
    }
    const value = order[frame.stage];
    frame.stage++;
    const child = copyState(ctx, frame.st);
    setCell(ctx, child, frame.cell, value);
    const r = propagate(ctx, child, frame.cell, budget);
    if (r === 'budget') return { solved: false, grid: fallback, used: budget.used };
    if (r === 'contradiction') continue;
    if (r === 'solved') {
      if (verify(ctx, child.grid)) return { solved: true, grid: child.grid, used: budget.used };
      continue;
    }
    stack.push({ st: child, cell: branchCell(ctx, child), stage: 0 });
  }
  return { solved: false, grid: fallback, used: budget.used };
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

// Line-solve budgets: a per-puzzle cap by grid area, inside one shared pool
// for the whole set, so the total work of a run is bounded by a fixed count
// whatever the drawn set holds.
function puzzleCap(area) {
  if (area <= 1000) return 120000;
  if (area <= 2600) return 380000;
  return 750000;
}
const POOL = 1050000;

function gridText(puzzle, grid) {
  const { width: W, height: H } = puzzle;
  const lines = [];
  for (let y = 0; y < H; y++) {
    let s = '';
    for (let x = 0; x < W; x++) s += grid[y * W + x] === FILLED ? '#' : '.';
    lines.push(s);
  }
  return lines.join('\n') + '\n';
}

function answerOne(inputDir, outputDir, id, pool) {
  const text = readFileSync(join(inputDir, id, 'puzzle.txt'), 'utf8');
  const puzzle = parsePuzzle(text);
  const cap = Math.min(puzzleCap(puzzle.width * puzzle.height), pool.left);
  const { grid, used } = solvePuzzle(puzzle, cap);
  pool.left -= used;
  mkdirSync(join(outputDir, id), { recursive: true });
  writeFileSync(join(outputDir, id, 'solution.txt'), gridText(puzzle, grid));
}

function main() {
  const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const pool = { left: POOL };
  for (const id of readdirSync(inputDir).sort()) {
    try {
      answerOne(inputDir, outputDir, id, pool);
    } catch {
      // Whatever went wrong, still leave a format-valid answer behind.
      try {
        const head = readFileSync(join(inputDir, id, 'puzzle.txt'), 'utf8')
          .split('\n')[0]
          .split(' ')
          .map(Number);
        const [w, h] = head;
        mkdirSync(join(outputDir, id), { recursive: true });
        writeFileSync(
          join(outputDir, id, 'solution.txt'),
          Array.from({ length: h }, () => '.'.repeat(w)).join('\n') + '\n',
        );
      } catch {
        // Nothing more can be done for this instance.
      }
    }
  }
}

main();
