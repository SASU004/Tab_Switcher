import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      include: [
        'src/core/**/*.ts',
        'src/extension/api/**/*.ts',
        'src/ui/lib/**/*.ts',
        'src/ui/hooks/**/*.ts',
        'src/ui/components/**/*.tsx',
        'src/ui/themes/**/*.{ts,tsx}',
      ],
      exclude: ['src/**/*.test.{ts,tsx}'],
      reporter: ['text', 'html'],
    },
  },
});
