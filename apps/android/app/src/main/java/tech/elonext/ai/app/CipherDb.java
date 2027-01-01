package tech.elonext.ai.app;

import android.content.Context;
import android.database.Cursor;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import net.zetetic.database.sqlcipher.SQLiteCursor;
import net.zetetic.database.sqlcipher.SQLiteDatabase;
import net.zetetic.database.sqlcipher.SQLiteProgram;
import net.zetetic.database.sqlcipher.SQLiteStatement;
import tech.elonext.ai.storage.DbRescue;
import tech.elonext.ai.storage.DbSeal;

/**
 * The same as {@link AndroidDb} on SQLCipher, whose classes have the names of Android's in another package: the file is encrypted
 * with AES-256. The key is random and is kept sealed by the Android Keystore, outside every backup: it opens on this phone only.
 */
final class CipherDb implements LocalDb {
    private static final String TAG = "ELONEXT";
    private final SQLiteDatabase db;

    private CipherDb(File file, byte[] key) {
        db = SQLiteDatabase.openOrCreateDatabase(file.getPath(), key, null, (damaged, e) -> android.util.Log.e(TAG, "database damaged; file kept"));
        try {
            db.enableWriteAheadLogging();
            db.setForeignKeyConstraintsEnabled(true);
        } catch (RuntimeException e) { db.close(); throw e; }
    }

    /** Opens the owner's database, encrypting it on the way the first time. Where that is not possible it stays as it was. */
    static DbRescue.Opened<LocalDb> open(Context c, File file, boolean[] sealed) throws IOException {
        byte[] key = null;
        try { System.loadLibrary("sqlcipher"); key = key(c); }
        catch (GeneralSecurityException | IOException | RuntimeException | UnsatisfiedLinkError e) {
            if (file.length() > 0 && !DbSeal.isPlain(file) && keyFile(c).isFile()) throw new IOException("a chave do banco não abriu agora", e);
            android.util.Log.w(TAG, "the database stays plain: " + e.getClass().getSimpleName());
        }
        if (key == null) return plain(file);
        byte[] k = key;
        DbSeal.State state = DbSeal.prepare(file, (from, to) -> {
            try { copy(from, to, k); } catch (IOException | RuntimeException e) { android.util.Log.w(TAG, "the database was not encrypted", e); throw e; }
        });
        if (state == DbSeal.State.PLAIN) return plain(file);
        DbRescue.Opened<LocalDb> o = DbRescue.open(file, f -> new CipherDb(f, k), LocalDb::close, System::currentTimeMillis, true);
        if (o.rescued()) {
            o.db.close();
            if (DbSeal.giveBack(file)) return plain(file);
            o = new DbRescue.Opened<>(new CipherDb(file, k), o.kept, o.why);
        } else if (state == DbSeal.State.SEALED) DbSeal.forgetPlain(file);
        sealed[0] = true;
        return o;
    }

    private static DbRescue.Opened<LocalDb> plain(File file) throws IOException { return DbRescue.open(file, AndroidDb::keeping, LocalDb::close, System::currentTimeMillis); }

    private static File keyFile(Context c) { return new File(c.getNoBackupFilesDir(), "banco.bin"); }

    /** 256 random bits, as SQLCipher takes a key that is not a password. A key that no longer opens is kept aside and another begins. */
    static byte[] key(Context c) throws GeneralSecurityException, IOException {
        File f = keyFile(c);
        KeystoreSealer vault = new KeystoreSealer("elonext-database");
        byte[] raw = null;
        for (int i = 0; f.isFile() && raw == null; i++) {
            try { raw = vault.open(Files.readAllBytes(f.toPath())); }
            catch (javax.crypto.AEADBadTagException | android.security.keystore.KeyPermanentlyInvalidatedException | IllegalArgumentException | java.security.UnrecoverableKeyException gone) {
                if (i >= 2) Files.move(f.toPath(), new File(f.getPath() + ".perdida").toPath(), StandardCopyOption.REPLACE_EXISTING);
                else android.os.SystemClock.sleep(200);
            } catch (Exception busy) { if (i >= 2) throw new GeneralSecurityException(busy); android.os.SystemClock.sleep(200); }
        }
        if (raw == null) {
            raw = new byte[32]; new SecureRandom().nextBytes(raw);
            try {
                File part = new File(f.getPath() + ".parte");
                byte[] shut = vault.seal(raw);
                if (!java.util.Arrays.equals(raw, vault.open(shut))) throw new GeneralSecurityException("o cofre não devolveu a chave");
                try (java.io.FileOutputStream out = new java.io.FileOutputStream(part)) { out.write(shut); out.getFD().sync(); }
                Files.move(part.toPath(), f.toPath(), StandardCopyOption.ATOMIC_MOVE);
            } catch (GeneralSecurityException | IOException | RuntimeException e) { throw e; } catch (Exception e) { throw new GeneralSecurityException(e); }
        }
        StringBuilder hex = new StringBuilder("x'");
        for (byte b : raw) hex.append(Character.forDigit(b >> 4 & 15, 16)).append(Character.forDigit(b & 15, 16));
        return hex.append("'").toString().getBytes(StandardCharsets.US_ASCII);
    }

