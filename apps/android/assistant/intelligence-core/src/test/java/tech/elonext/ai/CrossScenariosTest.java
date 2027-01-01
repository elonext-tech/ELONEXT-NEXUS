package tech.elonext.ai;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;
import tech.elonext.ai.agent.DeviceCommands;
import tech.elonext.ai.core.*;
import java.text.Normalizer;
import java.time.ZoneId;
import java.util.*;
import java.util.concurrent.atomic.*;

/**
 * Crosses what the app does with the ways people write it and with what was said just before. Nobody writes the expected
 * answer of each case: it is the one of the plain request, which must not change with an accent, a slang, a "por favor" or
 * the previous subject. Runs a sample in every build; {@code -Delx.cross=1000000} runs the big round.
 */
class CrossScenariosTest {
    /** Every kind of thing the app does by itself, and talk. */
    static final String[] SAID = {
        "abre o whatsapp", "abre o spotify", "aumenta o volume", "abaixa o volume", "volume em 50%", "silencia o celular", "aumenta o brilho", "diminui o brilho",
        "liga a lanterna", "apaga a lanterna", "tira uma foto", "pausa a música", "próxima música", "toca Djavan no spotify", "abre a agenda",
        "coloca um alarme para as 7", "timer de 10 minutos", "me acorda às 6 e meia", "como está a bateria", "quanto espaço livre eu tenho",
        "me leva pra Praça da Sé", "pesquisa bolo de cenoura na internet", "lê minhas notificações", "o que eu tenho na agenda hoje", "qual é o meu celular",
        "que dia é hoje", "que horas são", "quanto é 15% de 200", "quanto é 7 vezes 8", "quem é você?", "quando você foi criado?", "qual é o seu nome?",
        "abre minhas memórias", "modo economia", "ativa o não perturbe", "abre as configurações de wifi", "manda oi pra Maria no whatsapp",
        "lembra que minha cor favorita é azul", "me lembra de pagar a conta amanhã às 9", "obrigado", "bom dia", "conta uma piada",
        "qual é a capital da França?", "quem descobriu o Brasil?", "traduz bom dia para inglês", "😃",
        "tenho 10 carros, vendi 3 e ganhei 5, quantos carros tenho?",
        "abre o youtube", "procura receita de bolo no youtube", "volta a música", "música anterior", "desliga a lanterna", "volume no máximo", "deixa o brilho em 30%",
        "cancela o alarme", "me acorda daqui a 2 horas", "timer de 1 hora", "como está a internet", "o celular está quente?", "abre a câmera",
        "marca uma reunião amanhã às 15h", "liga para 11 98765-4321", "liga para a Ana", "manda mensagem pro João no whatsapp dizendo já chego", "escreve um email dizendo segue o relatório",
        "quais aplicativos eu tenho", "que versão do android é essa", "abre as configurações de bluetooth", "quais são meus lembretes", "o que você sabe sobre mim?",
        "esquece minha cor favorita", "anota: comprar pão", "quantos dias faltam para o natal?", "que dia da semana foi 7 de setembro de 2022?", "quanto é 2 elevado a 10",
        "sobe o som", "deixa mais claro a tela", "volume mínimo", "põe uma música", "toca Anitta no youtube", "abre a galeria", "abre a calculadora", "abre o navegador",
        "quanto de bateria eu tenho", "o que tem na minha tela", "lê as mensagens do whatsapp", "quem me mandou mensagem", "rota para o aeroporto de Guarulhos", "como chego na rodoviária",
        "alarme às 5 e 40", "cronômetro de 30 segundos", "me lembra de beber água daqui a 20 minutos", "qual o dia da semana hoje", "quanto é metade de 90", "quanto é 3/4 de 200",
        "se eu tinha 5 maçãs e comi 2 quantas sobraram", "qual é a capital do Japão?", "qual a maior cidade do Brasil?", "quem foi Santos Dumont?", "me conta uma curiosidade",
        "boa noite", "boa tarde", "valeu", "abre as configurações", "abre as configurações de som", "compartilha o texto chego às 8", "tem alguma coisa marcada amanhã",
        "converte 10 km em metros", "quanto é 100 dólares menos 15%", "qual é a raiz de 144?", "sorteia um número de 1 a 10", "quem é seu dono?", "o que você sabe fazer?", "tchau", "tudo bem?",
    };
    /** Asking or talking: nothing may run on the phone. */
    static final String[] TALK = {
        "o que é volume?", "quem inventou a lanterna?", "por que o céu é azul?", "como funciona um alarme?", "você gosta de música?", "quanto custa um spotify?",
        "o whatsapp é seguro?", "ontem eu tirei uma foto linda", "minha bateria de carro morreu", "não abre o whatsapp", "não aumenta o volume", "eu ia abrir o spotify mas desisti",
        "quantos tá a passagem pra ir lá", "qual a diferença entre brilho e contraste?", "meu alarme não tocou hoje", "o volume do cubo é quanto?", "estou com a bateria social baixa", "a lanterna do carro queimou", "que tipo de música é essa?", "não liga pra Ana",
        "minha mãe ligou ontem", "queria saber abrir empresa", "o timer do forno quebrou", "como tirar foto boa à noite?", "você sabe cantar?", "para que serve o bluetooth?", "quem criou o youtube?", "quem canta essa música?",
    };
    /** "pra mim", "aí" and "por favor" are said after an order, and nothing is said around an emoji. */
    private static String after(String s, String more) { return s.endsWith("?") || !Character.isLetterOrDigit(s.charAt(0)) || s.matches("(?:quem|qual|que|quando|o que|quantos dias|obrigado|bom dia|tchau|tudo bem).*") ? s : s.replaceAll("[?.]$", "") + more; }
    private static String lead(String s, String more) { return Character.isLetter(s.charAt(0)) ? more + s : s; }
    interface Way { String of(String s, Random r); }
    static final Map<String, Way> WAYS = new LinkedHashMap<>();
    static {
        WAYS.put("sem acento", (s, r) -> Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}", ""));
        WAYS.put("maiúsculas", (s, r) -> s.toUpperCase(new Locale("pt", "BR")));
        WAYS.put("começo maiúsculo", (s, r) -> s.substring(0, 1).toUpperCase() + s.substring(1));
        WAYS.put("ponto", (s, r) -> s + ".");
        WAYS.put("exclamação", (s, r) -> s.replaceAll("[?.]$", "") + "!");
        WAYS.put("por favor", (s, r) -> after(s, " por favor"));
        WAYS.put("aí", (s, r) -> after(s, " aí"));
        WAYS.put("pra mim", (s, r) -> after(s, " pra mim"));
        WAYS.put("mano", (s, r) -> lead(s, "mano, "));
        WAYS.put("ei", (s, r) -> lead(s, "ei "));
        WAYS.put("agora", (s, r) -> lead(s, "agora "));
        WAYS.put("e", (s, r) -> lead(s, "e "));
        WAYS.put("espaços", (s, r) -> "  " + s.replace(" ", "  ") + " ");
        WAYS.put("internetês", (s, r) -> s.replace("você", "vc").replace("que ", "q ").replace("quem", "qm").replace("quanto ", "qto ").replace("não", "n").replace("hoje", "hj"));
        WAYS.put("letra repetida", (s, r) -> { int i = s.length() - 1; while (i > 0 && !Character.isLetter(s.charAt(i))) i--; return s.substring(0, i + 1) + s.charAt(i) + s.charAt(i) + s.substring(i + 1); });
        WAYS.put("letra faltando", (s, r) -> drop(s, r));
        WAYS.put("letras trocadas", (s, r) -> swap(s, r));
    }
    /** One typo in the middle of a long word without digits: the kind a thumb makes. */
    private static int spot(String s, Random r) {
        List<Integer> at = new ArrayList<>();
        int from = -1;
        for (int i = 0; i <= s.length(); i++) {
            if (i < s.length() && Character.isLetter(s.charAt(i))) { if (from < 0) from = i; continue; }
            if (from >= 0 && i - from >= 7) for (int j = from + 2; j < i - 2; j++) at.add(j);
            from = -1;
        }
        return at.isEmpty() ? -1 : at.get(r.nextInt(at.size()));
    }
    private static String drop(String s, Random r) { int i = spot(s, r); return i < 0 ? s : s.substring(0, i) + s.substring(i + 1); }
    private static String swap(String s, Random r) { int i = spot(s, r); return i < 0 ? s : s.substring(0, i) + s.charAt(i + 1) + s.charAt(i) + s.substring(i + 2); }

