package tech.elonext.ai.language;

import tech.elonext.ai.util.Text;
import java.util.*;
import java.util.function.ToIntFunction;
import java.util.regex.*;

/**
 * A second look before anything is decided: the same request without the talk around it, without stretched letters and with
 * the slips of a thumb undone. It replaces what was typed only when that turns something not understood into something the
 * app knows exactly, so words it does not know, names and texts to send stay as the owner wrote them.
 */
public final class Reread {
    private Reread() {}

    /** The words the app's own orders and questions are made of. A name or a text is never here. */
    private static final Map<Integer, List<String>> WORDS = new HashMap<>();
    private static final Set<String> ALL = new HashSet<>();
    static {
        for (String w : ("whatsapp spotify youtube instagram telegram facebook aumenta aumentar abaixa abaixar diminui diminuir volume brilho silencia silencioso lanterna desliga desligar acende apaga "
            + "música musica próxima anterior pausa bateria espaço memória memórias armazenamento celular telefone notificações mensagens mensagem configurações ajustes agenda compromissos "
            + "alarme despertador minutos segundos timer câmera pesquisa pesquisar internet economia desempenho perturbe bluetooth aplicativo aplicativos lembrete lembretes obrigado obrigada "
            + "reunião procura escreve dizendo esquece quantos quantas quanto capital traduz calcula favorita "
            + "calculadora galeria navegador calendário cronômetro temporizador compartilha marcada marcado cancela converte sobrou sobraram tenho "
            + String.join(" ", SaidOrders.forms().keySet())).split(" ")) {
            if (w.length() < 5 || !ALL.add(Text.fold(w))) continue;
            WORDS.computeIfAbsent(w.length(), k -> new ArrayList<>()).add(w);
        }
    }
    static { ALL.add("telegrama"); }     // a word of its own, not the app
    private static final Pattern WORD = Pattern.compile("\\p{L}{5,}"), STRETCHED = Pattern.compile("(?iu)(\\p{L})\\1{2,}");
    private static final Set<String> APPS = new HashSet<>(Arrays.asList("whatsapp", "spotify", "youtube", "instagram", "telegram", "facebook"));
    private static final String CALL = "(?:ei|hey|ow|opa|mano|mana|cara|entao|agora|ai|ta|ok|e)[ ,]+";
    private static final Pattern HEAD = Pattern.compile("^(?:" + CALL + ")+(?=\\S)");
    private static final Pattern TAIL = Pattern.compile("(?:[ ,]+(?:ai|agora|por favor|por gentileza|pfv|pra mim|para mim|mano|ta|viu|rapidinho))+[ ?!.]*$");
    /** There the last words may be part of a text or of a name. */
    private static final Pattern DICTATED = Pattern.compile(".*\\b(?:dizendo|falando|escrito|mensagem|traduz\\w*|anot\\w*|lembr\\w*|guard\\w*|escrev\\w*|manda|mande|envia|responde|toca|toque|pesquis\\w*|procur\\w*)\\b.*");
    /** What only an order begins with: a call before it says nothing. */
    private static final Pattern ORDER = Pattern.compile("^(?:me (?:lembra|lembre|avisa|acorda|leva|diz|fala|conta|manda)|cancela|desmarca|apaga|acende|desliga|aumenta|abaixa|diminui|silencia|converte|compartilha|volta|esquece|lembra|lembre|anota|anote|guarda|conta|conte|traduz|traduza|pesquisa|pesquise|procura|le|leia|manda|mande|envia|liga|abre|abra|fecha|toca|toque|pausa|coloca|bota|poe|mostra|cria|marca|faz|faca|escreve|resume|explica)\\b.*");

