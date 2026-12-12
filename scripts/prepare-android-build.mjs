import { copyFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));

await copyFile(
  resolve(projectRoot, "dist-android/portal.html"),
  resolve(projectRoot, "dist-android/index.html")
);
