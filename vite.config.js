import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const projectRoot = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig(({ mode }) => {
  const isAndroidBuild = mode === "android";

  return {
    build: {
      outDir: isAndroidBuild ? "dist-android" : "dist",
      rollupOptions: {
        input: {
          main: resolve(projectRoot, isAndroidBuild ? "portal.html" : "index.html"),
          landing: resolve(projectRoot, "landing.html"),
          ...(isAndroidBuild ? {} : { portal: resolve(projectRoot, "portal.html") }),
          odonto: resolve(projectRoot, "odonto.html")
        }
      }
    }
  };
});