    /** sqlcipher_export as in SQLCipher's own test of a plain database, and then every table compared both ways. */
    static void copy(File from, File to, byte[] key) throws IOException {
        SQLiteDatabase d = SQLiteDatabase.openDatabase(from.getPath(), new byte[0], null, SQLiteDatabase.OPEN_READWRITE | SQLiteDatabase.CREATE_IF_NECESSARY, (damaged, e) -> { }, null);   // ATTACH takes this right too, and has a file to create
        try {
            one(d, "PRAGMA journal_mode = DELETE");   // what was still in the journal goes into the file
            d.execSQL("ATTACH DATABASE ? AS cifrado KEY ?", new Object[] {to.getPath(), new String(key, StandardCharsets.US_ASCII)});
            d.rawExecSQL("SELECT sqlcipher_export('cifrado')");
            for (String p : new String[] {"user_version", "application_id"}) d.rawExecSQL("PRAGMA cifrado." + p + " = " + one(d, "PRAGMA main." + p));
            same(d, "SELECT COUNT(*) FROM %s.sqlite_master");
            List<String> tables = new ArrayList<>();
            try (Cursor c = d.rawQuery("SELECT name FROM main.sqlite_master WHERE type = 'table' AND sql NOT LIKE 'CREATE VIRTUAL%' AND name NOT LIKE 'sqlite_stat%'", null)) { while (c.moveToNext()) tables.add('"' + c.getString(0).replace("\"", "\"\"") + '"'); }
            for (String t : tables) {
                same(d, "SELECT COUNT(*) FROM %s." + t);
                if (!"0".equals(one(d, "SELECT COUNT(*) FROM (SELECT * FROM main." + t + " EXCEPT SELECT * FROM cifrado." + t + ")"))) throw new IOException("linhas diferentes em " + t);
            }
            if (!"ok".equals(one(d, "PRAGMA cifrado.integrity_check"))) throw new IOException("a cópia não passou na conferência");
            d.execSQL("DETACH DATABASE cifrado");
        } finally { d.close(); }
    }
    private static void same(SQLiteDatabase d, String sql) throws IOException {
        String a = one(d, sql.replace("%s", "main")), b = one(d, sql.replace("%s", "cifrado"));
        if (!a.equals(b)) throw new IOException(sql + ": " + a + " e " + b);
    }
    private static String one(SQLiteDatabase d, String sql) { try (Cursor c = d.rawQuery(sql, null)) { return c.moveToFirst() ? String.valueOf(c.getString(0)) : ""; } }

    private static void bind(SQLiteProgram p, Object[] args) {
        for (int i = 0; i < args.length; i++) {
            Object a = args[i];
            int n = i + 1;
            if (a == null) p.bindNull(n);
            else if (a instanceof byte[]) p.bindBlob(n, (byte[]) a);
            else if (a instanceof Double || a instanceof Float) p.bindDouble(n, ((Number) a).doubleValue());
            else if (a instanceof Number) p.bindLong(n, ((Number) a).longValue());
            else if (a instanceof Boolean) p.bindLong(n, (Boolean) a ? 1 : 0);
            else p.bindString(n, a.toString());
        }
    }

    @Override public void exec(String sql, Object... args) {
        String head = sql.trim().toUpperCase(java.util.Locale.ROOT);
        if (head.startsWith("PRAGMA") || head.startsWith("SELECT")) { query(sql, args); return; }
        try (SQLiteStatement st = db.compileStatement(sql)) { bind(st, args); st.execute(); }
    }

    @Override public long insert(String sql, Object... args) {
        try (SQLiteStatement st = db.compileStatement(sql)) { bind(st, args); return st.executeInsert(); }
    }

    @Override public int update(String sql, Object... args) {
        try (SQLiteStatement st = db.compileStatement(sql)) { bind(st, args); return st.executeUpdateDelete(); }
    }

    @Override public List<Row> query(String sql, final Object... args) {
        List<Row> out = new ArrayList<>();
        try (Cursor c = db.rawQueryWithFactory((database, driver, editTable, q) -> {
                bind(q, args);
                return new SQLiteCursor(driver, editTable, q);
            }, sql, null, null)) {
            String[] names = c.getColumnNames();
            while (c.moveToNext()) {
                Object[] v = new Object[names.length];
                for (int i = 0; i < names.length; i++) {
                    switch (c.getType(i)) {
                        case Cursor.FIELD_TYPE_INTEGER: v[i] = c.getLong(i); break;
                        case Cursor.FIELD_TYPE_FLOAT: v[i] = c.getDouble(i); break;
                        case Cursor.FIELD_TYPE_STRING: v[i] = c.getString(i); break;
                        case Cursor.FIELD_TYPE_BLOB: v[i] = c.getBlob(i); break;
                        default: v[i] = null;
                    }
                }
                out.add(new Row(names, v));
            }
        }
        return out;
    }

    @Override public <T> T transaction(Callable<T> body) {
        db.beginTransaction();
        try {
            T r = body.call();
            db.setTransactionSuccessful();
            return r;
        } catch (RuntimeException e) {
            throw e;
        } catch (Exception e) {
            throw new RuntimeException(e);
        } finally {
            db.endTransaction();
        }
    }

    @Override public void close() { db.close(); }
}
