package tech.elonext.ai;

import java.util.*;
import org.junit.jupiter.api.Test;
import tech.elonext.ai.vision.CaptureQuality;
import static org.junit.jupiter.api.Assertions.*;

class CaptureQualityTest {
    private static CaptureQuality.Report grey(int w, int h, java.util.function.IntUnaryOperator at) {
        int[] a = new int[w * h];
        for (int i = 0; i < a.length; i++) { int v = at.applyAsInt(i % w); a[i] = 0xFF000000 | v << 16 | v << 8 | v; }
        int[] before = a.clone();
        CaptureQuality.Report r = CaptureQuality.inspect(a, w, h);
        assertArrayEquals(before, a);
        return r;
    }

    @Test void saysWhatIsWrongWithThePictureAndNothingWhenItIsFine() {
        assertEquals("low_light", grey(320, 240, x -> 16).issue);
        assertEquals("overexposed", grey(320, 240, x -> 254).issue);
        assertEquals("low_contrast", grey(320, 240, x -> 128).issue);
        assertNull(CaptureQuality.hint(grey(320, 240, x -> x * 255 / 319)));
        assertTrue(CaptureQuality.hint(grey(100, 100, x -> x * 255 / 99)).contains("pequena"));
        assertNull(CaptureQuality.hint(CaptureQuality.inspect(new int[5], 10, 10)));
        assertNull(CaptureQuality.hint(CaptureQuality.inspect(null, 1, 1)));
    }

    @Test void waitsForTheFocusButNeverPastTheDeadline() {
        assertFalse(CaptureQuality.settled(9, true, true, true, false, 100, 1000));
        assertTrue(CaptureQuality.settled(9, true, true, true, true, 100, 1000));
        assertTrue(CaptureQuality.settled(9, true, false, true, false, 100, 1000), "fixed focus");
        assertTrue(CaptureQuality.settled(9, true, true, false, false, 100, 1000), "focus unknown");
        assertFalse(CaptureQuality.settled(2, true, true, true, true, 100, 1000));
        assertTrue(CaptureQuality.settled(1, false, true, true, false, 1001, 1000));
    }
}
