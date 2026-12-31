package tech.elonext.ai;

import static org.junit.jupiter.api.Assertions.*;

import java.time.ZoneId;
import java.util.*;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;
import tech.elonext.ai.agent.DeviceCommands;
import tech.elonext.ai.agent.DeviceCommands.Kind;
import tech.elonext.ai.agent.Notices;
import tech.elonext.ai.core.*;

/** Messages read, asked about again and answered, with invented people and texts and a phone that only takes notes. */
class MessageTalkTest {
    static final class Phone implements DeviceCommands.Executor {
        final List<String> ran = new ArrayList<>();
        final List<Notices.Item> bar = new ArrayList<>();
        boolean reads = true;
        @Override public Map<String, String> launchableApps() { return Collections.singletonMap("WhatsApp", "com.whatsapp"); }
        @Override public DeviceCommands.Result execute(DeviceCommands.Command c, String pkg) {
            ran.add(c.kind + " " + new TreeMap<>(c.args));
            return c.kind != Kind.NOTICES ? new DeviceCommands.Result(true, c.kind == Kind.REPLY ? "Resposta encaminhada." : "Pedi ao Android para abrir.")
                : new DeviceCommands.Result(true, Notices.scoped(bar, c.arg("app"), c.arg("person"), c.arg("mode")), true);
        }
        @Override public String unavailable(Kind k) { return !reads && (k == Kind.NOTICES || k == Kind.REPLY) ? "Esta versão não lê notificações." : null; }
        @Override public String[] replyTarget(String name, String app) { Notices.Item i = Notices.toReply(bar, name, app); return i == null ? null : new String[] {i.key, i.who, i.app}; }
        @Override public String[] replyTarget(String name) { return replyTarget(name, null); }
    }

    final AtomicLong now = new AtomicLong(1_800_000_000_000L);
    final Phone fx = new Phone();
    final JdbcDb db = JdbcDb.memory();
    final Intelligence ai = new Intelligence(db, now::get, () -> ZoneId.of("America/Sao_Paulo"));
    {
        ai.setDeviceExecutor(fx);
        note("k1", "Contato Ana", "Texto de teste um", 3); note("k2", "Contato João", "Texto de teste dois " + String.join("", Collections.nCopies(30, "palavra ")), 2);
    }
    void note(String key, String who, String text, long at) { fx.bar.add(new Notices.Item(key, "WhatsApp", "com.whatsapp", who, text, at, true, true)); }
    Response say(String s) { now.addAndGet(5_000); fx.ran.clear(); return ai.handle(Request.text(s), null); }
    String ran() { return String.join("; ", fx.ran); }

    @Test void theNextQuestionKeepsWhatWasAsked() {
        assertTrue(say("quem me mandou mensagem no WhatsApp?").text.contains("Contato João"));
        Response r = say("e da Ana?");
        assertTrue(r.text.contains("Texto de teste um"), r.text); assertFalse(r.text.contains("João"), r.text);
        r = say("a de João");
        assertTrue(r.text.contains("[prévia limitada]"), r.text);
        r = say("leia inteira");
        assertTrue(r.text.contains("Contato João") && !r.text.contains("limitada") && !r.text.contains("Ana"), r.text);
        assertTrue(say("o que ele disse?").text.contains("Texto de teste dois"));
    }

    @Test void theAnswerGoesToThePersonJustReadAndOnlyAfterTheYes() {
        say("leia as mensagens de João no WhatsApp");
        Response r = say("responde ele dizendo Chego às 8 e levo o bolo");
        assertTrue(fx.ran.isEmpty(), ran()); assertTrue(r.text.contains("Contato João") && r.text.contains("WhatsApp") && r.text.contains("Chego às 8 e levo o bolo"), r.text);
        Asked q = ai.asked();
        assertArrayEquals(new String[] {"Contato João", "WhatsApp", "Chego às 8 e levo o bolo"}, q.draft); assertEquals("Enviar", q.yesLabel());
        r = say("muda para Chego às 9");   // another text is another question
        assertTrue(fx.ran.isEmpty(), ran()); assertEquals("Chego às 9", ai.asked().draft[2]); assertNotSame(q.draft, ai.asked().draft);
        assertEquals("Resposta encaminhada.", say("confirmo").text);
        assertEquals("REPLY {app=WhatsApp, key=k2, name=Contato João, text=Chego às 9}", ran());
        say("confirmo"); assertTrue(fx.ran.isEmpty(), "um sim vale uma vez: " + ran());
    }

