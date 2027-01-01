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

    private static final java.util.Set<String> SURE = words("sim sin si confirmo confirma confirme confirmar confirmado confirmada afirmativo concordo manda mandar mande envia enviar envie liga ligar ligue pode"),
        // Words of OVOS YesNo (pt-BR), Apache-2.0, adapted: see THIRD_PARTY_NOTICES.md. A word that only might mean yes stays out.
        FINE = words("isso exato claro certo correto aham positivo ok esse essa"), REFUSED = words("nao cancela cancelar cancele negativo errado errada nada discordo"),
        AROUND = words("deixa esquece esqueca a o e ja ai la ela ele mensagem mesmo agora por favor bom ta entao com certeza tudo quero faz fazer abre abrir coloca colocar seguir precisa disso foi enquanto na conversa voce pesquisar");
    private static java.util.Set<String> words(String s) { return new java.util.HashSet<>(java.util.Arrays.asList(s.split(" "))); }

    /**
     * Said aloud, the same as its two buttons: what the button of the yes or of the no says, or null when these words are neither.
     * What acts, erases or sends takes only a clear yes; a no anywhere in the sentence is a no.
     */
    public String button(String heard) {
        boolean yes = false, no = false;
        java.util.List<String> said = tech.elonext.ai.util.Text.words(heard);
        if (said.isEmpty() || said.size() > 8) return null;
        for (String w : said) {
            if (REFUSED.contains(w)) no = true;
            else if (SURE.contains(w) || !kind.touch && FINE.contains(w)) yes = true;
            else if (!AROUND.contains(w) && !FINE.contains(w) && !(draft != null && (w.equals("pra") || w.equals("para")))) return null;     // "liga pra ela" is another request; "manda pra ela" is a yes
        }
        return no ? kind == Kind.DOUBT && !said.contains("nao") ? null : kind.no : yes ? kind.yes : null;
    }

    public final Kind kind;
    public final String text;
    /** By the assistant's clock; after it the answer means nothing. */
    public final long until;
    /** What is held inside: the same question keeps the same one. */
    final Object held;
    /** {who, app, text} of a message that waits for the yes, and a fourth part when the owner still has to send it in the app; null for every other question. Only for the screen: it is never logged or kept. */
    public final String[] draft;
    /** What is written on the button of the yes. */
    public String yesLabel() { return draft == null ? kind.yesLabel : draft.length > 3 ? "Colocar na conversa" : "Enviar"; }

    Asked(Kind kind, String text, long until, Object held) { this(kind, text, until, held, null); }
    Asked(Kind kind, String text, long until, Object held, String[] draft) { this.kind = kind; this.text = text; this.until = until; this.held = held; this.draft = draft; }
}
