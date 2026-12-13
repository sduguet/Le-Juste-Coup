import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    preact(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: '/',
        name: 'Le Juste Coup — Puzzles d’échecs',
        short_name: 'Le Juste Coup',
        description: 'Streak de puzzles à 3 vies et entraînement par thème.',
        lang: 'fr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#0b0a1a',
        theme_color: '#0b0a1a',
        categories: ['games', 'education'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Lancer une streak', short_name: 'Streak', url: '/streak', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Thèmes', url: '/themes', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        // app shell: hashed JS/CSS + html + pieces (puzzle data is cached at runtime)
        globPatterns: ['**/*.{js,css,html,svg,webp,png,woff2}'],
        globIgnores: ['**/puzzles/**', '**/engine/**', '**/icon-512.png', '**/maskable-512.png', 'push-sw.js'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/puzzles\//, /^\/data\//, /^\/engine\//, /^\/_vercel\//, /^\/api\//],
        importScripts: ['/push-sw.js'],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // Stockfish (WASM, ~1.9 MB) for "Mes parties": downloaded on first use only, then kept
            urlPattern: ({ url }) => url.pathname.startsWith('/engine/'),
            handler: 'CacheFirst',
            options: { cacheName: 'ljc-engine', expiration: { maxEntries: 6 }, cacheableResponse: { statuses: [200] } },
          },
          {
            // openings and endgames (small JSON, conclave ideas 21 and 22): available offline once opened
            urlPattern: ({ url }) => url.pathname.startsWith('/data/'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'ljc-data', expiration: { maxEntries: 40 }, cacheableResponse: { statuses: [200] } },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/puzzles/') && url.pathname.endsWith('manifest.json'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'puzzles-manifest' },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/puzzles/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'puzzles-v2',
              expiration: { maxEntries: 140, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
  build: { target: 'es2022', cssMinify: true, reportCompressedSize: true },
});
