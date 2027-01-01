package tech.elonext.ai.agent;

import tech.elonext.ai.storage.Db;
import tech.elonext.ai.util.Text;
import java.util.*;
import java.util.function.LongSupplier;
import java.util.regex.*;

/** Notes and lists the owner keeps by voice or text ("anota aí…", "adiciona leite na lista de compras"). Stored on the phone. */
public final class Notes {
    private static final String NOTES = "anotações";
    private static final Pattern NOTE = Pattern.compile("^(?:(?:faz|faca|cria|crie) uma (?:nota|anotacao)|anot[ae]|anotar|toma nota)(?: ai| isso| isto| (?:para|pra) mim)*(?: que| dizendo)?[ :,]+(.{2,1000})$");
    private static final Pattern ADD = Pattern.compile("^(?:adicion[ae]|coloc[ae]|coloqu[ae]|bot[ae]|poe|inclui|inclua|acrescent[ae]|anot[ae]) (.{1,200}) (?:na|a|em)(?: minha)? lista(?: d[eao])? ?(.{0,30})$");
    private static final Pattern DROP = Pattern.compile("^(?:tir[ae]|remov[ae]|risc[ae]|apag[ae]|marc[ae] como comprado|ja comprei)(?: o| a)? (.{1,200}?)(?: d[ae](?: minha)? lista(?: d[eao])? ?(.{0,30}))$");
    private static final Pattern SHOW = Pattern.compile("^(?:(?:o )?que (?:tem|falta|ha)|(?:le|leia|mostra|mostre|ver|abre|qual e|como (?:ta|esta)))(?: na| a)?(?: minha)? lista(?: d[eao])? ?(.{0,30})$");
    /** Only lists a person keeps: "cria uma lista de nomes para gato" asks for ideas, and the central writes them. */
    private static final Pattern NEW_LIST = Pattern.compile("^(?:cri[ae]|criar|faz|faca|fazer|mont[ae]|comec[ae])(?: uma| a| minha)?(?: nova)? lista(?: d[eao] (compras|mercado|supermercado|feira|farmacia|presentes|viagem|convidados|afazeres|material escolar)(?: com|:) ?(.{1,200})|: ?(.{1,200}))$");
    private static final Pattern ALL_LISTS = Pattern.compile("^(?:(?:quais|que)(?: sao)?(?: as)?|le|leia|mostra|mostre|ver|abre)?(?: ?as)?(?: ?minhas)? ?listas(?: (?:eu )?(?:tenho|fiz|criei))?$");
    private static final Pattern CLEAR = Pattern.compile("^(?:limp[ae]|esvazi[ae]|apag[ae]|zer[ae])(?: a)?(?: minha)? lista(?: d[eao])? ?(.{0,30})$");
    private static final Pattern MINE = Pattern.compile("^(?:(?:quais|que)(?: sao)?(?: as)?|le|leia|mostra|mostre|ver|lista|liste)(?: as)?(?: minhas)? (?:anotacoes|notas)(?: (?:eu )?(?:tenho|fiz))?$|^(?:minhas|as minhas) (?:anotacoes|notas)$|^o que (?:eu )?anotei$");
    private static final Pattern ABOUT = Pattern.compile("^(?:o )?que (?:foi que )?(?:eu )?(?:anotei|tenho anotado|tinha anotado|(?:ta|esta) anotado) (?:sobre|de|do|da|dos|das) (.{2,80})$");
    private static final Pattern FORGET = Pattern.compile("^(?:apag[ae]|remov[ae]|exclu[ai])(?: a)? (?:anotacao|nota)(?: (?:sobre|de|do|da))? (.{2,80})$");
    /** Lists of the assistant itself, answered by their own screens. */
    private static final Set<String> NOT_MINE = new HashSet<>(Arrays.asList("contatos", "aplicativos", "apps", "lembretes", "comandos", "reproducao", "musicas", "tarefas"));

