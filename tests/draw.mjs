// Draws a fresh instance set with the kit's own generator (test scaffolding,
// NOT part of the entry). Usage: node tests/draw.mjs <seed-hex-64> <outRoot>
// Writes <outRoot>/input/iXXX/puzzle.txt and <outRoot>/reference/... + manifest.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { streamFor } from '/home/hatch/workspace/makefun/kits19/nonogram-solver-01-run-20261202-kit/program/generator/rng.ts';
import { generate } from '/home/hatch/workspace/makefun/kits19/nonogram-solver-01-run-20261202-kit/program/generator/subject/generate.mjs';

const [seed, outRoot] = process.argv.slice(2);
const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const instances = [];
for (let k = 0; k < 10; k++) {
  const id = 'i' + String(k + 1).padStart(3, '0');
  const { files, key } = generate(streamFor(seed, 'instance', k), k);
  const text = files['puzzle.txt'];
  mkdirSync(join(outRoot, 'input', id), { recursive: true });
  mkdirSync(join(outRoot, 'reference', id), { recursive: true });
  writeFileSync(join(outRoot, 'input', id, 'puzzle.txt'), text);
  writeFileSync(join(outRoot, 'reference', id, 'puzzle.txt'), text);
  instances.push({ id, files: [{ name: 'puzzle.txt', kind: 'text', sha256: sha256(text) }], key });
  console.log(id, key.width + 'x' + key.height);
}
writeFileSync(
  join(outRoot, 'reference', 'manifest.json'),
  JSON.stringify({ format: 'makefun/solver-home/manifest/v1', instances }) + '\n',
);
console.log('drawn set for seed', seed.slice(0, 12) + '...');
