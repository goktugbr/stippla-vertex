import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import { pdfWorker } from './scripts/pdfworker.mjs';
// Paper.js'in betik derleyicisi olmayan çekirdeği yeterli (eval gerektirmez).
const core = fileURLToPath(new URL('./node_modules/paper/dist/paper-core.js', import.meta.url));
await pdfWorker();
export default defineConfig({ base: './', clearScreen: false, resolve: { alias: [{ find: /^paper$/, replacement: core }] }, server: { port: 5201, strictPort: true }, build: { target: 'es2022', chunkSizeWarningLimit: 4000 }, test: { include: ['tests/**/*.test.ts'], server: { deps: { inline: ['paperjs-offset'] } } } });