    private final Db db;
    private final LongSupplier clock;
    public Notes(Db db, LongSupplier clock) { this.db = db; this.clock = clock; }

    public List<String> of(String list) {
        List<String> out = new ArrayList<>();
        for (Db.Row r : db.query("SELECT text FROM notes WHERE list = ? ORDER BY id", list)) out.add(r.str("text"));
        return out;
    }

    public static final class Note {
        public final long id, created; public final String list, text;
        Note(long id, String list, String text, long created) { this.id = id; this.list = list; this.text = text; this.created = created; }
        /** A note written on its own, not an item of a list. */
        public boolean free() { return NOTES.equals(list); }
    }

    /** Everything kept, the newest first. */
    public List<Note> all() {
        List<Note> out = new ArrayList<>();
        for (Db.Row r : db.query("SELECT id, list, text, created FROM notes ORDER BY id DESC")) out.add(new Note(r.num("id"), r.str("list"), r.str("text"), r.num("created")));
        return out;
    }

    /** Written on the screen. Null when it was kept; otherwise why it was not. The rule against secrets is the one of the voice. */
    public String write(String text) {
        String t = text == null ? "" : text.trim();
        if (t.isEmpty()) return "Escreva a nota antes de salvar.";
        if (tech.elonext.ai.memory.FactExtractor.looksSecret(t)) return SECRET;
        add(NOTES, t);
        return null;
    }

    public String edit(long id, String text) {
        String t = text == null ? "" : text.trim();
        if (t.isEmpty()) return "Escreva a nota antes de salvar.";
        if (tech.elonext.ai.memory.FactExtractor.looksSecret(t)) return SECRET;
        return db.update("UPDATE notes SET text = ? WHERE id = ?", t, id) > 0 ? null : "Essa nota não existe mais.";
    }

    public boolean delete(long id) { return db.update("DELETE FROM notes WHERE id = ?", id) > 0; }

    private static final String SECRET = "Isso parece senha ou código, e eu não guardo esse tipo de coisa.";

    /** The answer, or null when the words are not about notes or lists. */
    public String handle(String said) {
        String raw = said.trim().replaceAll("[?!.]+$", "").trim(), t = Text.foldSameLength(raw);
        Matcher m;
        if (MINE.matcher(t).matches()) return show(NOTES, "Você ainda não tem anotações. Diga \"anota aí\" e o que quer guardar.", "Suas anotações");
        if ((m = ABOUT.matcher(t)).matches()) {
            String what = raw.substring(m.start(1), m.end(1)).trim(), w = " " + Text.fold(what) + " "; List<String> hit = new ArrayList<>();
            for (String n : of(NOTES)) if ((" " + Text.fold(n).replaceAll("[^a-z0-9]+", " ") + " ").contains(w)) hit.add(n);
            return hit.isEmpty() ? "Não achei anotação sobre " + what + "." : "Sobre " + what + " você anotou:\n• " + String.join("\n• ", hit.subList(Math.max(0, hit.size() - 30), hit.size()));
        }
        if (ALL_LISTS.matcher(t).matches()) return lists();
        if ((m = NEW_LIST.matcher(t)).matches() && !t.substring(m.start(2) < 0 ? m.start(3) : m.start(2)).matches("\\d+ .*")) {
            String l = m.group(1) == null ? "geral" : m.group(1); int g = m.group(2) == null ? 3 : 2;
            List<String> items = new ArrayList<>();
            for (String i : raw.substring(m.start(g), m.end(g)).split("\\s*,\\s*|\\s+e\\s+")) if (!i.trim().isEmpty()) { items.add(i.trim()); add(l, i.trim()); }
            return items.isEmpty() ? null : "Lista de " + l + " criada com " + join(items) + ".";
        }
        if ((m = SHOW.matcher(t)).matches() && mine(m.group(1))) { String l = list(m.group(1)); return show(l, "A lista de " + l + " está vazia.", "Lista de " + l); }
        if ((m = CLEAR.matcher(t)).matches() && mine(m.group(1))) {
            String l = list(m.group(1));
            int n = db.update("DELETE FROM notes WHERE list = ?", l);
            return n == 0 ? "A lista de " + l + " já estava vazia." : "Limpei a lista de " + l + " (" + n + (n == 1 ? " item)." : " itens).");
        }
        if ((m = ADD.matcher(t)).matches() && mine(m.group(2))) {
            String l = list(m.group(2));
            List<String> items = new ArrayList<>();
            for (String i : raw.substring(m.start(1), m.end(1)).split("\\s*,\\s*|\\s+e\\s+")) if (!i.trim().isEmpty()) { items.add(i.trim()); add(l, i.trim()); }
            return items.isEmpty() ? null : "Coloquei " + join(items) + " na lista de " + l + ".";
        }
        if ((m = DROP.matcher(t)).matches() && mine(m.group(2))) {
            String l = list(m.group(2)), what = raw.substring(m.start(1), m.end(1)).trim();
            return remove(l, what) ? "Tirei " + what + " da lista de " + l + "." : "Não achei \"" + what + "\" na lista de " + l + ".";
        }
        if ((m = FORGET.matcher(t)).matches()) {
            String what = raw.substring(m.start(1), m.end(1)).trim();
            return remove(NOTES, what) ? "Apaguei a anotação sobre " + what + "." : "Não achei uma só anotação com \"" + what + "\". Diga mais palavras dela.";
        }
        if ((m = NOTE.matcher(t)).matches()) {
            String text = raw.substring(m.start(1), m.end(1)).trim();
            if (tech.elonext.ai.memory.FactExtractor.looksSecret(text)) return SECRET;
            add(NOTES, text);
            return "Anotado: " + text + ".";
        }
        return null;
    }

