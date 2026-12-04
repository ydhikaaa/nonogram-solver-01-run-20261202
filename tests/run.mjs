// Test harness for the nonogram solver (NOT part of the entry).
// Usage: node tests/run.mjs [inputDir] [referenceDir]
//   defaults: the kit's practice input + reference.
// Runs the entry once per instance (timed), then twice on the whole set,
// diffs the two full runs for determinism, and scores with the kit scorer.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const NODE = process.env.NODE_BIN ?? '/home/hatch/workspace/tools/node22/bin/node';
const KIT = '/home/hatch/workspace/makefun/kits19/nonogram-solver-01-run-20261202-kit';
const ENTRY = '/home/hatch/workspace/makefun/nonogram-build/main.ts';
const inputDir = process.argv[2] ?? join(KIT, 'practice/input');
const referenceDir = process.argv[3] ?? join(KIT, 'practice/reference');
const WORK = '/tmp/nonogram-test';
rmSync(WORK, { recursive: true, force: true });
mkdirSync(WORK, { recursive: true });

function runEntry(inDir, outDir) {
  const t0 = performance.now();
  execFileSync(NODE, [ENTRY], {
    env: { ...process.env, MAKEFUN_INPUT_DIR: inDir, MAKEFUN_OUTPUT_DIR: outDir },
    stdio: 'pipe',
  });
  return performance.now() - t0;
}

function score(outDir, tag) {
  const scoresDir = join(WORK, 'scores-' + tag);
  execFileSync(NODE, [join(KIT, 'program/scorer/score.ts')], {
    env: {
      ...process.env,
      MAKEFUN_OUTPUT_DIR: outDir,
      MAKEFUN_REFERENCE_DIR: referenceDir,
      MAKEFUN_SCORES_DIR: scoresDir,
    },
    stdio: 'pipe',
  });
  return JSON.parse(
    execFileSync('cat', [join(scoresDir, 'scores.json')]).toString(),
  );
}

// Per-instance runs (timed individually).
const ids = readdirSync(inputDir).sort();
const perInstance = {};
for (const id of ids) {
  const oneIn = join(WORK, 'one-in-' + id);
  const oneOut = join(WORK, 'one-out-' + id);
  mkdirSync(join(oneIn, id), { recursive: true });
  cpSync(join(inputDir, id, 'puzzle.txt'), join(oneIn, id, 'puzzle.txt'));
  const ms = runEntry(oneIn, oneOut);
  perInstance[id] = { ms, out: oneOut };
}

// Score each single-instance output with the kit checker directly.
const { points } = await import(join(KIT, 'program/scorer/checker/check.mjs'));
const { readFileSync } = await import('node:fs');
const manifest = JSON.parse(readFileSync(join(referenceDir, 'manifest.json'), 'utf8'));
let totalPts = 0;
console.log('per-puzzle:');
for (const inst of manifest.instances) {
  const files = { 'puzzle.txt': readFileSync(join(referenceDir, inst.id, 'puzzle.txt'), 'utf8') };
  const solPath = join(perInstance[inst.id].out, inst.id, 'solution.txt');
  let verdict;
  if (existsSync(solPath)) {
    verdict = points(files, inst.key, { 'solution.txt': readFileSync(solPath, 'utf8') });
  } else {
    verdict = { points: 0, valid: false, detail: 'no output file' };
  }
  totalPts += verdict.points;
  console.log(
    `  ${inst.id} ${inst.key.width}x${inst.key.height}  solved=${verdict.points === 1000}  valid=${verdict.valid}  ${perInstance[inst.id].ms.toFixed(0)} ms  ${verdict.detail}`,
  );
}
console.log(`single-instance runs imply score ${totalPts * 100} / 1000000 (if the shared pool sufficed per instance)`);

// Full-set runs x2: timing + determinism + official scorer.
const out1 = join(WORK, 'out1');
const out2 = join(WORK, 'out2');
const t1 = runEntry(inputDir, out1);
const t2 = runEntry(inputDir, out2);
let identical = true;
for (const id of ids) {
  const a = readFileSync(join(out1, id, 'solution.txt'));
  const b = readFileSync(join(out2, id, 'solution.txt'));
  if (!a.equals(b)) identical = false;
}
const scores = score(out1, 'full');
console.log(`full set: run1 ${t1.toFixed(0)} ms, run2 ${t2.toFixed(0)} ms, byte-identical=${identical}`);
console.log(`official scorer: score=${scores.score} answered=${scores.answered}/${scores.instances} passed=${scores.passed}`);
for (const inst of manifest.instances) console.log(`  ${inst.id}: ${scores[inst.id]}`);
