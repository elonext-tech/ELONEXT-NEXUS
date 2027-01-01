package tech.elonext.ai.voice;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;
import java.util.*;

class VoiceToneTest {
    static final int RATE = 44_100;
    /** A buzz with the harmonics of a voice. */
    static float[] voice(double hz) {
        float[] x = new float[RATE];
        for (int i = 0; i < x.length; i++) for (int h = 1; h <= 8; h++) x[i] += (float) (Math.sin(2 * Math.PI * hz * h * i / RATE) * .2 / h);
        return x;
    }

    @Test void readsTheToneWithoutMistakingItsMultiples() {
        for (int hz : new int[] {90, 120, 140, 180, 220, 260}) assertEquals(hz, VoiceTone.hertz(voice(hz), RATE), hz * .03, hz + " Hz");
        assertEquals(0, VoiceTone.hertz(new float[RATE], RATE)); assertEquals(0, VoiceTone.hertz(new float[10], RATE));
    }

    @Test void aSentenceOffTheToneIsMadeAgainAndTheClosestOneIsUsed() {
        for (double[] draws : new double[][] {{140}, {210, 138}, {210, 100, 145}, {220, 95, 165, 230}}) {
            Iterator<double[]> it = Arrays.stream(draws).mapToObj(d -> new double[] {d}).iterator();
            float[] x = VoiceTone.steady(seed -> voice(it.next()[0]), RATE, () -> 0);
            double want = Arrays.stream(draws).boxed().min(Comparator.comparingDouble(d -> Math.abs(Math.log(d / VoiceTone.TARGET)))).get();
            assertEquals(want, VoiceTone.hertz(x, RATE), want * .03); assertFalse(it.hasNext());
        }
    }

    @Test void aSlowPhoneIsNotKeptWaiting() {
        long[] now = {0}; int[] made = {0};
        VoiceTone.steady(seed -> { made[0]++; now[0] += 700; return voice(220); }, RATE, () -> now[0]);
        assertEquals(1, made[0]);
        now[0] = 0; made[0] = 0;
        VoiceTone.steady(seed -> { made[0]++; now[0] += 250; return voice(220); }, RATE, () -> now[0]);
        assertEquals(3, made[0]);
    }
}
