import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const ROOT_DIR = import.meta.dirname ?? process.cwd();

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'M2M AI — ULTRON & Workspace',
          short_name: 'M2M ULTRON',
          description:
            'One Platform. Every AI Tool. Worldwide multi-tool AI workspace with ULTRON Voice Assistant.',
          theme_color: '#0f172a',
          background_color: '#0f172a',
          display: 'standalone',
          display_override: ['standalone', 'fullscreen'],
          prefer_related_applications: false,
          launch_handler: {
            client_mode: 'focus-existing',
          },
          orientation: 'any',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,ico,woff,woff2}'],
          maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/ws\//, /^\/sandbox-game-runner\.html$/, /^\/robots\.txt$/, /^\/ads\.txt$/],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
        },
        devOptions: {
          enabled: true,
          type: 'module',
          suppressWarnings: true,
        },
      }),
      // When HMR is disabled in Vite (server.hmr === false), vite-plugin-pwa's
      // dev-sw entry script calls import.meta.hot.send before any WS connection exists,
      // throwing SendBeforeConnectError. Guard both the HTML tag and virtual endpoint cleanly
      // while preserving /manifest.webmanifest, /dev-sw.js, and virtual:pwa-register.
      (() => {
        let hmrDisabled = process.env.DISABLE_HMR === 'true';
        return {
          name: 'pwa-hmr-safe-guard',
          apply: 'serve' as const,
          configureServer(server: {
            config: { server: { hmr?: boolean | object } };
            middlewares: {
              use: (
                fn: (
                  req: { url?: string },
                  res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (b: string) => void },
                  next: () => void
                ) => void
              ) => void;
            };
          }) {
            hmrDisabled = server.config.server.hmr === false;
            server.middlewares.use((req, res, next) => {
              if (
                hmrDisabled &&
                req.url &&
                req.url.split('?')[0] === '/@vite-plugin-pwa/pwa-entry-point-loaded'
              ) {
                res.statusCode = 200;
                res.setHeader('Content-Type', 'application/javascript');
                res.end('export default function registerDevSW() {}\n');
                return;
              }
              next();
            });
          },
          transformIndexHtml: {
            order: 'post' as const,
            handler(html: string) {
              if (!hmrDisabled) return html;
              return html.replace(
                /<script\s+id="vite-plugin-pwa:register-dev-sw"[\s\S]*?<\/script>/gi,
                ''
              );
            },
          },
        };
      })(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(ROOT_DIR, 'dist');
          const srcAssets = path.resolve(ROOT_DIR, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(ROOT_DIR, '.'),
      },
    },
    build: {
      sourcemap: false,
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
