import assert from "node:assert/strict";
import test from "node:test";
import { createSignIn } from "../src/firebase/createSignIn.js";

function createDependencies(overrides = {}) {
  const calls = [];
  const user = { uid: "owner-1" };
  const dependencies = {
    auth: {},
    signInWithEmailAndPassword: async () => {
      calls.push("web-auth");
      return { user };
    },
    isNativePlatform: () => true,
    authenticateNative: async () => {
      calls.push("native-auth");
    },
    scheduleNativeSync: async () => {
      calls.push("schedule");
    },
    requestNativeSync: async () => {
      calls.push("enqueue");
    },
    signOutNative: async () => {
      calls.push("native-sign-out");
    },
    ...overrides
  };
  return { calls, dependencies, user };
}

test("native auth failure does not block a successful app login", async () => {
  const { calls, dependencies, user } = createDependencies({
    authenticateNative: async () => {
      calls.push("native-auth");
      throw Object.assign(new Error("Native auth unavailable"), { code: "native-auth-failed" });
    }
  });

  const result = await createSignIn(dependencies)("test@example.com", "password");

  assert.equal(result.user, user);
  assert.equal(result.backgroundSyncError.code, "native-auth-failed");
  assert.deepEqual(calls, ["web-auth", "native-auth", "native-sign-out"]);
});

test("native login enqueues pending work after authenticating and scheduling periodic sync", async () => {
  const { calls, dependencies, user } = createDependencies();

  const result = await createSignIn(dependencies)("test@example.com", "password");

  assert.equal(result.user, user);
  assert.equal(result.backgroundSyncError, null);
  assert.deepEqual(calls, ["web-auth", "native-auth", "schedule", "enqueue"]);
});

test("invalid web credentials fail before attempting native authentication", async () => {
  const { calls, dependencies } = createDependencies({
    signInWithEmailAndPassword: async () => {
      calls.push("web-auth");
      throw Object.assign(new Error("Invalid credentials"), { code: "auth/invalid-credential" });
    }
  });

  await assert.rejects(
    createSignIn(dependencies)("test@example.com", "password"),
    error => error.code === "auth/invalid-credential"
  );
  assert.deepEqual(calls, ["web-auth"]);
});

test("web login skips native background authentication", async () => {
  const { calls, dependencies, user } = createDependencies({
    isNativePlatform: () => false
  });

  const result = await createSignIn(dependencies)("test@example.com", "password");

  assert.equal(result.user, user);
  assert.equal(result.backgroundSyncError, null);
  assert.deepEqual(calls, ["web-auth"]);
});
