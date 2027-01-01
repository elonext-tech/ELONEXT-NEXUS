package tech.elonext.ai.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.SystemClock;
import android.util.Log;
import java.util.LinkedHashMap;
import java.util.Map;
import tech.elonext.ai.core.Response;
import tech.elonext.ai.util.Json;

/**
 * Só no APK de teste: "fala" entra no ponto em que a transcrição entrega o texto, sem abrir tela nenhuma, então o que o Android
 * permite ou recusa é o mesmo de um pedido falado. "estado" conta o que o aplicativo afirma de si, para o teste comparar com o
 * que o Android diz. "vigia" anota o que acontece quando o som entra pelo microfone, "nova" começa outra conversa
 * e "encerra" fecha a conversa como o toque na cápsula. "grava" guarda alguns segundos do que o microfone entrega, para o teste saber se havia som. Protegida por DUMP no manifesto: só o sistema e o ADB alcançam. Os tempos saem no registro ELX-PROVA.
 */
public final class TestProbe extends BroadcastReceiver {
    static final String TAG = "ELX-PROVA";
    private static VoiceStack watched;
    /** Só o que o próprio teste pediu vai para o registro; nunca uma conversa de quem usa o aplicativo. */
    private static volatile String asked;
    private static volatile long since;
    private static volatile boolean heard;
    /** The room was made by the test: what is called and heard in it goes to the log too. */
    private static volatile boolean following;

    @Override public void onReceive(Context c, Intent i) {
        Core core = Core.get(c);
        VoiceStack v = core.voice();
        if (i.getStringExtra("nova") != null) core.ai.newConversation();
        String said = i.getStringExtra("fala");
        if (said != null && !said.trim().isEmpty()) {
            watch(v);
            asked = i.getStringExtra("id") == null ? "0" : i.getStringExtra("id");
            since = SystemClock.elapsedRealtime(); heard = following = false;
            note("pedido", null);
            v.reply(said.trim());
        }
        String keep = i.getStringExtra("vigia");
        if (keep != null) { watch(v); asked = keep.isEmpty() ? null : keep; since = SystemClock.elapsedRealtime(); following = asked != null; }
        if (i.getStringExtra("encerra") != null) v.endSession();
        int seconds = Math.min(10, i.getIntExtra("grava", 0));
        if (seconds > 0) new Thread(() -> record(c, seconds), "elx-prova-som").start();
        if (isOrderedBroadcast()) setResultData(Json.write(state(c, core, v)));
    }

    private static Map<String, Object> state(Context c, Core core, VoiceStack v) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("versao", (long) BuildConfig.VERSION_CODE);
        m.put("estado", v.state().name());
        m.put("etapa", v.stage());
        m.put("continua", v.handsFree());
        m.put("conversa", v.sessionOpen());
        m.put("microfone", v.listening());
        m.put("mudo", v.muted());
        m.put("falando", v.speaking());
        m.put("ouve", v.canHear());
        m.put("ouvido_proprio", v.recognitionInstalled());
        m.put("ouve_o_nome", v.canBeCalled());
        m.put("voz_propria", v.speechInstalled());
        m.put("visivel", ElxApp.visible);
        m.put("assistente", AssistantService.active());
        m.put("sobrepor", GhostOverlay.allowed(c));
        m.put("pode_abrir", Launcher.allowed(c));
        m.put("configurado", core.prefs.getBoolean("setup_done", false));
        m.put("preparando", core.factory.busy());
        m.put("memorias", core.ai.memory.size());
        m.put("lembretes", (long) core.ai.reminders.pending().size());
        m.put("nome", core.ai.personality().ownerTreatment);
        m.put("modo_seguro", core.safeMode);
        m.put("central", core.nexus.connected());
        m.put("quedas", (long) core.crashes.recent().size());
        return m;
    }

    /** 16 kHz, 16 bits, in this app's own folder. Works while the assistant listens: Android gives the sound to both captures of one app. */
    @android.annotation.SuppressLint("MissingPermission")
    private static void record(Context c, int seconds) {
        java.io.File out = new java.io.File(c.getFilesDir(), "prova.pcm");
        out.delete();
        android.media.AudioRecord r = null;
        try (java.io.OutputStream o = new java.io.FileOutputStream(out)) {
            r = new android.media.AudioRecord(android.media.MediaRecorder.AudioSource.VOICE_RECOGNITION, 16000, android.media.AudioFormat.CHANNEL_IN_MONO, android.media.AudioFormat.ENCODING_PCM_16BIT, 64000);
            r.startRecording();
            byte[] b = new byte[6400];
            for (int left = seconds * 32000, n; left > 0 && (n = r.read(b, 0, Math.min(b.length, left))) > 0; left -= n) o.write(b, 0, n);
        } catch (java.io.IOException | RuntimeException e) { Log.w(TAG, "gravação: " + e); }
        finally { if (r != null) r.release(); }
    }

    private static synchronized void watch(VoiceStack v) {
        if (watched == v) return;
        watched = v;
        v.addView(new VoiceStack.View() {
            @Override public void onState(String s) { if (following) note("estado", s); }
            @Override public void onUser(String t) { if (following) note("ouviu", t); }
            @Override public void onStage(String s) { if ("executando".equals(s)) note("acao", null); }
            @Override public void onAnswer(Response r) { note("resposta", r.route.name() + "|" + r.intent + "|" + r.text.replace('\n', ' '), r.asked == null ? null : r.asked.kind.name()); }
            @Override public void onSpeakLevel(float rms) { if (!heard && rms > 0.01f) { heard = true; note("som", null); } }
            @Override public void onError(String m) { note("erro", m); }
        });
    }

    private static void note(String what, String text) { note(what, text, null); }

    private static void note(String what, String text, String asks) {
        if (asked == null) return;
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", asked); m.put("evento", what); m.put("ms", SystemClock.elapsedRealtime() - since);
        if (text != null) m.put("texto", text.length() > 600 ? text.substring(0, 600) : text);
        if (asks != null) m.put("confirma", asks);   // ficou uma pergunta de sim ou não: nada foi feito ainda
        Log.i(TAG, Json.write(m));
    }
}
