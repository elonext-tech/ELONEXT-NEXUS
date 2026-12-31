package tech.elonext.ai;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.*;
import tech.elonext.ai.agent.ChatPeople;
import tech.elonext.ai.agent.ChatPeople.Person;
import tech.elonext.ai.agent.ChatSteps;
import tech.elonext.ai.agent.DeviceCommands;
import tech.elonext.ai.core.*;
import java.util.*;

/** WhatsApp by voice, from the app to the message, with made-up people. */
class ChatByVoiceTest {
    final tech.elonext.ai.storage.Db db = JdbcDb.memory(); Intelligence ai;
    List<DeviceCommands.Command> ran = new ArrayList<>();
    List<Person> people = new ArrayList<>(List.of(new Person("Pai", "5511900000001", false), new Person("Ana Lima", "5511900000002", false), new Person("Ana Souza", "5511900000003", false),
        new Person("João Teste", "5511900000004", false), new Person("Carlos", null, false), new Person("Bia", "5511900000005", false), new Person("Bia", "5511900000006", false)));
    Map<String, Person> nicks = new LinkedHashMap<>();
    String[] waiting;

    @BeforeEach void up() throws Exception {
        ai = new Intelligence(db, () -> 1_798_000_000_000L, () -> java.time.ZoneId.of("America/Sao_Paulo"));
        ai.setDeviceExecutor(new DeviceCommands.Executor() {
            @Override public Map<String, String> launchableApps() { return Map.of("WhatsApp", "com.whatsapp", "Calculadora", "calc"); }
            @Override public DeviceCommands.Result execute(DeviceCommands.Command c, String pkg) { ran.add(c); return new DeviceCommands.Result(true, "feito"); }
            @Override public List<Person> people() { return people; }
            @Override public Map<String, Person> nicknames() { return nicks; }
            @Override public void nickname(String said, Person p) { nicks.put(said, p); }
            @Override public String unavailable(DeviceCommands.Kind k) { return k == DeviceCommands.Kind.REPLY && waiting == null ? "não" : null; }
            @Override public String[] replyTarget(String name, String app) { return waiting; }
        });
    }
    @AfterEach void down() throws Exception { ai.close(); }

    Response say(String s) { return ai.handle(Request.spoken(s), null); }
    DeviceCommands.Command last() { return ran.get(ran.size() - 1); }

    @Test void theWholeWayByVoice() {
        say("abre o WhatsApp");
        assertEquals(DeviceCommands.Kind.OPEN_APP, last().kind);
        assertTrue(ai.expects()); assertTrue(ai.answers("Entra na conversa do meu pai")); assertFalse(ai.answers("O jogo começa às nove"));
        Response r = say("Entra na conversa do meu pai.");
        assertEquals("5511900000001", last().arg("number"), r.text); assertNull(last().arg("text"));
        assertTrue(ai.answers("Pergunta se ele está bem"));
        r = say("Pergunta se ele está bem.");
        assertTrue(r.text.contains("“Pai, você está bem?”"), r.text); assertEquals(2, ran.size(), "nada antes do sim");
        assertTrue(ai.answers("sim")); assertTrue(ai.answers("pode mandar")); assertFalse(ai.answers("sim senhor o presidente falou"));
        say("Sim.");
        assertEquals("Pai, você está bem?", last().arg("text")); assertEquals("5511900000001", last().arg("number")); assertEquals(3, ran.size());
    }

    @Test void everyYesAndNo() {
        for (String yes : new String[] {"sim", "confirma", "confirmo", "pode mandar", "pode enviar", "sim, pode mandar", "envia"}) {
            say("abre a conversa do João Teste no whatsapp"); say("diz que já cheguei"); int n = ran.size();
            say(yes); assertEquals(n + 1, ran.size(), yes); assertEquals("Já cheguei", last().arg("text"));
        }
        for (String no : new String[] {"não", "cancela", "não manda", "não, deixa"}) {
            say("abre a conversa do João Teste no whatsapp"); say("diz que já cheguei"); int n = ran.size();
            say(no); assertEquals(n, ran.size(), no); assertNull(ai.asked(), no);
            say("sim"); assertEquals(n, ran.size(), no);
        }
    }

