const MAX_FILE_SIZE = 5 * 1024 * 1024;
const SIGNED_URL_TTL_SECONDS = 5 * 60;
const IMAGE_TYPES = Object.freeze({
  "image/jpeg": { extension: "jpg", signature: bytes => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff },
  "image/png": { extension: "png", signature: bytes => (
    bytes.length >= 8
    && bytes[0] === 0x89
    && bytes[1] === 0x50
    && bytes[2] === 0x4e
    && bytes[3] === 0x47
    && bytes[4] === 0x0d
    && bytes[5] === 0x0a
    && bytes[6] === 0x1a
    && bytes[7] === 0x0a
  ) },
  "image/webp": { extension: "webp", signature: bytes => (
    bytes.length >= 12
    && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF"
    && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) }
});
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const UID_PATTERN = /^[A-Za-z0-9:_-]{1,128}$/;
const PATIENT_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
      ...headers
    }
  });
}

function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS || "")
    .split(",")
    .map(origin => origin.trim())
    .filter(Boolean);
}

function addCors(request, env, response) {
  const headers = new Headers(response.headers);
  const origin = request.headers.get("Origin");
  if (origin && allowedOrigins(env).includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    headers.set(
      "Access-Control-Allow-Headers",
      "Authorization, Content-Type, Idempotency-Key, X-Patient-Id"
    );
    headers.set("Access-Control-Max-Age", "600");
  }
  headers.append("Vary", "Origin");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function base64UrlToBytes(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new HttpError(401, "unauthorized");
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeUid(token) {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) throw new HttpError(401, "unauthorized");
  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(parts[1])));
  } catch {
    throw new HttpError(401, "unauthorized");
  }
  if (typeof payload.sub !== "string" || !UID_PATTERN.test(payload.sub)) {
    throw new HttpError(401, "unauthorized");
  }
  return payload.sub;
}

function bearerToken(request) {
  const value = request.headers.get("Authorization") || "";
  const match = /^Bearer\s+(\S+)$/i.exec(value);
  if (!match) throw new HttpError(401, "unauthorized");
  return match[1];
}