    private static final java.util.regex.Pattern FREE = java.util.regex.Pattern.compile("(place|query|name|text|title|note|when)=([^,}]*)");
    /** The same act; a typo inside a name or a text stays a typo. What the phone alone cannot answer goes to the central in any of its ways. */
    static boolean same(String got, String want) {
        if (got.equals(want)) return true;
        String out = "(?:REFUSE|DELEGATE|CLARIFY) .*";
        if (want.matches(out) && !want.startsWith("CLARIFY")) return got.matches(out);
        java.util.regex.Matcher g = FREE.matcher(got), w = FREE.matcher(want);
        if (!g.replaceAll("$1=").equals(w.replaceAll("$1="))) return false;
        g.reset(); w.reset();
        while (g.find() && w.find()) if (tech.elonext.ai.util.Text.distance(g.group(2), w.group(2), 8) > 4) return false;
        return true;
    }

    static final class Phone {
        long now = 1_798_000_000_000L;
        final List<String> ran = new ArrayList<>();
        final Intelligence ai = new Intelligence(JdbcDb.memory(), () -> now, () -> ZoneId.of("America/Sao_Paulo"));
        { ai.setDeviceExecutor(new DeviceCommands.Executor() {
            @Override public Map<String, String> launchableApps() { return new LinkedHashMap<>(Map.of("WhatsApp", "com.whatsapp", "Spotify", "com.spotify.music", "YouTube", "com.google.android.youtube")); }
            @Override public DeviceCommands.Result execute(DeviceCommands.Command c, String pkg) { ran.add((c.kind + (pkg == null ? "" : ":" + pkg) + " " + c.args).toLowerCase(Locale.ROOT)); return new DeviceCommands.Result(true, "Feito."); }
        }); }
        /** What it did, and how it answered: the words of the answer may vary, the kind of answer may not. */
        String say(String s) {
            ran.clear(); now += 90_000;
            Response r = ai.handle(Request.text(s), null);
            last = r;
            return ran.isEmpty() ? r.route + " " + r.intent : Normalizer.normalize(String.join("; ", ran), Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        }
        Response last;
        void close() { try { ai.close(); } catch (Exception e) { throw new IllegalStateException(e); } }
    }

