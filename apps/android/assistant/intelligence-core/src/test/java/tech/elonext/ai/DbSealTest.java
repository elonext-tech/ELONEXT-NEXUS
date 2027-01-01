package tech.elonext.ai;

import static org.junit.jupiter.api.Assertions.*;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tech.elonext.ai.storage.DbSeal;
import tech.elonext.ai.storage.DbSeal.State;

/** The exchange of files, with a stand-in for the encryption (every byte inverted): the real one is proved on an Android, in CipherDbTest. */
class DbSealTest {
    @TempDir File dir;
    private static final byte[] DATA = "SQLite format 3\0o que o dono guardou".getBytes(StandardCharsets.UTF_8);

    private File db() { return new File(dir, "elonext.db"); }
    private File with(String end) { return new File(dir, "elonext.db" + end); }
    private static byte[] flip(byte[] b) { byte[] r = b.clone(); for (int i = 0; i < r.length; i++) r[i] = (byte) ~r[i]; return r; }
    private static void seal(File a, File b) throws IOException { Files.write(b.toPath(), flip(Files.readAllBytes(a.toPath()))); }
    private static void never(File a, File b) { fail("não era para cifrar"); }
    private void put(String end, byte[] b) throws IOException { Files.write(with(end).toPath(), b); }
    private void sealedWithEverything() throws IOException { assertArrayEquals(flip(DATA), Files.readAllBytes(db().toPath())); }
    private void plainWithEverything() throws IOException { assertArrayEquals(DATA, Files.readAllBytes(db().toPath())); }

    @Test void aPlainDatabaseIsSealedAndTheOldOneWaitsUntilTheNextStart() throws Exception {
        put("", DATA); put("-shm", new byte[3]);
        assertEquals(State.JUST_SEALED, DbSeal.prepare(db(), DbSealTest::seal)); sealedWithEverything();
        assertArrayEquals(DATA, Files.readAllBytes(with(".aberto").toPath())); assertFalse(with("-shm").exists());
        assertEquals(State.SEALED, DbSeal.prepare(db(), DbSealTest::never));
        DbSeal.forgetPlain(db());
        assertArrayEquals(new String[] {"elonext.db"}, dir.list());
        assertEquals(State.SEALED, DbSeal.prepare(db(), DbSealTest::never)); sealedWithEverything();
    }

    @Test void theFirstStartIsBornSealed() throws Exception { assertEquals(State.SEALED, DbSeal.prepare(db(), DbSealTest::never)); assertEquals(0, dir.list().length); }

    @Test void aStopInTheMiddleOfTheCopyLosesNothing() throws Exception {
        put("", DATA); put(".cifrando", new byte[] {9}); put(".cifrando-journal", new byte[] {9}); put(".cifrar-tentativas", new byte[1]);
        assertEquals(State.JUST_SEALED, DbSeal.prepare(db(), DbSealTest::seal)); sealedWithEverything();
    }

    @Test void aStopBetweenTheTwoNamesLosesNothing() throws Exception {
        put(".aberto", DATA); put(".cifrando", flip(DATA)); put(".cifrar-tentativas", new byte[1]);
        assertEquals(State.JUST_SEALED, DbSeal.prepare(db(), DbSealTest::never)); sealedWithEverything(); assertTrue(with(".aberto").isFile());
    }

    @Test void aStopRightAfterTheExchangeStillKeepsTheOldOneForOneStart() throws Exception {
        put("", flip(DATA)); put(".aberto", DATA); put(".cifrar-tentativas", new byte[1]);
        assertEquals(State.JUST_SEALED, DbSeal.prepare(db(), DbSealTest::never)); assertTrue(with(".aberto").isFile());
        assertEquals(State.SEALED, DbSeal.prepare(db(), DbSealTest::never));
    }

    @Test void onlyTheOldOneLeftComesBackAndIsSealed() throws Exception {
        put(".aberto", DATA);
        assertEquals(State.JUST_SEALED, DbSeal.prepare(db(), DbSealTest::seal)); sealedWithEverything();
    }

    @Test void aCopyThatFailsOrIsNotSealedLeavesThePlainOneInUse() throws Exception {
        put("", DATA);
        assertEquals(State.PLAIN, DbSeal.prepare(db(), (a, b) -> { Files.write(b.toPath(), new byte[5]); throw new IOException("linhas diferentes"); })); plainWithEverything();
        assertFalse(with(".cifrando").exists());
        assertEquals(State.PLAIN, DbSeal.prepare(db(), (a, b) -> Files.copy(a.toPath(), b.toPath()))); plainWithEverything();
        assertEquals(State.PLAIN, DbSeal.prepare(db(), (a, b) -> { })); plainWithEverything();
        assertEquals(State.PLAIN, DbSeal.prepare(db(), DbSealTest::never), "depois de três vezes fica como está");
        plainWithEverything(); assertFalse(with(".aberto").exists());
    }

    @Test void whatIsStillInTheJournalStopsTheExchange() throws Exception {
        put("", DATA); put("-wal", new byte[] {1});
        assertEquals(State.PLAIN, DbSeal.prepare(db(), DbSealTest::seal)); plainWithEverything(); assertTrue(with("-wal").isFile());
    }

    @Test void aSealedOneThatDoesNotOpenGivesThePlainOneBackOnce() throws Exception {
        put("", DATA); DbSeal.prepare(db(), DbSealTest::seal); put("", new byte[] {7});
        assertTrue(DbSeal.giveBack(db())); plainWithEverything();
        assertEquals(State.PLAIN, DbSeal.prepare(db(), DbSealTest::never));
        assertFalse(DbSeal.giveBack(db())); plainWithEverything();
    }
}
