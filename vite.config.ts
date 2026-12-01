import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const rootDir = dirname(fileURLToPath(import.meta.url));
const distDir = resolve(rootDir, 'dist');

type BuildMode = 'options' | 'service-worker' | 'content-script';

/**
 * Emits the packaged extension into `dist/`:
 * - copies the hand-maintained manifest,
 * - moves Vite's HTML output from `dist/src/options/options.html` to `dist/options.html`.
 */
function extensionPackaging(mode: BuildMode): Plugin {
  return {
    name: 'tab-switcher:extension-packaging',
    writeBundle() {
      mkdirSync(distDir, { recursive: true });

      copyFileSync(resolve(rootDir, 'src/extension/manifest.json'), resolve(distDir, 'manifest.json'));

      if (mode !== 'options') {
        return;
      }

      const emittedHtml = resolve(distDir, 'src/options/options.html');
      if (!existsSync(emittedHtml)) {
        throw new Error(`Expected Vite to emit ${emittedHtml}`);
      }

      renameSync(emittedHtml, resolve(distDir, 'options.html'));
      rmSync(resolve(distDir, 'src'), { recursive: true, force: true });
    },
  };
}

const shared = {
  root: rootDir,
  resolve: {
    alias: {
      '@': resolve(rootDir, 'src'),
    },
  },
};

export default defineConfig(({ mode }) => {
  if (mode === 'service-worker' || mode === 'content-script') {
    const isServiceWorker = mode === 'service-worker';

    return {
      ...shared,
      plugins: [react(), tailwindcss(), extensionPackaging(mode)],
      build: {
        outDir: distDir,
        emptyOutDir: false,
        target: 'es2022',
        sourcemap: false,
        rollupOptions: {
          input: {
            [isServiceWorker ? 'serviceWorker' : 'contentScript']: resolve(
              rootDir,
              isServiceWorker ? 'src/extension/serviceWorker.ts' : 'src/extension/contentScript.ts',
            ),
          },
          output: {
            format: 'iife',
            entryFileNames: isServiceWorker ? 'serviceWorker.js' : 'contentScript.js',
            assetFileNames: 'assets/[name]-[hash][extname]',
          },
        },
      },
    };
  }

  return {
    ...shared,
    plugins: [react(), tailwindcss(), extensionPackaging('options')],
    build: {
      outDir: distDir,
      emptyOutDir: true,
      target: 'es2022',
      sourcemap: false,
      rollupOptions: {
        input: resolve(rootDir, 'src/options/options.html'),
        output: {
          entryFileNames: 'assets/[name]-[hash].js',
          chunkFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash][extname]',
        },
      },
    },
  };
});
