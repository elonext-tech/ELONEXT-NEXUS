package tech.elonext.ai.app;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import tech.elonext.ai.storage.DbRescue;
import tech.elonext.ai.storage.DbSeal;
import tech.elonext.ai.storage.Schema;

/** On a real Android, with the real SQLCipher and the real Keystore, in a file of its own: the owner's database is not touched. */
@RunWith(AndroidJUnit4.class)
public class CipherDbTest {
    private static final int ROWS = 3000;
    private final Context c = InstrumentationRegistry.getInstrumentation().getTargetContext();
    private final File dir = new File(c.getCacheDir(), "prova-banco"), file = new File(dir, "prova.db");
    private final boolean[] sealed = {false};

    @Before public void clean() { dir.mkdirs(); for (File f : dir.listFiles()) assertTrue(f.delete()); }
    @After public void away() { clean(); assertTrue(dir.delete()); }

    private DbRescue.Opened<LocalDb> open() throws Exception { sealed[0] = false; return CipherDb.open(c, file, sealed); }

    private void fill() {
        AndroidDb d = AndroidDb.keeping(file); Schema.migrate(d);
        d.transaction(() -> {
            for (int i = 1; i <= ROWS; i++) d.insert("INSERT INTO notes(list, text, created) VALUES(?, ?, ?)", "compras", "pão de número " + i + " ção 🙂", (long) i);
            d.insert("INSERT INTO embeddings(owner, owner_id, model, dim, vector) VALUES('m', 1, 'x', 2, ?)", (Object) new byte[] {0, 1, -1, 0});
            d.insert("INSERT INTO memory_fts(docid, text) VALUES(7, 'minha cor favorita é azul')");
            return null;
        });
        d.close();
    }
    private void everythingIsThere(LocalDb d) {
        assertEquals(ROWS, d.count("SELECT COUNT(*) FROM notes"));
        assertEquals("pão de número 2999 ção 🙂", d.first("SELECT text FROM notes WHERE id = 2999").str("text"));
        assertArrayEquals(new byte[] {0, 1, -1, 0}, d.first("SELECT vector FROM embeddings").blob("vector"));
        assertEquals(7, d.count("SELECT docid FROM memory_fts WHERE memory_fts MATCH 'favorita'"));
        assertEquals("ok", d.first("PRAGMA integrity_check").str("integrity_check"));
    }
    private boolean readable(String word) throws Exception { return new String(Files.readAllBytes(file.toPath()), StandardCharsets.ISO_8859_1).contains(word); }

    @Test public void thePlainDatabaseBecomesEncryptedWithEveryRow() throws Exception {
        fill(); assertTrue(readable("compras"));
        DbRescue.Opened<LocalDb> o = open();
        assertTrue("não cifrou", sealed[0]); assertFalse(o.rescued()); everythingIsThere(o.db);
        o.db.insert("INSERT INTO notes(list, text, created) VALUES('nova', 'depois de cifrado', 1)"); o.db.exec("VACUUM"); o.db.close();
        assertFalse(DbSeal.isPlain(file)); assertFalse(readable("compras"));
        assertTrue(new File(file.getPath() + ".aberto").isFile());
        o = open(); assertTrue(sealed[0]); assertEquals(ROWS + 1, o.db.count("SELECT COUNT(*) FROM notes")); o.db.close();
        assertFalse("o banco aberto tinha de sair", new File(file.getPath() + ".aberto").exists());
    }

    @Test public void aNewDatabaseIsBornEncrypted() throws Exception {
        DbRescue.Opened<LocalDb> o = open(); assertTrue(sealed[0]); assertFalse(o.rescued());
        o.db.insert("INSERT INTO notes(list, text, created) VALUES('compras', 'pão', 1)"); o.db.close();
        assertFalse(DbSeal.isPlain(file)); assertFalse(readable("compras"));
        o = open(); assertEquals(1, o.db.count("SELECT COUNT(*) FROM notes")); o.db.close();
    }

    @Test public void aStopBetweenTheTwoNamesLosesNothing() throws Exception {
        fill(); File fresh = new File(file.getPath() + ".cifrando");
        CipherDb.copy(file, fresh, CipherDb.key(c)); assertTrue(file.renameTo(new File(file.getPath() + ".aberto")));
        DbRescue.Opened<LocalDb> o = open(); assertTrue(sealed[0]); everythingIsThere(o.db); o.db.close();
    }

    @Test public void aDamagedEncryptedOneGivesThePlainOneBack() throws Exception {
        fill(); open().db.close();
        try (RandomAccessFile f = new RandomAccessFile(file, "rw")) { f.seek(100); f.write(new byte[8000]); }
        DbRescue.Opened<LocalDb> o = open(); assertFalse(sealed[0]); assertFalse(o.rescued()); everythingIsThere(o.db); o.db.close();
    }

    @Test public void aDamagedEncryptedOneIsKeptAsideAndTheAppOpens() throws Exception {
        fill(); open().db.close(); open().db.close();
        try (RandomAccessFile f = new RandomAccessFile(file, "rw")) { f.seek(100); f.write(new byte[8000]); }
        DbRescue.Opened<LocalDb> o = open(); assertTrue(o.rescued()); assertTrue(o.kept.isFile()); assertTrue(sealed[0]);
        Schema.migrate(o.db);   // as Intelligence does when the app opens
        assertEquals(0, o.db.count("SELECT COUNT(*) FROM notes")); o.db.close();
        o = open(); assertNull(o.kept); o.db.close();
    }
}
