import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: '/',
  root: './',
  publicDir: 'public',
  server: {
    port: 3000,
    host: true,
    strictPort: false,
    open: true
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      input: {
        main: 'index.html',
        admin: 'admin.html',
        profile: 'profile.html',
      },
    },
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['favicon.svg', 'favicon.ico', 'robots.txt', 'icon-192.png', 'icon-512.png'],
      workbox: {
        // Firebase reserves /__/ (auth handler, init.json): the app shell must
        // never answer those navigations, or Google sign-in breaks.
        navigateFallbackDenylist: [/^\/__\//],
        globPatterns: ['**/*.{js,css,html,ico,png,svg,json,webp}'],
        // Fonts (every subset of every family) and stock photos would add
        // megabytes to the install; they are cached on first use instead.
        globIgnores: ['**/stock/**', '**/*.{woff,woff2,ttf,eot}'],
        runtimeCaching: [
          {
            urlPattern: ({ request, sameOrigin }) => sameOrigin && request.destination === 'font',
            handler: 'CacheFirst',
            options: {
              cacheName: 'fonts',
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 }
            }
          }
        ]
      },
      manifest: {
        name: "Berlin Konuşuyor",
        short_name: "Berlin",
        description: "Berlin'in en güncel haberleri, sokak röportajları ve kapsamlı şehir rehberi.",
        start_url: "/?source=pwa",
        display: "standalone",
        background_color: "#000000",
        theme_color: "#000000",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" }
        ],
        categories: ["news", "lifestyle", "travel"]
      }
    })
  ]
});
