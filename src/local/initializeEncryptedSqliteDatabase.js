function requireResult(result, message) {
  if (result?.result !== true) throw new Error(message);
}

function stableJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(",")}]`;
  }
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function comparableExport(exported) {
  if (!Array.isArray(exported?.tables)) {
    throw new Error("SQLite no devolvió una exportación completa para la migración.");
  }
  const tables = exported.tables
    .map(table => ({
      name: table.name,
      schema: table.schema || [],
      indexes: table.indexes || [],
      triggers: table.triggers || [],
      values: (table.values || []).map(stableJson).sort()
    }))
    .sort((left, right) => left.name.localeCompare(right.name));
  const views = (exported.views || [])
    .map(stableJson)
    .sort();
  return stableJson({ version: exported.version, tables, views });
}

function createPassphrase(cryptoApi) {
  if (typeof cryptoApi?.getRandomValues !== "function") {
    throw new Error("No hay un generador criptográfico para proteger SQLite.");
  }
  const bytes = cryptoApi.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function ensureEncryptionSecret(sqliteConnection, cryptoApi) {
  requireResult(
    await sqliteConnection.isInConfigEncryption(),
    "Activa androidIsEncryption en la configuración nativa de SQLite."
  );
  const secretStatus = await sqliteConnection.isSecretStored();
  if (secretStatus?.result === true) return;
  if (secretStatus?.result !== false) {
    throw new Error("No se pudo comprobar el secreto de cifrado de SQLite.");
  }
  await sqliteConnection.setEncryptionSecret(createPassphrase(cryptoApi));
}

async function exportDatabase(sqliteConnection, databaseName, version) {
  const connection = await sqliteConnection.createConnection(
    databaseName,
    false,
    "no-encryption",
    version,
    false
  );
  let exported;
  try {
    await connection.open();
    const result = await connection.exportToJson("full");
    if (!result?.export) {
      throw new Error("No se pudo exportar la base de datos local.");
    }
    exported = result.export;
  } catch (error) {
    await sqliteConnection.closeConnection(databaseName, false);
    throw error;
  }
  return { connection, exported };
}

async function importAndVerify(
  sqliteConnection,
  sourceExport,
  encryptedDatabaseName,
  databaseVersion
) {
  const importData = {
    ...sourceExport,
    database: encryptedDatabaseName,
    version: sourceExport.version || databaseVersion,
    encrypted: true,
    mode: "full",
    overwrite: true
  };
  await sqliteConnection.importFromJson(JSON.stringify(importData));
  requireResult(
    await sqliteConnection.isDatabaseEncrypted(encryptedDatabaseName),
    "La nueva base local no quedó cifrada; se conserva la base anterior."
  );

  const encryptedConnection = await sqliteConnection.createConnection(
    encryptedDatabaseName,
    true,
    "secret",
    databaseVersion,
    false
  );
  try {
    await encryptedConnection.open();
    const encryptedExport = await encryptedConnection.exportToJson("full");
    if (
      comparableExport(sourceExport)
      !== comparableExport(encryptedExport?.export)
    ) {
      throw new Error("La verificación de datos SQLite no coincidió; se conserva la base anterior.");
    }
  } finally {
    await sqliteConnection.closeConnection(encryptedDatabaseName, false);
  }
}

async function openEncryptedDatabase(sqliteConnection, databaseName, version) {
  const encryptedConnection = await sqliteConnection.createConnection(
    databaseName,
    true,
    "secret",
    version,
    false
  );
  try {
    await encryptedConnection.open();
    return encryptedConnection;
  } catch (error) {
    await sqliteConnection.closeConnection(databaseName, false);
    throw error;
  }
}

export async function initializeEncryptedSqliteDatabase({
  sqliteConnection,
  legacyDatabaseName,
  encryptedDatabaseName,
  databaseVersion,
  schema,
  migrationGuard,
  cryptoApi = globalThis.crypto
}) {
  if (!sqliteConnection || !legacyDatabaseName || !encryptedDatabaseName || !schema) {
    throw new Error("Faltan datos para inicializar SQLite cifrado.");
  }
  await ensureEncryptionSecret(sqliteConnection, cryptoApi);

  const legacyExists = (await sqliteConnection.isDatabase(legacyDatabaseName)).result === true;
  const encryptedExists = (await sqliteConnection.isDatabase(encryptedDatabaseName)).result === true;

  if (legacyExists) {
    if (
      typeof migrationGuard?.begin !== "function"
      || typeof migrationGuard.complete !== "function"
    ) {
      throw new Error("No se puede migrar SQLite sin bloquear la sincronización en segundo plano.");
    }
    await migrationGuard.begin();
    await sqliteConnection.closeAllConnections();
    const { connection: legacyConnection, exported: sourceExport } = await exportDatabase(
      sqliteConnection,
      legacyDatabaseName,
      databaseVersion
    );
    try {
      await importAndVerify(
        sqliteConnection,
        sourceExport,
        encryptedDatabaseName,
        databaseVersion
      );
      await legacyConnection.delete();
    } finally {
      await sqliteConnection.closeConnection(legacyDatabaseName, false);
    }
  } else if (encryptedExists) {
    requireResult(
      await sqliteConnection.isDatabaseEncrypted(encryptedDatabaseName),
      "La base local existente no está cifrada; no se abrirá para evitar exponer datos."
    );
  }

  const encryptedConnection = await openEncryptedDatabase(
    sqliteConnection,
    encryptedDatabaseName,
    databaseVersion
  );
  try {
    await encryptedConnection.execute(schema);
    await migrationGuard?.complete();
    return encryptedConnection;
  } catch (error) {
    await sqliteConnection.closeConnection(encryptedDatabaseName, false);
    throw error;
  }
}
