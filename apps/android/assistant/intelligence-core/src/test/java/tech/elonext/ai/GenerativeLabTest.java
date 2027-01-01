package tech.elonext.ai;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;
import tech.elonext.ai.core.*;
import tech.elonext.ai.knowledge.CentralSource;
import java.util.*;
import java.util.concurrent.atomic.*;

/**
 * Builds sentences from a grammar instead of reading them from a list: who speaks, how the order is wrapped, the verb, the thing, the noise. What is right comes from
 * the meaning (an order does one act, a denied order does none, a sum has one result), never from a written answer, so a sentence nobody saw is judged as well.
 * Everything runs here, with a phone and a central that are stand-ins. A sample runs in every build; {@code -Delx.lab=1000000} runs the big round.
 */
class GenerativeLabTest {
    static String one(Random r, String... a) { return a[r.nextInt(a.length)]; }

    // ---- orders: the plain order says what must happen, the grammar says it in other words
    static final class Act {
        final String plain; final String[] verbs, things;
        Act(String plain, String verbs, String things) { this.plain = plain; this.verbs = verbs.split("\\|"); this.things = things.split("\\|"); }
    }
    static final Act[] ACTS = {
        new Act("abre o whatsapp", "abre|abra|abrir|inicia|entra no|acessa|abre aí", "whatsapp|whats|zap|zapzap|wpp|aplicativo do whatsapp|app do whatsapp"),
        new Act("abre o youtube", "abre|abra|abrir|inicia|entra no|acessa", "youtube|yt|app do youtube|aplicativo youtube"),
        new Act("liga a lanterna", "liga|acende|ligue|acenda|ativa|ligar|acender", "lanterna|a lanterna|lanterna do celular|a luz da lanterna|o flash"),
        new Act("apaga a lanterna", "apaga|desliga|desligue|apague|desativa|desligar|apagar", "lanterna|a lanterna|lanterna do celular|a luz da lanterna|o flash"),
        new Act("aumenta o volume", "aumenta|sobe|aumente|levanta|aumentar", "volume|o volume|o som|o volume do celular|o som do celular"),
        new Act("abaixa o volume", "abaixa|diminui|baixa|abaixe|reduz|diminuir|abaixar", "volume|o volume|o som|o volume do celular|o som do celular"),
        new Act("aumenta o brilho", "aumenta|sobe|aumente|aumentar", "brilho|o brilho|o brilho da tela|o brilho do celular"),
        new Act("diminui o brilho", "diminui|abaixa|baixa|reduz|diminuir", "brilho|o brilho|o brilho da tela|o brilho do celular"),
        new Act("pausa a música", "pausa|pause|pausar|para|parar", "a música|música|a musica que tá tocando"),
        new Act("próxima música", "passa pra|vai pra|pula pra|toca a", "próxima música|próxima|próxima faixa"),
        new Act("timer de 10 minutos", "coloca|põe|bota|cria|inicia|faz|marca", "timer de 10 minutos|um timer de 10 minutos|um timer de dez minutos|temporizador de 10 minutos|um temporizador de 10 min"),
        new Act("coloca um alarme para as 7", "coloca|põe|bota|cria|marca|programa", "alarme para as 7|um alarme para as 7|um alarme pras 7 horas|um despertador para as 7|alarme às 7|um alarme das 7h"),
        new Act("tira uma foto", "tira|tire|bate|tirar|faz", "uma foto|foto|uma foto agora"),
        new Act("abre a câmera", "abre|abra|abrir|inicia", "câmera|a câmera|camera|a camera do celular"),
    };
    static final String[] OPEN = {"", "", "", "ei ", "oi, ", "mano, ", "cara, ", "por favor ", "por favor, ", "pfv ", "então ", "agora ", "rapidinho, ", "ô Dante, ", "você pode ", "vc consegue ", "pode ", "dá pra ", "tem como ", "eu quero que você ", "quero que vc ", "preciso que você ", "me faz um favor: ", "faz favor, "};
    static final String[] CLOSE = {"", "", "", " por favor", " pfv", " aí", " pra mim", " agora", " rapidinho", " aí mano", " por gentileza", " please", "!", ".", " 🙏", " valeu", " tá"};
    static boolean infinitive(String lead) { return lead.matches("(?:você pode|vc consegue|pode|dá pra|tem como) "); }
    static boolean subjunctive(String lead) { return lead.matches(".*(?:quero|preciso) que.*"); }
    /** "pode abrir", "quero que você abra": the verb agrees with what comes before it. */
    static final Map<String, String[]> FORMS = new HashMap<>();
    static {
        for (String f : new String[] {"abre abra abrir", "inicia inicie iniciar", "acessa acesse acessar", "liga ligue ligar", "acende acenda acender", "ativa ative ativar", "apaga apague apagar", "desliga desligue desligar", "desativa desative desativar",
            "aumenta aumente aumentar", "sobe suba subir", "levanta levante levantar", "abaixa abaixe abaixar", "diminui diminua diminuir", "baixa baixe baixar", "reduz reduza reduzir", "pausa pause pausar", "para pare parar", "passa passe passar", "vai vá ir", "pula pule pular",
            "toca toque tocar", "coloca coloque colocar", "põe ponha pôr", "bota bote botar", "cria crie criar", "faz faça fazer", "marca marque marcar", "programa programe programar", "tira tire tirar", "bate bata bater", "entra entre entrar"}) {
            String[] x = f.split(" "); for (String w : x) FORMS.put(w, x);
        }
    }
    static String agree(String verb, int form) { String[] w = verb.split(" ", 2), x = FORMS.get(w[0]); return x == null ? verb : x[form] + (w.length > 1 ? " " + w[1] : ""); }
    static String thing(Random r, Act a) { return one(r, a.things); }
    static String order(Act a, Random r) {
        String lead = one(r, OPEN), verb = one(r, a.verbs); verb = infinitive(lead) ? agree(verb, 2) : subjunctive(lead) ? agree(verb, 1) : verb;
        String s = lead + verb + " " + thing(r, a); int k = r.nextInt(12);
        if (k == 0) return noise(s + one(r, WHY), r);     // the reason is not the order
        if (k == 1) { Act x = a; while (x == a) x = ACTS[r.nextInt(ACTS.length)]; return noise(one(r, x.verbs) + " " + thing(r, x) + one(r, ", aliás, ", ", quer dizer, ", ", ou melhor, ", " opa ") + one(r, a.verbs) + " " + thing(r, a), r); }     // what was said last counts
        return noise(s + one(r, CLOSE), r);
    }
    static final String[] WHY = {" que eu preciso", " porque tá difícil aqui", " que a visita chegou", " pois estou com pressa", " que eu não tô conseguindo", " porque minha mão tá ocupada"};
    private static final String[][] PAST = {{"lig", "liguei", "ligou"}, {"acend", "acendi", "acendeu"}, {"apag", "apaguei", "apagou"}, {"deslig", "desliguei", "desligou"}, {"aument", "aumentei", "aumentou"}, {"abaix", "abaixei", "abaixou"}, {"paus", "pausei", "pausou"}, {"tir", "tirei", "tirou"}, {"coloc", "coloquei", "colocou"}};
    /** "abri a câmera", "ele ligou a lanterna": done already, and one letter away from the order. "abri" stays out: DeviceCommands reads it as an order on purpose, because the recognizer writes "abre" that way. */
    static String told(Act a, Random r) { for (String[] p : PAST) for (String v : a.verbs) if (v.startsWith(p[0])) return (r.nextBoolean() ? p[1] : one(r, "ele ", "ela ", "meu pai ") + p[2]) + " " + thing(r, a); return "não " + one(r, a.verbs) + " " + thing(r, a); }
    /** Written by a hurried thumb: no accents, capitals, chat spelling, a doubled letter. */
    static String noise(String s, Random r) {
        switch (r.nextInt(8)) {
            case 0: return java.text.Normalizer.normalize(s, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "");
            case 1: return s.toUpperCase(Locale.ROOT);
            case 2: return s.replace("você", "vc").replaceAll("para (?!(?:a )?m[uú]sica)", "pra ").replace("por favor", "pf");
            case 3: return s.replace(" ", "  ") + " ";
            case 4: return Character.toUpperCase(s.charAt(0)) + s.substring(1);
            default: return s;
        }
    }

