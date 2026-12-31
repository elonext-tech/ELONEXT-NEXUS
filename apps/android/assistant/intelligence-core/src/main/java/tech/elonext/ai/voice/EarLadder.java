package tech.elonext.ai.voice;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.BooleanSupplier;
import java.util.function.LongSupplier;

/**
 * The ways this phone has to write down what was said, in order: the owner's pack, the recognizer of Android, the central.
 * Each piece of speech goes to the first one that can take it and, if that one fails, to the next, never to two at once.
 * One that fails rests a little and is tried again later by itself. One that answers "nothing" is not believed alone:
 * the same speech goes to the next one, and who twice in a row understood nothing where
 * another understood goes to the end of the line for a day, also after the app is closed ({@link #keeps}). What leaves the phone ({@link Ear#local} false) only ever gets speech already addressed to the assistant.
 */
public final class EarLadder implements SpeechEngines.Recognizer {
    public interface Ear {
        String id();
        /** The sound stays on this phone. */
        boolean local();
        /** Null when it can be used now; otherwise what is missing, in the owner's words. Fast: asked at every turn. */
        String missing();
        /** False while a large model still has to be loaded. */
        default boolean ready() { return true; }
        /** Hearing the same audio again costs only this phone's time. */
        default boolean cheap() { return false; }
        default boolean usesNames() { return false; }
        /** How long a piece of this length may take; 0 waits for the end (a native engine cannot be stopped halfway). */
        default long patienceMs(int audioMs) { return 0; }
        /** Blocks. "" when it listened and understood nothing. */
        String hear(float[] pcm, int sampleRate, String names) throws Unheard;
        /** Asked from another thread when the time is over: {@link #hear} must end soon. */
        default void cancel() {}
        default void close() {}
    }

    /** This one could not listen. The message is for the owner. */
    public static final class Unheard extends Exception {
        private static final long serialVersionUID = 1L;
        /** Trying again by itself will not help: something has to change first (a language, an account, a permission). */
        public final boolean lasting;
        public Unheard(String why, boolean lasting) { super(why); this.lasting = lasting; }
    }

    /** One try, for the diagnostics; {@code why} is empty when it worked. */
    public static final class Try {
        public final String ear, why; public final long ms;
        Try(String ear, String why, long ms) { this.ear = ear; this.why = why; this.ms = ms; }
        @Override public String toString() { return ear + " " + ms + " ms" + (why.isEmpty() ? "" : ": " + why); }
    }

    private final java.util.concurrent.atomic.AtomicInteger stopped = new java.util.concurrent.atomic.AtomicInteger();
    /** How many times in a row it understood nothing where the next one did. */
    static final int DEAF_AFTER = 2;

    private static final class Rest { int deaf; int failures; long until, deafUntil; long last() { return Math.max(until, deafUntil); } String lasting; Future<?> stuck; }

    static final long REST_MS = 30_000, MAX_REST_MS = 600_000, LET_GO_MS = 400, DEAF_MS = 24 * 3_600_000L;
    static final String LATE = "demorou demais para responder", BROKE = "parou de funcionar", NOTHING = "não entendeu nada";

    private final List<Ear> ears;
    private final BooleanSupplier addressed;
    private final LongSupplier clock;
    private final Map<Ear, Rest> rests = new HashMap<>();
    private final ExecutorService worker = Executors.newCachedThreadPool(r -> { Thread t = new Thread(r, "elx-ear"); t.setDaemon(true); return t; });
    private volatile List<Try> tries = Collections.emptyList();
    private volatile String trouble;
    private volatile String used = "";

    /** @param addressed whether what is being heard now was said to the assistant (after its name or a tap) */
    public EarLadder(List<Ear> ears, BooleanSupplier addressed, LongSupplier clock) {
        this.ears = Collections.unmodifiableList(new ArrayList<>(ears)); this.addressed = addressed; this.clock = clock;
        for (Ear e : ears) rests.put(e, new Rest());
    }
    public EarLadder(BooleanSupplier addressed, LongSupplier clock, Ear... ears) { this(Arrays.asList(ears), addressed, clock); }

    /** Told how long that one stays at the end of the line; 0 when it heard again. */
    public interface Memory { void deaf(String id, long ms); }
    private volatile Memory memory = (id, ms) -> {};
    public void keeps(Memory m) { memory = m; }
    /** What was found before the app was closed. */
    public synchronized void deaf(String id, long ms) { for (Ear e : ears) if (e.id().equals(id) && ms > 0) rests.get(e).deafUntil = clock.getAsLong() + Math.min(DEAF_MS, ms); }

    /** Something changed (a pack, a permission, an account, the network): what had given up may try again. */
    public synchronized void refresh() { for (Rest r : rests.values()) { r.failures = 0; r.until = 0; r.lasting = null; } }

    private synchronized String why(Ear e) {
        Rest r = rests.get(e);
        if (r.stuck != null && r.stuck.isDone()) r.stuck = null;
        if (r.stuck != null) return LATE;
        String m = e.missing();
        return m != null ? m : r.lasting;
    }

    /** The ones that could hear now, the rested first and in order; the resting ones only if there is no other. */
    private List<Ear> usable(boolean toUs) {
        List<Ear> now = new ArrayList<>(), resting = new ArrayList<>();
        for (Ear e : ears) {
            if (!toUs && !e.local() || why(e) != null) continue;
            synchronized (this) { (rests.get(e).last() > clock.getAsLong() ? resting : now).add(e); }
        }
        synchronized (this) {
            if (now.isEmpty()) { resting.sort((a, b) -> Long.compare(rests.get(a).last(), rests.get(b).last())); return resting; }
            for (Ear e : resting) if (rests.get(e).until <= clock.getAsLong()) now.add(e);     // it answers, only badly: still better than nobody
        }
        return now;
    }

