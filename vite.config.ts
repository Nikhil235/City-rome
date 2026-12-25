import { defineConfig } from 'vite';
// @ts-expect-error -- plain ESM Node plugin outside src/ tsconfig
import { npcBrainPlugin } from './scripts/vite-npc-api.mjs';

export default defineConfig({
  plugins: [npcBrainPlugin()],
  worker: {
    format: 'es',
  },
  server: {
    port: 5173,
    open: false,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
