package tech.elonext.ai.agent;

import tech.elonext.ai.util.Text;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Narrow, deterministic Portuguese message routes. Only the owner's request is parsed, never a notice's text. */
public final class MessageOrders {
    private MessageOrders() {}
    private static final String APP = "(whatsapp business|zap business|zap comercial|whatsapp|zapzap|zap|whats|wpp)";
    private static final String NAME = "([\\p{L}\\p{N}][\\p{L}\\p{N} .'-]{0,59}?)";
    private static final Pattern WHO = Pattern.compile("^(?:(?:ve|veja|ver|me diz|me diga|diz|mostra|mostre) )?quem (?:me )?(?:mandou|enviou|escreveu)(?: (?:uma )?mensage(?:m|ns))?(?: (?:no|do|pelo) " + APP + ")?$");
    private static final Pattern READ = Pattern.compile("^(?:le|leia|ler|mostra|mostre|resume|resuma|resumir) (?:a |as |o |os )?(?:(?:mensagem|mensagens)(?: (?:completa|completas|curta|curtas|longa|longas))?|resumo)(?: (?:de|do|da) (?:o |a )?" + NAME + ")?(?: (?:no|do|pelo) " + APP + ")?$");
    private static final Pattern FIND = Pattern.compile("^(?:procura|procure|procurar|busca|busque|buscar|acha|encontra|encontre) (?:pel[oa] nome de |por |as mensagens de |a mensagem de |mensagens de )?(?:o |a )?" + NAME + "(?: (?:no|do|pelo) " + APP + ")?$");
    // The comma is gone from a cleaned sentence: what follows still has to be, whole, a request about messages.
    private static final Pattern OPEN = Pattern.compile("^(?:abre|abra|abrir) (?:o )?" + APP + "(?:,? e depois|,? e|,? depois|,)? (.+)$");
    private static final Pattern REMIND = Pattern.compile("^(.+?)(?:,? e depois|,? e|,? depois|,)? ((?:me lembra|me lembre|lembra me|lembre me) (?:de |pra |para )?responder(?: .*)?)$");
    // Run on the original text so the message itself is never lowercased or split on 'e'.
    private static final Pattern REPLY = Pattern.compile("^(?:responde|responda|responder) (?:(?:a|o|para|pra|pro|ao) )?" + NAME + " (?:no|pelo) " + APP + " (?:dizendo|falando|com|que diz)(?: que)? (.{1,1000})$", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE | Pattern.DOTALL);

    public static final class Read {
        public final String app, person, mode;
        public Read(String app, String person, String mode) { this.app = app; this.person = person; this.mode = mode; }
    }
    public static final class Reply {
        public final String app, name, text;
        Reply(String app, String name, String text) { this.app = app; this.name = name; this.text = text; }
    }
    public static final class Plan {
        public final String app, reminder;
        public final Read read;
        Plan(String app, Read read, String reminder) { this.app = app; this.read = read; this.reminder = reminder; }
    }
    /** What the last request about messages was about, for the next one. Names and modes only, never a word somebody wrote. */
    public static final class Focus {
        public final String app, person, mode;
        /** The reminder of a composed request still waits for its time. */
        public final boolean reminder;
        final long until;
        public Focus(String app, String person, String mode, boolean reminder, long until) { this.app = app; this.person = person; this.mode = mode; this.reminder = reminder; this.until = until; }
        public boolean fresh(long now) { return now <= until; }
    }
    /** How long "e da Ana?" still points to the messages just read. */
    public static final long FOLLOW_MS = 120_000;
    private static final Pattern AND_OF = Pattern.compile("^(?:e )?(?:(?:a|as|o|os) )?(?:(?:mensagem|mensagens|recado|recados) )?(?:de|da|do) (?:a |o )?" + NAME + "$");
    private static final Pattern WHOLE = Pattern.compile("^(?:(?:e )?(?:le|leia|ler|mostra|mostre|quero ouvir|fala|fale) )?(?:(?:a|as) )?(?:mensage(?:m|ns) )?(?:(?:del[ae]s?) )?(?:inteir[ao]s?|complet[ao]s?|tod[ao]s?|tudo)(?: del[ae]s?)?$");
    private static final Pattern SAID_WHAT = Pattern.compile("^(?:e )?(?:(?:o )?que (?:foi que )?(?:el[ae]s?) (?:disse|disseram|falou|falaram|mandou|mandaram|escreveu|escreveram|quer|querem)|(?:le|leia|mostra|mostre) (?:(?:a|as) (?:mensage(?:m|ns) )?)?(?:del[ae]s?|pra mim|para mim))$");
    private static final Pattern PRONOUN = Pattern.compile("^(?:el[ae]s?|pr[ao] el[ae]|para el[ae]|a el[ae])$");
    private static final Pattern NOT_NAMES = Pattern.compile("^(?:novo|noite|tarde|manha|hoje|ontem|amanha|semana|mes|ano|dia|tempo|clima|volume|musica|lembrete|alarme|lista|agenda)\\b.*");
    private static final Pattern EDIT = Pattern.compile("^(?:n[aã]o[, ]+)?(?:muda|mude|troca|troque|edita|edite|corrige|corrija)(?: (?:o texto|a mensagem|a resposta|isso))?(?: (?:para|pra|por)|:) ?(.{1,1000})$", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE | Pattern.DOTALL);

