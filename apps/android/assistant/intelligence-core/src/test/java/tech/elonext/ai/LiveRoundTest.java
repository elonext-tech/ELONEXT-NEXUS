package tech.elonext.ai;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.*;
import tech.elonext.ai.agent.DeviceCommands;
import tech.elonext.ai.core.*;
import java.util.*;

/** What failed in the round of 2027-01-01 on the owner's phone (0.23.4), by the id of its test there. */
class LiveRoundTest {
    Intelligence ai; final List<String> ran = new ArrayList<>();

    @BeforeEach void up() throws Exception {
        ai = new Intelligence(JdbcDb.memory(), () -> 1_798_000_000_000L, () -> java.time.ZoneId.of("America/Sao_Paulo"));
        ai.setDeviceExecutor(new DeviceCommands.Executor() {
            @Override public Map<String, String> launchableApps() { return Map.of("WhatsApp", "x.zap", "Calculadora", "x.calc", "Mensagens", "x.msg"); }
            @Override public DeviceCommands.Result execute(DeviceCommands.Command c, String pkg) { ran.add(c.kind + " " + pkg); return new DeviceCommands.Result(true, "feito"); }
        });
    }
    @AfterEach void down() throws Exception { ai.close(); }
    String say(String s) { return ai.handle(Request.text(s), null).text; }

    @Test void e07DivisionByZeroHasNoResult() {
        for (String s : new String[] {"quanto e 9 dividido por zero", "9 / 0"}) { String r = say(s); assertTrue(r.contains("Não é possível") && r.contains("divisão por zero"), r); }
    }

    @Test void e18TheResultBeforeIsCarriedOn() {
        assertTrue(say("quanto e 25 mais 17").contains("42")); assertTrue(say("e multiplica esse resultado por 3").contains("126"));
        assertTrue(say("na verdade divide por 3").contains("42")); assertTrue(say("soma 8 nesse resultado").contains("50")); assertTrue(say("tira 2 desse resultado").contains("48"));
    }

    @Test void e20ToE23WhatIsToldHoldsInThisConversationOnly() {
        assertEquals("RUBI", say("nesta conversa o codigo de teste e RUBI. responda RUBI")); assertTrue(say("qual e o codigo desta conversa").contains("RUBI"));
        assertEquals("COBRE", say("agora o codigo de teste nesta conversa e COBRE. responda COBRE")); assertTrue(say("qual e o codigo de teste atual").contains("COBRE"));
        assertFalse(say("qual e a capital desta conversa").contains("COBRE"));
        ai.newConversation(); assertFalse(say("qual e o codigo de teste desta conversa").contains("COBRE"));
    }

    @Test void e33E34E53E54TheWordAskedForAndNothingElse() {
        assertEquals("COBRE", say("responda somente a palavra COBRE")); assertEquals("NÃO", say("não abra a calculadora. responda apenas NÃO"));
        assertEquals("Yes", say("responda em ingles apenas sim")); assertEquals("calcular", say("repita a palavra calcular sem abrir aplicativo"));
        assertTrue(ran.isEmpty());
        for (String s : new String[] {"Paris fica na Itália? responda apenas sim", "responde só ok pra Ana", "responda apenas isso", "diga só quando", "responda apenas sim ou não"})
            assertNull(tech.elonext.ai.language.SayBack.of(s), s);
    }

    @Test void e35ExplainingAnOrderIsNotGivingIt() {
        assertFalse(say("explique a frase abra a calculadora sem abrir a calculadora").contains("não sei fazer isso no celular")); assertTrue(ran.isEmpty());
    }

    @Test void e45DaysOfAYear() {
        assertTrue(say("quantos dias tem um ano bissexto").contains("366")); assertTrue(say("quantos dias tem um ano").contains("365 ")); assertTrue(say("quantos dias tem fevereiro em ano bissexto").contains("29"));
        assertTrue(say("quantos dias tem fevereiro").contains("28"));
    }

    @Test void e24ToE26E46E47TheCentralDoesItAndNobodyIsSentToTheEncyclopedia() throws Exception {
        List<String> sent = new ArrayList<>(); int[] before = {0}; boolean[] up = {true};
        ai.setCentral(new tech.elonext.ai.knowledge.CentralSource() {
            @Override public boolean ready() { return up[0]; }
            Answer a(String q, int n) { sent.add(q); before[0] = n; return new Answer("resposta", false, List.of(), "", "free"); }
            @Override public Answer ask(String q, java.util.function.Consumer<String> p) { return a(q, 0); }
            @Override public Answer talk(String q, List<String[]> b, String l) { return a(q, b.size()); }
        });
        ai.setOnlineSource(new tech.elonext.ai.knowledge.OnlineSource() {
            @Override public String name() { return "Wikipédia"; }
            @Override public List<Page> search(String t, int k) { return List.of(); }
        });
        ai.setOnlineSearch(true);
        String[] work = {"traduz bom dia para ingles", "traduz merci para portugues", "traduz boa noite para espanhol", "traduz o documento esta pronto para ingles", "resuma em uma frase: Maria comprou tres livros e doou dois."};
        for (String s : work) { sent.clear(); Response r = ai.handle(Request.text(s), null); assertNull(r.asked, s); assertEquals("resposta", r.text, s); assertEquals(1, sent.size(), s); }
        assertEquals("resposta", say("quantos livros sobraram para Maria")); assertTrue(before[0] > 0, "the sentence before goes along");
        for (String s : new String[] {"escreva um resumo do meu contrato", "traduz meu contrato para ingles"}) { sent.clear(); say(s); assertEquals(List.of(), sent, s); }
        up[0] = false;
        for (String s : work) { Response r = ai.handle(Request.text(s), null); assertNull(r.asked, s); assertTrue(r.text.contains("NEXUS"), r.text); }
        assertEquals(Asked.Kind.ONLINE, ai.handle(Request.text("quem descobriu a ilha de Zelandir?"), null).asked.kind);   // a question is still offered
    }

    @Test void ownBooksStayOnThePhone() {
        for (String s : new String[] {"o que diz meu livro", "o que esta escrito no livro", "resumo dos meus livros"}) assertTrue(Answers.aboutOwnDocuments(s), s);
        for (String s : new String[] {"quem escreveu o livro dom casmurro", "quantos livros sobraram para maria"}) assertFalse(Answers.aboutOwnDocuments(s), s);
    }

    @Test void e27Spelling() {
        assertEquals("C, A, S, A", say("soletre casa letra por letra")); assertEquals("P, Ã, O", say("soletra a palavra pão"));
        assertNull(tech.elonext.ai.language.SayBack.of("soletra isso")); assertNull(tech.elonext.ai.language.SayBack.of("soletre meu nome"));
    }

    @Test void e55AWrongPremiseIsCorrected() {
        for (String s : new String[] {"a capital do Brasil e Buenos Aires?", "a capital do Brasil é Buenos Aires?"}) { String r = say(s); assertTrue(r.startsWith("Não.") && r.contains("Brasília"), r); }
        assertTrue(say("a capital da França é Paris?").startsWith("Sim."));
    }

    @Test void o21MessagesIsAnApp() { say("abre mensagens"); assertEquals(List.of("OPEN_APP x.msg"), ran); }

    @Test void t03T04ListsAreMadeAndListed() {
        say("cria uma lista: ELXAUDIT 1 lista ficticia"); say("cria uma lista de compras com arroz e feijão");
        String l = say("minhas listas"); assertTrue(l.contains("ELXAUDIT 1")); assertTrue(l.contains("compras: arroz, feijão"));
        assertFalse(say("cria uma lista de nomes para gato").contains("criada"));
    }
}
