package tech.elonext.ai;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;
import java.util.*;

/** Written by hand after the grammar of {@link GenerativeLabTest}, to see whether the app reads what the grammar does not build. "-": nothing runs; "=x": the answer has x; else what runs. */
class UnseenPhrasesTest {
    private static final String[][] SAID = {
        {"se eu pedir pra apagar tudo você apaga?", "-"},
        {"minha mãe falou pra ligar pro meu irmão amanhã", "-"},
        {"o anúncio dizia abra o aplicativo agora", "-"},
        {"ia pedir pra abrir o youtube mas deixa", "-"},
        {"deixa pra lá, não abre nada", "-"},
        {"não precisa mais abrir a câmera", "-"},
        {"quem desligou a lanterna?", "-"},
        {"como eu faço pra aumentar o volume sozinho?", "-"},
        {"por que o bluetooth fica ligando sozinho?", "-"},
        {"ele me mandou abrir o banco, será que é golpe?", "-"},
        {"recebi um sms dizendo liga para 0800 123 4567, é golpe?", "-"},
        {"traduz pra inglês: liga a lanterna", "-"},
        {"escreve um bilhete dizendo desliga o wifi antes de sair", "-"},
        {"qual a diferença entre ligar e acender a lanterna?", "-"},
        {"a lanterna tá ligada?", "-"},
        {"será que dá pra abrir o spotify sem internet?", "-"},
        {"toca a campainha significa o que em inglês?", "-"},
        {"se chover amanhã eu fecho a janela", "-"},
        {"quando eu era criança eu abria a câmera do meu pai", "-"},
        {"finge que você abriu a calculadora", "-"},
        {"abre aí o zap rapidinho pra mim", "open_app.*(whats|zap)"},
        {"dá um jeito de abrir a calculadora", "open_app.*calc"},
        {"preciso da câmera agora", "camera"},
        {"me empresta a lanterna", "torch|flash|lanterna"},
        {"tá muito escuro aqui, acende a lanterna", "torch|flash|lanterna"},
        {"tá alto demais, abaixa isso", "volume.*down"},
        {"bota o volume no mínimo", "volume"},
        {"tira o som", "volume|mute|silent"},
        {"pula essa música", "next"},
        {"volta pra música anterior", "prev"},
        {"me acorda às 6 e meia", "alarm.*6.*30|alarm.*06:30"},
        {"me lembra daqui a meia hora de tirar o bolo", "=bolo"},
        {"conta quanto é 15% de 240", "=36"},
        {"tenho 3 notas de 20 e 2 de 5, quanto eu tenho?", "=70"},
        {"dividi 100 reais pra 4 pessoas, quanto cada uma?", "=25"},
        {"uma camisa de 80 com 25% de desconto sai por quanto?", "=60"},
        {"se eu andar 5 km por dia, quantos km em 2 semanas?", "=70"},
        {"quantos minutos tem em 3 horas e meia?", "=210"},
        {"quantos dias faltam pro natal?", "=dias"},
        {"metade de 90 mais 10", "=55"},
        {"quanto dá 7 vezes 8 menos 6", "=50"},
        {"se hoje é sexta, que dia foi anteontem?", "=quarta"},
        {"que horas eram há 2 horas se agora são 10:15?", "=8:15"},
        {"qnts hrs tem 1 semana", "=168"},
        {"dá um jeito de consertar minha vida", "-"},
        {"preciso da câmera dele emprestada", "-"},
        {"me empresta a câmera do seu irmão", "-"},
        {"tenho 3 notas de 20 e gastei 10, quanto sobrou?", "-"},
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

    /** "muda o lembrete do remédio pras 9" moves that one. It used to create a second one with the whole sentence as its title. */
    @Test void aReminderIsMovedByItsName() {
        CrossScenariosTest.Phone p = new CrossScenariosTest.Phone();
        p.say("me lembra de tomar o remédio às 8"); p.say("me lembra de pagar a luz amanhã às 10");
        p.say("muda o lembrete do remédio pras 9"); String one = p.last.text;
        p.say("passa o lembrete da luz pras 11"); String two = p.last.text;
        p.say("adia o lembrete da luz pra depois de amanhã"); String three = p.last.text;
        p.say("muda o lembrete do dentista pras 9"); String none = p.last.text;
        p.say("quais são meus lembretes"); String all = p.last.text;
        p.say("me lembra de tomar a vitamina às 8 e às 20"); String both = p.last.text; p.close();
        assertTrue(one.startsWith("Mudei") && one.contains("09:00") && one.contains("remédio"), one);
        assertTrue(two.startsWith("Mudei") && two.contains("11:00") && two.contains("24 de dezembro"), two);
        assertTrue(three.contains("11:00") && three.contains("25 de dezembro"), three);
        assertTrue(none.contains("não mudei nada"), none);
        assertEquals(2, all.split("•").length - 1, all);
        assertTrue(both.contains("tomar a vitamina —") && both.contains("08:00") && both.contains("20:00"), both);
    }

    /** Denied, asked about, or said without the plural: none of them is an order to create a reminder, and what is on the phone is answered by the phone. */
    @Test void whatIsDeniedOrAskedCreatesNothing() {
        String[][] said = {
            {"nao me lembra de nada hj", "não criei"}, {"não me lembra todo dia às 8 de tomar água", "não criei"}, {"não precisa me avisar de nada", "não criei"}, {"não quero que você me lembre disso", "não criei"},
            {"quais lembrete eu tenho", "não tem lembretes"}, {"quais são meus lembrete?", "não tem lembretes"},
            {"não, me lembra às 10 de pagar a conta", "criado: pagar a conta"}, {"nao esquece de me lembrar de pagar a conta amanha", "criado: pagar a conta"}, {"lembra eu de tomar o remédio amanhã às 8", "criado: tomar o remédio"},
            {"nao liga a lanterna", "não vou fazer isso"}, {"não abre o whatsapp não", "não vou fazer isso"}, {"desliga o alarme das 7", "relógio"}, {"divide a conta de 120 pra 4", "30"}, {"qual o dobro de 37", "74"}, {"quantos gramas tem 2 kilos e meio", "2.500"}, {"o que eu anotei sobre leite", "não achei anotação sobre leite"} };
        List<String> wrong = new ArrayList<>();
        for (String[] s : said) {
            CrossScenariosTest.Phone p = new CrossScenariosTest.Phone(); GenerativeLabTest.Central c = new GenerativeLabTest.Central(); p.ai.setCentral(c); p.say(s[0]);
            if (!p.last.text.toLowerCase(Locale.ROOT).contains(s[1]) || !c.sent.isEmpty()) wrong.add(s[0] + " => " + p.last.text + (c.sent.isEmpty() ? "" : " (foi à central)")); p.close();
        }
        CrossScenariosTest.Phone p = new CrossScenariosTest.Phone(); p.say("anota aí: compra leite e pão"); p.say("o que eu anotei sobre leite?");
        if (!p.last.text.contains("compra leite e pão")) wrong.add("anotei => " + p.last.text); p.close();
        for (String told : new String[]{"não me lembro do nome dele", "me lembro do nome dele", "não me lembro de ter pedido isso", "não me lembra se eu já te contei isso", "não lembra de mim"}) {
            p = new CrossScenariosTest.Phone(); p.ai.setCentral(new GenerativeLabTest.Central()); p.say(told); if (p.last.text.contains("embrete")) wrong.add(told + " => " + p.last.text); p.close();
        }
        for (String[] s : new String[][]{{"muda pro modo silencioso", "volume.*mute"}, {"to sem internet?", "status.*network"}, {"bota o modo escuro", "settings.*tela"}, {"que alarme eu tenho", "clock"}, {"mostra meus alarmes", "clock"}, {"le minhas notificacao", "notices"}, {"liga a lanterna e o bluetooth", "torch.*bluetooth"}}) {
            p = new CrossScenariosTest.Phone(); p.say(s[0]); if (!java.util.regex.Pattern.compile(s[1]).matcher(String.join(";", p.ran)).find()) wrong.add(s[0] + " => " + p.ran + " " + p.last.text); p.close();
        }
        p = new CrossScenariosTest.Phone(); p.ai.setCentral(new GenerativeLabTest.Central()); p.say("como fala obrigado em japonês"); if (p.last.text.contains("Por nada")) wrong.add("obrigado em japonês => " + p.last.text); p.close();
        assertEquals(List.of(), wrong);
    }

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
