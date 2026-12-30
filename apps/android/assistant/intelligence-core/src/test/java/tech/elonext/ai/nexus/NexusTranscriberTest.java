package tech.elonext.ai.nexus;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import tech.elonext.nexus.NexusClient;
import tech.elonext.ai.voice.FileTranscriber;
import tech.elonext.ai.voice.SpeechEngines;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.atomic.*;

import static org.junit.jupiter.api.Assertions.*;

/** A file written down at the central: every stretch fits, a full minute is waited for, and the end of the allowance is said. */
class NexusTranscriberTest {
    static final SpeechEngines.Vad VOICE = new SpeechEngines.Vad() {
        @Override public int frameSize() { return 512; }
        @Override public float speechProbability(float[] f) { return f[0] > 0 ? 1 : 0; }
        @Override public void reset() { }
        @Override public void close() { }
    };

    static FileTranscriber.PcmSource speech(int seconds) {
        return new FileTranscriber.PcmSource() {
            int left = seconds * 16_000;
            @Override public int sampleRate() { return 16_000; }
            @Override public int read(float[] b) { if (left == 0) return -1; int n = Math.min(left, b.length); Arrays.fill(b, 0, n, 0.5f); left -= n; return n; }
            @Override public void close() { }
        };
    }

    @Test void everyStretchFitsWhatTheCentralTakes() throws IOException {
        List<Integer> sizes = new ArrayList<>();
        NexusTranscriber t = new NexusTranscriber((wav, wait) -> { sizes.add(wav.length); return "trecho " + sizes.size(); }, () -> false, ms -> fail("não havia o que esperar"));
        List<FileTranscriber.Segment> said = new FileTranscriber(VOICE, t, NexusTranscriber.STRETCH_MS).transcribe(speech(40), null, null);
        assertEquals(3, said.size());
        for (int n : sizes) assertTrue(n <= 44 + NexusClient.TRANSCRIBE_SECONDS * 32_000, n + " bytes");
        assertTrue(sizes.stream().mapToInt(n -> n - 44).sum() >= 39 * 32_000, "perdeu som: " + sizes);
        assertNull(t.stopped());
    }

    /** The real client against a central that answers as the contract says. */
    private static NexusTranscriber against(Deque<String> answers, AtomicInteger asked, AtomicLong waited, AtomicLong clock, HttpServer s) {
        s.createContext("/v1/transcribe", x -> {
            asked.incrementAndGet(); assertEquals("1", x.getRequestHeaders().getFirst("X-Elonext-Voice-Consent"));
            x.getRequestBody().readAllBytes(); String[] a = answers.remove().split("\\|"); byte[] b = a[2].getBytes(StandardCharsets.UTF_8);
            if (!a[1].isEmpty()) x.getResponseHeaders().set("Retry-After", a[1]);
            x.sendResponseHeaders(Integer.parseInt(a[0]), b.length); x.getResponseBody().write(b); x.close();
        });
        s.start();
        String[] token = {"nxd_teste"};
        NexusClient c = new NexusClient("http://127.0.0.1:" + s.getAddress().getPort(), new NexusClient.TokenStore() {
            @Override public String load() { return token[0]; }
            @Override public void save(String t) { token[0] = t; }
        }, null, clock::get);
        return new NexusTranscriber((wav, wait) -> c.transcribe(wav, true, wait), () -> false, ms -> { waited.addAndGet(ms); clock.addAndGet(ms); });
    }

    @Test void aFullMinuteIsWaitedForAndTheEndOfTheAllowanceStopsAndIsSaid() throws IOException {
        HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        AtomicInteger asked = new AtomicInteger(); AtomicLong waited = new AtomicLong(), clock = new AtomicLong(1_000_000);
        Deque<String> answers = new ArrayDeque<>(Arrays.asList("429|20|{\"code\":\"rate_limited\"}", "200||{\"text\":\"bom dia\"}", "429|3000|{\"code\":\"quota_exhausted\"}"));
        try {
            NexusTranscriber t = against(answers, asked, waited, clock, s);
            assertEquals("bom dia", t.transcribe(new float[16_000], 16_000));
            assertTrue(waited.get() >= 20_000, waited + " ms"); assertNull(t.stopped());
            assertEquals("", t.transcribe(new float[16_000], 16_000));
            assertTrue(t.stopped().contains("cota gratuita"), t.stopped());
            assertEquals("", t.transcribe(new float[16_000], 16_000));
            assertEquals(3, asked.get(), "insistiu depois do fim da cota");
        } finally { s.stop(0); }
    }

    @Test void aCentralThatDoesNotAnswerIsNotAskedForever() {
        AtomicInteger n = new AtomicInteger();
        NexusTranscriber t = new NexusTranscriber((wav, wait) -> { n.incrementAndGet(); throw new IOException("sem rede"); }, () -> false, ms -> { });
        assertEquals("", t.transcribe(new float[16_000], 16_000)); assertEquals(3, n.get()); assertEquals("a NEXUS não respondeu", t.stopped());
    }

    @Test void theOwnerStops() {
        NexusTranscriber t = new NexusTranscriber((wav, wait) -> fail("enviou depois de parar"), () -> true, ms -> { });
        assertEquals("", t.transcribe(new float[16_000], 16_000)); assertEquals("você parou", t.stopped());
    }
}