    @Test void theMessageChangesAndGoesBack() {
        say("abre a conversa do João Teste no whatsapp"); say("diz que chego às oito");
        assertTrue(ai.answers("troca a mensagem"));
        assertTrue(say("troca a mensagem").text.contains("nova mensagem")); assertTrue(ai.answers("chego às nove, tá bom"));
        assertTrue(say("chego às nove, tá bom").text.contains("“Chego às nove, tá bom”"));
        assertTrue(say("muda para chego às dez").text.contains("chego às dez"));
        int n = ran.size();
        assertTrue(ai.answers("volta")); say("volta"); assertEquals(n, ran.size()); assertNull(ai.asked());
        say("escreve boa noite"); say("confirma"); assertEquals("Boa noite", last().arg("text"));
    }

    @Test void twoWithTheSameNameAreAskedOnce() {
        Response r = say("manda mensagem pra Ana dizendo que cheguei");
        assertTrue(r.text.contains("Ana Lima ou Ana Souza"), r.text); assertTrue(ran.isEmpty());
        r = say("Ana Souza"); assertTrue(r.text.contains("para Ana Souza"), r.text);
        say("sim"); assertEquals("5511900000003", last().arg("number"));
        r = say("manda mensagem pra Ana dizendo oi"); assertTrue(r.text.contains("para Ana Souza"), "da segunda vez não pergunta: " + r.text);
        say("cancela");
        r = say("abre a conversa da Bia no whatsapp"); assertTrue(r.text.contains("final 0005") && r.text.contains("final 0006"), r.text);
        say("a segunda"); assertEquals("5511900000006", last().arg("number"));
    }

    @Test void whoIsNotFoundOrIncomplete() {
        assertTrue(say("abre a conversa do Zeferino no whatsapp").text.contains("Não achei")); assertTrue(ran.isEmpty());
        say("João Teste"); assertEquals("5511900000004", last().arg("number"));
        assertTrue(say("abre a conversa do Carlos no whatsapp").text.contains("DDD")); assertEquals(1, ran.size());
    }

    @Test void withoutContactsEverythingIsAsBefore() {
        people = null;
        say("abre o WhatsApp"); assertFalse(ai.expects());
        assertTrue(say("abre a conversa da Ana no whatsapp").text.contains("lista de contatos"));
    }

    @Test void anAnswerWithTheNotificationIsReallySent() {
        waiting = new String[] {"k1", "Pai", "WhatsApp"};
        say("abre a conversa do meu pai no whatsapp"); Response r = say("diz que estou indo");
        assertTrue(r.text.endsWith("Posso enviar?"), r.text);
        say("pode enviar"); assertEquals(DeviceCommands.Kind.REPLY, last().kind); assertEquals("k1", last().arg("key"));
    }

    @Test void afterItIsOverOrSentAwayNothingWaits() {
        say("abre o WhatsApp"); say("pronto"); assertFalse(ai.expects());
        say("abre a conversa do João Teste no whatsapp"); say("diz que já vou"); ai.dropQuestions();
        assertFalse(ai.expects()); assertNull(ai.asked()); int n = ran.size(); say("sim"); assertEquals(n, ran.size());
    }

    @Test void inWhatsAppTheOtherRequestsGoOn() {
        say("abre a conversa do João Teste no whatsapp");
        assertNull(ChatSteps.parse("que horas são", true)); assertNull(ChatSteps.parse("fala que horas são", true)); assertNull(ChatSteps.parse("manda a localização", true));
        assertNull(ChatSteps.parse("abre a calculadora", true)); assertNull(ChatSteps.parse("diz que horas são", false));
        say("abre a calculadora"); assertEquals("calculadora", last().arg("app").toLowerCase());
        for (String s : tech.elonext.ai.voice.SilentWaitTest.ROOM) assertFalse(ai.answers(s) && !s.isEmpty(), s);
    }

    @Test void nothingOfTheConversationIsKept() {
        say("abre a conversa do João Teste no whatsapp"); say("diz que o segredo é azul"); say("sim");
        assertTrue(db.query("SELECT * FROM audit_events").stream().noneMatch(r -> r.toString().contains("segredo") || r.toString().contains("55119")));
        assertTrue(db.query("SELECT * FROM experiences").stream().noneMatch(r -> r.toString().contains("segredo") || r.toString().contains("55119")));
    }

    @Test void similarNames() {
        assertEquals("João Teste", ChatPeople.find("Joao Testi", people, Map.of()).get(0).name);
        assertEquals("Pai", ChatPeople.find("o papai", people, Map.of()).get(0).name);
        assertTrue(ChatPeople.find("Roberto", people, Map.of()).isEmpty());
    }
}
