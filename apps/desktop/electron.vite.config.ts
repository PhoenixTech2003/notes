import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import { themeScript } from '../../src/lib/theme'

const root = resolve(__dirname, '../..')
const renderer = resolve(__dirname, 'src/renderer')
const automerge = resolve(root, 'node_modules/@automerge/automerge')

export default defineConfig({
  main: { plugins: [externalizeDepsPlugin()] },
  preload: { plugins: [externalizeDepsPlugin()] },
  renderer: {
    root: renderer,
    // Templates, PDF fonts and icons the pages fetch by path.
    publicDir: resolve(root, 'public'),
    build: { target: 'esnext' },
    resolve: {
      // Convex and better-auth carry their own nested React; one copy only.
      dedupe: ['react', 'react-dom'],
      // The renderer reuses the web app's pages and components ('@'), with
      // the Next.js-only modules swapped out. Specific aliases come first.
      alias: [
        { find: '@/state/navigation', replacement: resolve(renderer, 'navigation.tsx') },
        { find: '@/env/client', replacement: resolve(renderer, 'env.ts') },
        { find: '@/lib/auth-client', replacement: resolve(renderer, 'auth-client.ts') },
        { find: 'next/image', replacement: resolve(renderer, 'shims/image.tsx') },
        { find: 'next/dynamic', replacement: resolve(renderer, 'shims/dynamic.tsx') },
        // Automerge's browser build imports its wasm as an ES module, which Vite
        // can't; the base64 build (what Next.js uses) inlines it instead.
        { find: /^@automerge\/automerge$/, replacement: resolve(automerge, 'dist/mjs/entrypoints/fullfat_base64.js') },
        { find: '~', replacement: renderer },
        { find: '@', replacement: resolve(root, 'src') },
      ],
    },
    plugins: [
      react(),
      tailwindcss(),
      // The same before-first-paint theme script the web layout inlines.
      { name: 'theme-script', transformIndexHtml: () => [{ tag: 'script', children: themeScript, injectTo: 'head-prepend' }] },
    ],
  },
})
