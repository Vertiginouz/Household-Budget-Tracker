import { readFileSync } from 'node:fs'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

interface VersionManifest {
  version: string
  releasedAt?: string
  changelog: string
}

const versionManifest = JSON.parse(
  readFileSync(new URL('./public/version.json', import.meta.url), 'utf-8')
) as VersionManifest

// https://vite.dev/config/
export default defineConfig({
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(versionManifest.version),
    'import.meta.env.VITE_APP_CHANGELOG': JSON.stringify(
      versionManifest.changelog
    ),
    'import.meta.env.VITE_APP_RELEASED_AT': JSON.stringify(
      versionManifest.releasedAt ?? ''
    ),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        globIgnores: ['**/version.json'],
        cleanupOutdatedCaches: true,
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/__\/auth/, /^\/version\.json/],
        runtimeCaching: [
          {
            urlPattern: /\/version\.json/,
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
})
