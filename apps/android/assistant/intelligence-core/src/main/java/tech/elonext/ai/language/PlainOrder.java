package tech.elonext.ai.language;

import tech.elonext.ai.util.Text;
import java.util.*;
import java.util.regex.*;

/**
 * An everyday order to the phone, however it is wrapped: "preciso que você abaixe o som do celular, tá?" → "abaixa o volume". A sentence is three things, and each has its own
 * list: what is said around it, one verb in any of its forms, one thing of the phone. The three must cover the whole sentence; one word left over (a denial, a condition, a
 * person, another subject) and nothing is read here.
 */
public final class PlainOrder {
    private PlainOrder() {}

    private static final String WHO = "ei|oi|ola|opa|e ai|hey|mano|mana|cara|vei|velho|bro|chefe|amig[oa]|parceiro|gente|o? ?(?:dante|elonext|it|jarvis)";
    private static final String KIND = "por favor|por favorzinho|por gentileza|pf|pfv|faz favor|fazendo favor|(?:me )?(?:faz|faca) (?:um|esse) favor|rapidinho|rapidao|rapido|agora|ja|logo|entao|ai|ta|ta bom|ok|beleza|blz|please|pls|na moral";
    private static final Pattern HEAD = Pattern.compile("^(?:(?:" + WHO + "|" + KIND + "|olha|ah|bom) )+");
    private static final Pattern TAIL = Pattern.compile("(?: (?:" + WHO + "|" + KIND + "|para mim|pra mim|para a gente|pra gente|valeu|vlw|obrigad[oa]|brigad[oa]|ne|viu|hein|se puder|se der))+$");
    private static final Pattern MAY = Pattern.compile("^(?:sera que )?(?:(?:voce|vc|ce|tu) )?(?:me )?(?:(?:pode|poderia|podia|consegue|conseguiria|da para|da pra|daria para|daria pra|tem como|teria como|eu quero|quero)(?: voce| vc| me)?) (?=[a-z]+r\\b)|^(?:eu )?(?:quero|queria|preciso|gostaria) que (?:voce|vc|ce|tu) ");

    /** Every form of a verb, and the one the rest of the assistant reads. */
    private static final Map<String, String> VERB = new HashMap<>();
    private static void verb(String plain, String... forms) { for (String f : forms) for (String w : f.split(" ")) VERB.put(w, plain); }
    static {
        verb("open", "abre abra abrir open", "inicia inicie iniciar", "acessa acesse acessar", "executa execute executar");
        verb("on", "enciende encienda encender prende prenda prender", "liga ligue ligar", "acende acenda acender", "ativa ative ativar");
        verb("off", "apaga apagues apague apagar", "desliga desligue desligar", "desativa desative desativar");
        verb("up", "aumenta aumente aumentar", "sobe suba subir sube", "levanta levante levantar", "eleva eleve elevar");
        verb("down", "abaixa abaixe abaixar", "baixa baixe baixar baja baje bajar", "diminui diminua diminuir", "reduz reduza reduzir");
        verb("stop", "pausa pause pausar", "para pare parar", "interrompe interrompa interromper");
        verb("go", "passa passe passar", "pula pule pular", "vai va ir", "toca toque tocar", "avanca avance avancar", "troca troque trocar", "muda mude mudar");
        verb("put", "coloca coloque colocar", "poe ponha por", "bota bote botar", "cria crie criar", "faz faca fazer", "marca marque marcar", "programa programe programar");
        verb("shoot", "tira tire tirar", "bate bata bater");
    }
    private static final String ON_IT = "(?: (?:do|no|deste|desse|neste|nesse) (?:meu )?(?:celular|aparelho|telefone))?";
    private static final Pattern LIGHT = Pattern.compile("(?:a |o |la |the |essa |minha )?(?:lanterna|flash|luz da lanterna|luz do flash|luz(?:inha)?(?= (?:do|no|deste|desse) (?:meu )?(?:celular|aparelho|telefone))|linterna|flashlight|torch)" + ON_IT),
        SOUND = Pattern.compile("(?:um pouco |um pouquinho |mais )?(?:o |el |the |esse )?(?:volume|volumen|som|sound)(?: da musica| do video)?" + ON_IT + "(?: um pouco| um pouquinho)?"),
        SCREEN = Pattern.compile("(?:um pouco |um pouquinho |mais )?(?:o |el |the |esse )?(?:brilho|brillo|brightness|luminosidade|claridade)(?: da tela)?" + ON_IT + "(?: um pouco| um pouquinho)?"),
        SONG = Pattern.compile("(?:(?:a |essa |esta )?(?:musica|faixa)|(?:o )?som(?= que ))(?: que (?:ta|esta) tocando)?"),
        NEXT = Pattern.compile("(?:(?:para|pra|de|a) )*(?:proxima(?: musica| faixa)?|(?<!para )(?:essa|esta) (?:musica|faixa)(?: (?:chata|ruim|horrivel|feia|velha|repetida))?|musica seguinte|faixa seguinte)"), BEFORE = Pattern.compile("(?:(?:para|pra|a) )*(?:musica|faixa) anterior"),
        CAMERA = Pattern.compile("(?:a |la |the |minha )?(?:camera|camara)" + ON_IT), PHOTO = Pattern.compile("(?:uma |umas )?(?:fotos?|selfie)"),
        TIMER = Pattern.compile("(?:um )?(?:timer|temporizador|cronometro) (?:de|para|com|por) ((?:[a-z]+|\\d{1,4})(?: e [a-z]+)? ?(?:segundos?|seg|minutos?|min|horas?))"),
        ALARM = Pattern.compile("(?:um |o )?(?:alarme|despertador) (?:(?:para|pra|pras|as|a|das|de|da) )+(\\d{1,2}(?:[:h]\\d{2}|h| horas?)?(?: e (?:meia|\\d{1,2}))?(?: (?:da|de) (?:manha|tarde|noite))?)"),
        APP = Pattern.compile("(?:(?:o|a|el|la) )?(?:(?:app|aplicativo) )?(?:(?:do|da) )?(whatsapp|whats|zap|zapzap|wpp|youtube|yt|instagram|insta|telegram|spotify|facebook|face|tiktok|gmail|chrome|uber|netflix|waze|maps)");

