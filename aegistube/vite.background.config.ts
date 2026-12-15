import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src')
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    sourcemap: false,
    rollupOptions: {
      input: {
        background: resolve(__dirname, 'src/background/service-worker.ts')
      },
      output: {
        format: 'iife',
        entryFileNames: 'background.js',
        inlineDynamicImports: true
      }
    }
  }
});