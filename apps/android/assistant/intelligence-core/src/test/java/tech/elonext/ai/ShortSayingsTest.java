package tech.elonext.ai;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.*;
import tech.elonext.ai.agent.DeviceCommands;
import tech.elonext.ai.core.*;
import java.util.*;

/** What the owner wrote on the phone with 0.23.4 and got a wrong answer for. */
class ShortSayingsTest {
    long now = 1_798_000_000_000L; Intelligence ai; final List<DeviceCommands.Command> ran = new ArrayList<>();

    @BeforeEach void up() throws Exception {
        ai = new Intelligence(JdbcDb.memory(), () -> now, () -> java.time.ZoneId.of("America/Sao_Paulo"));
        ai.setDeviceExecutor(new DeviceCommands.Executor() {
            @Override public Map<String, String> launchableApps() { return Map.of("WhatsApp", "com.whatsapp"); }
            @Override public DeviceCommands.Result execute(DeviceCommands.Command c, String pkg) { ran.add(c); return new DeviceCommands.Result(true, "feito"); }
        });
    }
    @AfterEach void down() throws Exception { ai.close(); }
    Response say(String s) { return ai.handle(Request.text(s), null); }

    @Test void moreIsAboutTheLevelThatJustChanged() {
        say("aumenta o volume");
        for (String s : new String[] {"Mais", "Mais ainda", "um pouco mais"}) { int n = ran.size(); say(s); assertEquals(n + 1, ran.size(), s); assertEquals("up", ran.get(n).arg("direction"), s); }
        say("menos"); assertEquals("down", ran.get(ran.size() - 1).arg("direction"));
        say("aumenta o brilho"); say("mais"); assertEquals("brilho", ran.get(ran.size() - 1).arg("panel"));
    }

    @Test void moreOfNothingCancelsNothing() {
        assertFalse(say("mais").text.contains("cancelado")); assertTrue(ran.isEmpty());
        say("aumenta o volume"); int k = ran.size(); assertTrue(say("1/4 mais 3/4").text.contains("1")); assertEquals(k, ran.size()); ran.clear();
        say("aumenta o volume"); now += 61_000; say("mais"); assertEquals(1, ran.size(), "um minuto depois já é outro assunto");
        say("aumenta o volume"); say("abre o whatsapp"); int n = ran.size(); say("mais"); assertEquals(n, ran.size());
    }

    @Test void aLoneEmojiIsNotAQuestion() {
        for (String s : new String[] {"😃", "👍", "😢"}) assertEquals(Response.Route.RULE, say(s).route, s);
        assertTrue(say("2+2").text.contains("4"));
    }

    @Test void whatContinuesTheQuestionBeforeIsNotCut() {
        say("quanto é 15% de 300"); assertTrue(say("e vezes 2").text.contains("90"));
        assertTrue(say("ei quanto é 7 vezes 8 aí").text.contains("56"));
    }

    @Test void anAlarmIsNeverSaidCancelledWhileItStays() {
        for (String s : new String[] {"cancela o alarme", "ei, apaga o despertador aí", "cancela o timer"}) { String r = say(s).text; assertFalse(r.startsWith("Tudo bem"), s + " → " + r); assertTrue(r.contains("Relógio"), s + " → " + r); }
        assertEquals("Tudo bem, não vou fazer isso.", say("não liga pra Ana").text);
    }

    @Test void capitalsAfterASmallWordStillNameTheApp() {
        for (String s : new String[] {"agora TOCA DJAVAN NO SPOTIFY", "TOCA DJAVAN NO SPOTIFY"}) { say(s); assertEquals("spotify", ran.get(ran.size() - 1).arg("app"), s); }
    }

    @Test void namesAndTextsStayAsWritten() {
        say("manda no whatsapp dizendo volumee bateriaa do Celullar"); assertTrue(ran.get(ran.size() - 1).arg("text").contains("Celullar"));
    }

    @Test void aboutItself() {
        assertTrue(say("Q dia vc foi criado").text.contains("dezembro de 2026"));
        assertFalse(say("Q é seu dono ?").text.contains("Google"));
        assertTrue(say("que dia é hoje").text.startsWith("Hoje é"));
    }

    @Test void anAccountThatDoesNotCloseIsSaid() {
        assertTrue(say("Se eu tenho um carro e vendo 3 e ganhei 5 quantos carros tenho").text.contains("não fecha"));
        assertTrue(say("tenho 10 carros, vendi 3 e ganhei 5, quantos carros tenho?").text.contains("12"));
    }
}
