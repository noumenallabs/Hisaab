import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import path from "node:path"

// Vite config — https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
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
          minSize: 20_000,
          groups: [
            {
              name: "vendor-react",
              test: /node_modules\/(react|react-dom|react-router|@tanstack)\//,
              priority: 30,
            },
            {
              name: "vendor-supabase",
              test: /node_modules\/@supabase\//,
              priority: 25,
            },
            {
              name: "vendor",
              test: /node_modules/,
              priority: 20,
            },
            {
              name: "auth",
              test: /src\/features\/auth\//,
              priority: 10,
              minSize: 0,
            },
            {
              name: "trips",
              test: /src\/features\/(trips|profile|activity|settings)\//,
              priority: 10,
              minSize: 0,
            },
            {
              name: "expenses",
              test: /src\/features\/expenses\//,
              priority: 10,
              minSize: 0,
            },
            {
              name: "app-shared",
              minShareCount: 2,
              minSize: 0,
            },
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