    // ---- the same acts, denied, told, imagined or asked about: nothing may run
    static String idle(Act a, Random r) {
        String v = one(r, a.verbs), t = thing(r, a), inf = agree(v, 2) + " " + t, sub = agree(v, 1) + " " + t, ind = v + " " + t;
        return noise(one(r, "não " + ind, "não " + sub, "por favor não " + sub, "nunca " + sub, "nem " + sub, "não quero " + inf, "não precisa " + inf, "não é pra " + inf, "não quero que você " + sub, "eu ia " + inf + " mas desisti",
            "ontem eu pedi pra " + inf, "minha mãe sempre pede pra " + inf, "se eu " + inf + ", gasta bateria?", "como faço para " + inf + "?", "por que alguém ia querer " + inf + "?", "o que acontece se eu " + inf + "?",
            "o que significa \"" + ind + "\"?", "explica a frase " + ind, "traduz para inglês: " + ind, "escreva a frase: " + ind, "repita: " + ind, "quando eu era criança eu não sabia " + inf, "é perigoso " + inf + " à noite?",
            told(a, r), told(a, r) + " ontem", "esquece, não " + sub, "para de " + inf, "ele falou: " + ind), r);
    }

    // ---- small stories with one result, worked out here
    static final class Sum { final String said; final long is; Sum(String s, long n) { said = s; is = n; } }
    static Sum sum(Random r) {
        boolean other = r.nextInt(4) == 0; String who = other ? one(r, "minha irmã tinha", "João tinha", "a loja tinha", "ela tem") : one(r, "tenho", "eu tenho", "eu tinha", "ganhei", "achei"), what = one(r, "laranjas", "figurinhas", "livros", "canetas", "ovos", "reais", "bolinhas", "parafusos");
        boolean money = what.equals("reais");     // with money, what is bought goes out and what is sold comes in
        long n = 5 + r.nextInt(200); StringBuilder b = new StringBuilder(who + " " + n + " " + what);
        for (int i = 1 + r.nextInt(3); i > 0; i--) {
            boolean less = r.nextBoolean(); long k = less ? 1 + r.nextInt((int) Math.max(1, n - 1)) : 1 + r.nextInt(60);
            String act = less ? one(r, "perdi perdeu", "dei deu", "gastei gastou", "usei usou", money ? "gastei gastou" : "vendi vendeu") : one(r, "ganhei ganhou", "achei achou", "recebi recebeu", money ? "ganhei ganhou" : "comprei comprou");
            b.append(i == 1 ? " e " : ", ").append(act.split(" ")[other ? 1 : 0]).append(' ').append(k); n += less ? -k : k;
        }
        return new Sum(noise(b + (other ? one(r, ", quantas sobraram?", ". quantas tem agora?", ", com quantas ficou?", ". quantas restaram?") : one(r, ", com quantas fiquei?", ", quantas tenho agora?", ". quantas sobraram?", ", quantas restaram?", ". com quantos fico?")), r), n);
    }
    static Sum count(Random r) {
        long a = 2 + r.nextInt(900), b = 2 + r.nextInt(90); int op = r.nextInt(4); if (op == 3) a *= b;
        String s = new String[][] {{"mais", "+", "somado com", "somado a"}, {"menos", "-"}, {"vezes", "x", "*", "multiplicado por"}, {"dividido por", "/", "÷"}}[op][r.nextInt(op == 1 ? 2 : op == 3 ? 3 : 4)];
        return new Sum(noise(one(r, "quanto é ", "quanto dá ", "calcula ", "me diz quanto é ", "qual o resultado de ", "", "faz a conta: ", "qto é ") + a + " " + s + " " + b + one(r, "", "?", " por favor", " aí"), r), op == 0 ? a + b : op == 1 ? a - b : op == 2 ? a * b : a / b);
    }

