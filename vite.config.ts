import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    process.env.VITEST ? [] : cloudflare(), // runs server/worker.ts with a local database
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: '/index.html',
        importScripts: ['push.js'], // reminders
        navigateFallbackDenylist: [/^\/api\//, /^\/privacy/],
        // Match nothing: every file is stored with its checksum, so a wrong copy is replaced by the next version.
        dontCacheBustURLsMatching: /^$/,
      },
      manifest: {
        name: 'Notemaxxing',
        short_name: 'Notemaxxing',
        description: 'Courses, calendar and lecture notes in one place',
        display: 'standalone',
        start_url: '/',
        background_color: '#edf1f6',
        theme_color: '#edf1f6',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
