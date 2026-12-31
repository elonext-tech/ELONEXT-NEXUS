package tech.elonext.ai.app;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import tech.elonext.nexus.NexusClient;

/** A credencial da NEXUS, cifrada com uma chave que não sai do Android Keystore e fora do backup. */
class NexusTokenStore implements NexusClient.TokenStore {
    private static final String ALIAS = "elonext-nexus";
    private final File file;
    private String token;
    private boolean read;
    private static final long RETRY_MS = 3000;
    private long retryAt;

    NexusTokenStore(Context c) { file = new File(c.getNoBackupFilesDir(), "nexus.bin"); }

    /** A chave do Keystore; null quando não existe e não é para criar. */
    SecretKey key(boolean create) throws GeneralSecurityException, IOException {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null);
        SecretKey k = (SecretKey) ks.getKey(ALIAS, null); if (k != null || !create) return k;
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return g.generateKey();
    }
    void forgetKey() throws GeneralSecurityException, IOException { KeyStore ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null); ks.deleteEntry(ALIAS); }
    long now() { return android.os.SystemClock.elapsedRealtime(); }

    /** Lido uma vez: ready() é chamado antes de cada pergunta e não pode esperar o Keystore. Se ele falhar agora, tenta de novo daqui a pouco: o arquivo fica. */
    @Override public synchronized String load() {
        if (read || retryAt > now()) return token;
        if (!file.isFile()) { read = true; return null; }
        try {
            SecretKey k = key(false); if (k == null) throw new GeneralSecurityException("sem chave");
            byte[] b = Files.readAllBytes(file.toPath()); Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, k, new GCMParameterSpec(128, Arrays.copyOf(b, 12)));
            token = new String(c.doFinal(b, 12, b.length - 12), StandardCharsets.UTF_8); read = true;
        } catch (GeneralSecurityException | IOException | RuntimeException e) { retryAt = now() + RETRY_MS; }
        return token;
    }
    /** O Keystore do celular às vezes recusa uma vez: a segunda tentativa é com chave nova, porque a credencial anterior já não vale. */
    @Override public synchronized void save(String t) {
        token = t; read = true;
        if (t == null) { file.delete(); return; }
        for (int i = 0; i < 2; i++) try { if (i > 0) forgetKey(); write(t); return; } catch (GeneralSecurityException | IOException | RuntimeException e) { /* de novo */ }
        file.delete();   // vale só até o aplicativo fechar; nunca é gravada em claro
    }
    private void write(String t) throws GeneralSecurityException, IOException {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, key(true));
        byte[] iv = c.getIV(), body = c.doFinal(t.getBytes(StandardCharsets.UTF_8)), all = Arrays.copyOf(iv, iv.length + body.length); System.arraycopy(body, 0, all, iv.length, body.length);
        File next = new File(file.getPath() + ".novo"); Files.write(next.toPath(), all); Files.move(next.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING);
    }
}
