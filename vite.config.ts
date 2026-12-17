import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { VitePWA } from "vite-plugin-pwa"
import path from "node:path"

// Vite config — https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "auto",
      includeAssets: ["favicon.svg", "apple-touch-icon.png", "pwa-192x192.png", "pwa-512x512.png"],
      manifest: {
        name: "Hissaab",
        short_name: "Hissaab",
        description: "Shared trip expense tracking, fair splits, and easy settlements.",
        theme_color: "#1c2430",
        background_color: "#f6f7f9",
        display: "standalone",
        start_url: "/trips",
        scope: "/",
        icons: [
          {
            src: "/pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "/pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
          },
          {
            src: "/pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
      },
      workbox: {
        // Precache only static build assets — never Supabase auth, session, or RPC payloads.
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/auth\/v1/, /^\/rest\/v1/, /^\/storage\/v1/, /^\/realtime\/v1/],
        runtimeCaching: [
          {
            urlPattern: /\/(auth|rest|storage|realtime)\/v1\//i,
            handler: "NetworkOnly",
          },
        ],
      },
    }),
    {
      name: "dedupe-manifest-link",
      enforce: "post",
      transformIndexHtml: {
        order: "post",
        handler(html) {
          let seen = false
          return html.replace(/<link\s+rel="manifest"[^>]*>/g, (match) => {
            if (seen) return ""
            seen = true
            return match
          })
        },
      },
    },
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "supabase", test: /node_modules[\\/]@supabase/ },
            { name: "vendor", test: /node_modules/ },
            { name: "app", test: /[\\/]src[\\/]/ },
          ],
        },
      },
    },
  },
  server: {
    host: "0.0.0.0",
    port: parseInt(process.env.PORT || "8443"),
  },
  preview: {
    host: "0.0.0.0",
    port: parseInt(process.env.PORT || "8443"),
  },
})
