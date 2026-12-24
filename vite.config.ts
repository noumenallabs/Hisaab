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
  server: {
    host: "0.0.0.0",
    port: parseInt(process.env.PORT || "8443"),
  },
  preview: {
    host: "0.0.0.0",
    port: parseInt(process.env.PORT || "8443"),
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "supabase",
              test: /node_modules\/@supabase\//,
              priority: 20,
            },
            {
              name: "vendor",
              test: /node_modules\//,
              priority: 10,
            },
            {
              name: "app-shared",
              test: /src\/(lib|components|layouts)\//,
              priority: 10,
            },
            {
              name: "auth",
              test: /src\/features\/auth\//,
              priority: 10,
            },
          ],
        },
      },
    },
  },
})