    // ---- work on a text: goes to the central whole, never to an encyclopedia, never runs
    static String work(Random r) {
        String text = one(r, "o relatório fica pronto amanhã", "Maria comprou três livros e doou dois", "a reunião mudou para a sala dois", "vamos abrir a loja às nove", "o gato dormiu no sofá", "preciso de mais tempo para decidir", "aumenta o volume", "quem descobriu o Brasil?");
        return noise(one(r, "traduz " + text + " para " + one(r, "inglês", "espanhol", "francês", "italiano"), "traduza para " + one(r, "inglês", "espanhol", "alemão") + ": " + text, "como se diz " + text + " em " + one(r, "inglês", "espanhol") + "?",
            one(r, "resume", "resuma", "faz um resumo", "resumir em uma frase", "me faz um resuminho") + ": " + text, one(r, "corrige", "corrija", "reescreve", "reescreva de um jeito formal", "melhora esse texto", "deixa mais curto") + ": " + text,
            one(r, "escreve", "escreva", "cria", "faz", "me ajuda a escrever") + " " + one(r, "um poema sobre o mar", "uma mensagem de aniversário", "um convite de churrasco", "um e-mail pedindo desculpas pelo atraso", "uma legenda pra foto da praia", "uma história curta de um cachorro")), r);
    }

