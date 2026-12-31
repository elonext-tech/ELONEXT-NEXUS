package tech.elonext.ai.app;

/** Runnable without Android, JUnit or network; also invoked by normal Gradle tests. */
public final class CaptureHealthChecks {
    private static int count;
    private static void check(boolean ok, String name) {
        if (!ok) throw new AssertionError(name);
        count++;
    }
    private static final CaptureHealth.Status FLOW = CaptureHealth.Status.FLOWING;
    private static final CaptureHealth.Status NONE = CaptureHealth.Status.NO_SIGNAL;
    private static final CaptureHealth.Status MUTED = CaptureHealth.Status.POLICY_MUTED;
    private static final CaptureHealth.Status OPEN = CaptureHealth.Status.OPENING;

    static void runAll() {
        count = 0;
        CaptureHealth h = new CaptureHealth();
        h.start(0);
        check(h.status() == OPEN, "fresh stream");
        check(!h.stalled(4999), "no premature restart");
        check(h.stalled(5000), "stalled startup");
        check(h.read(6000, true, 1600, 16000) == FLOW, "first sound");
        for (int i = 1; i <= 29; i++) h.read(6000 + i * 100L, false, 1600, 16000);
        check(h.status() == FLOW, "short silence does not mark mic lost");
        check(h.read(9000, false, 1600, 16000) == NONE, "three seconds of zeros after sound");
        check(!h.stalled(9000), "zero PCM is still a successful read");
        check(!h.stable(9000), "zeros are not healthy");
        check(h.read(9100, true, 1600, 16000) == FLOW, "sound returns");
        h.policy(true, 9200);
        check(h.status() == MUTED, "Android policy overrides sound");
        check(h.read(9300, true, 1600, 16000) == MUTED, "policy cannot be cleared by PCM");
        check(!h.stalled(20000), "do not fight OS mute");
        h.policy(false, 20000);
        check(h.read(20100, true, 1600, 16000) == FLOW, "unmute with real sound");
        check(h.read(24000, false, 0, 16000) == FLOW, "empty read is not a frame");
        check(h.stalled(25100), "empty reads do not hide a stalled stream");
        h.start(30000);
        check(h.status() == OPEN, "new capture clears old state");
        for (int i = 1; i <= 30; i++) h.read(30000 + i * 100L, false, 4800, 48000);
        check(h.status() == NONE, "initial zero window, 48 kHz input");
        check(h.read(33100, true, 4800, 48000) == FLOW, "48 kHz returns");
        for (int i = 1; i <= 299; i++) h.read(33100 + i * 100L, true, 4800, 48000);
        check(!h.stable(63000), "retry budget not reset early");
        h.read(63100, true, 4800, 48000);
        check(h.stable(63100), "30 seconds healthy flow");
        check(!h.stable(68100), "old healthy flow not sufficient");
        h.policy(true, 69000);
        h.start(70000);
        check(h.status() == OPEN && !h.stalled(70000), "restart after pause has fresh state");
        System.out.println("CaptureHealthChecks: " + count + " checks passed");
    }
    public static void main(String[] args) { runAll(); }
}
