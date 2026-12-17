import os from 'node:os';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const vitestTempRoot = path.join(os.tmpdir(), 'parttime-jobs-for-student-vitest');

export default defineConfig({
  cacheDir: path.join(vitestTempRoot, 'vite-cache'),
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.mjs'],
    exclude: ['node_modules', '.next'],
    testTimeout: 15000,
    fsModuleCachePath: path.join(vitestTempRoot, 'fs-module-cache'),
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
      '@test-utils': path.resolve(import.meta.dirname, './test-utils/index.ts'),
    },
  },
});
