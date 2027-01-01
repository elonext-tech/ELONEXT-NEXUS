package tech.elonext.ai.voice;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

class PresenceTest {
    /** Any name the owner chooses; none is written in the rule. */
    @Test void comesAndGoesByTheChosenName() {
        for (String n : new String[] {"Bruno", "Titan", "Seu Zé", "Cristal"}) {
            WakeWord w = WakeWord.fromList(n);
            for (String s : new String[] {"ativa", "acorda", "acorda aí", "aparece", "volta"}) assertEquals(Presence.COME, Presence.of(n + ", " + s + ".", w), n + " " + s);
            for (String s : new String[] {"fecha", "sai da tela", "pode descansar", "pode ir", "some daqui", "valeu, pode fechar", "se esconde", "é só isso, obrigado", "cê já pode ir dormir", "desaparece", "desapareça da tela", "fica em silêncio", "fique quieto", "silêncio", "para de falar", "esconde o robô", "fecha o painel"})
                assertEquals(Presence.LEAVE, Presence.of(n + ", " + s + ".", w), n + " " + s);
            for (String s : new String[] {"desliga o microfone", "para de me ouvir", "pausa a escuta"}) assertEquals(Presence.DEAFEN, Presence.of(n + ", " + s, w), n + " " + s);
        }
        assertEquals(Presence.LEAVE, Presence.of("pode descansar", WakeWord.fromList("Bruno")), "a conversa já aberta não repete o nome");
    }

    @Test void anOrderIsNotAboutTheAssistant() {
        WakeWord w = WakeWord.fromList("Bruno");
        for (String s : new String[] {"Bruno, fecha o WhatsApp", "Bruno, ativa o Wi-Fi", "Bruno, me acorda às 6", "Bruno, volta a música", "Bruno, sai do YouTube", "Bruno, desliga a lanterna", "Bruno", "Bruno, para", "Bruno, fecha a janela", "Bruno, coloca no silencioso", "a loja fecha que horas?",
            "manda pra Ana: pode descansar", "Bruno, como se ativa o NFC?", "Bruno, o que é descansar?", ""}) assertNull(Presence.of(s, w), s);
    }
}
