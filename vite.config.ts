import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

// Stable across identical builds; each changed app release gets its own precache.
function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith(".") || entry.name.includes(".test.")) return [];
    const path = join(directory, entry.name);
    return entry.isDirectory()
      ? sourceFiles(path)
      : entry.isFile()
        ? [path]
        : [];
  });
}
const content = createHash("sha256");
for (const path of [
  "index.html",
  "package-lock.json",
  "vite.config.ts",
  "scripts/worker-maintenance.js",
  ...sourceFiles("src"),
  ...sourceFiles("public"),
].sort()) {
  content
    .update(path.replaceAll("\\", "/"))
    .update("\0")
    .update(readFileSync(path))
    .update("\0");
}
const appCacheId = `core-${content.digest("hex").slice(0, 16)}`;
// The worker and its imported helper must always belong to the same release.
const maintenanceAsset = `assets/core-worker-maintenance-${appCacheId.slice(5)}.js`;

export default defineConfig({
  plugins: [
    react(),
    {
      name: "core-worker-maintenance",
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: maintenanceAsset,
          source: readFileSync("scripts/worker-maintenance.js", "utf8").replace(
            "__CORE_CACHE_ID__",
            appCacheId,
          ),
        });
      },
    },
    VitePWA({
      registerType: "prompt",
      includeAssets: ["favicon.svg", "apple-touch-icon.png"],
      manifest: {
        id: "/",
        name: "Core — Creatine Journal",
        short_name: "Core",
        description: "Private creatine journal with optional protein tracking.",
        theme_color: "#f6f5f0",
        background_color: "#f6f5f0",
        display: "standalone",
        start_url: "/#today",
        scope: "/",
        icons: [
          {
            src: "/icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/icon-maskable-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "maskable",
          },
          {
            src: "/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        // Guarded activation sends SKIP_WAITING; claiming triggers the guarded reload.
        clientsClaim: true,
        cacheId: appCacheId,
        importScripts: [maintenanceAsset],
        globPatterns: ["**/*.{js,css,html,png,svg,woff2,txt}"],
        navigateFallbackDenylist: [/^\/healthz$/, /^\/assets\//, /^\/api\//],
        cleanupOutdatedCaches: false,
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin &&
              url.pathname.startsWith(
                new URL(
                  (self as unknown as ServiceWorkerGlobalScope).registration
                    .scope,
                ).pathname + "assets/",
              ) &&
              /-[A-Za-z0-9_-]{8,}\.[a-z0-9]+$/.test(url.pathname),
            // Retained hashed assets need no runtime metadata or extra cache copy.
            handler: async ({ request }) => {
              try {
                // Exact hashed asset URLs are immutable, including older release caches.
                const response = await caches.match(request.url, {
                  ignoreVary: true,
                });
                if (response) return response;
              } catch {
                // Continue online when cache storage cannot be read.
              }
              return fetch(request);
            },
          },
        ],
      },
    }),
  ],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              // R3F's Canvas registers the complete Three namespace. Keep its
              // upstream modules as separate, cacheable lazy dependencies.
              name: "three",
              test: /node_modules[\\/]three[\\/]/,
              maxSize: 400 * 1024,
            },
          ],
        },
      },
    },
  },
  server: {
    host: "127.0.0.1",
  },
  test: {
    environment: "node",
  },
});
