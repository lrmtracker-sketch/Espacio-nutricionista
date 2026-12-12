package com.espacionutricionista.app;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.system.Os;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.security.Key;
import java.security.KeyStore;
import java.util.UUID;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.spec.GCMParameterSpec;

final class LocalPhotoCrypto {
    private static final String KEY_ALIAS = "espacio-local-photo-key-v1";
    private static final byte[] MAGIC = new byte[] { 'E', 'S', 'P', 'P', 1 };
    private static final int NONCE_SIZE = 12;
    private static final int TAG_SIZE_BITS = 128;
    private static final int TAG_SIZE_BYTES = TAG_SIZE_BITS / 8;
    private static final int MAX_PHOTO_SIZE = 5 * 1024 * 1024;
    private static final int READ_BUFFER_SIZE = 8192;

    private LocalPhotoCrypto() {}

    static int encryptDirectory(Context context, String relativePath) throws Exception {
        File directory = resolveAppFile(context, relativePath);
        if (!directory.exists()) return 0;
        if (!directory.isDirectory()) {
            throw new IllegalArgumentException("La ruta local de fotos no es un directorio.");
        }
        File[] files = directory.listFiles();
        if (files == null) throw new IllegalStateException("No se pudo listar el directorio de fotos.");
        int encrypted = 0;
        for (File file : files) {
            if (file.isFile() && encryptFile(file)) encrypted++;
        }
        return encrypted;
    }

    static boolean encryptFile(Context context, String relativePath) throws Exception {
        return encryptFile(resolveAppFile(context, relativePath));
    }

    static byte[] readDecryptedFile(Context context, String relativePath) throws Exception {
        File file = resolveAppFile(context, relativePath);
        if (!file.isFile()) throw new IllegalStateException("No se encontró el archivo local de la foto.");
        return decrypt(readAll(file));
    }

    static File decryptToCache(Context context, File source) throws Exception {
        if (source.length() == 0
            || source.length() > MAX_PHOTO_SIZE + MAGIC.length + NONCE_SIZE + TAG_SIZE_BYTES) {
            throw new IllegalArgumentException("El archivo de foto está vacío o supera 5 MB.");
        }
        byte[] plaintext = decrypt(readAll(source));
        if (plaintext.length > MAX_PHOTO_SIZE) {
            throw new IllegalArgumentException("El archivo de foto supera 5 MB.");
        }
        File temporary = File.createTempFile("espacio-photo-sync-", ".jpg", context.getCacheDir());
        try (FileOutputStream output = new FileOutputStream(temporary)) {
            output.write(plaintext);
            output.getFD().sync();
        } catch (Exception error) {
            temporary.delete();
            throw error;
        }
        return temporary;
    }

    private static boolean encryptFile(File file) throws Exception {
        if (!file.isFile()) throw new IllegalStateException("No se encontró el archivo local de la foto.");
        byte[] contents = readAll(file);
        if (isEncrypted(contents)) return false;

        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, getKey());
        byte[] encrypted = cipher.doFinal(contents);
        ByteArrayOutputStream output = new ByteArrayOutputStream(
            MAGIC.length + cipher.getIV().length + encrypted.length
        );
        output.write(MAGIC);
        output.write(cipher.getIV());
        output.write(encrypted);
        replaceFile(file, output.toByteArray());
        return true;
    }

    private static byte[] decrypt(byte[] contents) throws Exception {
        if (!isEncrypted(contents)) return contents;
        if (contents.length <= MAGIC.length + NONCE_SIZE) {
            throw new IllegalArgumentException("El archivo cifrado de la foto está incompleto.");
        }
        byte[] nonce = new byte[NONCE_SIZE];
        System.arraycopy(contents, MAGIC.length, nonce, 0, nonce.length);
        byte[] ciphertext = new byte[contents.length - MAGIC.length - nonce.length];
        System.arraycopy(contents, MAGIC.length + nonce.length, ciphertext, 0, ciphertext.length);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, getKey(), new GCMParameterSpec(TAG_SIZE_BITS, nonce));
        return cipher.doFinal(ciphertext);
    }

    private static boolean isEncrypted(byte[] contents) {
        if (contents.length < MAGIC.length) return false;
        for (int index = 0; index < MAGIC.length; index++) {
            if (contents[index] != MAGIC[index]) return false;
        }
        return true;
    }

    private static Key getKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        if (!keyStore.containsAlias(KEY_ALIAS)) {
            KeyGenerator generator = KeyGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_AES,
                "AndroidKeyStore"
            );
            generator.init(new KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
            generator.generateKey();
        }
        return keyStore.getKey(KEY_ALIAS, null);
    }

    private static byte[] readAll(File file) throws Exception {
        try (FileInputStream input = new FileInputStream(file);
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[READ_BUFFER_SIZE];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            return output.toByteArray();
        }
    }

    private static void replaceFile(File target, byte[] contents) throws Exception {
        File temporary = new File(
            target.getParentFile(),
            target.getName() + "." + UUID.randomUUID() + ".tmp"
        );
        try {
            try (FileOutputStream output = new FileOutputStream(temporary)) {
                output.write(contents);
                output.getFD().sync();
            }
            Os.rename(temporary.getAbsolutePath(), target.getAbsolutePath());
        } finally {
            if (temporary.exists()) temporary.delete();
        }
    }

    private static File resolveAppFile(Context context, String relativePath) throws Exception {
        if (relativePath == null || relativePath.isEmpty()
            || relativePath.startsWith("/") || relativePath.contains("..")) {
            throw new IllegalArgumentException("La ruta local de la foto no es válida.");
        }
        File root = context.getFilesDir().getCanonicalFile();
        File file = new File(root, relativePath).getCanonicalFile();
        if (!file.toPath().startsWith(root.toPath()) || file.equals(root)) {
            throw new IllegalArgumentException("La ruta local de la foto no es válida.");
        }
        return file;
    }
}
