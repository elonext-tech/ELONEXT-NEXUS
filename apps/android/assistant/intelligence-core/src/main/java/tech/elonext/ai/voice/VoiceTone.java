package tech.elonext.ai.voice;

import java.util.Arrays;

/**
 * Keeps TITAN with one voice. Its engine draws the melody by chance: measured on 30 sentences, one in three came out more
 * than 3 semitones away from the usual tone and sounded like someone else. Here each sentence is measured before it is
 * heard and made again with another known draw while it is off; the closest one is used.
 */
public final class VoiceTone {
    private VoiceTone() {}
    /** The usual tone of TITAN, in Hz, and how far from it a sentence may be, in semitones. */
    static final float TARGET = 140;
    static final double NEAR = 1.5;
    /** Past this, no more tries: a slow phone must not be kept waiting. */
    static final int BUDGET_MS = 900;
    private static final int[] DRAWS = {28, 27, 14, 29};

    public interface Maker { float[] make(int draw); }

    public static float[] steady(Maker m, int rate) { return steady(m, rate, () -> System.nanoTime() / 1_000_000); }

    static float[] steady(Maker m, int rate, java.util.function.LongSupplier ms) {
        long began = ms.getAsLong();
        float[] best = null; double off = Double.MAX_VALUE;
        for (int i = 0; i < DRAWS.length; i++) {
            long t = ms.getAsLong();
            if (i > 0 && (t - began) + (t - began) / i > BUDGET_MS) break;     // the next one would not fit
            float[] x = m.make(DRAWS[i]);
            float hz = hertz(x, rate);
            double d = hz <= 0 ? 99 : Math.abs(12 * Math.log(hz / TARGET) / Math.log(2));
            if (best == null || d < off) { best = x; off = d; }
            if (d <= NEAR) break;
        }
        return best;
    }

    /** The median pitch of what is voiced (70 to 300 Hz), by autocorrelation at about 8 kHz; 0 when there is too little voice to tell. */
    static float hertz(float[] pcm, int rate) {
        int k = Math.max(1, rate / 8000), n = pcm.length / k;
        float r = (float) rate / k;
        float[] y = new float[n];
        for (int i = 0; i < n; i++) { float s = 0; for (int j = 0; j < k; j++) s += pcm[i * k + j]; y[i] = s / k; }
        int w = (int) (r * .08f), hop = (int) (r * .02f), lo = (int) (r / 300), hi = (int) (r / 70), frames = (n - w - hi) / hop;
        if (frames < 3) return 0;
        double[] e = new double[frames]; double top = 0;
        for (int f = 0; f < frames; f++) { for (int i = f * hop; i < f * hop + w; i++) e[f] += y[i] * y[i]; top = Math.max(top, e[f]); }
        float[] found = new float[frames]; int count = 0;
        double[] c = new double[hi - lo + 1];
        for (int f = 0; f < frames; f++) {
            if (top == 0 || e[f] < top * .1) continue;
            double max = 0;
            for (int l = lo; l <= hi; l++) {
                double xy = 0, yy = 0;
                for (int i = f * hop; i < f * hop + w; i++) { xy += y[i] * y[i + l]; yy += y[i + l] * y[i + l]; }
                c[l - lo] = xy / Math.sqrt(e[f] * yy + 1e-12);
                max = Math.max(max, c[l - lo]);
            }
            if (max < .6) continue;
            int j = 0;     // the first peak nearly as good as the best one: the others are its multiples
            while (c[j] < max * .9 || j + 1 < c.length && c[j + 1] > c[j]) j++;
            found[count++] = r / (lo + j);
        }
        if (count < 3) return 0;
        Arrays.sort(found, 0, count);
        return found[count / 2];
    }
}
