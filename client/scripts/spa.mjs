import { copyFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const dist = resolve('dist');
const routes = ['login', 'register', 'app', 'parent'];

for (const route of routes) {
  await mkdir(resolve(dist, route), { recursive: true });
  await copyFile(resolve(dist, 'index.html'), resolve(dist, route, 'index.html'));
}
