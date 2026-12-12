import assert from "node:assert/strict";
import test from "node:test";
import { webcrypto } from "node:crypto";
import { createPhotoWorker } from "../cloudflare/photo-worker/src/index.js";

const OWNER_UID = "owner-1";
const OTHER_UID = "owner-2";
const PATIENT_ID = "patient-1";
const OPERATION_ID = "123e4567-e89b-42d3-a456-426614174000";
const NOW = 1_700_000_000_000;
const TOKEN = `header.${Buffer.from(JSON.stringify({ sub: OWNER_UID })).toString("base64url")}.signature`;
const PNG_BYTES = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function createFixture() {
  const objects = new Map();
  let currentTime = NOW;
  const bucket = {
    async head(key) {
      const object = objects.get(key);
      return object ? { size: object.bytes.length, customMetadata: object.customMetadata } : null;
    },
    async put(key, value, options) {
      if (options.onlyIf?.etagDoesNotMatch === "*" && objects.has(key)) return null;
      objects.set(key, {
        bytes: new Uint8Array(value),
        customMetadata: options.customMetadata,
        httpMetadata: options.httpMetadata
      });
      return { key };
    },
    async get(key) {
      const object = objects.get(key);
      return object
        ? {
            body: new Response(object.bytes).body,
            size: object.bytes.length,
            customMetadata: object.customMetadata,
            httpMetadata: object.httpMetadata
          }
        : null;
    },
    async delete(key) {
      objects.delete(key);
    }
  };
  const fetcher = async url => {
    const id = decodeURIComponent(new URL(url).pathname.split("/").pop());
    const isProfile = new URL(url).pathname.includes("/users/");
    return Response.json({
      fields: isProfile
        ? { uid: { stringValue: OWNER_UID } }
        : { ownerUid: { stringValue: id === "patient-other" ? OTHER_UID : OWNER_UID } }
    });
  };
  const worker = createPhotoWorker({
    fetcher,
    cryptoApi: webcrypto,
    now: () => currentTime
  });
  const env = {
    PATIENT_PHOTOS: bucket,
    FIREBASE_PROJECT_ID: "demo-project",
    PHOTO_URL_SECRET: "a-secure-test-secret-with-at-least-32-bytes",
    ALLOWED_ORIGINS: "https://portal.example.test"
  };
  const call = (path, init = {}) => worker.fetch(
    new Request(`https://photos.example.test${path}`, init),
    env
  );
  return {
    call,
    objects,
    setNow(value) {
      currentTime = value;
    }
  };
}

function uploadRequest({
  token = TOKEN,
  patientId = PATIENT_ID,
  operationId = OPERATION_ID,
  bytes = PNG_BYTES,
  contentType = "image/png"
} = {}) {
  return new Request("https://photos.example.test/photos/upload", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "X-Patient-Id": patientId,
      "Idempotency-Key": operationId,
      "Content-Type": contentType
    },
    body: bytes
  });
}

test("Worker uploads idempotently, signs reads, and deletes only the owned photo", async () => {
  const { call, objects, setNow } = createFixture();
  const [first, repeated] = await Promise.all([
    call("/photos/upload", uploadRequest()),
    call("/photos/upload", uploadRequest())
  ]);
  const responses = await Promise.all([first.json(), repeated.json()]);
  assert.deepEqual([first.status, repeated.status].sort(), [200, 201]);
  assert.equal(objects.size, 1);
  const uploaded = responses[0];
  assert.equal(uploaded.path, `r2/${OWNER_UID}/${PATIENT_ID}/${OPERATION_ID}.png`);

  const conflict = await call("/photos/upload", uploadRequest({
    bytes: Uint8Array.from([...PNG_BYTES, 1])
  }));
  assert.equal(conflict.status, 409);

  const signedResponse = await call("/photos/sign", {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ patientId: PATIENT_ID, path: uploaded.path })
  });
  const { signedUrl } = await signedResponse.json();
  assert.equal(signedResponse.status, 200);
  const photoResponse = await call(new URL(signedUrl).pathname + new URL(signedUrl).search);
  assert.equal(photoResponse.status, 200);
  assert.equal(photoResponse.headers.get("content-type"), "image/png");
  assert.deepEqual(new Uint8Array(await photoResponse.arrayBuffer()), PNG_BYTES);

  const tamperedUrl = new URL(signedUrl);
  tamperedUrl.searchParams.set("path", `r2/${OTHER_UID}/${PATIENT_ID}/${OPERATION_ID}.png`);
  const tampered = await call(tamperedUrl.pathname + tamperedUrl.search);
  assert.equal(tampered.status, 403);

  setNow(NOW + 6 * 60 * 1000);
  const expired = await call(new URL(signedUrl).pathname + new URL(signedUrl).search);
  assert.equal(expired.status, 403);

  const deletion = await call("/photos/delete", {
    method: "DELETE",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ patientId: PATIENT_ID, path: uploaded.path })
  });
  assert.equal(deletion.status, 204);
  assert.equal(objects.size, 0);
});

test("Worker rejects missing auth, wrong ownership, invalid image bytes, and oversized files", async () => {
  const { call } = createFixture();
  const unauthenticated = await call("/photos/upload", uploadRequest({ token: "" }));
  assert.equal(unauthenticated.status, 401);

  const wrongOwner = await call("/photos/upload", uploadRequest({ patientId: "patient-other" }));
  assert.equal(wrongOwner.status, 403);

  const fakePng = await call("/photos/upload", uploadRequest({
    bytes: Uint8Array.from([1, 2, 3])
  }));
  assert.equal(fakePng.status, 415);

  const tooLarge = await call("/photos/upload", uploadRequest({
    bytes: new Uint8Array(5 * 1024 * 1024 + 1)
  }));
  assert.equal(tooLarge.status, 413);
});

test("Worker scopes CORS and returns Allow on invalid methods", async () => {
  const { call } = createFixture();
  const preflight = await call("/photos/upload", {
    method: "OPTIONS",
    headers: { Origin: "https://portal.example.test" }
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "https://portal.example.test");

  const notAllowed = await call("/photos/upload", { method: "GET" });
  assert.equal(notAllowed.status, 405);
  assert.equal(notAllowed.headers.get("allow"), "POST, OPTIONS");

  const forbiddenOrigin = await call("/photos/upload", {
    method: "OPTIONS",
    headers: { Origin: "https://attacker.example.test" }
  });
  assert.equal(forbiddenOrigin.status, 403);
  assert.equal(forbiddenOrigin.headers.get("access-control-allow-origin"), null);
});
