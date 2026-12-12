import assert from "node:assert/strict";
import test from "node:test";
import { createSecureStoragePersistence } from "../src/firebase/secureStoragePersistence.js";

test("secure Auth persistence stores, reads, and removes values through native storage", async () => {
  const values = new Map();
  const storage = {
    set: async (key, value, convertDate) => {
      assert.equal(convertDate, false);
      values.set(key, value);
    },
    get: async (key, convertDate) => {
      assert.equal(convertDate, false);
      return values.get(key) ?? null;
    },
    remove: async key => values.delete(key)
  };
  const Persistence = createSecureStoragePersistence({
    storage,
    isNativePlatform: () => true
  });
  const persistence = new Persistence();
  const updates = [];
  const listener = value => updates.push(value);

  assert.equal(await persistence._isAvailable(), true);
  persistence._addListener("firebase-user", listener);
  await persistence._set("firebase-user", { refreshToken: "test-token" });
  assert.deepEqual(await persistence._get("firebase-user"), {
    refreshToken: "test-token"
  });
  await persistence._remove("firebase-user");
  assert.deepEqual(updates, [
    { refreshToken: "test-token" },
    null
  ]);
  assert.equal(await persistence._get("firebase-user"), null);
  persistence._removeListener("firebase-user", listener);
});

test("secure Auth persistence is unavailable outside native platforms", async () => {
  const Persistence = createSecureStoragePersistence({
    storage: {},
    isNativePlatform: () => false
  });

  const persistence = new Persistence();
  assert.equal(await persistence._isAvailable(), false);
});

test("secure Auth persistence is provided as a Firebase-instantiable class", () => {
  const Persistence = createSecureStoragePersistence({
    storage: {},
    isNativePlatform: () => true
  });

  assert.equal(typeof Persistence, "function");
  assert.equal(Persistence.type, "LOCAL");
  assert.equal(new Persistence().type, "LOCAL");
});
