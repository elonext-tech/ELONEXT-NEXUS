package tech.elonext.ai.storage;

import java.io.*;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.Arrays;

/**
 * Turns the plain database into an encrypted one without a moment in which neither is whole. The encrypted copy is made and
 * compared beside the plain file, and only then takes its name; the plain one waits with another name until the encrypted one
 * opens at a later start. An interruption at any point leaves one of the two to be used. Which library encrypts is not known here.
 */
public final class DbSeal {
    public enum State { PLAIN, JUST_SEALED, SEALED }

    /** Makes the encrypted copy and compares it with the original; anything different or missing is an exception. */
    public interface Copier { void copy(File plain, File sealed) throws Exception; }

    static final String FRESH = ".cifrando", PLAIN = ".aberto", TRIED = ".cifrar-tentativas";
    /** After this many starts that did not finish, the database stays plain instead of stopping the app every time. */
    static final int TRIES = 3;
    private static final byte[] HEADER = "SQLite format 3\0".getBytes(StandardCharsets.US_ASCII);

    private DbSeal() {}

    /** What the file is now, after encrypting it when that was possible. */
    public static State prepare(File file, Copier copier) throws IOException {
        File fresh = with(file, FRESH), plain = with(file, PLAIN), tried = with(file, TRIED);
        if (file.length() == 0 && plain.isFile()) {   // it stopped between the two names
            wipe(file);
            Files.move((fresh.isFile() ? fresh : plain).toPath(), file.toPath(), StandardCopyOption.ATOMIC_MOVE);
        }
        if (file.length() == 0) return State.SEALED;   // the first start: born encrypted
        if (!isPlain(file)) { wipe(fresh); return plain.isFile() && tried.isFile() ? finish(tried) : State.SEALED; }
        if (tried.length() >= TRIES || file.getAbsoluteFile().getParentFile().getUsableSpace() < 2 * (file.length() + with(file, "-wal").length()) + (16 << 20)) { wipe(fresh); return State.PLAIN; }
        Files.write(tried.toPath(), new byte[1], StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        wipe(fresh);
        try {
            copier.copy(file, fresh);
            if (with(file, "-wal").length() > 0 || with(fresh, "-wal").length() > 0 || with(fresh, "-journal").length() > 0) throw new IOException("sobrou o que não foi gravado");
            if (fresh.length() == 0 || isPlain(fresh)) throw new IOException("a cópia não saiu cifrada");
            try (FileChannel c = FileChannel.open(fresh.toPath(), StandardOpenOption.WRITE)) { c.force(true); }
        } catch (Exception e) { wipe(fresh); return State.PLAIN; }
        for (String p : new String[] {"-wal", "-shm", "-journal"}) Files.deleteIfExists(with(file, p).toPath());
        Files.move(file.toPath(), plain.toPath(), StandardCopyOption.ATOMIC_MOVE);
        Files.move(fresh.toPath(), file.toPath(), StandardCopyOption.ATOMIC_MOVE);
        return finish(tried);
    }

    private static State finish(File tried) throws IOException { Files.deleteIfExists(tried.toPath()); return State.JUST_SEALED; }

    /** The encrypted database opened at a later start: the plain one is no longer needed. */
    public static void forgetPlain(File file) { wipe(with(file, PLAIN)); }

    /** The encrypted one does not open and the plain one is still here: it comes back, and is not encrypted again. The caller has closed the database. */
    public static boolean giveBack(File file) throws IOException {
        File plain = with(file, PLAIN);
        if (!plain.isFile()) return false;
        Files.write(with(file, TRIED).toPath(), new byte[TRIES]);
        wipe(file);
        Files.move(plain.toPath(), file.toPath(), StandardCopyOption.ATOMIC_MOVE);
        return true;
    }

    public static boolean isPlain(File f) throws IOException {
        byte[] got = new byte[HEADER.length];
        try (DataInputStream in = new DataInputStream(new FileInputStream(f))) { in.readFully(got); } catch (EOFException e) { return false; }
        return Arrays.equals(HEADER, got);
    }

    private static File with(File f, String end) { return new File(f.getPath() + end); }
    private static void wipe(File f) { for (String p : new String[] {"", "-wal", "-shm", "-journal"}) with(f, p).delete(); }
}
