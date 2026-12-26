import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import {fileURLToPath} from 'node:url';
const root = fileURLToPath(new URL('.', import.meta.url));
export default defineConfig({
  root, plugins: [react(), tailwind()], server: {port: 5173, fs: {allow: ['..']}, proxy: {'/api': 'http://127.0.0.1:3000', '/socket.io': {target: 'http://127.0.0.1:3000', ws: true}}},
  build: {outDir: '../public', emptyOutDir: true, chunkSizeWarningLimit: 700, assetsInlineLimit: 0, rollupOptions: {output: {manualChunks: {charts: ['recharts']}}}}
});
