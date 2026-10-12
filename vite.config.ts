import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: process.env.GITHUB_ACTIONS ? '/passarinho/' : '/',
  build: { target: 'es2022' },
  plugins: [
    {
      name: 'admin-entry',
      enforce: 'post',
      generateBundle(_, bundle) {
        const index = bundle['index.html']
        if (index?.type === 'asset') {
          this.emitFile({ type: 'asset', fileName: 'admin/index.html', source: index.source })
        }
      },
    },
    VitePWA({
      registerType: 'autoUpdate',
      workbox: { globPatterns: ['**/*.{js,css,html,ico,png,svg,glb}'] },
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Passarinho',
        short_name: 'Passarinho',
        description: 'Deslize pelas colinas e voe até o pôr do sol.',
        lang: 'pt-BR',
        theme_color: '#aadcf5',
        background_color: '#eef9fd',
        display: 'fullscreen',
        orientation: 'landscape',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      }
    })
  ]
})
