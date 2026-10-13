import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "prompt",
      includeAssets: ["favicon.svg", "apple-touch-icon.png"],
      manifest: {
        id: "/",
        name: "Core — Creatine Journal",
        short_name: "Core",
        description: "Your private daily creatine routine.",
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
        globPatterns: ["**/*.{js,css,html,png,svg,woff2,txt}"],
        navigateFallbackDenylist: [/^\/healthz$/, /^\/assets\//, /^\/api\//],
        cleanupOutdatedCaches: true,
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
