import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig(({ mode }) => ({
  base: './',
  resolve: { alias: { 'ansi-engine': at('./src/index.ts') } },
  build: mode === 'site'
    ? { outDir: 'site', rollupOptions: { input: { game: at('./index.html'), hello: at('./examples/hello.html') } } }
    : { lib: { entry: at('./src/index.ts'), formats: ['es'], fileName: 'index' }, rollupOptions: { external: ['three'] } },
}));