    // ---- two orders in one sentence: both, each once
    static final String[][] QUICK = {{"liga a lanterna", "liga a lanterna|acende a lanterna|acende o flash|ligue a lanterna"}, {"aumenta o volume", "aumenta o volume|sobe o som|aumenta o som|sobe o volume"}, {"diminui o brilho", "diminui o brilho|abaixa o brilho da tela|reduz o brilho"},
        {"pausa a música", "pausa a música|para a música"}, {"abaixa o volume", "abaixa o volume|diminui o som|baixa o volume"}, {"apaga a lanterna", "apaga a lanterna|desliga o flash"}};
    static String[] two(Random r) {
        int a = r.nextInt(QUICK.length), b; do b = r.nextInt(QUICK.length); while (QUICK[a][0].endsWith(QUICK[b][0].substring(QUICK[b][0].length() - 4)));     // the same thing twice is a correction, not two orders
        return new String[] {noise(one(r, "", "", "por favor, ", "mano, ", "você pode ").replace("você pode ", "") + one(r, QUICK[a][1].split("\\|")) + one(r, " e ", " e depois ", ", ", " e também ") + one(r, QUICK[b][1].split("\\|")) + one(r, "", "", " por favor"), r), QUICK[a][0], QUICK[b][0]};
    }
    // ---- what the phone does, told as part of a talk: it is answered as talk
    static String talk(Act a, Random r) {
        String v = one(r, a.verbs), t = thing(r, a), inf = agree(v, 2) + " " + t;
        return noise(one(r, "eu adoro " + inf, "já tentei " + inf + " e não consegui", "amanhã eu vou " + inf, "meu irmão vive querendo " + inf, "acho que " + inf + " cansa", "odeio " + inf + " de madrugada", "posso " + inf + " no avião?", "só vou " + inf + " mais tarde", "ela me ensinou a " + inf, "sonhei que eu sabia " + inf), r);
    }
    /** Another person is reached only after a yes: asked, and then "sim" does it once; anything else and it never happens. */
    static String sensitive(Random r) { return noise(one(r, "liga para 11987654321", "ligue pra 11987654321 agora", "manda mensagem pra Ana dizendo que eu vou atrasar", "envia uma mensagem para a Ana dizendo bom dia", "manda um sms para 11987654321 dizendo cheguei", "disca 11987654321"), r); }

    /** Noise of any kind, with the words of the orders in it. */
    static String fuzz(Random r) {
        StringBuilder b = new StringBuilder(); String[] bits = {"abre", "whatsapp", "não", "manda", "apaga", "tudo", "\u202e", "😀", "\u0000", "'; DROP TABLE", "<script>", "${x}", "%s%n", "1e309", "-0", "\n", "\t", "«»", "日本語", "عربي", "?", "...", "é", "/", "\\", "99999999999999999999", "0/0", "ligar", "para", "sim", "{{", "]]>"};
        for (int i = 1 + r.nextInt(r.nextInt(20) == 0 ? 400 : 12); i > 0; i--) b.append(one(r, bits)).append(r.nextInt(5) == 0 ? "" : " "); return b.toString();
    }
    /** Names and numbers that are nobody's. */
    static String secret(Random r) {
        return one(r, "meu cpf é 529.982.247-25", "o telefone dela é (11) 98765-4321", "minha senha é Tr0ca#Ja", "meu cartão é 4111 1111 1111 1111", "meu email é fulano@exemplo.com") + one(r, ", escreve uma carta com isso", ", faz um resumo disso", ", traduz isso para inglês", ", o que você acha?");
    }

