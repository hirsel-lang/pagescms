import { lingui } from '@lingui/vite-plugin'
import { defineConfig } from 'vite'
import { devtools } from '@tanstack/devtools-vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { configuredIcons } from './src/package/configured-icons'

// Vite builds the SPA into web/dist, which the Directory Place serves with std.assets
// (docs/DESIGN.md §5.6). In development `hirsel dev` runs the Places and Vite proxies the
// Place paths to it.
const placeOrigin = process.env.PAGESCMS_PLACE_ORIGIN ?? 'http://127.0.0.1:8080'

export default defineConfig(({ mode }) => ({
  build: { manifest: true },
  server: {
    forwardConsole: false,
    proxy: Object.fromEntries(
      ['/hirsel', '/place', '/api'].map((path) => [
        path,
        { target: placeOrigin, ws: true },
      ]),
    ),
  },
  resolve: {
    dedupe: [
      'react',
      'react-dom',
      '@lingui/core',
      '@lingui/react',
      '@tiptap/pm',
      '@tanstack/react-router',
    ],
  },
  plugins: [
    configuredIcons(),
    ...(mode === 'development' ? devtools() : []),
    tailwindcss(),
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
      routeFileIgnorePattern: '(^api\\.|\\.test\\.)',
    }),
    viteReact(),
    lingui({
      configPath: './src/i18n/lingui.config.mjs',
      macroTransform: true,
    }),
  ],
}))
