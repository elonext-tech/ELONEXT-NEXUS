package tech.elonext.ai.agent;

import tech.elonext.ai.util.Text;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** The steps of a WhatsApp conversation asked in Portuguese: whose, and what to write. Fixed patterns over the owner's own words. */
public final class ChatSteps {
    private ChatSteps() {}

    public static final class Step {
        /** Whose conversation, as it was said; null: the one already open. */
        public final String who;
        /** The app named in the sentence, or null. */
        public final String app;
        private final String words;
        private final boolean asks;
        Step(String who, String words, boolean asks, String app) { this.who = who; this.words = words; this.asks = asks; this.app = app; }
        /** The message ready to be sent, or null: only open the conversation. A question to a relative begins by calling them. */
        public String text(String family) {
            if (words == null) return null;
            return !asks ? Text.capitalize(words) : family == null ? Text.capitalize(words) + "?" : family + ", " + words + "?";
        }
    }

    /** Between any two words the recognizer may have written a comma. */
    private static Pattern pattern(String s) { return Pattern.compile(s.replace(" ", ",? ")); }

    private static final String ZAP = "(?: (?:no|do|pelo) (whatsapp business|zap business|whatsapp comercial|whatsapp|zapzap|zap|whats|wpp))?",
        LEAD = "^(?:(?:e|ai|entao|agora|depois|ta|ok|por favor) )*",
        TO = "(?:para|pra|pro|ao|a|o)(?: (?:o|a))?(?: (?:meu|minha))? ",
        WHO = "([a-z][a-z\\x20.'-]{1,40}?)";
    private static final Pattern OPEN = pattern(LEAD + "(?:entr[ae]|entrar|abr[ae]|abrir|vai|va|ir)(?: la)?(?: (?:na|para a|pra|no|a|o))?(?: (?:conversa|chat|mensagens?|contato))(?: (?:com|d[aoe]))(?: (?:o|a))?(?: (?:meu|minha))? " + WHO + ZAP + "$");
    private static final Pattern TALK = pattern(LEAD + "(?:conversa|conversar|fala|falar|chama|chamar)(?: com)?(?: (?:o|a))?(?: (?:meu|minha))? " + WHO + ZAP + "$");
    private static final Pattern ASK = pattern(LEAD + "(?:pergunt[ae]|perguntar)(?: " + TO + WHO + ")?" + ZAP + "(?: (?:ai|la))? ((?:se|quando|onde|aonde|que horas|que dia|como|o que|qual|quais|quem|quant[oa]s?|por que|porque|cade) .{1,600})$");
    private static final Pattern MAIL_ASK = pattern(LEAD + "(?:mand[ae]|envi[ae]|escrev[ae])(?: uma?)? (?:mensagem|recado) " + TO + WHO + ZAP + " perguntando ((?:se|quando|onde|que horas|como|o que|qual|quem|quant[oa]s?|por que|porque) .{1,600})$");
    private static final Pattern SAY = pattern(LEAD + "(?:diz|diga|fal[ae]|avis[ae]|respond[ae]|escrev[ae]|mand[ae]|envi[ae])(?: (?:uma |a )?(?:mensagem|recado))?(?: " + TO + WHO + ")?" + ZAP + "(?:(?: (?:dizendo|falando|assim|avisando))(?: que|:)?|(?: que|:)) ?(.{1,900})$");
    private static final Pattern WRITE = pattern(LEAD + "(?:respond[ae]|escrev[ae]|mand[ae]|envi[ae])(?: (?:uma |a )?(?:mensagem|recado))?(?: (?:dizendo|falando|assim))? (?:um |uma )?(.{1,900})$");
    /** "Abre o zap e …": the app first, then the step. The recognizer also writes "abri". */
    private static final Pattern FIRST = pattern(LEAD + "(?:abr[aei]|abrir|entr[ae] (?:no|em)|vai no)(?: o)? (whatsapp business|zap business|whatsapp comercial|whatsapp|zapzap|zap|whats|wpp)(?: (?:e|ai|depois))* (.+)$");
    /** Asked of the assistant, or something a text cannot carry. */
    private static final Pattern NOT_TEXT = Pattern.compile("^(?:(?:que )?(?:horas|dia)(?: (?:sao|e|e hoje))?|(?:(?:a|o|as|os|uma?|minha|meu|essa?|esta?) )*(?:foto|video|audio|localizacao|figurinha|arquivo|documento|contato|print|link|mensagem|isso|gif)\\b.*|(?:para|pra|pro) .{1,24}|del[ea]s?)$");
    private static final Pattern NOBODY = Pattern.compile("^(?:(?:que|o que|como|quando|onde|qual|quanto|sobre|comigo|se|isso|algo|alto|baixo)\\b.*|el[ae]s?|dele|dela|mim|voce|vc|sim|que|se|isso|serio|algo|alguem|todos?|novo|trabalho|grupo\\b.*|(?:o |a )?(?:tempo|clima|volume|tela|mais|menos)\\b.*)$");

    /**
     * @param inside the owner is in WhatsApp by this conversation: the app need not be named
     * @return null when it is not a step of a conversation
     */
    public static Step parse(String original, boolean inside) {
        if (original == null || original.length() > 1000) return null;
        String raw = original.trim().replaceAll("[.!?\\s]+$", ""), t = Text.foldSameLength(raw);
        Matcher m;
        if ((m = FIRST.matcher(t)).matches()) {
            Step s = parse(raw.substring(m.start(2)), true);
            return s == null || s.app != null ? s : new Step(s.who, s.words, s.asks, app(m.group(1)));
        }
        if ((m = MAIL_ASK.matcher(t)).matches() || (m = ASK.matcher(t)).matches()) {
            String who = who(raw, m, 1);
            if (!inside && (who == null || m.group(2) == null && !m.pattern().equals(MAIL_ASK))) return null;
            return new Step(who, question(raw.substring(m.start(3))), true, app(m.group(2)));
        }
        if ((m = OPEN.matcher(t)).matches() && !NOBODY.matcher(m.group(1)).matches()) return inside || m.group(2) != null ? new Step(who(raw, m, 1), null, false, app(m.group(2))) : null;
        if (!inside) return null;
        if ((m = SAY.matcher(t)).matches() && !NOT_TEXT.matcher(m.group(3)).matches()) return new Step(who(raw, m, 1), raw.substring(m.start(3)).trim(), false, app(m.group(2)));
        if ((m = TALK.matcher(t)).matches() && !NOBODY.matcher(m.group(1)).matches()) return new Step(who(raw, m, 1), null, false, app(m.group(2)));
        if ((m = WRITE.matcher(t)).matches() && !NOT_TEXT.matcher(m.group(1)).matches()) return new Step(null, raw.substring(m.start(1)).trim(), false, null);
        return null;
    }

    private static String who(String raw, Matcher m, int g) { return m.group(g) == null || NOBODY.matcher(m.group(g)).matches() ? null : raw.substring(m.start(g), m.end(g)).trim(); }
    private static String app(String said) { return said == null ? null : MessageOrders.app(said); }

    /** "se ele está bem" → "Você está bem?": asked of the person, not about the person. */
    static String question(String about) {
        return about.trim().replaceFirst("(?i)^se ", "").replaceAll("(?i)(?<!\\p{L})(?:ele|ela)(?!\\p{L})", "você").replaceAll("(?i)(?<!\\p{L})(?:eles|elas)(?!\\p{L})", "vocês").trim();
    }
}
