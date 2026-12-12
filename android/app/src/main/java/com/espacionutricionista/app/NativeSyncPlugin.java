package com.espacionutricionista.app;

import android.content.Context;
import androidx.work.Constraints;
import androidx.work.Data;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.TimeUnit;
import org.json.JSONException;

@CapacitorPlugin(name = "NativeSync")
public class NativeSyncPlugin extends Plugin {
    private static final String PERIODIC_WORK_NAME = "espacio-periodic-outbox-sync";
    private static final String IMMEDIATE_WORK_NAME = "espacio-immediate-outbox-sync";

    @PluginMethod
    public void authenticate(PluginCall call) {
        try {
            FirebaseApp app = getFirebaseApp(call.getObject("firebaseConfig"));
            String email = call.getString("email");
            String password = call.getString("password");
            if (email == null || password == null) {
                call.reject("Se requiere correo y contraseña para autenticar Firebase nativo.");
                return;
            }
            FirebaseAuth.getInstance(app)
                .signInWithEmailAndPassword(email, password)
                .addOnCompleteListener(getActivity(), task -> {
                    if (!task.isSuccessful()) {
                        call.reject("No se pudo autenticar la sesión nativa de Firebase.", task.getException());
                        return;
                    }
                    FirebaseUser user = task.getResult().getUser();
                    JSObject result = new JSObject();
                    result.put("uid", user == null ? null : user.getUid());
                    call.resolve(result);
                });
        } catch (Exception error) {
            call.reject("No se pudo configurar Firebase nativo.", error);
        }
    }

    @PluginMethod
    public void signOut(PluginCall call) {
        try {
            try {
                FirebaseAuth.getInstance(FirebaseApp.getInstance()).signOut();
            } catch (IllegalStateException ignored) {
                // Firebase may not have been initialized if native sign-in never completed.
            }
            WorkManager.getInstance(getContext()).cancelUniqueWork(IMMEDIATE_WORK_NAME);
            WorkManager.getInstance(getContext()).cancelUniqueWork(PERIODIC_WORK_NAME);
            call.resolve();
        } catch (Exception error) {
            call.reject("No se pudo cerrar la sesión nativa de Firebase.", error);
        }
    }

    @PluginMethod
    public void schedulePeriodicSync(PluginCall call) {
        schedule(call, true);
    }

    @PluginMethod
    public void enqueueSync(PluginCall call) {
        schedule(call, false);
    }

    private void schedule(PluginCall call, boolean periodic) {
        try {
            JSObject config = call.getObject("firebaseConfig");
            getFirebaseApp(config);
            Data input = createWorkerInput(call);
            Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();
            WorkManager workManager = WorkManager.getInstance(getContext());
            if (periodic) {
                PeriodicWorkRequest request = new PeriodicWorkRequest.Builder(
                    NativeOutboxSyncWorker.class,
                    30,
                    TimeUnit.MINUTES
                ).setConstraints(constraints).setInputData(input).build();
                workManager.enqueueUniquePeriodicWork(
                    PERIODIC_WORK_NAME,
                    ExistingPeriodicWorkPolicy.UPDATE,
                    request
                );
            } else {
                OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(
                    NativeOutboxSyncWorker.class
                ).setConstraints(constraints).setInputData(input).build();
                workManager.enqueueUniqueWork(
                    IMMEDIATE_WORK_NAME,
                    ExistingWorkPolicy.APPEND_OR_REPLACE,
                    request
                );
            }
            call.resolve();
        } catch (Exception error) {
            call.reject("No se pudo programar la sincronización en segundo plano.", error);
        }
    }

    private FirebaseApp getFirebaseApp(JSObject config) throws JSONException {
        if (config == null) throw new IllegalArgumentException("Falta la configuración de Firebase.");
        String apiKey = config.getString("apiKey");
        String appId = config.getString("appId");
        String projectId = config.getString("projectId");
        if (apiKey == null || appId == null || projectId == null) {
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
            app = FirebaseApp.initializeApp(getContext(), options);
        }
        if (app == null || !projectId.equals(app.getOptions().getProjectId())) {
            throw new IllegalStateException("Firebase nativo ya está configurado para otro proyecto.");
        }
        return app;
    }

    private Data createWorkerInput(PluginCall call) throws JSONException {
        JSObject config = call.getObject("firebaseConfig");
        return new Data.Builder()
            .putString("firebaseConfig", config.toString())
            .putString("supabaseUrl", call.getString("supabaseUrl", ""))
            .putString("supabasePublishableKey", call.getString("supabasePublishableKey", ""))
            .build();
    }
}
