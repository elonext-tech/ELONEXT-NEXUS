package tech.elonext.ai.design;

import java.util.Locale;
import tech.elonext.ai.core.Response;
import tech.elonext.ai.util.Text;

/**
 * A short movement over a state that stays true. Each one follows something that happened; none pretends to listen, to
 * search or to have finished. Pictures and times are the ones of GESTURES in tools/ghost/quadros.mjs and of the site.
 */
public enum GhostGesture implements GhostSheet {
    WELCOME(20, 1200, "Boas-vindas"), NAP(16, 2400, "Descanso"), SLEEP(16, 2400, "Sono"), WAKE(24, 1300, "Despertar"), MESSAGE(16, 850, "Mensageiro"), CURIOUS(20, 1250, "Curiosidade"),
    MUSIC(32, 2550, "Música"), BLINK(8, 240, "Piscada"), STRETCH(20, 1100, "Alongamento"), YES(16, 700, "Concordância"), NO(16, 700, "Discordância"), SURPRISE(14, 650, "Surpresa"),
    LAUGH(24, 1100, "Risada"), SHY(16, 800, "Vergonha"), PROUD(18, 1000, "Orgulho"), DEEP(8, 600, "Concentração"), SEARCH(24, 1200, "Investigador"), FOUND(16, 750, "Descoberta"),
    REMEMBER(14, 650, "Memorização"), SYNC(32, 1600, "Sincronização"), BACK(18, 900, "Reconexão"), REMINDER(18, 850, "Lembrete"), PRIVACY(8, 300, "Privacidade"), BYE(16, 800, "Despedida");

    public final int frames, ms;
    public final String label;
    GhostGesture(int frames, int ms, String label) { this.frames = frames; this.ms = ms; this.label = label; }

    @Override public String file() { return "elonext/ghost/gesto_" + name().toLowerCase(Locale.ROOT) + ".webp"; }
    /** Stays on its last picture until something happens. */
    public boolean rests() { return this == NAP || this == SLEEP || this == DEEP; }
    public boolean asleep() { return this == NAP || this == SLEEP; }
    public int frame(long elapsed) { return (int) Math.min(frames - 1, Math.max(0, elapsed) * frames / ms); }

    public static final long NAP_AFTER = 3_600_000, SLEEP_AFTER = 7_200_000, DEEP_AFTER = 8_000;

    /** What it does by itself, so long into a state. */
    public static GhostGesture alone(GhostState s, long elapsed) {
        if (s == GhostState.IDLE) return elapsed >= SLEEP_AFTER ? SLEEP : elapsed >= NAP_AFTER ? NAP : null;
        return s == GhostState.THINKING && elapsed >= DEEP_AFTER ? DEEP : null;
    }

    /** The microphone, the speech, a question and an error show at once: no gesture goes before them. */
    public static boolean gives(GhostState s) { return s == GhostState.LISTENING || s == GhostState.RESPONDING || s == GhostState.CONFIRM || s == GhostState.ERROR; }

    /** The step told by who is answering says it is looking something up. */
    public static boolean searching(String stage) { return Text.fold(stage).matches("(pesquis|procur|consult|busc).*"); }

    /** From what was answered or done. A discovery is only for what came with a source. */
    public static GhostGesture of(Response r) {
        if (r == null || r.route == Response.Route.REFUSE || r.route == Response.Route.ERROR || RobotState.outcome(r) == RobotState.ERROR) return null;
        if (r.route == Response.Route.CLARIFY) return CURIOUS;
        if (r.route == Response.Route.KNOWLEDGE && !r.sources.isEmpty()) return FOUND;
        String t = Text.fold(r.text);
        if (r.route == Response.Route.RULE && "tasks".equals(r.intent) && t.startsWith("tarefa concluida:")) return PROUD;
        for (String tool : r.tools) {
            if (tool.equals("reminder.create")) return REMEMBER;
            if (tool.equals("reminder.complete")) return PROUD;
            if (tool.startsWith("device.media") && !t.startsWith("paus")) return MUSIC;
        }
        if (r.route == Response.Route.TOOL || r.route == Response.Route.PLAN || r.route == Response.Route.DELEGATE) return null;
        return t.matches("sim\\b.*") ? YES : t.matches("nao\\b.*") ? NO : null;
    }

    /** From what the person said. Only the tone of the conversation: none of these allows or does anything. */
    public static GhostGesture tone(String said) {
        String t = Text.fold(said).replaceAll("[.,!?]+", " ").trim();
        if (t.matches("(tchau|ate (logo|mais|amanha|ja|depois)|boa noite|falou|fui)\\b.{0,20}")) return BYE;
        if (t.matches(".*\\b(k{3,}|(ha){2,}h?|(rs){2,}|hehe+)\\b.*")) return LAUGH;
        if (t.matches("(muito )?(obrigad[oa]|valeu|brigad[oa]|parabens)\\b.{0,30}|.*\\bvoce e (demais|incrivel|lind[oa]|o melhor|a melhor|muito bo[am]|fofo)\\b.*")) return SHY;
        return t.matches("(uau|nossa|caramba|eita|serio|nao acredito)\\b.{0,20}") ? SURPRISE : null;
    }
}
