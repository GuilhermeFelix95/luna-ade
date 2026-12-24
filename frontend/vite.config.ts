import { svelte } from '@sveltejs/vite-plugin-svelte';
import wails from '@wailsio/runtime/plugins/vite';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const shim = (name: string) =>
  fileURLToPath(new URL(`./src/lib/plugins/shims/${name}.ts`, import.meta.url));

export default defineConfig({
  plugins: [svelte(), wails('./bindings')],
  // amaro, which compiles plugins, is made for Node.
  resolve: { alias: { 'node:buffer': shim('buffer'), util: shim('util') } },
  // The compiler of plugins is one large file, fetched only if one is on.
  build: { chunkSizeWarningLimit: 1400 },
});
