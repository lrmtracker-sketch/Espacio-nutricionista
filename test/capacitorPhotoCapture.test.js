import assert from "node:assert/strict";
import test from "node:test";
import { createCapacitorPhotoCapture } from "../src/photos/createCapacitorPhotoCapture.js";

test("photo capture reuses the app photo directory when it already exists", async () => {
  const copiedFiles = [];
  const savedPhotos = [];
  const filesystem = {
    stat: async ({ path }) => {
      if (path === "photos") return { type: "directory" };
      return { size: 128 };
    },
    mkdir: async () => {
      throw new Error("Existing directory should not be recreated.");
    },
    copy: async options => copiedFiles.push(options)
  };
  const capture = createCapacitorPhotoCapture({
    localData: {
      savePhoto: async (...args) => {
        savedPhotos.push(args);
        return { id: "photo-1" };
      }
    },
    camera: { getPhoto: async () => ({ path: "file:///capture.jpg" }) },
    filesystem
  });

  assert.equal(await capture.capturePhoto("owner-1", "patient-1"), "photo-1");
  assert.equal(copiedFiles.length, 1);
  assert.equal(savedPhotos[0][2].size, 128);
});

test("photo capture creates the app photo directory when missing", async () => {
  let created = false;
  const filesystem = {
    stat: async ({ path }) => {
      if (path === "photos" && !created) {
        throw Object.assign(new Error("Missing"), { code: "OS-PLUG-FILE-0008" });
      }
      return { size: 64 };
    },
    mkdir: async options => {
      created = options.path === "photos";
    },
    copy: async () => {}
  };
  const capture = createCapacitorPhotoCapture({
    localData: { savePhoto: async () => ({ id: "photo-2" }) },
    camera: { getPhoto: async () => ({ path: "file:///capture.jpg" }) },
    filesystem
  });

  assert.equal(await capture.capturePhoto("owner-1", "patient-1"), "photo-2");
  assert.equal(created, true);
});
