const DEFAULT_BATCH_SIZE = 20;

function retryDelay(retryCount) {
  return Math.min(30_000, 1_000 * (2 ** retryCount));
}

export function createSyncEngine({
  localData,
  remoteSync,
  batchSize = DEFAULT_BATCH_SIZE
}) {
  if (!localData || !remoteSync) {
    throw new Error("Se requieren adaptadores local y remoto para sincronizar.");
  }

  async function syncPending(ownerUid) {
    if (!ownerUid) throw new Error("Se requiere una cuenta autenticada para sincronizar.");
    const operations = await localData.getPendingOperations(ownerUid, batchSize);
    const result = { attempted: 0, synced: 0, failed: 0, conflicts: 0 };

    for (const operation of operations) {
      result.attempted += 1;
      try {
        const ack = await remoteSync.syncOperation(ownerUid, operation);
        await localData.markOperationSynced(operation.id, ack);
        result.synced += 1;
      } catch (error) {
        if (error.code === "sync/conflict") {
          await localData.markOperationConflict(operation.id, error.conflict);
          result.conflicts += 1;
        } else {
          const nextAttemptAt = Date.now() + retryDelay(operation.retryCount || 0);
          await localData.markOperationFailed(operation.id, error, nextAttemptAt);
          result.failed += 1;
        }
      }
    }
    return result;
  }

  return Object.freeze({ syncPending });
}
