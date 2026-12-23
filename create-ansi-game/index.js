#!/usr/bin/env node
import { cpSync, existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const name = process.argv[2] ?? 'my-game';
const target = resolve(name);

if (existsSync(target) && readdirSync(target).length) {
  console.error(target + ' is not empty. Choose another name.');
  process.exit(1);
}

cpSync(fileURLToPath(new URL('./template', import.meta.url)), target, { recursive: true });
renameSync(join(target, '_gitignore'), join(target, '.gitignore'));
const file = join(target, 'package.json');
const title = basename(target).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'my-game';
writeFileSync(file, readFileSync(file, 'utf8').replace('"my-game"', JSON.stringify(title)));

console.log(`Your game is in ${target}

  cd ${JSON.stringify(name)}
  npm install
  npm run dev`);
