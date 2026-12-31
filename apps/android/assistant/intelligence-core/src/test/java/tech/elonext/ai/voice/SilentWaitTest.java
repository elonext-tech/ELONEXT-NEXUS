package tech.elonext.ai.voice;

import static org.junit.jupiter.api.Assertions.*;

import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/** Homologação da 0.23.0 no POCO: o assistente reagia a conversas, TV e à própria voz sem ser chamado. */
public class SilentWaitTest {
    static final List<String> NAMES = Arrays.asList("Elonext", "Bruno", "Dante", "Titan");

    /** 125 falas de casa, rua, TV, música e vídeo, todas sem o nome; muitas são ordens ditas a outra pessoa. */
    public static final List<String> ROOM = Arrays.stream((
        "que horas são|abre a porta por favor|liga a luz da sala|apaga essa luz|o que você acha disso|manda mensagem pra ela|liga pra tua mãe|me passa o sal|vai chover amanhã|que dia é hoje|"
        + "aumenta o volume|abaixa esse som|toca aquela música|para com isso|sim|não|pode|confirmo|claro que sim|tá bom|obrigado|valeu mano|bom dia|boa tarde|boa noite|tudo bem com você|"
        + "cadê o controle|abre o WhatsApp aí|me lembra de comprar pão|coloca um alarme para as sete|cancela tudo|esquece isso|quem é você|qual é o seu nome|você está me ouvindo|"
        + "gol do Brasil|a bola passou perto da trave|falta para o time da casa|voltamos depois do intervalo|no próximo bloco as notícias do dia|a previsão do tempo para o fim de semana|"
        + "inscreva-se no canal e ative o sininho|deixa o like nesse vídeo|compre agora com desconto|ligue já e aproveite|promoção válida até domingo|a bolsa fechou em alta hoje|"
        + "o presidente falou com a imprensa|a polícia investiga o caso|cinco pessoas ficaram feridas|a novela começa às nove|você não devia ter vindo aqui|eu te amo|nunca mais fale comigo|"
        + "ai se eu te pego|chora me liga|olha que coisa mais linda|hoje eu quero sair só|vem dançar comigo|solta o som DJ|essa é pra quem está apaixonado|"
        + "um dois três quatro|vermelho amarelo azul|repete comigo a palavra|leia o texto em voz alta|abra o livro na página dez|quanto é dois mais dois|traduza essa frase|"
        + "o almoço está pronto|lava a louça depois|cadê meu carregador|o cachorro fugiu de novo|fecha a janela|tira o lixo|vou tomar banho|já volto|espera um pouco|vem cá|sai daí menino|"
        + "atende o telefone|desliga a televisão|bota no canal quatro|muda de canal|deixa eu ver isso|me dá um copo de água|quem foi que mexeu aqui|pergunta pra ele|responde a mensagem dela|"
        + "o ônibus já passou|quanto custa esse aqui|aceita cartão|pode ser no débito|a conta por favor|vira à direita na próxima rua|pare no sinal|cuidado com o carro|"
        + "a reunião começa às três|me envia o relatório|pode falar agora|você está no mudo|consegue ouvir minha voz|vou compartilhar a tela|fecha o aplicativo|reinicia o celular|"
        + "pega fogo cabaré|segura essa mão|ninguém me avisou|que calor é esse|ligou o ventilador|a internet caiu|tá sem sinal|olha isso aqui|que barulho é esse|"
        + "conta uma piada|canta uma música|fala mais alto|repete por favor|não entendi nada|como assim|sério mesmo|é verdade isso|não acredito|parabéns pra você|"
        + "feliz ano novo|saúde e paz|vamos embora|até amanhã|tchau gente|se cuida").split("\\|")).collect(Collectors.toList());