    /** The same sentence without the courtesy around it, commas kept. */
    public static String bare(String said) {
        String f = Text.foldSameLength(said).replace(',', ' ');
        Matcher h = HEAD_RAW.matcher(f), t = TAIL_RAW.matcher(f);
        int from = h.find() ? h.end() : 0, to = t.find(from) ? t.start() : f.length();
        return said.substring(from, to).trim();
    }
    private static final Pattern HEAD_RAW = Pattern.compile(HEAD.pattern().replace(" )+", "\\s+)+")), TAIL_RAW = Pattern.compile(TAIL.pattern().replaceFirst("\\(\\?: ", "(?:\\\\s+").replace("$", "[ .!?]*$"));

    /** The order in the plainest words, or null. */
    public static String of(String said) {
        if (said == null || said.length() > 160 || said.indexOf('"') >= 0 || said.indexOf('\n') >= 0) return null;
        Matcher v = VIDEO.matcher(Text.foldSameLength(said));
        if (v.matches()) return "procura " + said.substring(v.start(1), v.end(1)) + " no youtube";
        String t = Text.fold(said).replaceAll("(\\d):(?=\\d\\d)", "$1h").replaceAll("[^a-z0-9 ]+", " ").replaceAll("\\s+", " ").trim();
        Matcher m;
        for (String before = null; !t.equals(before); ) { before = t; t = HEAD.matcher(t).replaceFirst(""); t = MAY.matcher(t).replaceFirst(""); if (TAIL.matcher(t).replaceFirst("").indexOf(' ') > 0) t = TAIL.matcher(t).replaceFirst(""); }
        t = t.replaceAll("\\bentr(?:a|e|ar) (?:em|no|na) ", "abre ");
        Matcher way = WAY.matcher(t);
        if (way.find()) { String act = t.substring(way.end()), plain = of(act); return plain == null ? act : plain; }     // "dá um jeito de abrir a calculadora" asks for what comes after it
        if ((m = SECOND_THOUGHT.matcher(t)).matches() && VERB.containsKey(t.substring(0, t.indexOf(' ')))) {     // "abre a câmera, aliás, a calculadora": what was said last counts
            String last = m.group(1), first = last.split(" ")[0]; last = VERB.containsKey(first) ? last : t.substring(0, t.indexOf(' ')) + " " + last;
            String plain = of(last);
            return plain == null ? last : plain;
        }
        String plain = read(t);
        int why = plain == null ? REASON.matcher(t).replaceFirst("\0").indexOf(0) : -1;
        return why > 0 ? read(TAIL.matcher(t.substring(0, why)).replaceFirst("")) : plain;     // "aumenta o volume que não tô ouvindo": the reason is not part of the order
    }
    private static final Pattern WAY = Pattern.compile("^(?:da|de|dar) (?:um )?jeito de (?=[a-z]+r\\b)");
    private static final Pattern SECOND_THOUGHT = Pattern.compile("^.+? (?:alias|quer dizer|ou melhor|minto|opa|pera(?: ai)?) ((?!nao\\b|deixa\\b|esquece\\b|cancela\\b|so\\b|quando\\b|se\\b).+)$"), REASON = Pattern.compile(" (?:que|porque|pq|pois|ja que|senao|pra eu|para eu) (?!horas|dia).+$");

