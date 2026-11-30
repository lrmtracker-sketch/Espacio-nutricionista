import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const projectRoot = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(projectRoot, "index.html"),
        landing: resolve(projectRoot, "landing.html"),
        portal: resolve(projectRoot, "portal.html"),
        odonto: resolve(projectRoot, "odonto.html")
      }
    }
  }
});