    static Listener waiting(SpeechEngines.Recognizer asr, VoiceCoreTest.Rec rec, long[] clock, VoiceDiagnostics diag, int[] barge) {
        Endpointer.Config cfg = new Endpointer.Config();
        return new Listener(new VoiceCoreTest.FakeVad(), asr, new FrontEnd(0), new Endpointer(cfg, 512, 16000), WakeWord.fromList(String.join(", ", NAMES)), diag, new Listener.Sink() {
            @Override public void onTurn(String t, VoiceDiagnostics.Turn d) { rec.onTurn(t, d); }
            @Override public void onIgnored(VoiceDiagnostics.Turn d) { rec.onIgnored(d); }
            @Override public void onWake() { rec.onWake(); }
            @Override public void onCalled() { rec.onCalled(); }
            @Override public void onBargeIn() { barge[0]++; }
        }, () -> clock[0], cfg);
    }

    private static String[] with(String first) { String[] all = new String[ROOM.size() + 1]; all[0] = first; for (int i = 0; i < ROOM.size(); i++) all[i + 1] = ROOM.get(i); return all; }

    @Test void nothingSaidWithoutTheNameIsAnswered() {
        assertTrue(ROOM.size() >= 100, "falas: " + ROOM.size());
        VoiceCoreTest.Rec rec = new VoiceCoreTest.Rec(); long[] clock = {0}; int[] barge = {0};
        Listener l = waiting(new VoiceCoreTest.Script(ROOM.toArray(new String[0])), rec, clock, new VoiceDiagnostics(), barge);
        for (int i = 0; i < ROOM.size(); i++) VoiceCoreTest.say(l, clock, 0.8, 0.2);
        assertEquals(List.of(), rec.turns); assertEquals(0, rec.wakes + rec.called + barge[0]); assertEquals(ROOM.size(), rec.ignored.size());
        assertEquals(Listener.Mode.WAKE, l.mode());
    }

    /** O defeito: a conversa ficava 25 s aberta depois de cada tarefa e cada fala da sala a renovava. */
    @Test void afterOneOrderTheRoomIsNotHeard() {
        VoiceCoreTest.Rec rec = new VoiceCoreTest.Rec(); long[] clock = {0}; int[] barge = {0};
        Listener l = waiting(new VoiceCoreTest.Script(with("Bruno, apaga a luz")), rec, clock, new VoiceDiagnostics(), barge);
        for (int i = 0; i <= ROOM.size(); i++) VoiceCoreTest.say(l, clock, 0.8, 0.2);
        assertEquals(List.of("apaga a luz"), rec.turns); assertEquals(Listener.Mode.WAKE, l.mode());
    }

    /** O defeito: qualquer voz, ou o eco da TITAN, durante a resposta abria a conversa sem o nome. */
    @Test void voicesOverTheAnswerNeitherStopItNorOpenAConversation() {
        VoiceCoreTest.Rec rec = new VoiceCoreTest.Rec(); long[] clock = {0}; int[] barge = {0};
        Listener l = waiting(new VoiceCoreTest.Script(ROOM.toArray(new String[0])), rec, clock, new VoiceDiagnostics(), barge);
        for (int i = 0; i < ROOM.size(); i++) { l.setSpeaking(true); VoiceCoreTest.say(l, clock, 0.8, 0.2); l.setSpeaking(false); }
        assertEquals(List.of(), rec.turns); assertEquals(0, barge[0]); assertEquals(Listener.Mode.WAKE, l.mode());
    }

    @Test void onlyTheNameStopsTheAnswer() {
        VoiceCoreTest.Rec rec = new VoiceCoreTest.Rec(); long[] clock = {0}; int[] barge = {0};
        Listener l = waiting(new VoiceCoreTest.Script("Bruno, para"), rec, clock, new VoiceDiagnostics(), barge);
        l.setSaying(() -> "Hoje faz sol e à tarde pode chover."); l.setSpeaking(true);
        VoiceCoreTest.say(l, clock, 0.8, 0.2);
        assertEquals(1, barge[0]); assertEquals(List.of("para"), rec.turns);
    }

