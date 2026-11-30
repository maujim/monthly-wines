import { copyFile, mkdir } from 'node:fs/promises';
import { collection } from '../src/data.js';
import { DEFAULT_WINE_PATH, winePath } from '../src/routes.js';

// Each direct wine URL works on a static host, without requiring an SPA rewrite.
const paths = [DEFAULT_WINE_PATH, ...collection.wines.map(winePath)];
for (const path of paths) {
  const directory = new URL(`../dist${path}/`, import.meta.url);
  await mkdir(directory, { recursive: true });
  await copyFile(new URL('../dist/index.html', import.meta.url), new URL('index.html', directory));
}
