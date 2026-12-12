package com.espacionutricionista.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;
import androidx.work.Constraints;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import androidx.work.WorkManager;
import com.google.android.gms.tasks.Tasks;
import com.google.android.gms.tasks.Task;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.Timestamp;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.firestore.DocumentReference;
import com.google.firebase.firestore.DocumentSnapshot;
import com.google.firebase.firestore.FieldValue;
import com.google.firebase.firestore.FirebaseFirestore;
import com.google.firebase.firestore.SetOptions;
import com.google.firebase.firestore.Transaction;
import net.zetetic.database.sqlcipher.SQLiteDatabase;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.ExecutionException;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public class NativeOutboxSyncWorker extends Worker {
    private static final String TAG = "EspacioOutboxSync";
    private static final int BATCH_SIZE = 20;
    private static final String DATABASE_NAME = "espacio_nutricionista_encryptedSQLite.db";
    private static final String DATABASE_MIGRATION_LOCK = "sqlite-encryption-migration.lock";
    private static final String IMMEDIATE_WORK_NAME = "espacio-immediate-outbox-sync";
    private static final String PHOTO_BUCKET = "patient-images";
    private static final Object MISSING_VALUE = new Object();
    private static final Set<String> METADATA_FIELDS = new HashSet<>(Arrays.asList(
        "id", "ownerUid", "operationId", "version", "updatedAt", "createdAt"
    ));

    public NativeOutboxSyncWorker(@NonNull Context context, @NonNull WorkerParameters parameters) {
        super(context, parameters);
    }

    @NonNull
    @Override
    public Result doWork() {
        SQLiteDatabase database = null;
        try {
            if (isDatabaseMigrationInProgress()) return Result.retry();
            FirebaseApp app = getFirebaseApp();
            FirebaseUser user = FirebaseAuth.getInstance(app).getCurrentUser();
            if (user == null) {
                Log.w(TAG, "Background sync deferred: Firebase native user is missing.");
                return Result.failure();
            }

            System.loadLibrary("sqlcipher");
            File databaseFile = getApplicationContext().getDatabasePath(DATABASE_NAME);
            if (!databaseFile.exists()) return Result.retry();
            database = SQLiteDatabase.openDatabase(
                databaseFile.getAbsolutePath(),
                getDatabasePassphrase(),
                null,
                SQLiteDatabase.OPEN_READWRITE,
                null
            );
            if (isDatabaseMigrationInProgress()) return Result.retry();
            List<JSONObject> operations = getPendingOperations(database, user.getUid());
            FirebaseFirestore firestore = FirebaseFirestore.getInstance(app);
            String idToken = Tasks.await(user.getIdToken(false), 30, TimeUnit.SECONDS).getToken();
            if (idToken == null || idToken.isEmpty()) {
                throw new IllegalStateException("Firebase no devolvió un token de acceso.");
            }

            int synced = 0;
            int failed = 0;
            int conflicts = 0;
            for (JSONObject operation : operations) {
                if (isDatabaseMigrationInProgress()) return Result.retry();
                String operationId = operation.optString("id", "");
                try {
                    JSONObject ack = syncOperation(
                        database,
                        firestore,
                        user.getUid(),
                        idToken,
                        operation
                    );
                    markSynced(database, operationId, operation, ack);
                    synced++;
                } catch (NativeSyncConflictException error) {
                    markConflict(database, operationId, operation, error.conflict);
                    conflicts++;
                } catch (Exception error) {
                    markFailed(database, operationId, operation, error);
                    failed++;
                }

            }
            Log.i(TAG, "Background sync batch complete: synced=" + synced
                + ", failed=" + failed + ", conflicts=" + conflicts);
            if (failed > 0) return Result.retry();
            if (hasDuePendingOperations(database, user.getUid())) enqueueNextBatch();
            return Result.success();
        } catch (Exception error) {
            Log.w(TAG, "Background sync could not start: " + error.getClass().getSimpleName());
            return Result.retry();
        } finally {
            if (database != null && database.isOpen()) database.close();
        }
    }

    private boolean isDatabaseMigrationInProgress() {
        return new File(
            getApplicationContext().getFilesDir(),
            DATABASE_MIGRATION_LOCK
        ).exists();
    }

    private String getDatabasePassphrase() throws Exception {
        Context context = getApplicationContext();
        MasterKey masterKey = new MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build();
        SharedPreferences preferences = EncryptedSharedPreferences.create(
            context,
            "sqlite_encrypted_shared_prefs",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        );
        String passphrase = preferences.getString("secret", "");
        if (passphrase == null || passphrase.isEmpty()) {
            throw new IllegalStateException("No se encontró la clave protegida de SQLite.");
        }
        return passphrase;
    }

    private FirebaseApp getFirebaseApp() throws JSONException {
        String configJson = getInputData().getString("firebaseConfig");
        JSONObject config = new JSONObject(configJson == null ? "{}" : configJson);
        String apiKey = config.optString("apiKey", "");
        String appId = config.optString("appId", "");
        String projectId = config.optString("projectId", "");
        if (apiKey.isEmpty() || appId.isEmpty() || projectId.isEmpty()) {
            throw new IllegalArgumentException("La configuración de Firebase está incompleta.");
        }
        FirebaseOptions options = new FirebaseOptions.Builder()
            .setApiKey(apiKey)
            .setApplicationId(appId)
            .setProjectId(projectId)
            .setStorageBucket(config.optString("storageBucket", null))
            .setGcmSenderId(config.optString("messagingSenderId", null))
            .build();
        FirebaseApp app;
        try {
            app = FirebaseApp.getInstance();
        } catch (IllegalStateException error) {
            app = FirebaseApp.initializeApp(getApplicationContext(), options);
        }
        if (app == null || !projectId.equals(app.getOptions().getProjectId())) {
            throw new IllegalStateException("Firebase nativo no está configurado para el proyecto esperado.");
        }
        return app;
    }

    private List<JSONObject> getPendingOperations(SQLiteDatabase database, String ownerUid)
        throws JSONException {
        List<JSONObject> operations = new ArrayList<>();
        long now = System.currentTimeMillis();
        try (Cursor cursor = database.rawQuery(
            "SELECT operationJson FROM outbox WHERE ownerUid=? AND status='pending' ORDER BY createdAt ASC",
            new String[] { ownerUid }
        )) {
            while (cursor.moveToNext() && operations.size() < BATCH_SIZE) {
                JSONObject operation = new JSONObject(cursor.getString(0));
                if (operation.optLong("nextAttemptAt", 0) <= now) operations.add(operation);
            }
        }
        return operations;
    }

    private boolean hasDuePendingOperations(SQLiteDatabase database, String ownerUid)
        throws JSONException {
        long now = System.currentTimeMillis();
        try (Cursor cursor = database.rawQuery(
            "SELECT operationJson FROM outbox WHERE ownerUid=? AND status='pending'",
            new String[] { ownerUid }
        )) {
            while (cursor.moveToNext()) {
                if (new JSONObject(cursor.getString(0)).optLong("nextAttemptAt", 0) <= now) {
                    return true;
                }
            }
        }
        return false;
    }

    private void enqueueNextBatch() {
        Constraints constraints = new Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build();
        OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(NativeOutboxSyncWorker.class)
            .setConstraints(constraints)
            .setInputData(getInputData())
            .build();
        WorkManager.getInstance(getApplicationContext()).enqueueUniqueWork(
            IMMEDIATE_WORK_NAME,
            ExistingWorkPolicy.APPEND_OR_REPLACE,
            request
        );
    }

    private JSONObject syncOperation(
        SQLiteDatabase database,
        FirebaseFirestore firestore,
        String ownerUid,
        String idToken,
        JSONObject operation
    ) throws Exception {
        String entityType = operation.optString("entityType", "");
        if ("photos".equals(entityType)) {
            return syncPhotoOperation(database, firestore, ownerUid, idToken, operation);
        }
        return syncRecordOperation(firestore, ownerUid, operation);
    }

    private JSONObject syncRecordOperation(
        FirebaseFirestore firestore,
        String ownerUid,
        JSONObject operation
    ) throws Exception {
        String collection = collectionFor(operation.optString("entityType", ""));
        String entityId = operation.optString("entityId", "");
        String operationId = operation.optString("operationId", "");
        String action = operation.optString("action", "");
        if (entityId.isEmpty() || operationId.isEmpty()) {
            throw new IllegalArgumentException("La operación no tiene identificadores válidos.");
        }
        long baseVersion = operation.optLong("baseVersion", 0);
        JSONObject payloadJson = operation.optJSONObject("payload");
        Map<String, Object> payload = jsonObjectToMap(payloadJson);
        Map<String, Object> baseValue = jsonObjectToMap(operation.optJSONObject("baseValue"));
        DocumentReference reference = firestore.collection(collection).document(entityId);

        Map<String, Object> ack = awaitTask(firestore.runTransaction(transaction -> {
            DocumentSnapshot snapshot = transaction.get(reference);
            Map<String, Object> current = snapshot.exists() && snapshot.getData() != null
                ? new HashMap<>(snapshot.getData())
                : new HashMap<>();
            if (operationId.equals(current.get("operationId"))) {
                return createAck(operationId, entityId, current.get("version"));
            }

            Map<String, Object> resolvedPayload = new HashMap<>(payload);
            Object pendingPhotos = payload.get("progressPhotos");
            if (pendingPhotos instanceof List) {
                resolvedPayload.put(
                    "progressPhotos",
                    resolveProgressPhotos((List<?>) pendingPhotos, current.get("progressPhotos"))
                );
            }

            long currentVersion = numberValue(current.get("version"), 0);
            if (snapshot.exists() && currentVersion != baseVersion) {
                Map<String, Object> fieldConflicts = "update".equals(action)
                    ? findFieldConflicts(payload, current, baseValue)
                    : new HashMap<>();
                if ("update".equals(action) && fieldConflicts.isEmpty()) {
                    Map<String, Object> merged = new HashMap<>(current);
                    merged.putAll(resolvedPayload);
                    merged.put("ownerUid", ownerUid);
                    merged.put("operationId", operationId);
                    merged.put("version", currentVersion + 1);
                    merged.put("updatedAt", FieldValue.serverTimestamp());
                    transaction.set(reference, merged, SetOptions.merge());
                    return createAck(operationId, entityId, currentVersion + 1);
                }
                throw new NativeSyncConflictException(createConflict(
                    operationId,
                    entityId,
                    baseVersion,
                    currentVersion,
                    current,
                    payload,
                    fieldConflicts
                ));
            }

            Map<String, Object> update = new HashMap<>();
            update.putAll(current);
            if ("delete".equals(action)) {
                update.put("ownerUid", ownerUid);
                update.put("operationId", operationId);
                update.put("version", baseVersion + 1);
                update.put("deletedAt", FieldValue.serverTimestamp());
                update.put("updatedAt", FieldValue.serverTimestamp());
            } else {
                update.putAll(resolvedPayload);
                update.put("ownerUid", ownerUid);
                update.put("operationId", operationId);
                update.put("version", baseVersion + 1);
                update.put("updatedAt", FieldValue.serverTimestamp());
            }
            transaction.set(reference, update, SetOptions.merge());
            return createAck(operationId, entityId, baseVersion + 1);
        }));
        return new JSONObject(ack);
    }

    private JSONObject syncPhotoOperation(
        SQLiteDatabase database,
        FirebaseFirestore firestore,
        String ownerUid,
        String idToken,
        JSONObject operation
    ) throws Exception {
        JSONObject payload = operation.getJSONObject("payload");
        String photoId = payload.getString("photoId");
        String patientId = payload.getString("patientId");
        String followupId = payload.optString("followupId", "");
        String operationId = operation.getString("operationId");
        JSONObject photo = getPhoto(database, ownerUid, photoId);
        if (photo == null) throw new IllegalStateException("No se encontró la foto local pendiente.");

        String localPath = photo.optString("localPath", "");
        File photoFile = resolveLocalPhoto(localPath);
        if (photoFile.length() == 0) throw new IllegalArgumentException("El archivo de foto está vacío.");
        String mime = photo.optString("mime", "image/jpeg");
        String extension = extensionForMime(mime);
        String remotePath = ownerUid + "/" + patientId + "/" + operationId + "." + extension;
        String supabaseUrl = trimTrailingSlash(inputString("supabaseUrl"));
        String publishableKey = inputString("supabasePublishableKey");
        if (supabaseUrl.isEmpty() || publishableKey.isEmpty()) {
            throw new IllegalStateException("Supabase Storage no está configurado para la sincronización Android.");
        }

        File uploadFile = LocalPhotoCrypto.decryptToCache(getApplicationContext(), photoFile);
        try {
            if (uploadFile.length() == 0 || uploadFile.length() > 5 * 1024 * 1024) {
                throw new IllegalArgumentException("El archivo de foto está vacío o supera 5 MB.");
            }
            uploadPhoto(supabaseUrl, publishableKey, idToken, remotePath, mime, uploadFile);
        } finally {
            if (uploadFile.exists() && !uploadFile.delete()) {
                Log.w(TAG, "Temporary decrypted photo could not be removed.");
            }
        }
        String remoteUrl = createSignedUrl(supabaseUrl, publishableKey, idToken, remotePath);
        syncPhotoReference(
            firestore,
            ownerUid,
            patientId,
            followupId,
            photoId,
            operationId,
            remotePath,
            payload.optString("caption", "")
        );
        markPhotoUploaded(database, ownerUid, photo, remotePath, remoteUrl);
        JSONObject ack = new JSONObject();
        ack.put("operationId", operationId);
        ack.put("remotePath", remotePath);
        ack.put("remoteUrl", remoteUrl);
        return ack;
    }

    private JSONObject getPhoto(SQLiteDatabase database, String ownerUid, String photoId)
        throws JSONException {
        try (Cursor cursor = database.rawQuery(
            "SELECT recordJson FROM photos WHERE id=? AND ownerUid=?",
            new String[] { photoId, ownerUid }
        )) {
            return cursor.moveToFirst() ? new JSONObject(cursor.getString(0)) : null;
        }
    }

    private File resolveLocalPhoto(String localPath) throws Exception {
        if (localPath.isEmpty() || localPath.contains("..") || localPath.startsWith("/")) {
            throw new IllegalArgumentException("La ruta de la foto local no es válida.");
        }
        File root = getApplicationContext().getFilesDir().getCanonicalFile();
        File file = new File(root, localPath).getCanonicalFile();
        if (!file.toPath().startsWith(root.toPath()) || !file.isFile()) {
            throw new IllegalStateException("No se encontró el archivo local de la foto.");
        }
        return file;
    }

    private void uploadPhoto(
        String supabaseUrl,
        String publishableKey,
        String idToken,
        String remotePath,
        String mime,
        File file
    ) throws Exception {
        String encodedPath = encodePath(remotePath);
        URL url = new URL(supabaseUrl + "/storage/v1/object/" + PHOTO_BUCKET + "/" + encodedPath);
        HttpURLConnection connection = openSupabaseConnection(url, publishableKey, idToken, "POST");
        connection.setRequestProperty("Content-Type", mime);
        connection.setFixedLengthStreamingMode(file.length());
        connection.setDoOutput(true);
        try (InputStream input = new FileInputStream(file);
             OutputStream output = connection.getOutputStream()) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
        }
        int status = connection.getResponseCode();
        String response = readResponse(connection, status);
        connection.disconnect();
        if (status >= 200 && status < 300) return;
        String lowerResponse = response.toLowerCase();
        if (status == 409
            && (lowerResponse.contains("duplicate") || lowerResponse.contains("already exists"))) return;
        throw new IllegalStateException("Supabase Storage respondió HTTP " + status + ".");
    }

    private String createSignedUrl(
        String supabaseUrl,
        String publishableKey,
        String idToken,
        String remotePath
    ) throws Exception {
        URL url = new URL(
            supabaseUrl + "/storage/v1/object/sign/" + PHOTO_BUCKET + "/" + encodePath(remotePath)
        );
        HttpURLConnection connection = openSupabaseConnection(url, publishableKey, idToken, "POST");
        connection.setRequestProperty("Content-Type", "application/json");
        connection.setDoOutput(true);
        byte[] body = "{\"expiresIn\":3600}".getBytes(StandardCharsets.UTF_8);
        connection.setFixedLengthStreamingMode(body.length);
        try (OutputStream output = connection.getOutputStream()) {
            output.write(body);
        }
        int status = connection.getResponseCode();
        String response = readResponse(connection, status);
        connection.disconnect();
        if (status < 200 || status >= 300) {
            throw new IllegalStateException("Supabase Storage no pudo crear una URL firmada (HTTP " + status + ").");
        }
        String signedPath = new JSONObject(response).getString("signedURL");
        return signedPath.startsWith("http")
            ? signedPath
            : supabaseUrl + (signedPath.startsWith("/") ? "" : "/") + signedPath;
    }

    private HttpURLConnection openSupabaseConnection(
        URL url,
        String publishableKey,
        String idToken,
        String method
    ) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setRequestMethod(method);
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(30000);
        connection.setRequestProperty("apikey", publishableKey);
        connection.setRequestProperty("Authorization", "Bearer " + idToken);
        return connection;
    }

    private String readResponse(HttpURLConnection connection, int status) throws Exception {
        InputStream input = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
        if (input == null) return "";
        try (InputStream stream = input; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096];
            int count;
            while ((count = stream.read(buffer)) != -1) output.write(buffer, 0, count);
            return output.toString(StandardCharsets.UTF_8.name());
        }
    }

    private void syncPhotoReference(
        FirebaseFirestore firestore,
        String ownerUid,
        String patientId,
        String followupId,
        String photoId,
        String operationId,
        String remotePath,
        String caption
    ) throws Exception {
        boolean hasFollowup = !followupId.isEmpty();
        String collection = hasFollowup ? "appointments" : "patients";
        String entityId = hasFollowup ? followupId : patientId;
        DocumentReference reference = firestore.collection(collection).document(entityId);
        awaitTask(firestore.runTransaction(transaction -> {
            DocumentSnapshot snapshot = transaction.get(reference);
            Map<String, Object> current = snapshot.getData() == null
                ? new HashMap<>()
                : new HashMap<>(snapshot.getData());
            List<String> operationIds = stringList(current.get("photoOperationIds"));
            if (operationIds.contains(operationId)) return null;
            operationIds.add(operationId);
            Map<String, Object> update = new HashMap<>();
            update.put("ownerUid", ownerUid);
            update.put("photoOperationIds", operationIds);
            update.put("updatedAt", FieldValue.serverTimestamp());
            if (hasFollowup) {
                List<Map<String, Object>> photos = photoList(current.get("progressPhotos"));
                Map<String, Object> photo = new HashMap<>();
                photo.put("id", photoId);
                photo.put("path", remotePath);
                photo.put("caption", caption);
                photos.add(photo);
                update.put("progressPhotos", photos);
            } else {
                update.put("photoPath", remotePath);
            }
            transaction.set(reference, update, SetOptions.merge());
            return null;
        }));
    }

    private <T> T awaitTask(Task<T> task) throws Exception {
        try {
            return Tasks.await(task, 60, TimeUnit.SECONDS);
        } catch (ExecutionException error) {
            Throwable cause = error.getCause();
            if (cause instanceof Exception) throw (Exception) cause;
            throw error;
        }
    }

    private void markPhotoUploaded(
        SQLiteDatabase database,
        String ownerUid,
        JSONObject photo,
        String remotePath,
        String remoteUrl
    ) throws Exception {
        photo.put("status", "synced");
        photo.put("remotePath", remotePath);
        photo.put("remoteUrl", remoteUrl);
        photo.put("syncedAt", System.currentTimeMillis());
        database.execSQL(
            "INSERT OR REPLACE INTO photos (id, ownerUid, recordJson, version) VALUES (?, ?, ?, ?)",
            new Object[] { photo.getString("id"), ownerUid, photo.toString(), photo.optInt("version", 0) }
        );
    }

    private Map<String, Object> findFieldConflicts(
        Map<String, Object> payload,
        Map<String, Object> current,
        Map<String, Object> baseValue
    ) {
        Map<String, Object> conflicts = new HashMap<>();
        for (String field : payload.keySet()) {
            if (METADATA_FIELDS.contains(field)) continue;
            Object base = baseValue.containsKey(field) ? baseValue.get(field) : MISSING_VALUE;
            Object local = payload.get(field);
            Object server = current.containsKey(field) ? current.get(field) : MISSING_VALUE;
            boolean serverChanged = !equivalent(server, base);
            boolean localChanged = !equivalent(local, base);
            if (serverChanged && localChanged && !equivalent(server, local)) {
                Map<String, Object> values = new HashMap<>();
                values.put("localValue", local);
                values.put("serverValue", server == MISSING_VALUE ? null : firestoreValue(server));
                if (base != MISSING_VALUE) values.put("baseValue", base);
                conflicts.put(field, values);
            }
        }
        return conflicts;
    }

    private JSONObject createConflict(
        String operationId,
        String entityId,
        long baseVersion,
        long serverVersion,
        Map<String, Object> serverValue,
        Map<String, Object> localValue,
        Map<String, Object> conflicts
    ) {
        JSONObject result = new JSONObject();
        try {
            result.put("operationId", operationId);
            result.put("entityId", entityId);
            result.put("baseVersion", baseVersion);
            result.put("serverVersion", serverVersion);
            result.put("serverValue", jsonObjectFromMap(serverValue));
            result.put("localValue", jsonObjectFromMap(localValue));
            result.put("conflictFields", jsonObjectFromMap(conflicts));
        } catch (JSONException error) {
            throw new IllegalStateException("No se pudo serializar el conflicto de sincronización.", error);
        }
        return result;
    }

    private List<Object> resolveProgressPhotos(
        List<?> pendingPhotos,
        Object currentValue
    ) {
        Map<String, Map<String, Object>> syncedById = new HashMap<>();
        for (Map<String, Object> photo : photoList(currentValue)) {
            Object id = photo.get("id");
            Object path = photo.get("path");
            if (id != null && path != null) syncedById.put(String.valueOf(id), photo);
        }
        List<Object> resolved = new ArrayList<>();
        for (Object photo : pendingPhotos) {
            Object pathValue = photo instanceof String
                ? photo
                : photo instanceof Map
                    ? ((Map<?, ?>) photo).get("path")
                    : null;
            String localId = pathValue instanceof String
                ? getLocalPhotoId((String) pathValue)
                : null;
            if (localId == null) {
                resolved.add(photo);
                continue;
            }
            Map<String, Object> synced = syncedById.get(localId);
            if (synced == null) continue;
            if (photo instanceof Map) {
                Map<String, Object> merged = stringKeyMap((Map<?, ?>) photo);
                merged.put("id", synced.get("id"));
                merged.put("path", synced.get("path"));
                resolved.add(merged);
            } else {
                resolved.add(synced);
            }
        }
        return resolved;
    }

    private String getLocalPhotoId(String path) {
        if (path.startsWith("local://")) return path.substring("local://".length());
        if (path.contains("/") || path.contains(":") || path.isEmpty()) return null;
        return path;
    }

    private String collectionFor(String entityType) {
        switch (entityType) {
            case "patients": return "patients";
            case "followups": return "appointments";
            case "plans": return "plans";
            case "recipes": return "recipes";
            case "exercises": return "exercises";
            default: throw new IllegalArgumentException("Tipo de entidad no válido.");
        }
    }

    private Map<String, Object> createAck(String operationId, String entityId, Object version) {
        Map<String, Object> ack = new HashMap<>();
        ack.put("operationId", operationId);
        ack.put("entityId", entityId);
        ack.put("newVersion", numberValue(version, 0));
        ack.put("serverUpdatedAt", System.currentTimeMillis());
        return ack;
    }

    private void markSynced(
        SQLiteDatabase database,
        String operationId,
        JSONObject operation,
        JSONObject ack
    ) throws JSONException {
        operation.put("status", "synced");
        operation.put("synced", true);
        operation.put("syncedAt", System.currentTimeMillis());
        operation.put("ack", ack);
        updateOperation(database, operationId, operation, "synced");
    }

    private void markConflict(
        SQLiteDatabase database,
        String operationId,
        JSONObject operation,
        JSONObject conflict
    ) throws JSONException {
        operation.put("status", "conflict");
        operation.put("conflict", conflict);
        updateOperation(database, operationId, operation, "conflict");
    }

    private void markFailed(
        SQLiteDatabase database,
        String operationId,
        JSONObject operation,
        Exception error
    ) throws JSONException {
        int retryCount = operation.optInt("retryCount", 0);
        long delay = Math.min(30000, 1000L * (1L << Math.min(retryCount, 5)));
        operation.put("status", "pending");
        operation.put("retryCount", retryCount + 1);
        operation.put("nextAttemptAt", System.currentTimeMillis() + delay);
        operation.put("lastError", error.getClass().getSimpleName());
        updateOperation(database, operationId, operation, "pending");
    }

    private void updateOperation(
        SQLiteDatabase database,
        String operationId,
        JSONObject operation,
        String status
    ) {
        database.execSQL(
            "UPDATE outbox SET operationJson=?, status=?, retryCount=? WHERE id=?",
            new Object[] {
                operation.toString(),
                status,
                operation.optInt("retryCount", 0),
                operationId
            }
        );
    }

    private Map<String, Object> jsonObjectToMap(JSONObject object) throws JSONException {
        Map<String, Object> values = new HashMap<>();
        if (object == null) return values;
        Iterator<String> keys = object.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            values.put(key, jsonValue(object.get(key)));
        }
        return values;
    }

    private Object jsonValue(Object value) throws JSONException {
        if (value == JSONObject.NULL) return null;
        if (value instanceof JSONObject) return jsonObjectToMap((JSONObject) value);
        if (value instanceof JSONArray) {
            JSONArray array = (JSONArray) value;
            List<Object> items = new ArrayList<>();
            for (int index = 0; index < array.length(); index++) items.add(jsonValue(array.get(index)));
            return items;
        }
        return value;
    }

    private JSONObject jsonObjectFromMap(Map<String, Object> values) throws JSONException {
        JSONObject result = new JSONObject();
        for (Map.Entry<String, Object> entry : values.entrySet()) {
            result.put(entry.getKey(), firestoreValue(entry.getValue()));
        }
        return result;
    }

    private Object firestoreValue(Object value) {
        if (value instanceof Timestamp) {
            Timestamp timestamp = (Timestamp) value;
            Map<String, Object> result = new HashMap<>();
            result.put("seconds", timestamp.getSeconds());
            result.put("nanoseconds", timestamp.getNanoseconds());
            return result;
        }
        if (value instanceof Map) {
            Map<?, ?> map = (Map<?, ?>) value;
            Map<String, Object> result = new HashMap<>();
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                result.put(String.valueOf(entry.getKey()), firestoreValue(entry.getValue()));
            }
            return result;
        }
        if (value instanceof List) {
            List<Object> result = new ArrayList<>();
            for (Object item : (List<?>) value) result.add(firestoreValue(item));
            return result;
        }
        return value;
    }

    private boolean equivalent(Object left, Object right) {
        if (left == right) return true;
        if (left == null || right == null) return false;
        if (left instanceof Number && right instanceof Number) {
            return Double.compare(((Number) left).doubleValue(), ((Number) right).doubleValue()) == 0;
        }
        if (left instanceof Map && right instanceof Map) {
            Map<?, ?> leftMap = (Map<?, ?>) left;
            Map<?, ?> rightMap = (Map<?, ?>) right;
            if (!leftMap.keySet().equals(rightMap.keySet())) return false;
            for (Object key : leftMap.keySet()) {
                if (!equivalent(leftMap.get(key), rightMap.get(key))) return false;
            }
            return true;
        }
        if (left instanceof List && right instanceof List) {
            List<?> leftList = (List<?>) left;
            List<?> rightList = (List<?>) right;
            if (leftList.size() != rightList.size()) return false;
            for (int index = 0; index < leftList.size(); index++) {
                if (!equivalent(leftList.get(index), rightList.get(index))) return false;
            }
            return true;
        }
        return left.equals(right);
    }

    private long numberValue(Object value, long fallback) {
        return value instanceof Number ? ((Number) value).longValue() : fallback;
    }

    private List<Map<String, Object>> photoList(Object value) {
        List<Map<String, Object>> photos = new ArrayList<>();
        if (!(value instanceof List)) return photos;
        for (Object item : (List<?>) value) {
            if (item instanceof Map) photos.add(stringKeyMap((Map<?, ?>) item));
        }
        return photos;
    }

    private Map<String, Object> stringKeyMap(Map<?, ?> values) {
        Map<String, Object> result = new HashMap<>();
        for (Map.Entry<?, ?> entry : values.entrySet()) {
            if (entry.getKey() instanceof String) {
                result.put((String) entry.getKey(), entry.getValue());
            }
        }
        return result;
    }

    private List<String> stringList(Object value) {
        List<String> values = new ArrayList<>();
        if (!(value instanceof List)) return values;
        for (Object item : (List<?>) value) {
            if (item != null) values.add(String.valueOf(item));
        }
        return values;
    }

    private String extensionForMime(String mime) {
        switch (mime) {
            case "image/jpeg": return "jpg";
            case "image/png": return "png";
            case "image/webp": return "webp";
            default: throw new IllegalArgumentException("Tipo de imagen no permitido.");
        }
    }

    private String encodePath(String path) throws Exception {
        String[] parts = path.split("/");
        List<String> encoded = new ArrayList<>();
        for (String part : parts) {
            encoded.add(URLEncoder.encode(part, "UTF-8").replace("+", "%20"));
        }
        return String.join("/", encoded);
    }

    private String trimTrailingSlash(String value) {
        String result = value == null ? "" : value;
        while (result.endsWith("/")) result = result.substring(0, result.length() - 1);
        return result;
    }

    private String inputString(String key) {
        String value = getInputData().getString(key);
        return value == null ? "" : value;
    }

    private static class NativeSyncConflictException extends RuntimeException {
        final JSONObject conflict;

        NativeSyncConflictException(JSONObject conflict) {
            super("El registro cambió desde la versión base.");
            this.conflict = conflict;
        }
    }
}
