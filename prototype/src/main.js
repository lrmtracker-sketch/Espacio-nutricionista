import { CapacitorSQLite, SQLiteConnection } from "@capacitor-community/sqlite";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { Network } from "@capacitor/network";
import { signIn, syncPhotoOperation } from "./firebase.js";

const status = document.querySelector("#status");
const sqlite = new SQLiteConnection(CapacitorSQLite);
let database;
let offline = false;

function log(message) {
  status.textContent = `${new Date().toISOString()} ${message}\n${status.textContent}`;
}

async function openDatabase() {
  const connection = await sqlite.createConnection(
    "espacio_prototype",
    false,
    "no-encryption",
    1,
    false
  );
  await connection.open();
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS outbox (
      id TEXT PRIMARY KEY NOT NULL,
      entityType TEXT NOT NULL,
      entityId TEXT NOT NULL,
      action TEXT NOT NULL,
      localPath TEXT NOT NULL,
      status TEXT NOT NULL,
      retryCount INTEGER NOT NULL DEFAULT 0,
      createdAt INTEGER NOT NULL
    );
  `);
  database = connection;
  log("SQLite abierto");
}

async function takePhoto() {
  const photo = await Camera.getPhoto({
    quality: 80,
    width: 1024,
    height: 1024,
    correctOrientation: true,
    resultType: CameraResultType.Uri,
    source: CameraSource.Camera
  });
  if (!photo.path) throw new Error("La cámara no devolvió una ruta local.");

  const id = crypto.randomUUID();
  const localPath = `photos/${id}.jpg`;
  await Filesystem.mkdir({
    path: "photos",
    directory: Directory.Data,
    recursive: true
  });
  await Filesystem.copy({
    from: photo.path,
    to: localPath,
    toDirectory: Directory.Data
  });
  await database.run(
    "INSERT INTO outbox (id, entityType, entityId, action, localPath, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [id, "patient", id, "create", localPath, "pending", Date.now()]
  );
  log(`Foto guardada localmente: ${localPath}`);
}

async function syncPending() {
  if (offline) {
    log("Modo offline simulado: se conserva la cola");
    return;
  }
  const network = await Network.getStatus();
  if (!network.connected) {
    log("Sin red: se conserva la cola");
    return;
  }

  const result = await database.query(
    "SELECT id, entityType, entityId, action, localPath, retryCount FROM outbox WHERE status = 'pending' ORDER BY createdAt"
  );
  for (const operation of result.values || []) {
    try {
      await syncPhotoOperation(operation);
      await database.run("UPDATE outbox SET status = 'synced' WHERE id = ?", [operation.id]);
      log(`ACK recibido: ${operation.id}`);
    } catch (error) {
      await database.run(
        "UPDATE outbox SET retryCount = retryCount + 1 WHERE id = ?",
        [operation.id]
      );
      log(`Reintento pendiente: ${operation.id} - ${error.message}`);
    }
  }
}

document.querySelector("#login").addEventListener("click", async () => {
  try {
    await signIn(
      document.querySelector("#email").value,
      document.querySelector("#password").value
    );
    log("Sesión iniciada");
  } catch (error) {
    log(`Error de acceso: ${error.message}`);
  }
});

document.querySelector("#take-photo").addEventListener("click", async () => {
  try {
    await takePhoto();
  } catch (error) {
    log(`Error de cámara: ${error.message}`);
  }
});

document.querySelector("#sync").addEventListener("click", syncPending);
document.querySelector("#toggle-offline").addEventListener("click", () => {
  offline = !offline;
  document.querySelector("#toggle-offline").textContent = offline
    ? "Restaurar conexión"
    : "Simular offline";
  log(offline ? "Offline simulado" : "Conexión restaurada");
  if (!offline) syncPending();
});

Network.addListener("networkStatusChange", status => {
  log(`Estado de red: ${status.connected ? "conectado" : "desconectado"}`);
  if (status.connected && !offline) syncPending();
});

openDatabase().catch(error => log(`Error SQLite: ${error.message}`));