    /** {@code known}: 0 when the app would have to guess, more the surer it is. It must only look, never act. */
    public static String of(String typed, ToIntFunction<String> known) {
        if (typed.length() > 200 || typed.indexOf('\n') >= 0) return typed;
        if (typed.indexOf(' ') > 0 && typed.chars().filter(Character::isUpperCase).count() * 10 > typed.chars().filter(Character::isLetter).count() * 8) typed = typed.toLowerCase(Locale.ROOT);     // capitals mark no name when everything is in capitals
        String tidy = unslip(stretched(typed).trim().replaceAll("[ \\t\\u00a0]+", " "), APPS);
        String bare = cut(tidy, HEAD, true);
        if (!bare.equals(tidy) && ORDER.matcher(Text.foldSameLength(bare)).matches()) tidy = bare;
        String tail = cut(tidy, TAIL, false), best = tidy; int sure = 0;
        boolean goesOn = Text.fold(tidy).startsWith("e ") && !Text.fold(bare).matches("(?:como|qual|quais|(?:o )?que|quem|quando|quant[oa]s?|onde|tem|tenho|se eu|o celular) .+ .+|modo .+|tchau.*");     // "e vezes 2" continues what came before
        boolean dictated = goesOn || DICTATED.matcher(Text.foldSameLength(tidy)).matches();
        for (String a : new LinkedHashSet<>(goesOn ? Arrays.asList(tidy) : dictated ? Arrays.asList(tidy, bare, tail) : Arrays.asList(cut(tail, HEAD, true), tail, bare, tidy)))
            for (String b : new LinkedHashSet<>(Arrays.asList(a, unslip(a, null)))) {
                int s = known.applyAsInt(b);
                if (s >= 2) return b;
                if (s > sure || s == sure && s > 0 && b.equals(tidy)) { best = b; sure = s; }
            }
        return best;
    }

    private static String cut(String s, Pattern p, boolean start) {
        Matcher m = p.matcher(Text.foldSameLength(s));
        if (!m.find()) return s;
        String left = (start ? s.substring(m.end()) : s.substring(0, m.start())).trim();
        return left.length() < 3 ? s : left + (!start && s.trim().endsWith("?") ? "?" : "");
    }

    /** "aííí", "vaiii": one letter is enough; "rr" and "ss" between vowels are kept. "www" and "III" are not stretched. */
    private static String stretched(String s) {
        Matcher m = STRETCHED.matcher(s);
        StringBuffer b = new StringBuffer();
        while (m.find()) {
            String c = m.group(1);
            boolean pair = "rsRS".contains(c) && m.start() > 0 && m.end() < s.length() && Character.isLetter(s.charAt(m.end()));
            m.appendReplacement(b, "wWI".contains(c) ? m.group() : pair ? c + c : c);
        }
        return m.appendTail(b).toString();
    }

    private static String unslip(String s, Set<String> only) {
        Matcher m = WORD.matcher(s);
        StringBuffer b = new StringBuffer();
        while (m.find()) {
            String w = Text.fold(m.group()), hit = null;
            if (!ALL.contains(w)) for (int n = w.length() - 1; n <= w.length() + 1; n++) for (String x : WORDS.getOrDefault(n, Collections.emptyList()))
                if ((only == null || only.contains(x)) && (oneSlip(w, Text.fold(x)) || only != null && w.length() >= 7 && w.charAt(0) == x.charAt(0) && Text.distance(w, x, 2) <= 2)) hit = hit == null || hit.equals(x) ? x : "";
            m.appendReplacement(b, Matcher.quoteReplacement(hit == null || hit.isEmpty() ? m.group() : hit));
        }
        return m.appendTail(b).toString();
    }

    /** One letter missing, extra or wrong, or two swapped, in the middle: another ending is another word ("abriu", "abrir"). */
    static boolean oneSlip(String a, String b) {
        if (a.isEmpty() || b.isEmpty() || a.charAt(0) != b.charAt(0) || a.charAt(a.length() - 1) != b.charAt(b.length() - 1) || a.equals(b)) return false;
        int i = 0, x = a.length() - 1, y = b.length() - 1;
        while (i <= x && i <= y && a.charAt(i) == b.charAt(i)) i++;
        while (x >= i && y >= i && a.charAt(x) == b.charAt(y)) { x--; y--; }
        int da = x - i + 1, db = y - i + 1;
        return da <= 1 && db <= 1 || da == 2 && db == 2 && a.charAt(i) == b.charAt(y) && a.charAt(x) == b.charAt(i);
    }
}
