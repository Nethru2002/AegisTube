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
        mainWorld: resolve(__dirname, 'src/main-world/index.ts')
      },
      output: {
        format: 'iife',
        entryFileNames: 'main-world.js',
        inlineDynamicImports: true
      }
    }
  }
});