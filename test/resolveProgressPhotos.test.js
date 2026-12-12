import assert from "node:assert/strict";
import test from "node:test";
import { resolveProgressPhotosForSync } from "../src/sync/resolveProgressPhotos.js";

test("pending local photos resolve to uploaded paths and are omitted until upload", () => {
  const currentPhotos = [
    { id: "photo-1", path: "owner/patient/photo-1.jpg", caption: "Anterior" }
  ];
  const progressPhotos = [
    { id: "photo-1", path: "local://photo-1", caption: "Vista frontal" },
    { id: "photo-2", path: "local://photo-2", caption: "Pendiente" },
    { id: "photo-3", path: "owner/patient/photo-3.jpg", caption: "Lateral" }
  ];

  assert.deepEqual(
    resolveProgressPhotosForSync(progressPhotos, currentPhotos),
    [
      { id: "photo-1", path: "owner/patient/photo-1.jpg", caption: "Vista frontal" },
      { id: "photo-3", path: "owner/patient/photo-3.jpg", caption: "Lateral" }
    ]
  );
});

test("legacy local photo IDs resolve to the matching uploaded photo", () => {
  assert.deepEqual(
    resolveProgressPhotosForSync(
      [{ id: "legacy-reference", path: "photo-1", caption: "Anterior" }],
      [{ id: "photo-1", path: "owner/patient/photo-1.jpg" }]
    ),
    [{ id: "photo-1", path: "owner/patient/photo-1.jpg", caption: "Anterior" }]
  );
});
