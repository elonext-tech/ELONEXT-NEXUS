package tech.elonext.ai.nexus;

import tech.elonext.ai.voice.SpeechEngines;
import tech.elonext.ai.voice.Wav;
import tech.elonext.nexus.NexusClient;
import tech.elonext.nexus.NexusException;

import java.io.IOException;
import java.util.function.BooleanSupplier;

/**
 * Writes down a file the owner chose, stretch by stretch, at the central. Made only after the owner's yes for that file. The
 * central takes a few stretches a minute and has a free allowance for the day: it waits for the first and stops at the
 * second, and {@link #stopped} says why, so half a transcription is never shown as a whole one.
 */
public final class NexusTranscriber implements SpeechEngines.Recognizer {
    /** What {@code FileTranscriber} may gather before asking; the central refuses more than 15 seconds. */
    public static final int STRETCH_MS = (NexusClient.TRANSCRIBE_SECONDS - 1) * 1000;
    private static final int WAIT_MS = 22_000, TRIES = 3, LONGEST_WAIT_S = 65;

    /** The client's transcription, already authorised. */
    public interface Far { String write(byte[] wav, int waitMs) throws IOException; }
    /** Tests do not wait for real. */
    interface Pause { void of(long ms) throws InterruptedException; }

    private final Far far;
    private final BooleanSupplier cancelled;
    private final Pause pause;
    private volatile String stopped;

    public NexusTranscriber(Far far, BooleanSupplier cancelled) { this(far, cancelled, Thread::sleep); }
    NexusTranscriber(Far far, BooleanSupplier cancelled, Pause pause) { this.far = far; this.cancelled = cancelled; this.pause = pause; }

    /** Why it did not reach the end, in the owner's words; null while everything went well. */
    public String stopped() { return stopped; }

    @Override public String id() { return "nexus"; }
    @Override public boolean cheap() { return false; }
    @Override public String trouble() { return stopped; }
    @Override public void close() { }

    @Override public String transcribe(float[] pcm, int rate) {
        if (stopped != null) return "";
        int most = NexusClient.TRANSCRIBE_SECONDS * rate;
        byte[] wav = Wav.write16(pcm.length > most ? java.util.Arrays.copyOf(pcm, most) : pcm, rate);
        for (int i = 1; ; i++) {
            if (cancelled.getAsBoolean()) { stopped = "você parou"; return ""; }
            long wait;
            try { return far.write(wav, WAIT_MS); }
            catch (NexusException e) {
                if ("quota_exhausted".equals(e.code)) { stopped = "a cota gratuita de transcrição de hoje acabou; ela volta amanhã"; return ""; }
                if (e.status != 429 && e.status < 500) { stopped = e.status == 401 ? "a conta precisa entrar de novo na NEXUS" : "a NEXUS não aceitou transcrever"; return ""; }
                wait = e.retryAfter > 0 ? e.retryAfter * 1000L + 500 : 5_000L * i;
            } catch (IOException e) { wait = 5_000L * i; }
            if (i >= TRIES || wait > LONGEST_WAIT_S * 1000L) { stopped = "a NEXUS não respondeu"; return ""; }
            try { for (long left = wait; left > 0 && !cancelled.getAsBoolean(); left -= 500) pause.of(Math.min(500, left)); }
            catch (InterruptedException e) { Thread.currentThread().interrupt(); stopped = "a leitura foi interrompida"; return ""; }
        }
    }
}
