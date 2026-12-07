import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.dirname(new URL(import.meta.url).pathname);
const srcDir = path.join(root, 'src');
const distDir = path.join(root, 'dist');
const outFile = path.join(distDir, 'Remake_for_AI_Studio.user.js');

const files = [
  'meta.user.js',
  ...fs.readdirSync(srcDir)
    .filter((f) => /^\d{2}_.*\.js$/.test(f))
    .sort(),
];

fs.mkdirSync(distDir, { recursive: true });
const bundle = files.map((f) => fs.readFileSync(path.join(srcDir, f), 'utf8')).join('');
fs.writeFileSync(outFile, bundle, 'utf8');

execFileSync(process.execPath, ['--check', outFile], { stdio: 'inherit' });
console.log(`Built ${outFile} (${files.length - 1} modules, ${Buffer.byteLength(bundle, 'utf8')} bytes)`);