    /** What the phone answers or shows by something it already has: the connection, the screen settings (Android lets no application switch the dark theme) and its own Clock. */
    private static final Object[][] THERE = {
        {Pattern.compile("(?:eu )?(?:to|estou|tou|ta|esta|estamos|fiquei) sem (?:internet|conexao|rede|sinal|wi ?fi)|(?:a )?(?:internet|conexao) (?:caiu|ta funcionando|esta funcionando|ta fora|esta fora)"), "estou com internet?"},
        {Pattern.compile("(?:lig[ae]r?|ativ[ae]r?|desativ[ae]r?|deslig[ae]r?|tir[ae]r?|bot[ae]r?|poe|ponha|por|coloc[ae]r?|coloque|mud[ae]r? (?:para|pra)) (?:no |o )?(?:modo|tema) (?:escuro|noturno|dark|claro)(?: (?:do|no) (?:celular|aparelho|telefone))?"), "abre as configurações de tela"},
        {Pattern.compile("(?:mostra|mostrar|ver|ve|lista|listar|quais(?: sao)?|que)(?: os)?(?: meus)? (?:alarmes?|despertador(?:es)?)(?: (?:que )?(?:eu )?(?:tenho|ativos?|marcados?|estao ligados|tem))?"), "abre o relógio"} };

    private static String read(String t) {
        Matcher m;
        t = spelled(t);
        for (String[] w : SAID_AS) t = t.replaceFirst(w[0], w[1]);
        if (t.matches("paus[ae](?: ai)?")) return "pausa a música";
        for (Object[] e : THERE) if (((Pattern) e[0]).matcher(t).matches()) return (String) e[1];
        int cut = t.indexOf(' ');
        String verb = cut < 0 ? null : VERB.get(t.substring(0, cut)), thing = cut < 0 ? "" : t.substring(cut + 1).replaceFirst("^(?:ai|para mim|pra mim|logo) ", "");
        if (verb == null) return null;
        switch (verb) {
            case "on": return LIGHT.matcher(thing).matches() ? "liga a lanterna" : null;
            case "off": return LIGHT.matcher(thing).matches() ? "desliga a lanterna" : null;
            case "up": case "down":
                return SOUND.matcher(thing).matches() ? verb.equals("up") ? "aumenta o volume" : "abaixa o volume" : SCREEN.matcher(thing).matches() ? verb.equals("up") ? "aumenta o brilho" : "diminui o brilho" : null;
            case "stop": return SONG.matcher(thing).matches() ? "pausa a música" : null;
            case "go": return NEXT.matcher(thing).matches() ? "próxima música" : BEFORE.matcher(thing).matches() ? "música anterior" : null;
            case "shoot": return PHOTO.matcher(thing).matches() ? "tira uma foto" : null;
            case "open": return CAMERA.matcher(thing).matches() ? "abre a câmera" : (m = APP.matcher(thing)).matches() ? "abre o " + m.group(1) : timer(thing);
            default: return PHOTO.matcher(thing).matches() && t.startsWith("fa") ? "tira uma foto" : (m = ALARM.matcher(thing)).matches() ? "coloca um alarme para as " + m.group(1).replaceFirst("(\\d)h(\\d\\d)", "$1:$2").replaceFirst("(\\d)h", "$1") : timer(thing);
        }
    }

