package tech.elonext.ai.app;

/** Local audio-flow health, independent of Android APIs and without retaining PCM. */
final class CaptureHealth {
    enum Status { OPENING, FLOWING, NO_SIGNAL, POLICY_MUTED }
    private long lastReadAt, flowSince;
    private long zeroSamples;
    private boolean seenSound, policyMuted, zeroWindow;
    private Status status = Status.OPENING;

    synchronized void start(long now) {
        lastReadAt = now;
        flowSince = now;
        zeroSamples = 0;
        seenSound = false;
        policyMuted = false;
        zeroWindow = false;
        status = Status.OPENING;
    }

    synchronized void policy(boolean muted, long now) {
        policyMuted = muted;
        if (muted) seenSound = false;
        update(now);
    }

    /** A successful read with zero samples is not progress. Silence is not proof of an OS restriction. */
    synchronized Status read(long now, boolean nonZero, int samples, int rate) {
        if (samples <= 0 || rate <= 0) return status;
        lastReadAt = now;
        if (nonZero && !policyMuted) {
            seenSound = true;
            zeroSamples = 0;
        } else {
            zeroSamples = Math.min(3L * rate, zeroSamples + samples);
        }
        zeroWindow = zeroSamples >= 3L * rate;
        if (zeroWindow) seenSound = false;
        update(now);
        return status;
    }

    private void update(long now) {
        Status next = policyMuted ? Status.POLICY_MUTED
                : zeroWindow ? Status.NO_SIGNAL
                : seenSound ? Status.FLOWING : Status.OPENING;
        if (next != status) {
            status = next;
            flowSince = now;
        }
    }

    synchronized Status status() { return status; }
    synchronized boolean stalled(long now) {
        return !policyMuted && now - lastReadAt >= 5000L;
    }
    synchronized boolean stable(long now) {
        return status == Status.FLOWING && !stalled(now) && now - flowSince >= 30000L;
    }
}
