import test from "node:test";
import assert from "node:assert/strict";
import { createSyncEngine } from "../src/sync/createSyncEngine.js";

test("sync engine sends exactly 20 operations and does not resend them", async () => {
  const operations = Array.from({ length: 20 }, (_, index) => ({
    id: `operation-${index}`,
    operationId: `operation-${index}`,
    status: "pending",
    retryCount: 0,
    nextAttemptAt: 0,
    timestamp: index
  }));
  const received = [];
  const localData = {
    getPendingOperations: async (_ownerUid, limit) => operations
      .filter(operation => operation.status === "pending")
      .slice(0, limit),
    markOperationSynced: async operationId => {
      const operation = operations.find(item => item.id === operationId);
      operation.status = "synced";
    },
    markOperationFailed: async () => {},
    markOperationConflict: async () => {}
  };
  const remoteSync = {
    syncOperation: async (_ownerUid, operation) => {
      received.push(operation.operationId);
      return { operationId: operation.operationId };
    }
  };
  const engine = createSyncEngine({ localData, remoteSync, batchSize: 20 });

  const first = await engine.syncPending("owner-1");
  const second = await engine.syncPending("owner-1");

  assert.deepEqual(first, { attempted: 20, synced: 20, failed: 0, conflicts: 0 });
  assert.deepEqual(second, { attempted: 0, synced: 0, failed: 0, conflicts: 0 });
  assert.equal(received.length, 20);
  assert.equal(new Set(received).size, 20);
});

test("sync engine applies exponential backoff after a failure", async () => {
  const operation = {
    id: "operation-1",
    operationId: "operation-1",
    status: "pending",
    retryCount: 2,
    nextAttemptAt: 0,
    timestamp: 1
  };
  let failure;
  const localData = {
    getPendingOperations: async () => [operation],
    markOperationSynced: async () => {},
    markOperationFailed: async (_operationId, error, nextAttemptAt) => {
      failure = { error: error.message, nextAttemptAt };
    },
    markOperationConflict: async () => {}
  };
  const engine = createSyncEngine({
    localData,
    remoteSync: {
      syncOperation: async () => {
        throw new Error("network");
      }
    }
  });

  test("sync engine marks a field conflict without retrying", async () => {
    const operation = {
      id: "operation-conflict",
      operationId: "operation-conflict",
      status: "pending",
      retryCount: 0,
      nextAttemptAt: 0,
      timestamp: 1
    };
    let conflict;
    const localData = {
      getPendingOperations: async () => [operation],
      markOperationSynced: async () => {},
      markOperationFailed: async () => {},
      markOperationConflict: async (_operationId, value) => {
        conflict = value;
      }
    };
    const engine = createSyncEngine({
      localData,
      remoteSync: {
        syncOperation: async () => {
          const error = new Error("conflict");
          error.code = "sync/conflict";
          error.conflict = { conflictFields: { name: {} } };
          throw error;
        }
      }
    });

    const result = await engine.syncPending("owner-1");

    assert.deepEqual(result, { attempted: 1, synced: 0, failed: 0, conflicts: 1 });
    assert.ok(conflict.conflictFields.name);
  });

  const result = await engine.syncPending("owner-1");

  assert.deepEqual(result, { attempted: 1, synced: 0, failed: 1, conflicts: 0 });
  assert.equal(failure.error, "network");
  assert.ok(failure.nextAttemptAt > Date.now());
});