    /** "e da Ana?", "a de João", "leia inteira", "o que ela disse": the same question, with one part changed. Null: another subject. */
    public static Read follow(String raw, Focus f) {
        if (f == null) return null;
        String s = Text.fold(raw).replaceAll("[\\s?!.,]+$", "");
        Matcher m = AND_OF.matcher(s);
        if (m.matches() && m.group(1).matches(APP)) return new Read(app(m.group(1)), f.person, f.mode);   // "e do WhatsApp Business?"
        if (m.matches() && !NOT_NAMES.matcher(m.group(1)).matches()) return new Read(f.app, m.group(1), "senders".equals(f.mode) ? "short" : f.mode);
        if (WHOLE.matcher(s).matches()) return new Read(f.app, f.person, "full");
        if (SAID_WHAT.matcher(s).matches()) return new Read(f.app, f.person, "short");
        return read(raw, f.app == null ? "" : f.app);
    }
    /** "responde ela dizendo …": the person of the last request; any other name stays as it was said. */
    public static String person(String name, Focus f) {
        return f == null || f.person == null || name != null && !PRONOUN.matcher(Text.fold(name)).matches() ? name : f.person;
    }
    /** The new text of a draft that waits for the yes, as it was said. Null: not a correction. */
    public static String edited(String original) {
        Matcher m = EDIT.matcher(original == null ? "" : original.trim());
        return m.matches() ? m.group(1).trim() : null;
    }

    static String app(String raw) {
        if (raw == null) return null;
        String w = Text.fold(raw);
        return w.contains("business") || w.contains("comercial") ? "whatsapp business" : "whatsapp";
    }
    public static Read read(String raw, String inheritedApp) {
        String s = Text.fold(raw);
        Matcher m = WHO.matcher(s);
        if (m.matches()) {
            String app = m.group(1) == null ? inheritedApp : app(m.group(1));
            return app == null ? null : new Read(app, null, "senders");
        }
        // Separate explicit trailing app before optional name, avoiding "do WhatsApp" as a person's name.
        Matcher end = Pattern.compile(" (?:no|do|pelo) " + APP + "$").matcher(s);
        String target = inheritedApp;
        if (end.find()) { target = app(end.group(1)); s = s.substring(0, end.start()); }
        if (target == null) return null;
        m = READ.matcher(s);
        if (m.matches()) return new Read(target, m.group(1), s.matches(".*\\b(?:completa|completas|longa|longas)\\b.*") ? "full" : "short");
        m = FIND.matcher(s);
        if (m.matches()) return new Read(target, m.group(1), "short");
        return null;
    }
    public static Reply reply(String original) {
        if (original == null) return null;
        Matcher m = REPLY.matcher(original.trim());
        if (!m.matches()) return null;
        String text = m.group(3).trim();
        if (text.isEmpty()) return null;
        return new Reply(app(m.group(2)), m.group(1).trim(), text);
    }
    public static Plan plan(String norm) {
        Matcher m = OPEN.matcher(Text.fold(norm));
        if (!m.matches()) return null;
        String app = app(m.group(1)), rest = m.group(2), reminder = null;
        Matcher r = REMIND.matcher(rest);
        if (r.matches()) { rest = r.group(1); reminder = r.group(2); }
        Read read = read(rest, app);
        // An explicitly different app is not silently accepted inside this flow.
        if (read == null || !app.equals(read.app)) return null;
        return new Plan(app, read, reminder);
    }
}
