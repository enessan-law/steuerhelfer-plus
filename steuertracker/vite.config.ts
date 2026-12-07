import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' → der fertige Ordner funktioniert auf jedem statischen Hosting und unter jedem Pfad.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: 'dist', sourcemap: false },
  test: { include: ['tests/**/*.test.ts'] },
} as never);
