package tech.elonext.ai.nexus;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/** The three steps against a real HTTP server that plays the central and Firebase. Play Integrity itself only exists on a phone. */
class AppCheckTest {
    private HttpServer server;
    private final List<String> seen = Collections.synchronizedList(new ArrayList<>());
    private volatile int exchange = 200;
    private volatile long now = 1_000_000;
    private int proofs;

    @BeforeEach void up() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", x -> {
            String path = x.getRequestURI().toString(), body = new String(x.getRequestBody().readAllBytes(), StandardCharsets.UTF_8), out;
            seen.add(path + " " + x.getRequestHeaders().getFirst("X-Android-Package") + " " + body);
            int code = 200;
            if (path.equals("/v1/config")) out = "{\"firebase\":{\"apiKey\":\"publica\",\"projectId\":\"p1\"}}";
            else if (path.contains(":generate")) out = "{\"challenge\":\"desafio\",\"ttl\":\"300s\"}";
            else { code = exchange; out = "{\"token\":\"prova" + ++proofs + "\",\"ttl\":\"3600s\"}"; }
            byte[] b = out.getBytes(StandardCharsets.UTF_8);
            x.sendResponseHeaders(code, b.length); x.getResponseBody().write(b); x.close();
        });
        server.start();
    }
    @AfterEach void down() { server.stop(0); }

    private AppCheck check(AppCheck.Integrity i) {
        String at = "http://127.0.0.1:" + server.getAddress().getPort();
        return new AppCheck(at, at, Collections.singletonMap("X-Android-Package", "tech.elonext.ai"), "1:42:android:ab", i, () -> now);
    }

    @Test void theProofIsAskedOnceAndRenewedBeforeItEnds() throws Exception {
        AppCheck c = check((challenge, project) -> { assertEquals("desafio", challenge); assertEquals(42, project); return "do-google"; });
        assertEquals("prova1", c.get()); assertEquals("prova1", c.get());
        assertEquals(List.of("/v1/config null ", "/v1/projects/p1/apps/1:42:android:ab:generatePlayIntegrityChallenge?key=publica tech.elonext.ai {}",
            "/v1/projects/p1/apps/1:42:android:ab:exchangePlayIntegrityToken?key=publica tech.elonext.ai {\"playIntegrityToken\":\"do-google\"}"), seen);
        now += 56 * 60_000; assertNotNull(c.get(), "a que ainda vale segue enquanto a nova vem");
        for (int i = 0; i < 100 && !"prova2".equals(c.get()); i++) Thread.sleep(20);
        assertEquals("prova2", c.get());
        now += 2 * 3600_000; assertEquals("prova3", c.get(), "vencida nunca é mandada");
    }

    @Test void withoutAProofTheRequestGoesWithoutAndThePhoneRests() {
        int[] asked = {0};
        AppCheck c = check((challenge, project) -> { asked[0]++; throw new IllegalStateException("sem Play Services"); });
        assertNull(c.get()); assertNull(c.get()); assertEquals(1, asked[0]);
        now += AppCheck.REST_MS; assertNull(c.get()); assertEquals(2, asked[0]);
        exchange = 403; assertNull(check((challenge, project) -> "x").get());
    }

    @Test void aSlowGoogleDoesNotHoldTheAnswer() {
        AppCheck c = check((challenge, project) -> { Thread.sleep(20_000); return "x"; });
        long t = System.nanoTime(); assertNull(c.get()); assertTrue((System.nanoTime() - t) / 1_000_000 < 5000);
    }
}
