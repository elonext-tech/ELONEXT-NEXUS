package tech.elonext.ai.nexus;

import tech.elonext.ai.util.Json;

import java.net.URLEncoder;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.function.LongSupplier;
import java.util.function.Supplier;

/**
 * The proof that a request comes from this app on a real phone (Firebase App Check with Play Integrity), by the same three
 * steps as Firebase's library and without it: a challenge, Google's answer about the phone and the app, and the proof for the
 * central. Nothing about the owner goes along. Without Play Services, network or proof the request simply goes without one.
 */
public final class AppCheck implements Supplier<String> {
    /** What Google Play says about this phone and app, for a challenge used once. Blocks. */
    public interface Integrity { String about(String challenge, long project) throws Exception; }

    /** An answer does not wait longer than this for a proof, and a phone that gave none is not asked again at once. */
    static final long WAIT_MS = 1500, REST_MS = 10 * 60_000, EARLY_MS = 5 * 60_000;
    private final String central, google, appId;
    private final Map<String, String> app;
    private final Integrity integrity;
    private final LongSupplier clock;
    private volatile String proof;
    private volatile long goodUntil, restUntil;
    private FutureTask<Void> asking;

    public AppCheck(String central, Map<String, String> app, String appId, Integrity integrity, LongSupplier clock) { this(central, "https://firebaseappcheck.googleapis.com", app, appId, integrity, clock); }

    AppCheck(String central, String google, Map<String, String> app, String appId, Integrity integrity, LongSupplier clock) {
        this.central = GoogleEntry.checked(central); this.google = GoogleEntry.checked(google); this.app = new LinkedHashMap<>(app); this.appId = appId; this.integrity = integrity; this.clock = clock;
    }

    /** Off the main thread. The proof in hand, or a new one if it comes in time; null without one. */
    @Override public String get() {
        long now = clock.getAsLong();
        if (now >= goodUntil - EARLY_MS && now >= restUntil) {
            FutureTask<Void> t = ask();
            if (now >= goodUntil) try { t.get(WAIT_MS, TimeUnit.MILLISECONDS); }
            catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            catch (Exception e) { /* goes without */ }
        }
        return clock.getAsLong() < goodUntil ? proof : null;
    }

    private synchronized FutureTask<Void> ask() {
        if (asking == null || asking.isDone()) { asking = new FutureTask<>(this::renew, null); Thread t = new Thread(asking, "app-check"); t.setDaemon(true); t.start(); }
        return asking;
    }

    private void renew() {
        try {
            Map<String, Object> f = Json.map(GoogleEntry.call("GET", central + "/v1/config", null, Collections.<String, String>emptyMap()), "firebase");
            String key = Json.str(f, "apiKey", ""), at = google + "/v1/projects/" + URLEncoder.encode(Json.str(f, "projectId", ""), "UTF-8") + "/apps/" + appId, end = "?key=" + URLEncoder.encode(key, "UTF-8");
            if (key.isEmpty()) throw new java.io.IOException("a central não publicou o projeto");
            String challenge = Json.str(GoogleEntry.call("POST", at + ":generatePlayIntegrityChallenge" + end, Collections.<String, Object>emptyMap(), app), "challenge", "");
            Map<String, Object> ask = new LinkedHashMap<>();
            ask.put("playIntegrityToken", integrity.about(challenge, Long.parseLong(appId.split(":")[1])));
            Map<String, Object> got = GoogleEntry.call("POST", at + ":exchangePlayIntegrityToken" + end, ask, app);
            String token = Json.str(got, "token", "");
            long life = (long) (Double.parseDouble(Json.str(got, "ttl", "0s").replaceAll("s$", "")) * 1000);
            if (token.isEmpty() || life <= EARLY_MS) throw new java.io.IOException("sem prova");
            proof = token; goodUntil = clock.getAsLong() + life;
        } catch (Exception | LinkageError e) { restUntil = clock.getAsLong() + REST_MS; }
    }
}
