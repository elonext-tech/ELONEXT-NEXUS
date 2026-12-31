package tech.elonext.ai.voice;

import java.io.BufferedInputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * What was trained for the ready-made names (one probability each, with its threshold) and for a name the owner records
 * (a short description of a spoken word, close for the same word and far for others, with samples of ordinary speech to
 * compare with). File written by tools/voice/wake/v2/grava.py, big endian, starting with "EWK3".
 */
final class WakeHeads {
    static final int MAGIC = 0x45574B33;
    final List<String> names;
    /** From here on it is the name; from {@link #doubt} on it may be, and somebody has to read the words. */
    final float[] threshold, doubt;
    final SmallNet ready, word;
    /** Descriptions of ordinary speech, and how far above it a recorded name must be. */
    final float[][] others;
    final float margin, doubtMargin;

    WakeHeads(InputStream raw) throws IOException {
        DataInputStream in = new DataInputStream(new BufferedInputStream(raw));
        if (in.readInt() != MAGIC) throw new IOException("arquivo de nomes inválido");
        int count = SmallNet.bounded(in, 64);
        List<String> list = new ArrayList<>();
        threshold = new float[count];
        doubt = new float[count];
        for (int i = 0; i < count; i++) { list.add(in.readUTF()); threshold[i] = in.readFloat(); doubt[i] = in.readFloat(); }
        names = Collections.unmodifiableList(list);
        ready = new SmallNet(in);
        word = new SmallNet(in);
        if (ready.outputs != count || ready.span != word.span || ready.size != word.size) throw new IOException("arquivo de nomes inválido");
        margin = in.readFloat(); doubtMargin = in.readFloat();
        others = new float[SmallNet.bounded(in, 20000)][];
        for (int i = 0; i < others.length; i++) {
            others[i] = new float[word.outputs];
            for (int k = 0; k < word.outputs; k++) others[i][k] = in.readByte() / 127f;
        }
        if (in.read() >= 0) throw new IOException("arquivo de nomes inválido");
    }

    float[] score(float[][] ring, int first) {
        float[] x = ready.run(ring, first);
        for (int i = 0; i < x.length; i++) x[i] = (float) (1 / (1 + Math.exp(-x[i])));
        return x;
    }

    /** Description of the word that ends with the last vector, with length one. */
    float[] describe(float[][] ring, int first) { return unit(word.run(ring, first)); }

    static float[] unit(float[] v) {
        double s = 0;
        for (float x : v) s += (double) x * x;
        float k = (float) (1 / (Math.sqrt(s) + 1e-9));
        for (int i = 0; i < v.length; i++) v[i] *= k;
        return v;
    }

    static float dot(float[] a, float[] b) {
        float s = 0;
        for (int i = 0; i < a.length; i++) s += a[i] * b[i];
        return s;
    }
}
