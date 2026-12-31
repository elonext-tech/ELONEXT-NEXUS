package tech.elonext.ai.core;

/**
 * A question of the assistant that waits now for a yes or a no. It exists only while the core really holds something to
 * do with the answer, and brings what a button has to say, so no screen has to guess it from the text.
 */
public final class Asked {
    public enum Kind {
        /** "Você quis dizer …?" about what was heard, and about the name of an app. */
        HEARD, APP,
        /** A step whose end is not known: again or skip. */
        DOUBT,
        FORGET("confirmo", "cancela"), DEVICE("confirmo", "cancela"), STEP("confirmo", "cancela"), PLAN("confirmo", "cancela"),
        /** What was taught, before it is kept or changed. */
        LESSON("sim", "não"),
        /** Words that would leave the phone. */
        ONLINE("pode pesquisar", "não"), SEND("sim", "não");

        /** It acts, erases or sends: the yes of a voice nobody checked is not enough. */
        public final boolean touch;
        /** What each button says to the assistant, and what is written on it. */
        public final String yes, no, yesLabel, noLabel;
        Kind() {
            touch = false;
            boolean doubt = name().equals("DOUBT");
            yes = doubt ? "faz de novo" : "sim"; no = doubt ? "pula" : name().equals("APP") ? "cancela" : "não";
            yesLabel = doubt ? "Fazer de novo" : "Sim"; noLabel = doubt ? "Pular" : "Não";
        }
        Kind(String yes, String no) { touch = true; this.yes = yes; this.no = no; yesLabel = "Confirmar"; noLabel = "Cancelar"; }
    }

    public final Kind kind;
    public final String text;
    /** By the assistant's clock; after it the answer means nothing. */
    public final long until;
    /** What is held inside: the same question keeps the same one. */
    final Object held;
    /** {who, app, text} of a message that waits for the yes; null for every other question. Only for the screen: it is never logged or kept. */
    public final String[] draft;
    /** What is written on the button of the yes. */
    public String yesLabel() { return draft == null ? kind.yesLabel : "Enviar"; }

    Asked(Kind kind, String text, long until, Object held) { this(kind, text, until, held, null); }
    Asked(Kind kind, String text, long until, Object held, String[] draft) { this.kind = kind; this.text = text; this.until = until; this.held = held; this.draft = draft; }
}