    @Test void aNewTextThatSoundsLikeATimeIsStillTheText() {
        for (boolean reminded : new boolean[] {false, true}) {
            say("leia as mensagens de João no WhatsApp");
            if (reminded) say("me lembra de pagar a conta amanhã às 9h");
            say("responde o João no WhatsApp dizendo ok");
            for (String t : new String[] {"Amanhã te levo o bolo", "10 minutos", "Depois eu te ligo"}) {
                Response r = say("muda para " + t);
                assertNotNull(ai.asked(), t + ": " + r.text); assertEquals(t, ai.asked().draft[2]);
            }
            assertTrue(fx.ran.isEmpty(), ran()); say("cancela"); assertTrue(fx.ran.isEmpty(), ran());
        }
    }

    @Test void aLateYesOrACancelSendsNothing() {
        say("responde a Ana no WhatsApp dizendo ok"); now.addAndGet(60_000); say("confirmo"); assertTrue(fx.ran.isEmpty(), ran());
        say("responde a Ana no WhatsApp dizendo ok"); say("cancela"); say("confirmo"); assertTrue(fx.ran.isEmpty(), ran());
        note("k3", "Contato Ana", "Outro texto", 9);
        say("responde a Ana no WhatsApp dizendo ok"); assertNull(ai.asked(), "duas conversas com o mesmo nome: não escolhe"); assertTrue(fx.ran.isEmpty(), ran());
    }

    @Test void theContextEndsWithAnotherSubjectWithTimeAndWithCancel() {
        for (String between : new String[] {"que horas são", "cancela", null}) {
            say("quem me mandou mensagem no WhatsApp?");
            if (between == null) now.addAndGet(120_000); else say(between);
            Response r = say("e da Ana?");
            assertFalse(r.text.contains("Texto de teste"), between + ": " + r.text); assertFalse(ran().contains("NOTICES"), between + ": " + ran());
        }
        say("quem me mandou mensagem no WhatsApp?");
        String t = say("qual a capital da Bahia").text;
        assertTrue(t.contains("Salvador"), t);
    }

    @Test void theComposedRequestAsksTheTimeAndTheReminderIsMadeOnce() {
        Response r = say("abre o WhatsApp, vê quem me mandou mensagem e me lembra de responder");
        assertTrue(r.text.contains("Contato Ana") && r.text.endsWith("Quando?"), r.text);
        assertTrue(ran().startsWith("NOTICES") && ran().contains("OPEN_APP"), ran());
        assertEquals(0, ai.reminders.pending().size());
        r = say("amanhã às 9h");
        assertTrue(r.text.startsWith("Criei o lembrete para"), r.text);
        r = say("abre o WhatsApp, vê quem me mandou mensagem e me lembra de responder amanhã às 9h");
        assertTrue(r.text.contains("já existe"), r.text);
        assertEquals(1, ai.reminders.pending().size());
        assertEquals("Responder mensagens no WhatsApp", ai.reminders.pending().get(0).title);
    }

    @Test void withoutReadingTheAppStillOpensAndTheReminderIsStillMade() {
        fx.reads = false;
        Response r = say("abre o WhatsApp, vê quem me mandou mensagem e me lembra de responder amanhã às 9h");
        assertTrue(r.text.contains("não lê notificações") && r.text.contains("Criei o lembrete"), r.text);
        assertTrue(ran().startsWith("OPEN_APP"), ran());
        say("responde a Ana no WhatsApp dizendo Já vou");
        assertTrue(ran().startsWith("CHAT") && ran().contains("Já vou"), ran());
    }

    @Test void nothingOfTheMessagesIsWrittenDown() {
        say("quem me mandou mensagem no WhatsApp?"); say("e da Ana?"); say("leia inteira");
        say("responde ela dizendo Segredo combinado"); say("muda para Segredo trocado"); say("confirmo");
        say("abre o WhatsApp, lê as mensagens da Ana e me lembra de responder"); say("amanhã às 9h");
        StringBuilder all = new StringBuilder();
        for (tech.elonext.ai.storage.Db.Row t : db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '%_fts%' AND name NOT LIKE 'sqlite%'"))
            for (tech.elonext.ai.storage.Db.Row col : db.query("SELECT name FROM pragma_table_info('" + t.str("name") + "')"))
                for (tech.elonext.ai.storage.Db.Row r : db.query("SELECT CAST(\"" + col.str("name") + "\" AS TEXT) AS v FROM " + t.str("name"))) all.append(t.str("name")).append('.').append(col.str("name")).append(": ").append(r.str("v")).append('\n');
        assertTrue(all.length() > 100);
        for (String w : new String[] {"Texto de teste", "Segredo", "Contato Ana", "da Ana"}) assertFalse(all.toString().contains(w), w + ": " + Arrays.stream(all.toString().split("\n")).filter(l -> l.contains(w)).findFirst().orElse(""));
    }
}
