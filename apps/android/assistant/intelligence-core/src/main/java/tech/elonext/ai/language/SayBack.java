package tech.elonext.ai.language;

import tech.elonext.ai.util.Text;
import java.util.regex.*;

/** "responda apenas COBRE", "repita a palavra calcular", "soletre casa": the words to say are in the request itself, so nothing has to be thought or opened. */
public final class SayBack {
    private SayBack() {}

    private static final Pattern ONLY = Pattern.compile("^(?:(.+?)[.;,:!]\\s*)?(?:responda|responde|diga|escreva)(?: em (ingles|espanhol))? (?:somente|apenas|so)(?: com)?( a palavra)? [\"']?([a-z0-9]+)[\"']?[ .!]*$");
    private static final Pattern TOLD = Pattern.compile("^(.+)[.;!]\\s*(?:responda|diga) ([a-z0-9]+)[ .!]*$");
    private static final Pattern REPEAT = Pattern.compile("^(?:repita|repete|diga|diz|fala|fale) a palavra [\"']?([a-z0-9]+)[\"']?(?: (?:sem|e nao) .{3,60})?[ .!]*$");
    /** These point to something else: "responda apenas isso", "diga só quando". */
    private static final Pattern POINTS = Pattern.compile("isso|isto|aquilo|ele|ela|eles|elas|dele|dela|uma?|o|a|quando|onde|como|quem|que|qual|depois|agora|hoje|amanha|voce|eu|mim|certo|resposta|resultado|numero|numeros|texto|nome|data|hora|codigo");

    private static final Pattern SPELL = Pattern.compile("^(?:me |por favor )?soletr(?:a|e|ar)(?: (?:para|pra) mim)?(?: a palavra)? [\"']?([a-z]{2,30})[\"']?(?: letra (?:por|a) letra)?[ .!]*$");

    /** What to say, as it was written, or null. */
    public static String of(String said) {
        String t = Text.foldSameLength(said);
        Matcher m = REPEAT.matcher(t);
        if (m.matches()) return said.substring(m.start(1), m.end(1));
        if ((m = SPELL.matcher(t)).matches() && !POINTS.matcher(m.group(1)).matches()) return said.substring(m.start(1), m.end(1)).toUpperCase(java.util.Locale.ROOT).replaceAll("(?<=.)(?=.)", ", ");
        if ((m = ONLY.matcher(t)).matches()) {
            String before = m.group(1), word = m.group(4);
            if (m.group(3) == null && POINTS.matcher(word).matches() || before != null && (before.indexOf('?') >= 0 || !before.startsWith("nao ") && !has(before, word))) return null;
            if (m.group(2) != null) return word.equals("sim") ? m.group(2).equals("ingles") ? "Yes" : "Sí" : word.equals("nao") ? "No" : null;
            return said.substring(m.start(4), m.end(4));
        }
        if ((m = TOLD.matcher(t)).matches() && m.group(1).indexOf('?') < 0 && m.group(1).matches(".*\\b(?:e|eh|sera) " + Pattern.quote(m.group(2)))) return said.substring(m.start(2), m.end(2));
        return null;
    }

    private static boolean has(String text, String word) { return Pattern.compile("\\b" + Pattern.quote(word) + "\\b").matcher(text).find(); }
}