    private static boolean mine(String name) { return name == null || !NOT_MINE.contains(name.trim()); }
    private static String list(String name) { return name == null || name.trim().isEmpty() ? "compras" : name.trim(); }
    private void add(String list, String text) { db.insert("INSERT INTO notes(list, text, created) VALUES(?, ?, ?)", list, text, clock.getAsLong()); }

    private boolean remove(String list, String what) {
        String w = Text.fold(what);
        List<Long> hit = new ArrayList<>(), exact = new ArrayList<>();
        for (Db.Row r : db.query("SELECT id, text FROM notes WHERE list = ?", list)) {
            String x = Text.fold(r.str("text"));
            if (x.equals(w)) exact.add(r.num("id")); else if ((" " + x + " ").contains(" " + w + " ")) hit.add(r.num("id"));
        }
        List<Long> one = exact.isEmpty() ? hit : exact.subList(0, 1);
        return one.size() == 1 && db.update("DELETE FROM notes WHERE id = ?", one.get(0)) > 0;
    }

    private String show(String list, String none, String title) {
        List<String> l = of(list);
        return l.isEmpty() ? none : title + ":\n• " + String.join("\n• ", l.subList(Math.max(0, l.size() - 30), l.size()));
    }

    private String lists() {
        StringBuilder b = new StringBuilder();
        for (Db.Row r : db.query("SELECT DISTINCT list FROM notes WHERE list <> ? ORDER BY list", NOTES)) {
            List<String> l = of(r.str("list"));
            b.append("\n• ").append(r.str("list")).append(": ").append(String.join(", ", l.subList(0, Math.min(5, l.size())))).append(l.size() > 5 ? " e mais " + (l.size() - 5) : "");
        }
        return b.length() == 0 ? "Você ainda não tem listas. Diga \"coloca arroz na lista de compras\" que eu começo uma." : "Suas listas:" + b;
    }

    private static String join(List<String> l) { return l.size() == 1 ? l.get(0) : String.join(", ", l.subList(0, l.size() - 1)) + " e " + l.get(l.size() - 1); }
}
