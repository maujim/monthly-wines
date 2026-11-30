import { copyFile, mkdir } from 'node:fs/promises';
import { collection } from '../src/data.js';
import { winePath } from '../src/routes.js';

// Each direct wine URL works on a static host, without requiring an SPA rewrite.
for (const wine of collection.wines) {
  const directory = new URL(`../dist${winePath(wine)}/`, import.meta.url);
  await mkdir(directory, { recursive: true });
  await copyFile(new URL('../dist/index.html', import.meta.url), new URL('index.html', directory));
}