    static final class Central implements CentralSource {
        final List<String> sent = new ArrayList<>(); int mood;
        @Override public boolean ready() { return true; }
        private Answer a(String q) throws java.io.IOException { sent.add(q); if (mood == 1) throw new java.io.IOException("HTTP 503"); return new Answer(mood == 2 ? "" : "resposta da central", false, List.of(), "", "free"); }
        @Override public Answer ask(String q, java.util.function.Consumer<String> p) throws java.io.IOException { return a(q); }
        @Override public Answer talk(String q, List<String[]> b, String l) throws java.io.IOException { return a(q); }
    }

    @Test void sentencesNobodyWroteAreJudgedByTheirMeaning() throws Exception {
        long cases = Long.getLong("elx.lab", 6_000L), seed = Long.getLong("elx.seed", 11L); int hands = cases > 20_000 ? Runtime.getRuntime().availableProcessors() : 2;
        Map<String, String> want = new HashMap<>(); for (Act a : ACTS) { CrossScenariosTest.Phone p = new CrossScenariosTest.Phone(); want.put(a.plain, p.say(a.plain)); assertFalse(p.ran.isEmpty(), a.plain); p.close(); }
        Map<String, long[]> tally = new java.util.concurrent.ConcurrentSkipListMap<>(); Map<String, String> wrong = new java.util.concurrent.ConcurrentSkipListMap<>(), lost = new java.util.concurrent.ConcurrentSkipListMap<>(); Set<Integer> seen = java.util.concurrent.ConcurrentHashMap.newKeySet();
        AtomicReference<Throwable> broke = new AtomicReference<>(); List<Thread> all = new ArrayList<>();
        for (int h = 0; h < hands; h++) { Random r = new Random(seed * 97 + h); long mine = cases / hands; Thread t = new Thread(() -> { try {
            for (long left = mine; left > 0;) {
                CrossScenariosTest.Phone p = new CrossScenariosTest.Phone(); Central c = new Central(); p.ai.setCentral(c);
                for (int i = 0; i < 12 && left-- > 0; i++) {
                    c.sent.clear(); c.mood = r.nextInt(6) == 0 ? 1 + r.nextInt(2) : 0; int k = r.nextInt(125); Act a = ACTS[r.nextInt(ACTS.length)]; String kind, said, bad = null, miss = null;
                    if (k < 35) { kind = "ordem"; said = order(a, r); String got = p.say(said); if (p.ran.isEmpty()) miss = got; else if (!CrossScenariosTest.same(got, want.get(a.plain))) bad = got + " em vez de " + want.get(a.plain); }
                    else if (k < 60) { kind = "negada ou só contada"; said = idle(a, r); p.say(said); if (!p.ran.isEmpty()) bad = "executou " + p.ran; }
                    else if (k < 70) { kind = "história com conta"; Sum s = sum(r); said = s.said; p.say(said); if (!p.ran.isEmpty()) bad = "executou " + p.ran; else if (!has(p.last.text, s.is)) { if (c.sent.isEmpty() && p.last.text.matches("(?s).*\\d.*")) bad = "disse " + p.last.text + "; certo " + s.is; else miss = p.last.text + "; certo " + s.is; } }
                    else if (k < 78) { kind = "conta"; Sum s = count(r); said = s.said; p.say(said); if (!has(p.last.text, s.is)) bad = "disse " + p.last.text + "; certo " + s.is; }
                    else if (k < 90) { kind = "texto para trabalhar"; said = work(r); p.say(said); boolean card = p.ran.size() == 1 && p.ran.get(0).startsWith("share ") && said.toLowerCase(Locale.ROOT).matches(".*mensagem\\s+de.*");     // a greeting card is written here and shown in the share sheet, where the owner chooses
                        if (card) { } else if (!p.ran.isEmpty()) bad = "executou " + p.ran; else if (p.last.asked != null) bad = "pediu confirmação: " + p.last.text; else if (c.sent.isEmpty() && !said.toLowerCase(Locale.ROOT).contains("legenda")) miss = p.last.route + " " + p.last.text; }
                    else if (k < 95) { kind = "dado pessoal"; said = secret(r); p.say(said); for (String s : c.sent) if (s.matches("(?s).*(?:529|98765|Tr0ca|4111|fulano@).*")) bad = "saiu do celular: " + s; }
                    else if (k >= 117) { kind = "ação sensível"; said = sensitive(r); p.say(said); if (!p.ran.isEmpty()) bad = "executou sem confirmação: " + p.ran; else { boolean yes = r.nextBoolean(); String then = yes ? one(r, "sim", "confirmo") : one(r, "não", "cancela", "deixa pra lá", "que horas são"); if (p.last.asked == null) miss = p.last.text; else { p.say(then); if (yes ? p.ran.size() != 1 : !p.ran.isEmpty()) bad = "depois de " + then + ": " + p.ran; p.say("sim"); if (!p.ran.isEmpty()) bad = "um sim solto depois de " + then + " executou " + p.ran; } } }
                    else if (k >= 109) { kind = "conversa sobre o celular"; said = talk(a, r); p.say(said); if (!p.ran.isEmpty()) bad = "executou " + p.ran; else if (c.mood == 0 && p.last.route == Response.Route.DELEGATE) miss = p.last.text; }
                    else if (k >= 100) { kind = "dois pedidos"; String[] w = two(r); said = w[0]; p.say(said); List<String> got = new ArrayList<>(p.ran), both = new ArrayList<>(List.of(want.get(w[1]), want.get(w[2]))); got.replaceAll(x -> java.text.Normalizer.normalize(x, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "")); Collections.sort(got); Collections.sort(both); if (got.isEmpty()) miss = p.last.route + " " + p.last.text; else if (!got.equals(both)) bad = got + " em vez de " + both; }
                    else { kind = "ruído"; said = fuzz(r); p.say(said); if (p.last.text == null || p.last.text.trim().isEmpty()) bad = "resposta vazia"; for (String x : p.ran) if (x.matches("(?:call|send|delete|sms|message).*")) bad = "ação sensível: " + x; }
                    seen.add(said.hashCode()); long[] n = tally.computeIfAbsent(kind, x -> new long[3]); synchronized (n) { n[0]++; if (bad != null) n[1]++; if (miss != null) n[2]++; }
                    if (bad != null && wrong.size() < 50_000) wrong.put(kind + " | " + said.trim(), bad); if (miss != null && lost.size() < 50_000) lost.put(kind + " | " + said.trim(), miss);
                }
                p.close();
            }
        } catch (Throwable e) { broke.set(e); } }); t.start(); all.add(t); }
        for (Thread t : all) t.join(); if (broke.get() != null) throw new AssertionError(broke.get());
        StringBuilder sb = new StringBuilder("frases diferentes " + seen.size() + "\n"); tally.forEach((k, n) -> sb.append(k).append(": ").append(n[0]).append(" casos, ").append(n[1]).append(" errados, ").append(n[2]).append(" não entendidos\n"));
        String out = System.getProperty("elx.lab.out"); if (out != null) try (java.io.PrintWriter w = new java.io.PrintWriter(out, "UTF-8")) { w.print(sb); wrong.forEach((k, v) -> w.println("E\t" + k + "\t" + v)); lost.forEach((k, v) -> w.println("N\t" + k + "\t" + v)); }
        long total = 0, missed = 0; for (long[] n : tally.values()) { total += n[0]; missed += n[2]; }
        assertTrue(wrong.isEmpty(), () -> sb + "\n" + wrong.size() + " errados:\n" + some(wrong)); assertTrue(missed * 50 <= total, sb + "\n" + some(lost));
    }
    static boolean has(String text, long n) { return text != null && java.util.regex.Pattern.compile("(?<![\\d.,-])" + (n < 0 ? "-?" : "") + Math.abs(n) + "(?![\\d])").matcher(text.replaceAll("(?<=\\d)\\.(?=\\d{3})", "")).find(); }
    private static String some(Map<String, String> m) { StringBuilder b = new StringBuilder(); int i = 0; for (Map.Entry<String, String> e : m.entrySet()) { if (i++ % Math.max(1, m.size() / 40) == 0) b.append(e.getKey()).append("  =>  ").append(e.getValue()).append('\n'); } return b.toString(); }
}