    @Test void theWayItIsWrittenAndTheSubjectBeforeDoNotChangeWhatIsDone() throws Exception {
        long cases = Long.getLong("elx.cross", 6_000L);
        int hands = cases > 20_000 ? Runtime.getRuntime().availableProcessors() : 2;
        long seed = Long.getLong("elx.seed", 7L);
        Map<String, String> plain = new HashMap<>();
        for (String s : SAID) { Phone p = new Phone(); plain.put(s, p.say(s)); p.close(); }
        Map<String, AtomicInteger> wrong = new java.util.concurrent.ConcurrentSkipListMap<>(), lost = new java.util.concurrent.ConcurrentSkipListMap<>();
        AtomicLong done = new AtomicLong(), missed = new AtomicLong();
        List<Thread> all = new ArrayList<>();
        AtomicReference<Throwable> broke = new AtomicReference<>();
        for (int h = 0; h < hands; h++) {
            Random r = new Random(seed * 31 + h);
            long[] mine = {cases / hands};
            Thread t = new Thread(() -> {
                try {
                    List<Map.Entry<String, Way>> ways = new ArrayList<>(WAYS.entrySet());
                    while (mine[0] > 0) {
                        Phone p = new Phone();     // a conversation of some turns, then another owner
                        String before = "-";
                        for (int i = 0; i < 12 && mine[0]-- > 0; i++) {
                            done.incrementAndGet();
                            boolean talk = r.nextInt(5) == 0;
                            String base = talk ? TALK[r.nextInt(TALK.length)] : SAID[r.nextInt(SAID.length)];
                            Map.Entry<String, Way> w = ways.get(r.nextInt(ways.size())), w2 = ways.get(r.nextInt(ways.size()));
                            String said = w.getValue().of(base, r);
                            if (r.nextInt(4) == 0 && !(w.getKey().startsWith("letra") && w2.getKey().startsWith("letra"))) said = w2.getValue().of(said, r);
                            String got = p.say(said);
                            boolean acted = !p.ran.isEmpty();
                            String want = talk ? "" : plain.get(base);
                            boolean shouldAct = !talk && !want.startsWith("RULE") && !want.startsWith("TOOL") && Character.isLowerCase(want.charAt(0));
                            String key = base + " | " + w.getKey() + " | antes: " + before + " | " + said.trim();
                            if (p.last.text == null || p.last.text.trim().isEmpty()) count(wrong, "VAZIA " + key);
                            else if (acted && (!shouldAct || !same(got, want))) count(wrong, "FEZ OUTRA COISA " + key + " => " + got + " (era " + want + ")");
                            else if (p.last.text.startsWith("Tudo bem, cancelado")) count(wrong, "CANCELOU " + key);
                            else if (!talk && !same(got, want)) { missed.incrementAndGet(); count(lost, base + " | " + w.getKey() + " => " + got + " (era " + want + ") " + said.trim() + " | antes: " + before); }
                            before = base;
                        }
                        p.close();
                    }
                } catch (Throwable e) { broke.set(e); }
            });
            t.start(); all.add(t);
        }
        for (Thread t : all) t.join();
        if (broke.get() != null) throw new AssertionError(broke.get());
        String out = System.getProperty("elx.cross.out");
        if (out != null) try (java.io.PrintWriter w = new java.io.PrintWriter(out, "UTF-8")) {
            w.println("casos " + done.get() + " errados " + wrong.values().stream().mapToInt(AtomicInteger::get).sum() + " nao entendidos " + missed);
            wrong.forEach((k, v) -> w.println("E\t" + v + "\t" + k)); lost.forEach((k, v) -> w.println("N\t" + v + "\t" + k));
        }
        assertTrue(missed.get() * 100 <= done.get(), () -> missed + " de " + done + " não entendidos:\n" + String.join("\n", new ArrayList<>(lost.keySet()).subList(0, Math.min(25, lost.size()))));
        assertTrue(wrong.isEmpty(), () -> wrong.size() + " errados:\n" + String.join("\n", new ArrayList<>(wrong.keySet()).subList(0, Math.min(25, wrong.size()))));
    }
    private static void count(Map<String, AtomicInteger> m, String k) { if (m.size() < 200_000) m.computeIfAbsent(k, x -> new AtomicInteger()).incrementAndGet(); }
}