    @Test void itsOwnVoiceCallsNobody() {
        String own = "Meu nome é Dante. Dante, abre o mapa é um pedido que eu entendo.";
        VoiceCoreTest.Rec rec = new VoiceCoreTest.Rec(); long[] clock = {0}; int[] barge = {0};
        Listener l = waiting(new VoiceCoreTest.Script("Dante, abre o mapa", "Dante, abre o mapa", "é um pedido que eu entendo", "Dante, abre o mapa"), rec, clock, new VoiceDiagnostics(), barge);
        l.setSaying(() -> own);
        l.setSpeaking(true); VoiceCoreTest.say(l, clock, 0.8, 0.2);
        l.setSpeaking(false); VoiceCoreTest.say(l, clock, 0.8, 0.2);          // o resto do eco, logo depois da fala
        l.startSession(); l.setSpeaking(true); VoiceCoreTest.say(l, clock, 0.8, 0.2); l.setSpeaking(false); l.endSession();
        assertEquals(List.of(), rec.turns); assertEquals(0, rec.wakes + rec.called);
        VoiceCoreTest.say(l, clock, 0.8, 0.2);          // o dono, depois
        assertEquals(List.of("abre o mapa"), rec.turns);
    }

    @Test void aQuestionWaitsForItsAnswerAndNothingElse() {
        VoiceCoreTest.Rec rec = new VoiceCoreTest.Rec(); long[] clock = {0}; int[] barge = {0};
        Listener l = waiting(new VoiceCoreTest.Script("gol do Brasil", "que horas são", "confirmo", "confirmo"), rec, clock, new VoiceDiagnostics(), barge);
        l.startSession(t -> t.equals("confirmo"));
        VoiceCoreTest.say(l, clock, 0.8, 0.2); VoiceCoreTest.say(l, clock, 0.8, 0.2);
        assertEquals(List.of(), rec.turns);
        VoiceCoreTest.say(l, clock, 0.8, 0.2); assertEquals(List.of("confirmo"), rec.turns);
        VoiceCoreTest.say(l, clock, 0.8, 0.2); assertEquals(1, rec.turns.size(), "respondida, volta a esperar o nome");
    }

    @Test void talkOfTheRoomDoesNotKeepTheConversationOpen() {
        VoiceCoreTest.Rec rec = new VoiceCoreTest.Rec(); long[] clock = {0}; int[] barge = {0};
        Listener l = waiting(new VoiceCoreTest.Script(ROOM.toArray(new String[0])), rec, clock, new VoiceDiagnostics(), barge);
        l.startSession(t -> t.equals("nunca"));
        for (int i = 0; i < 6; i++) VoiceCoreTest.say(l, clock, 0.8, 0.2);
        assertEquals(Listener.Mode.WAKE, l.mode()); assertEquals(List.of(), rec.turns);
    }

    /** O detector leve ouviu algo como o nome no meio de um filme: sem o texto confirmar, ninguém foi chamado. */
    @Test void aNameLostInALongTalkIsNotACall() {
        VoiceCoreTest.Rec rec = new VoiceCoreTest.Rec(); long[] clock = {0}; int[] barge = {0};
        Listener l = waiting(new VoiceCoreTest.Script("e então o Dante foi embora"), rec, clock, new VoiceDiagnostics(), barge);
        l.setWakeSpotter(new WakeSpotter() {
            long at; boolean told;
            @Override public List<String> names() { return NAMES; }
            @Override public Hit feed(float[] x, int n) { at += n; if (told || at < 16000 * 8) return null; told = true; return new Hit("Dante", .9, at, true); }
            @Override public void reset() { at = 0; told = false; }
            @Override public void close() {}
        }, NAMES);
        VoiceCoreTest.say(l, clock, 12, 0.2);
        assertEquals(List.of(), rec.turns); assertEquals(0, rec.wakes + rec.called); assertEquals(Listener.Mode.WAKE, l.mode());
    }
}
