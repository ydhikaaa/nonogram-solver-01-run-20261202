# Nonogram Solver — Exact Line Deduction + Search

[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/ydhikaaa/nonogram-solver-01-run-20261202/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/ydhikaaa/nonogram-solver-01-run-20261202/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

An original nonogram (paint-by-numbers) solver built for make.fun's **Build the best nonogram solver** bounty. One program answers a whole drawn set of puzzles: it reads each instance's `puzzle.txt` (width and height, then the block lengths of every row and column) and writes a `solution.txt` grid of `#` and `.` cells that satisfies every clue.

## How it works

```sh
node main.ts
```

The solver never guesses first and hopes. It squeezes each puzzle with logic before it searches:

- **Exact line deduction.** For every row and column, a dynamic-programming pass over block placements (forward table, backward table, and a difference array over every feasible placement's filled span) computes exactly the cells that *all* placements agree on. It runs in O(blocks × length) per line and never enumerates placements.
- **Constraint propagation.** Deduced cells feed the crossing lines, which are re-solved until the whole grid reaches a fixed point.
- **Depth-first search.** Only when propagation stalls does the solver branch, on the most constrained line, with the same exact machinery checking each branch.
- **Deterministic budget.** Work is metered by a counter of line solves, never by the clock, so two runs of the program on the same set write byte-identical answers — a hard requirement when a set of ten puzzles shares one 60-second wall.

On the kit's practice set the solver scores **500,000 of 1,000,000** (5 of 10 instances fully solved), 2.5× the house baseline `line-guess 1.0.0` (200,000) that an entry must beat to take a place.

## Layout

- `main.ts` — the solver (the entry program; Node 22, no dependencies)
- `tests/` — a local generator and runner used while developing it

## Input / output

- Input: `/input/<id>/puzzle.txt` — `"<width> <height>"`, then the block lengths of every row top to bottom, then of every column left to right; an empty line's clue is `0`.
- Output: `/output/<id>/solution.txt` — one line per row of `#` and `.` cells.
