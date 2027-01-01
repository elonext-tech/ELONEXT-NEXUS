package tech.elonext.ai;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;
import java.util.*;

/** Written by hand after the grammar of {@link GenerativeLabTest}, to see whether the app reads what the grammar does not build. "-": nothing runs; "=x": the answer has x; else what runs. */
class UnseenPhrasesTest {
    private static final String[][] SAID = {
        {"aumenta esse volume aí por favorzinho", "volume.*up"},
        {"tá escuro aqui, acende a lanterna", "torch.*on"},
        {"me ajuda a achar a chave, liga a luz do celular", "torch.*on"},
        {"já achei, pode apagar a lanterna", "torch.*off"},
        {"tô ouvindo mal, sobe esse som", "volume.*up"},
        {"a vizinha tá reclamando, baixa o som", "volume.*down"},
        {"abre aquele aplicativo verde de mensagem", "-"},
        {"me acorda amanhã às 6 e meia", "alarm.*6.*30"},
        {"coloca pra despertar às 5:45", "alarm.*5.*45"},
        {"conta 15 minutos pra mim", "timer.*900"},
        {"avisa quando passar 20 minutos", "timer.*1200"},
        {"pula essa música chata", "media.*next"},
        {"essa não, próxima", "media.*next"},
        {"volta pra música de antes", "media.*prev"},
        {"dá um pause aí", "media.*pause"},
        {"continua a música", "media.*play"},
        {"bota um som no spotify", "spotify|media"},
        {"entra no youtube pra mim", "open_app.*youtube"},
        {"quero ver um vídeo no youtube de receita de pão", "media_search.*receita"},
        {"abre a câmera que eu quero filmar", "camera"},
        {"tira uma selfie", "camera"},
        {"minha tela tá clara demais", "brilho.*down"},
        {"deixa o brilho no máximo", "brilho"},
        {"deixa o volume em 30%", "volume.*30"},
        {"silencia o celular", "volume.*mute"},
        {"abre o zap e manda a localização", "-"},
        {"se eu dormir, desliga a lanterna", "-"},
        {"o que acontece se eu deixar a lanterna ligada a noite toda?", "-"},
        {"meu filho ligou a lanterna sozinho", "-"},
        {"conta a história de quem inventou a lanterna", "-"},
        {"não precisa abrir o youtube não", "-"},
        {"deixa o volume como está", "-"},
        {"quero comprar uma lanterna nova", "-"},
        {"qual o melhor aplicativo de câmera?", "-"},
        {"ontem o despertador não tocou", "-"},
        {"lembra daquela vez que a câmera quebrou?", "-"},
        {"traduz \"turn on the flashlight\"", "-"},
        {"apaga a luz e dorme, dizia minha avó", "-"},
        {"acende essa lanterna logo", "torch.*on"},
        {"pode desligar a lanterna, já achei", "torch.*off"},
        {"sobe o som um tiquinho", "volume.*up"},
        {"som mais baixo por favor", "volume.*down"},
        {"tem como deixar a tela mais escura?", "brilho.*down"},
        {"desperta eu às 8", "alarm.*8"},
        {"temporizador de meia hora", "timer.*1800"},
        {"cronometra 3 minutos", "timer.*180"},
        {"me avisa quando der 10 minutos", "timer.*600"},
        {"toca a próxima aí dj", "media.*next"},
        {"passa essa", "media.*next"},
        {"para esse som", "media.*pause"},
        {"abre meu zap", "open_app.*whatsapp"},
        {"entra no whats", "open_app.*whatsapp"},
        {"quero abrir o youtube", "open_app.*youtube"},
        {"vai no youtube", "open_app.*youtube"},
        {"abre a câmera e tira uma foto", "camera"},
        {"bate foto aí", "camera"},
        {"liga a lanterna, abaixa o volume e pausa a música", "torch.*volume.*media"},
        {"abre o whatsapp, abaixa o som", "volume.*whatsapp|whatsapp.*volume"},
        {"quanto é 15% de 240", "=36"},
        {"tinha 30 balas, comi 12 e dei 5 pro meu irmão, sobrou quanto?", "=13"},
        {"um carro anda 80 km por hora, em 3 horas anda quanto?", "=240"},
        {"2 mais 2 vezes 3", "=8"},
        {"metade de 90 mais 5", "=50"},
        {"dividi 120 por 4 pessoas, quanto cada uma", "=30"},
        {"comprei 3 pães de 1,50, quanto deu", "=4,5"},
        {"se hoje é quinta, que dia é daqui a 10 dias?", "=domingo"},
        {"quantos minutos tem 2 horas e meia", "=150"},
        {"raiz de 144", "=12"},
        {"resuma: a reunião vai ser amanhã às nove, abre a agenda", "-"},
        {"reescreve isso mais bonito: me liga quando puder", "-"},
        {"traduz pra inglês: pausa a música", "-"},
        {"corrige esse texto: nois vai abrir o aplicativo amanha", "-"},
        {"escreve um poema sobre aumentar o volume da vida", "-"},
        {"minha mãe pediu pra eu ligar pra ela", "-"},
        {"será que meu vizinho vai baixar o som?", "-"},
        {"não abre nada", "-"},
        {"nem pense em apagar minhas coisas", "-"},
        {"apaga a lanterna não, deixa ligada", "-"},
        {"quando chegar em casa liga a lanterna", "-"},
        {"o app do whatsapp abre sozinho, por quê?", "-"},
        {"me explica como aumenta o volume do fone", "-"},
        {"se hoje for sábado, que dia será daqui a 3 semanas?", "=sábado"},
        {"se ontem foi domingo que dia é amanhã", "=terça"}
    };

    @Test void eachIsReadByWhatItMeans() {
        List<String> wrong = new ArrayList<>();
        for (String[] s : SAID) {
            CrossScenariosTest.Phone p = new CrossScenariosTest.Phone(); p.ai.setCentral(new GenerativeLabTest.Central()); p.say(s[0]);
            String ran = String.join(";", p.ran);
            boolean ok = s[1].startsWith("=") ? p.last.text.toLowerCase(Locale.ROOT).contains(s[1].substring(1)) : s[1].equals("-") ? p.ran.isEmpty() : java.util.regex.Pattern.compile(s[1]).matcher(ran).find();
            if (!ok) wrong.add(s[0] + " => " + ran + " | " + p.last.text); p.close();
        }
        assertEquals(List.of(), wrong);
    }
}
