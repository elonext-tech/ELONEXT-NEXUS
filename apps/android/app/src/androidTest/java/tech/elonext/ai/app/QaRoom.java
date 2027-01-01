package tech.elonext.ai.app;

import static org.junit.Assume.assumeTrue;

import android.app.Instrumentation;
import android.app.KeyguardManager;
import android.app.UiAutomation;
import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.os.Debug;
import android.os.ParcelFileDescriptor;
import android.os.PowerManager;
import android.os.SystemClock;
import android.view.WindowManager;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.text.Normalizer;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import tech.elonext.ai.core.Response;

/** What the phone rounds need from inside the app. The request enters where the transcription hands over the text. What proves nothing is an assumption: it is reported as pending, never as passed. */
public final class QaRoom {
    private QaRoom() {}
    private static final Instrumentation I = InstrumentationRegistry.getInstrumentation();
    private static final Context C = I.getTargetContext();
    private static final AudioManager SOUND = C.getSystemService(AudioManager.class);
    private static final Pattern FRONT = Pattern.compile("(?:topResumedActivity|mResumedActivity)[=:].*? u\\d+ ([\\w.]+)/");
    private static final int NOT_SEEN = -1;
    private static int crashesBefore = NOT_SEEN, peakMb;
    private static final String[] PARTS = {"java-heap", "native-heap", "code", "stack", "graphics", "private-other", "system"};
    private static final java.util.Map<String, Integer> peakParts = new java.util.LinkedHashMap<>();

    /** Screen on and unlocked, nobody on a call, the app in front, a new conversation. The phone is never unlocked from here. */
    public static void open() {
        assumeTrue("SCREEN_LOCKED", C.getSystemService(PowerManager.class).isInteractive() && !C.getSystemService(KeyguardManager.class).isKeyguardLocked());
        assumeTrue("DEVICE_BUSY", SOUND.getMode() == AudioManager.MODE_NORMAL);
        Core core = Core.get(C);
        if (crashesBefore == NOT_SEEN) crashesBefore = core.crashes.recent().size();
        show();
        assumeTrue("STILL_PREPARING", until(180_000, () -> !core.factory.busy()));
        I.runOnMainSync(core.ai::newConversation);
    }

    private static void show() {
        MainActivity.onFront = a -> { a.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); a.show("Conversa"); };
        C.startActivity(new Intent(C, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        assumeTrue("APP_NOT_IN_FRONT", until(30_000, () -> MainActivity.visible));
    }

    public static void close() { measure(); Core.get(C).voice().endSession(); }

    /** The answer to these words, or a pending test: nothing came, or a confirmation was asked and nobody here says yes. */
    public static Response ask(String words) {
        VoiceStack v = Core.get(C).voice();
        AtomicReference<Response> answer = new AtomicReference<>();
        boolean[] mine = {false};     // an answer that arrives late belongs to the question before
        VoiceStack.View w = new VoiceStack.View() {
            @Override public synchronized void onUser(String t) { if (words.equals(t)) mine[0] = true; }
            @Override public synchronized void onAnswer(Response r) { if (mine[0]) answer.set(r); }
        };
        v.addView(w);
        try {
            assumeTrue("BUSY", until(45_000, () -> v.reply(words)));
            assumeTrue("NO_ANSWER", until(45_000, () -> answer.get() != null));
        } finally { v.removeView(w); }
        assumeTrue("CONFIRM_ASKED", answer.get().asked == null);
        return answer.get();
    }

    public static boolean connected() { return Core.get(C).nexus.connected(); }
    public static int newCrashes() { return Core.get(C).crashes.recent().size() - crashesBefore; }
    public static int peakMb() { measure(); return peakMb; }
    /** Where the memory of the highest reading was, in MB: without it a failure says nothing about the cause. */
    public static String peakParts() { return "total=" + peakMb + " " + peakParts; }
    public static int peakPart(String name) { measure(); return peakParts.get(name); }
    /** What is left in memory once the voice models are out, in MB. Pending while the voice is in use. */
    public static int withoutVoiceMb() {
        VoiceStack v = Core.get(C).voice();
        assumeTrue("BUSY", until(45_000, () -> { v.unloadIfIdle(); return !v.inUse(); }));
        SystemClock.sleep(2_000);
        return now().getTotalPss() / 1024;
    }
    private static Debug.MemoryInfo now() { Debug.MemoryInfo m = new Debug.MemoryInfo(); Debug.getMemoryInfo(m); return m; }
    private static void measure() {
        Debug.MemoryInfo m = now();
        if (m.getTotalPss() / 1024 <= peakMb) return;
        peakMb = m.getTotalPss() / 1024;
        for (String k : PARTS) peakParts.put(k, Integer.parseInt(m.getMemoryStat("summary." + k)) / 1024);
    }

    public static int volume() { return SOUND.getStreamVolume(AudioManager.STREAM_MUSIC); }
    public static void volume(int v) { SOUND.setStreamVolume(AudioManager.STREAM_MUSIC, v, 0); }

    /** Another app in front, or null when there is none within the time. */
    public static String otherApp(long ms) {
        String[] seen = {null};
        until(ms, () -> { String f = front(); if (f != null && !f.equals(C.getPackageName()) && !f.matches(".*launcher.*|com\\.miui\\.home")) seen[0] = f; return seen[0] != null; });
        return seen[0];
    }

    private static String front() { Matcher m = FRONT.matcher(shell("dumpsys activity activities")); return m.find() ? m.group(1) : null; }

    /** What a read-only shell command prints; empty when it could not be read. */
    public static String shell(String command) {
        try (ParcelFileDescriptor p = I.getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES).executeShellCommand(command); InputStream in = new ParcelFileDescriptor.AutoCloseInputStream(p)) {
            ByteArrayOutputStream all = new ByteArrayOutputStream(); byte[] b = new byte[8192];
            for (int n; (n = in.read(b)) > 0; ) all.write(b, 0, n);
            return all.toString("UTF-8");
        } catch (IOException e) { return ""; }
    }

    public static String plain(String t) { return Normalizer.normalize(t, Normalizer.Form.NFD).replaceAll("\\p{M}+", "").toLowerCase(Locale.ROOT).trim(); }

    private interface Check { boolean ok(); }
    private static boolean until(long ms, Check c) {
        for (long end = SystemClock.elapsedRealtime() + ms; ; SystemClock.sleep(200)) { if (c.ok()) return true; if (SystemClock.elapsedRealtime() > end) return false; }
    }
}
