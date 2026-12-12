package com.espacionutricionista.app;

import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "LocalPhotoCrypto")
public class LocalPhotoCryptoPlugin extends Plugin {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void encryptFile(PluginCall call) {
        String path = call.getString("path", "");
        executor.execute(() -> {
            try {
                LocalPhotoCrypto.encryptFile(getContext(), path);
                call.resolve();
            } catch (Exception error) {
                call.reject("No se pudo cifrar la foto local.", error);
            }
        });
    }

    @PluginMethod
    public void encryptDirectory(PluginCall call) {
        String path = call.getString("path", "");
        executor.execute(() -> {
            try {
                JSObject result = new JSObject();
                result.put("encryptedCount", LocalPhotoCrypto.encryptDirectory(getContext(), path));
                call.resolve(result);
            } catch (Exception error) {
                call.reject("No se pudieron cifrar las fotos locales existentes.", error);
            }
        });
    }

    @PluginMethod
    public void readDecryptedFile(PluginCall call) {
        String path = call.getString("path", "");
        executor.execute(() -> {
            try {
                byte[] contents = LocalPhotoCrypto.readDecryptedFile(getContext(), path);
                JSObject result = new JSObject();
                result.put("data", Base64.encodeToString(contents, Base64.NO_WRAP));
                call.resolve(result);
            } catch (Exception error) {
                call.reject("No se pudo leer la foto local protegida.", error);
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdown();
        super.handleOnDestroy();
    }
}
