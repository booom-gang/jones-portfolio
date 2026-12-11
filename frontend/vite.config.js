import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { copyFileSync } from "node:fs";
import { resolve } from "node:path";

export default defineConfig({
  base: "/jones-portfolio/",
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:3000"
    }
  },
  build: {
    outDir: "../gh-pages",
    emptyOutDir: true,
    rollupOptions: {
      plugins: [{
        name: "github-pages-spa-fallback",
        writeBundle({ dir }) {
          copyFileSync(resolve(dir, "index.html"), resolve(dir, "404.html"));
        }
      }]
    }
  }
});
