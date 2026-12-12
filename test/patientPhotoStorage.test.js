import assert from "node:assert/strict";
import test from "node:test";
import {
  createPatientPhotoStorage
} from "../src/photos/createPatientPhotoStorage.js";
import {
  createR2PhotoClient,
  R2PhotoRequestError
} from "../src/photos/createR2PhotoClient.js";

const OWNER_UID = "owner-1";
const PATIENT_ID = "patient-1";
const OPERATION_ID = "123e4567-e89b-42d3-a456-426614174000";
const PNG_FILE = new Blob([Uint8Array.from([0x89, 0x50, 0x4e, 0x47])], {
  type: "image/png"
});

function createSupabaseMock() {
  const calls = [];
  const storage = {
    from(bucket) {
      return {
        async upload(...args) {
          calls.push(["upload", bucket, ...args]);
          return { error: null };
        },
        async createSignedUrl(...args) {
          calls.push(["createSignedUrl", bucket, ...args]);
          return { data: { signedUrl: "https://supabase.example.test/photo" }, error: null };
        },
        async remove(...args) {
          calls.push(["remove", bucket, ...args]);
          return { error: null };
        }
      };
    }
  };
  return { calls, storage };
}

function createStorage({ native = false, r2Client = null, supabase = createSupabaseMock() } = {}) {
  const auth = { currentUser: { uid: OWNER_UID } };
  const photoStorage = createPatientPhotoStorage({
    auth,
    supabase,
    r2Client,
    isNativePlatform: () => native
  });
  return { auth, photoStorage, supabase };
}

test("browser writes new photos to R2 while legacy paths remain on Supabase", async () => {
  const calls = [];
  const { photoStorage, supabase } = createStorage({
    r2Client: {
      async uploadPatientPhoto(...args) {
        calls.push(["upload", ...args]);
        return `r2/${OWNER_UID}/${PATIENT_ID}/${OPERATION_ID}.png`;
      },
      async createPatientPhotoSignedUrl(...args) {
        calls.push(["sign", ...args]);
        return "https://photos.example.test/signed";
      },
      async deletePatientPhoto(...args) {
        calls.push(["delete", ...args]);
      }
    }
  });

  assert.equal(photoStorage.patientPhotoStorageConfigured, true);
  assert.equal(
    await photoStorage.uploadPatientPhoto(OWNER_UID, PATIENT_ID, PNG_FILE, OPERATION_ID),
    `r2/${OWNER_UID}/${PATIENT_ID}/${OPERATION_ID}.png`
  );
  assert.equal(calls[0][0], "upload");
  assert.equal(supabase.calls.length, 0);

  assert.equal(
    await photoStorage.createPatientPhotoSignedUrl(
      OWNER_UID,
      PATIENT_ID,
      `r2/${OWNER_UID}/${PATIENT_ID}/${OPERATION_ID}.png`
    ),
    "https://photos.example.test/signed"
  );
  assert.equal(
    await photoStorage.createPatientPhotoSignedUrl(OWNER_UID, PATIENT_ID, `${OWNER_UID}/${PATIENT_ID}/old.jpg`),
    "https://supabase.example.test/photo"
  );
  assert.equal(supabase.calls[0][0], "createSignedUrl");
});

test("native uploads stay on Supabase and configured R2 paths remain readable", async () => {
  const calls = [];
  const { photoStorage, supabase } = createStorage({
    native: true,
    r2Client: {
      async uploadPatientPhoto(...args) {
        calls.push(["upload", ...args]);
      },
      async createPatientPhotoSignedUrl(...args) {
        calls.push(["sign", ...args]);
        return "https://photos.example.test/signed";
      },
      async deletePatientPhoto(...args) {
        calls.push(["delete", ...args]);
      }
    }
  });

  await photoStorage.uploadPatientPhoto(OWNER_UID, PATIENT_ID, PNG_FILE, OPERATION_ID);
  assert.equal(supabase.calls[0][0], "upload");
  assert.equal(calls.length, 0);
  await photoStorage.createPatientPhotoSignedUrl(
    OWNER_UID,
    PATIENT_ID,
    `r2/${OWNER_UID}/${PATIENT_ID}/${OPERATION_ID}.png`
  );
  assert.equal(calls[0][0], "sign");
});

test("only explicit missing R2 configuration falls back to Supabase", async () => {
  const missingBucket = new R2PhotoRequestError({
    status: 503,
    code: "r2_not_configured",
    fallbackToSupabase: true
  });
  const { photoStorage, supabase } = createStorage({
    r2Client: {
      async uploadPatientPhoto() {
        throw missingBucket;
      }
    }
  });

  const result = await photoStorage.uploadPatientPhoto(
    OWNER_UID,
    PATIENT_ID,
    PNG_FILE,
    OPERATION_ID
  );
  assert.equal(result, `${OWNER_UID}/${PATIENT_ID}/${OPERATION_ID}.png`);
  assert.equal(supabase.calls.length, 1);

  const unavailableStorage = createStorage({
    r2Client: {
      async uploadPatientPhoto() {
        throw new R2PhotoRequestError({ code: "network_unavailable", retryable: true });
      }
    }
  });
  await assert.rejects(
    unavailableStorage.photoStorage.uploadPatientPhoto(
      OWNER_UID,
      PATIENT_ID,
      PNG_FILE,
      OPERATION_ID
    ),
    { code: "network_unavailable" }
  );
});

test("R2 client sends Firebase auth, idempotency metadata, and does not send cookies", async () => {
  const calls = [];
  const client = createR2PhotoClient({
    workerUrl: "https://photos.example.test/",
    getIdToken: async () => "firebase-id-token",
    fetcher: async (url, options) => {
      calls.push({ url: String(url), options });
      return Response.json({
        path: `r2/${OWNER_UID}/${PATIENT_ID}/${OPERATION_ID}.png`
      }, { status: 201 });
    }
  });

  const path = await client.uploadPatientPhoto(OWNER_UID, PATIENT_ID, PNG_FILE, OPERATION_ID);
  assert.equal(path, `r2/${OWNER_UID}/${PATIENT_ID}/${OPERATION_ID}.png`);
  assert.equal(calls[0].url, "https://photos.example.test/photos/upload");
  assert.equal(calls[0].options.headers.Authorization, "Bearer firebase-id-token");
  assert.equal(calls[0].options.headers["Idempotency-Key"], OPERATION_ID);
  assert.equal(calls[0].options.headers["X-Patient-Id"], PATIENT_ID);
  assert.equal(calls[0].options.credentials, "omit");
});

test("photo service rejects cross-account requests and invalid upload types", async () => {
  const { auth, photoStorage } = createStorage();
  await assert.rejects(
    photoStorage.uploadPatientPhoto("different-owner", PATIENT_ID, PNG_FILE, OPERATION_ID),
    /no puede acceder/
  );
  auth.currentUser = { uid: OWNER_UID };
  await assert.rejects(
    photoStorage.uploadPatientPhoto(OWNER_UID, PATIENT_ID, new Blob(["bad"]), OPERATION_ID),
    /JPG, PNG o WebP/
  );
});