    /** The one that would hear now, or null. {@code toUs} false: while waiting for the name, only what stays on the phone. */
    public Ear first(boolean toUs) { List<Ear> l = usable(toUs); return l.isEmpty() ? null : l.get(0); }

    /** What each one lacks, by id and in order; empty when it can be used. */
    public Map<String, String> state() {
        Map<String, String> m = new java.util.LinkedHashMap<>();
        for (Ear e : ears) { String w = why(e); m.put(e.id(), w == null ? "" : w); }
        return m;
    }

    /** The tries of the last piece of speech. */
    public List<Try> tries() { return tries; }

    /** Why the last piece of speech was heard by no one; null when somebody listened, even if nothing was understood. */
    @Override public String trouble() { return trouble; }

    @Override public String id() { if (!used.isEmpty()) return used; Ear e = first(true); return e == null ? "nenhum" : e.id(); }
    @Override public boolean ready() { Ear e = first(addressed.getAsBoolean()); return e != null && e.ready(); }
    @Override public boolean cheap() { Ear e = first(addressed.getAsBoolean()); return e != null && e.cheap(); }
    @Override public boolean usesNames() { Ear e = first(addressed.getAsBoolean()); return e != null && e.usesNames(); }

    @Override public String transcribe(float[] pcm, int sampleRate) { return transcribe(pcm, sampleRate, ""); }

    @Override public String transcribe(float[] pcm, int sampleRate, String names) {
        List<Try> log = new ArrayList<>();
        String last = null;
        boolean toUs = addressed.getAsBoolean(), listened = false;
        List<Ear> missed = new ArrayList<>();
        int stop = stopped.get();
        for (Ear e : usable(toUs)) {
            if (stopped.get() != stop) return "";
            long t0 = clock.getAsLong();
            String why; boolean lasting = false;
            try {
                String text = ask(e, pcm, sampleRate, names);
                synchronized (this) { Rest r = rests.get(e); r.failures = 0; r.until = 0; }
                boolean empty = text == null || text.trim().isEmpty();
                log.add(new Try(e.id(), empty ? NOTHING : "", clock.getAsLong() - t0));
                if (!listened || !empty) used = e.id();
                listened = true;
                if (empty) { missed.add(e); continue; }
                List<Ear> deaf = new ArrayList<>(); boolean back;
                synchronized (this) {
                    Rest mine = rests.get(e); mine.deaf = 0; back = mine.deafUntil != 0; mine.deafUntil = 0;
                    for (Ear d : missed) { Rest r = rests.get(d); if (++r.deaf >= DEAF_AFTER) { r.deafUntil = clock.getAsLong() + DEAF_MS; deaf.add(d); } }
                }
                if (back) memory.deaf(e.id(), 0);
                for (Ear d : deaf) memory.deaf(d.id(), DEAF_MS);
                trouble = null; tries = log;
                return text;
            } catch (Unheard x) { why = x.getMessage(); lasting = x.lasting; }
            catch (RuntimeException | LinkageError x) { why = BROKE; }
            long now = clock.getAsLong();
            log.add(new Try(e.id(), why, now - t0));
            last = why;
            synchronized (this) {
                Rest r = rests.get(e);
                if (lasting) r.lasting = why; else r.until = now + Math.min(MAX_REST_MS, REST_MS << Math.min(5, r.failures++));
            }
        }
        if (listened) { trouble = null; tries = log; return ""; }
        if (last == null) {      // nobody to ask: the first thing missing is the one the owner can do something about
            for (Ear e : ears) if (last == null && (toUs || e.local())) last = why(e);
            if (last == null) last = "não há reconhecimento de voz neste celular";
        }
        trouble = last; tries = log;
        return "";
    }

    private String ask(Ear e, float[] pcm, int sampleRate, String names) throws Unheard {
        long limit = e.patienceMs((int) (pcm.length * 1000L / sampleRate));
        if (limit <= 0) return e.hear(pcm, sampleRate, names);
        Future<String> f = worker.submit(() -> e.hear(pcm, sampleRate, names));
        try { return f.get(limit, TimeUnit.MILLISECONDS); }
        catch (ExecutionException x) {
            Throwable c = x.getCause();
            if (c instanceof Unheard) throw (Unheard) c;
            throw new Unheard(BROKE, false);
        } catch (TimeoutException | InterruptedException x) {
            if (x instanceof InterruptedException) Thread.currentThread().interrupt();
            letGo(e, f);
            throw new Unheard(LATE, false);
        }
    }

    /** The next one starts only after this one stopped; one that will not stop is left out until it does. */
    private void letGo(Ear e, Future<String> f) {
        e.cancel();
        try { f.get(LET_GO_MS, TimeUnit.MILLISECONDS); }
        catch (TimeoutException x) { synchronized (this) { rests.get(e).stuck = f; } }
        catch (InterruptedException x) { Thread.currentThread().interrupt(); }
        catch (ExecutionException x) { /* it ended */ }
    }

    /** Stops what is being heard now; the turn ends without a text. */
    public void cancel() { stopped.incrementAndGet(); for (Ear e : ears) e.cancel(); }

    @Override public void close() { for (Ear e : ears) e.close(); worker.shutdown(); }
}
