import { lingui } from '@lingui/vite-plugin'
import { defineConfig } from 'vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { configuredIcons } from './src/package/configured-icons'

// Vite builds the SPA into web/dist, which the Directory Place serves with std.assets
// (docs/DESIGN.md §5.6). In development `hirsel dev` runs each Place on its own loopback port
// (`<member>/.hirsel-dev/addresses.json`) with `--origin` set to this server, and has no
// `/place/<key>` route (gap H3, §7.3 S4), so this server maps the production paths: the
// Directory's `/hirsel` and `/api`, and a Repo's `/place/<key>/…` with the prefix removed.
const directoryOrigin =
  process.env.PAGESCMS_DIRECTORY_ORIGIN ?? 'http://127.0.0.1:8080'
const repoOrigin = process.env.PAGESCMS_REPO_ORIGIN ?? 'http://127.0.0.1:8081'
// The browser e2e harness answers `/api` itself (session and tokens) and leaves `/hirsel` to
// the dev Directory Place (e2e/harness).
const apiOrigin = process.env.PAGESCMS_API_ORIGIN ?? directoryOrigin

export default defineConfig(() => ({
  build: { manifest: true },
  server: {
    forwardConsole: false,
    proxy: {
      '/hirsel': { target: directoryOrigin, ws: true },
      '/api': { target: apiOrigin },
      '/place': {
        target: repoOrigin,
        ws: true,
        rewrite: (path) => path.replace(/^\/place\/[^/]+/, ''),
      },
    },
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