    /** The same acts said as what they bring about: "deixa o som mais alto", "dá uma aumentada no brilho", "turn on the …". */
    private static final String[][] SAID_AS = {{"^(?:da|de|dar) (?:um )?jeito (?:para|pra) ", ""}, {"^(?:me empresta|(?:eu )?(?:preciso|to precisando|estou precisando) d)(?: )?a (?=lanterna$|camera$)", "abre "}, {"^abre lanterna$", "liga lanterna"}, {"^bora ", ""}, {"^turn (on|off|up|down) ", "$1 "}, {"^on ", "liga "}, {"^off ", "apaga "}, {"^up ", "aumenta "}, {"^down ", "abaixa "},
        {"^(?:mexer n|usar |mexer com )([ao]) ", "abre $1 "}, {"^volt(?:a|e|ar) (?:para |pra )?(?:a )?(musica|faixa) (?:anterior|passada|de antes|que (?:ta|tava|estava) (?:tocando )?antes)$", "vai $1 anterior"}, {"^(?:musica|faixa) anterior$", "vai musica anterior"},
        {"^lanterna (?:ligada|acesa)$|^lights? liga$|^lights? on$", "liga lanterna"}, {"^lanterna (?:desligada|apagada)$|^lights? off$", "apaga lanterna"}, {"^(?:set|start) (?:a |the )?timer (?:for|to) (\\d+) minutes?$", "marca timer de $1 minutos"}, {"^(?:set|start) (?:a |the )?timer (?:for|to) (\\d+) seconds?$", "marca timer de $1 segundos"},
        {"^(?:me )?(?:da|de|dar|coloca|coloque|poe|bota|marca|quero) (\\d+ (?:segundos?|minutos?|horas?)) (?:no|de) (?:timer|cronometro|temporizador)$", "marca timer de $1"}, {"^(?:da|de|dar) uma (aumenta|abaixa|diminui|baixa|subi)d(?:a|inha) n([oa]) ", "$1 $2 "}, {"^subi ", "sobe "}, {"^(?:essa nao|nao gostei(?: dess[ae])?) (?=proxima)", ""}, {"^proxima(?: musica| faixa)?$", "pula proxima"},
        {"^(?:me )?avis(?:a|e|ar) quando (?:passar|passarem|der|derem|completar|fizer)(?: uns)? (?=[a-z0-9 ]+$)", "marca timer de "},
        {"^(?:deixa|deixe|deixar|coloca|poe|bota) (o som|o volume)(?: do celular)? (?:um pouco )?mais alto$", "aumenta o volume"}, {"^(?:deixa|deixe|deixar|coloca|poe|bota) (o som|o volume)(?: do celular)? (?:um pouco )?mais baixo$", "abaixa o volume"},
        {"^(?:deixa|deixe|deixar) (?:a tela|o brilho)(?: do celular)? (?:um pouco )?mais (?:clar[ao]|forte|brilhante|alto)$", "aumenta o brilho"}, {"^(?:deixa|deixe|deixar) (?:a tela|o brilho)(?: do celular)? (?:um pouco )?mais (?:escur[ao]|frac[ao]|baixo)$", "abaixa o brilho"},
        {"^(?:(?:poe|bota|coloca) )?mais (som|volume|brilho)$", "aumenta o $1"}, {"^menos (som|volume|brilho)$", "abaixa o $1"}};

    private static final Pattern VIDEO = Pattern.compile("^(?:por favor,? )?(?:quero (?:ver|assistir)|procur[ae]|busc[ae]|pesquis[ae]|ach[ae]|mostr[ae]|abr[ae]|coloc[ae]|poe|bota)(?: para mim| pra mim)?(?: um| uns| alguns)? videos? no youtube (?:de|sobre|do|da) (.{2,60}?)[ .!]*$");

    private static final List<String> THINGS = Arrays.asList("lanterna", "volume", "brilho", "camera", "musica", "proxima", "timer", "alarme", "cronometro");
    /** One letter missing, extra or changed ("ligr a lantrna"). A word that ends as a past or plural form ("abri", "ligou", "abrem") is somebody telling, never a slip. */
    private static String spelled(String t) {
        StringBuilder b = new StringBuilder();
        for (String w : t.split(" ")) {
            String use = w;
            if (w.length() >= 4 && !VERB.containsKey(w) && !THINGS.contains(w) && w.matches("[a-z]+[^iuomsd]")) {
                String found = null; boolean two = false;
                for (Collection<String> words : Arrays.asList(b.length() == 0 ? VERB.keySet() : Collections.<String>emptySet(), THINGS)) for (String k : words)
                    if (k.length() >= 4 && k.charAt(0) == w.charAt(0) && Text.distance(w, k, 1) <= 1) { two |= found != null && !Objects.equals(VERB.get(found), VERB.get(k)); found = k; }
                if (found != null && !two) use = found;
            }
            b.append(b.length() == 0 ? "" : " ").append(use);
        }
        return b.toString();
    }

    private static String timer(String thing) { Matcher m = TIMER.matcher(thing); return m.matches() ? "timer de " + m.group(1).replaceFirst("min$", "minutos").replaceFirst("seg$", "segundos") : null; }
}