async function firestoreDocument(fetcher, env, token, collection, id) {
  const projectId = String(env.FIREBASE_PROJECT_ID || "");
  if (!/^[a-z0-9-]{1,128}$/.test(projectId)) {
    throw new HttpError(503, "worker_not_configured");
  }
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${collection}/${encodeURIComponent(id)}`;
  let response;
  try {
    response = await fetcher(url, {
      headers: { Authorization: `Bearer ${token}` }
    });
  } catch {
    throw new HttpError(503, "identity_service_unavailable");
  }
  if (response.status === 401) throw new HttpError(401, "unauthorized");
  if (response.status === 403) throw new HttpError(403, "forbidden");
  if (response.status === 404) throw new HttpError(404, "not_found");
  if (!response.ok) throw new HttpError(503, "identity_service_unavailable");
  try {
    return await response.json();
  } catch {
    throw new HttpError(503, "identity_service_unavailable");
  }
}

async function authenticateUser(request, env, fetcher) {
  const token = bearerToken(request);
  const uid = decodeUid(token);
  // Firestore validates the ID-token signature and enforces the user's rules.
  const profile = await firestoreDocument(fetcher, env, token, "users", uid);
  if (profile.fields?.uid?.stringValue !== uid) {
    throw new HttpError(403, "forbidden");
  }
  return { token, uid };
}

async function assertPatientOwner(fetcher, env, token, uid, patientId) {
  if (!PATIENT_ID_PATTERN.test(patientId)) throw new HttpError(400, "invalid_patient_id");
  const patient = await firestoreDocument(fetcher, env, token, "patients", patientId);
  if (patient.fields?.ownerUid?.stringValue !== uid) {
    throw new HttpError(403, "forbidden");
  }
}

function parsePhotoPath(path) {
  if (typeof path !== "string") throw new HttpError(400, "invalid_photo_path");
  const parts = path.split("/");
  if (parts.length !== 4 || parts[0] !== "r2") {
    throw new HttpError(400, "invalid_photo_path");
  }
  const [, uid, patientId, filename] = parts;
  const match = /^([0-9a-f-]{36})\.(jpg|png|webp)$/i.exec(filename);
  if (
    !UID_PATTERN.test(uid)
    || !PATIENT_ID_PATTERN.test(patientId)
    || !match
    || !UUID_PATTERN.test(match[1])
  ) {
    throw new HttpError(400, "invalid_photo_path");
  }
  return { uid, patientId, filename };
}

function assertPhotoPathOwner(path, uid, patientId) {
  const parsed = parsePhotoPath(path);
  if (parsed.uid !== uid || parsed.patientId !== patientId) {
    throw new HttpError(403, "forbidden");
  }
  return parsed;
}

function assertObjectOwner(object, uid, patientId) {
  const metadata = object?.customMetadata || {};
  if (metadata.ownerUid !== uid || metadata.patientId !== patientId) {
    throw new HttpError(404, "not_found");
  }
}

async function readLimitedBody(request) {
  const header = request.headers.get("Content-Length");
  if (header !== null && (!/^\d+$/.test(header) || Number(header) > MAX_FILE_SIZE)) {
    throw new HttpError(413, "file_too_large");
  }
  if (!request.body) throw new HttpError(400, "empty_file");

  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_FILE_SIZE) {
      void reader.cancel();
      throw new HttpError(413, "file_too_large");
    }
    chunks.push(value);
  }
  if (size === 0) throw new HttpError(400, "empty_file");

  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function sha256Hex(digest) {
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

function objectMatches(object, { uid, patientId, operationId, sha256, contentType, size }) {
  const metadata = object?.customMetadata || {};
  return object
    && object.size === size
    && metadata.ownerUid === uid
    && metadata.patientId === patientId
    && metadata.operationId === operationId
    && metadata.sha256 === sha256
    && metadata.contentType === contentType;
}

async function handleUpload(request, env, dependencies) {
  if (request.method !== "POST") return methodNotAllowed("POST, OPTIONS");
  if (!env.PATIENT_PHOTOS) throw new HttpError(503, "r2_not_configured");

  const { token, uid } = await authenticateUser(request, env, dependencies.fetcher);
  const patientId = request.headers.get("X-Patient-Id") || "";
  const operationId = request.headers.get("Idempotency-Key") || "";
  if (!UUID_PATTERN.test(operationId)) throw new HttpError(400, "invalid_operation_id");
  await assertPatientOwner(dependencies.fetcher, env, token, uid, patientId);

  const contentType = (request.headers.get("Content-Type") || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  const imageType = IMAGE_TYPES[contentType];
  if (!imageType) throw new HttpError(415, "unsupported_media_type");
  const bytes = await readLimitedBody(request);
  if (!imageType.signature(bytes)) throw new HttpError(415, "invalid_image");

  const digest = await dependencies.crypto.subtle.digest("SHA-256", bytes);
  const sha256 = sha256Hex(digest);
  const key = `r2/${uid}/${patientId}/${operationId}.${imageType.extension}`;
  const metadata = { uid, patientId, operationId, sha256, contentType, size: bytes.byteLength };
  const existing = await env.PATIENT_PHOTOS.head(key);
  if (existing) {
    if (!objectMatches(existing, metadata)) throw new HttpError(409, "operation_id_conflict");
    return jsonResponse({ path: key, sha256 }, 200);
  }

  const stored = await env.PATIENT_PHOTOS.put(key, bytes, {
    onlyIf: { etagDoesNotMatch: "*" },
    httpMetadata: {
      contentType,
      cacheControl: "private, max-age=0, no-cache"
    },
    customMetadata: {
      ownerUid: uid,
      patientId,
      operationId,
      sha256,
      contentType
    },
    sha256: digest
  });
  if (!stored) {
    const raced = await env.PATIENT_PHOTOS.head(key);
    if (!objectMatches(raced, metadata)) throw new HttpError(409, "operation_id_conflict");
    return jsonResponse({ path: key, sha256 }, 200);
  }
  return jsonResponse({ path: key, sha256 }, 201);
}

function urlSecret(env) {
  const secret = String(env.PHOTO_URL_SECRET || "");
  if (new TextEncoder().encode(secret).byteLength < 32) {
    throw new HttpError(503, "worker_not_configured");
  }
  return secret;
}

async function hmacKey(cryptoApi, secret) {
  return cryptoApi.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

async function signPhotoUrl(request, env, dependencies) {
  if (request.method !== "POST") return methodNotAllowed("POST, OPTIONS");
  if (!env.PATIENT_PHOTOS) throw new HttpError(503, "r2_not_configured");
  const { token, uid } = await authenticateUser(request, env, dependencies.fetcher);
  const body = await request.json().catch(() => {
    throw new HttpError(400, "invalid_request");
  });
  const patientId = body.patientId;
  const path = body.path;
  await assertPatientOwner(dependencies.fetcher, env, token, uid, patientId);
  assertPhotoPathOwner(path, uid, patientId);
  const object = await env.PATIENT_PHOTOS.head(path);
  if (!object) throw new HttpError(404, "not_found");
  assertObjectOwner(object, uid, patientId);

  const expires = Math.floor(dependencies.now() / 1000) + SIGNED_URL_TTL_SECONDS;
  const key = await hmacKey(dependencies.crypto, urlSecret(env));
  const data = new TextEncoder().encode(`${path}\n${expires}`);
  const signature = bytesToBase64Url(new Uint8Array(
    await dependencies.crypto.subtle.sign("HMAC", key, data)
  ));
  const signedUrl = new URL("/photos/object", request.url);
  signedUrl.searchParams.set("path", path);
  signedUrl.searchParams.set("expires", String(expires));
  signedUrl.searchParams.set("signature", signature);
  return jsonResponse({ signedUrl: signedUrl.toString(), expiresAt: expires });
}

async function servePhoto(request, env, dependencies) {
  if (request.method !== "GET") return methodNotAllowed("GET, OPTIONS");
  if (!env.PATIENT_PHOTOS) throw new HttpError(503, "r2_not_configured");
  const url = new URL(request.url);
  const path = url.searchParams.get("path") || "";
  const expires = Number(url.searchParams.get("expires"));
  const signatureValue = url.searchParams.get("signature") || "";
  const { uid, patientId } = parsePhotoPath(path);
  const nowSeconds = Math.floor(dependencies.now() / 1000);
  if (
    !Number.isSafeInteger(expires)
    || expires <= nowSeconds
    || expires > nowSeconds + SIGNED_URL_TTL_SECONDS + 5
  ) {
    throw new HttpError(403, "invalid_photo_signature");
  }
  const key = await hmacKey(dependencies.crypto, urlSecret(env));
  let signature;
  try {
    signature = base64UrlToBytes(signatureValue);
  } catch {
    throw new HttpError(403, "invalid_photo_signature");
  }
  const data = new TextEncoder().encode(`${path}\n${expires}`);
  const valid = await dependencies.crypto.subtle.verify("HMAC", key, signature, data);
  if (!valid) throw new HttpError(403, "invalid_photo_signature");

  const object = await env.PATIENT_PHOTOS.get(path);
  if (!object) throw new HttpError(404, "not_found");
  assertObjectOwner(object, uid, patientId);
  return new Response(object.body, {
    status: 200,
    headers: {
      "Cache-Control": "private, max-age=60",
      "Content-Length": String(object.size),
      "Content-Type": object.httpMetadata?.contentType || object.customMetadata?.contentType || "application/octet-stream",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

async function deletePhoto(request, env, dependencies) {
  if (request.method !== "DELETE") return methodNotAllowed("DELETE, OPTIONS");
  if (!env.PATIENT_PHOTOS) throw new HttpError(503, "r2_not_configured");
  const { token, uid } = await authenticateUser(request, env, dependencies.fetcher);
  const body = await request.json().catch(() => {
    throw new HttpError(400, "invalid_request");
  });
  const patientId = body.patientId;
  const path = body.path;
  assertPhotoPathOwner(path, uid, patientId);

  const object = await env.PATIENT_PHOTOS.head(path);
  if (!object) return new Response(null, { status: 204 });
  assertObjectOwner(object, uid, patientId);
  await env.PATIENT_PHOTOS.delete(path);
  return new Response(null, { status: 204 });
}

function methodNotAllowed(allow) {
  return new Response(null, {
    status: 405,
    headers: { Allow: allow }
  });
}

export function createPhotoWorker({
  fetcher = globalThis.fetch,
  cryptoApi = globalThis.crypto,
  now = () => Date.now()
} = {}) {
  const dependencies = { fetcher, crypto: cryptoApi, now };

  async function fetchHandler(request, env) {
    const origin = request.headers.get("Origin");
    const origins = allowedOrigins(env);
    if (origin && !origins.includes(origin)) {
      return jsonResponse({ error: "origin_not_allowed" }, 403);
    }
    if (request.method === "OPTIONS") {
      return addCors(request, env, new Response(null, { status: 204 }));
    }

    try {
      const { pathname } = new URL(request.url);
      let response;
      if (pathname === "/photos/upload") {
        response = await handleUpload(request, env, dependencies);
      } else if (pathname === "/photos/sign") {
        response = await signPhotoUrl(request, env, dependencies);
      } else if (pathname === "/photos/object") {
        response = await servePhoto(request, env, dependencies);
      } else if (pathname === "/photos/delete") {
        response = await deletePhoto(request, env, dependencies);
      } else {
        response = jsonResponse({ error: "not_found" }, 404);
      }
      return addCors(request, env, response);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      const code = error instanceof HttpError ? error.code : "internal_error";
      return addCors(request, env, jsonResponse({ error: code }, status));
    }
  }

  return Object.freeze({ fetch: fetchHandler });
}

export default createPhotoWorker();
