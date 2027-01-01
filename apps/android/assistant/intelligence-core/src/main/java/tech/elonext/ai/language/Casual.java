package tech.elonext.ai.language;

import tech.elonext.ai.util.Text;
import java.util.regex.*;

/** The way people talk around a request: "que horas são aí mano", "baixa o volume aí fi", "faz isso rapidão pfv". */
public final class Casual {
    private Casual() {}

    private static final String WHO = "mano|mana|maninho|fi|fio|cara|bro|brother|vei|veio|velho|parca|parceiro|parceira|truta|chefe|zé|ze|moral|meu consagrado|irmao";
    /** Said around a request in one region or another: "oxe, abre o zap", "baixa o som, tchê". */
    private static final String REGION = "oxe|oxente|oxi|eita|vixe|uai|bah|tche|visse|rapaz|menino|menina|homi|home|arre|ave maria";
    private static final String HOW = "ai|ae|aew|aí|rapidao|rapidinho|na moral|pfv|pfvr|pf|por favor|fazendo favor|se puder|beleza|blz|ta|ne|vai";
    /** At least one word that is only talk: a lone "aí" stays, because other rules read it. */
    private static final Pattern TAIL = Pattern.compile("(?:[ ,]+(?:" + WHO + "|" + HOW + "))*[ ,]+(?:" + WHO + "|uai|tche|visse|oxe|rapidao|rapidinho|na moral|pfv|pfvr|fazendo favor|se puder|beleza|blz)(?:[ ,]+(?:" + WHO + "|" + HOW + "))*[ ?!.]*$");
    private static final Pattern HEAD = Pattern.compile("^(?:(?:ei|eai|e ai|opa|fala)[ ,]+)?(?:" + WHO + "|" + REGION + ")[ ,]+(?=\\S+ \\S)");
    /** "liga para o mano", "manda mensagem dizendo valeu mano", "fala com meu parceiro": there the word is content. */
    private static final Pattern CONTENT = Pattern.compile(".*(?:^|\\s)(?:o|a|os|as|um|uma|meu|minha|pro|pra|para|ao|do|da|de|com|esse|essa|que|e|no|na|wi)$");
    private static final Pattern DICTATED = Pattern.compile(".*\\b(?:dizendo|falando|escrito|mensagem|traduz\\w*|anot\\w*|lembr\\w*|nome|chama\\w*|significa|quer dizer|disser|falar|guard\\w*|escrev\\w*)\\b.*");

    /** "cê abre o zap pra mim?", "tá, liga a lanterna": an order that everyday speech tells as a statement. Only what a phone does, never "cê toca violão?". */
    private static final Pattern ASKED = Pattern.compile("^(?:(?:ta|ta bom|ta certo|entao|agora)[ ,]+)?(?:(?:voce|vc|ce)[ ,]+)?(?=(?:abre|acende|liga|desliga|aumenta|abaixa|diminui|bota|coloca|poe) (?:ai )?(?:o|a|os|as|um|uma) \\S|abre (?:zap|ff|efe efe|insta|whats)\\b|me acorda (?:as|a|amanha|em|daqui) |toca (?:uma|a|o|um) (?:musica|som|playlist)\\b)");
    private static final Pattern ASKS = Pattern.compile(".*\\b(?:como|quando|quem|qual|quantos?|quantas?|onde|sozinh[oa]|sempre|se|nao|nunca)\\b.*");
    private static final Pattern AGREED = Pattern.compile("(?<= (?:para|pra) mim)[ ,]+(?:ta|ta bom|ok|viu)[ ?!.]*$");

    /** Speech drops the plural of the thing and keeps it in the word before: "quais lembrete eu tenho", "lê minhas notificação". */
    private static final Pattern PLURAL = Pattern.compile("^(?:\\S+ ){0,2}?(?:quais|quantos|quantas|minhas|meus)(?: sao| e)?(?: os| as)?(?: meus| minhas)?(?: ultimas| ultimos| novas| novos)? (notificacao|anotacao|lembrete|mensagem|nota|lista|alarme|compromisso|tarefa|rotina|memoria)(?= |[?.!]*$)");
    private static String plural(String said) {
        Matcher m = PLURAL.matcher(Text.foldSameLength(said));
        if (!m.find()) return said;
        String w = m.group(1), many = w.endsWith("ao") ? w.substring(0, w.length() - 2) + "oes" : w.endsWith("m") ? w.substring(0, w.length() - 1) + "ns" : w + "s";
        return said.substring(0, m.start(1)) + many + said.substring(m.end(1));
    }

    /** One order for two things of the phone: "liga a lanterna e o bluetooth" is "liga a lanterna e liga o bluetooth". */
    private static final Pattern BOTH = Pattern.compile("^(lig[ae]|deslig[ae]|ativ[ae]|desativ[ae]) ((?:o|a) (?:lanterna|wi ?-?fi|bluetooth|internet|dados moveis|som|modo aviao|nfc|localizacao|gps)) e (?:depois |tambem )?(?=(?:o|a) (?:lanterna|wi ?-?fi|bluetooth|internet|dados moveis|som|modo aviao|nfc|localizacao|gps)[ .!]*$)");

    /** The request without the talk around it, case and accents kept; the same text when there is nothing safe to leave out. */
    public static String core(String said) {
        String f = Text.foldSameLength(said);
        if (said.length() > 160 || f.indexOf('\n') >= 0) return said;
        said = plural(said); f = Text.foldSameLength(said);
        Matcher both = BOTH.matcher(f);
        if (both.find()) { said = said.substring(0, both.end()) + both.group(1) + " " + said.substring(both.end()); f = Text.foldSameLength(said); }
        String out = said;
        Matcher t = TAIL.matcher(f);
        if (!DICTATED.matcher(f).matches() && t.find()) {
            String before = f.substring(0, t.start()).trim();
            if (before.split(" ").length >= 3 && !CONTENT.matcher(before).matches()) out = said.substring(0, t.start()).trim() + (f.trim().endsWith("?") ? "?" : "");
        }
        Matcher h = HEAD.matcher(Text.foldSameLength(out));
        if (h.find()) out = out.substring(h.end());
        String now = Text.foldSameLength(out);
        if (!DICTATED.matcher(now).matches()) {
            Matcher a = AGREED.matcher(now);
            if (a.find()) { out = out.substring(0, a.start()); now = now.substring(0, a.start()); }
            Matcher o = ASKED.matcher(now);
            if (o.find() && o.end() > 0 && !ASKS.matcher(now).matches()) out = out.substring(o.end()).replaceFirst("[ ?]+$", "");
        }
        String t2 = Text.foldSameLength(out).replaceAll("[ ?!.]+$", "").trim();   // asked in one or two words
        return t2.equals("bateria") ? "quanto de bateria" : t2.matches("(?:a )?minha agenda(?: de hoje| hoje)?|(?:o )?que (?:eu )?tenho (?:para |pra )?hoje") ? "o que eu tenho na agenda hoje" : out;
    }
}
