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

    /** The lines of a page: black on white, softened {@code passes} times by the mean of the neighbours. */
    private static String page(int passes, boolean alpha) {
        int w = 384, h = 288; double[] g = new double[w * h];
        for (int i = 0; i < g.length; i++) g[i] = (i / w) % 24 < 10 && (i % w) % 14 < 6 ? 20 : 235;
        for (int k = 0; k < passes; k++) { double[] o = g.clone(); for (int y = 1; y < h - 1; y++) for (int x = 1; x < w - 1; x++) { double s = 0; for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) s += g[(y + j) * w + x + i]; o[y * w + x] = s / 9; } g = o; }
        int[] a = new int[w * h]; for (int i = 0; i < a.length; i++) { int v = (int) g[i]; a[i] = (alpha ? 0x10000000 : 0xFF000000) | v << 16 | v << 8 | v; }
        return CaptureQuality.inspect(a, w, h).issue;
    }

    @Test void saysThatAPageIsOutOfFocusAndLeavesSharpAndSmoothPicturesAlone() {
        assertEquals("none", page(0, false));
        assertEquals("none", page(1, false), "a light blur is still read");
        assertEquals("blurry", page(5, false), "a page that is hard to read");
        assertEquals("blurry", page(30, false));
        assertEquals("not_assessed", page(30, true));
        assertEquals("none", grey(384, 288, x -> x * 255 / 383).issue, "a smooth sky is not a blur");
        assertEquals("low_contrast", grey(384, 288, x -> 128).issue);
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
