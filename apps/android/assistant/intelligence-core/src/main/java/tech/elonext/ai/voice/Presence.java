package tech.elonext.ai.voice;

import java.util.regex.Pattern;
import tech.elonext.ai.util.Text;

/**
 * What the owner says to the assistant itself, after the name he chose: come, leave the screen, or really stop listening.
 * Leaving the screen never closes the microphone, and closing the microphone is never done by a word that only means "go away".
 */
public enum Presence {
    COME, LEAVE, DEAFEN;

    private static final String TALK = "(?: (?:ai|agora|ja|por favor|pfv|mano|cara|entao|um pouco|um pouquinho|por enquanto|por hoje|pra mim|para mim|ta|ta bom|viu|obrigad[oa]|valeu))*";
    private static final String LEAD = "(?:(?:ei|oi|ola|ta|ta bom|beleza|blz|ok|valeu|obrigad[oa]|agora|entao|ja) )*(?:(?:voce|vc|ce) )?(?:(?:ja )?pode )?";
    private static final Pattern IN = Pattern.compile("^" + LEAD + "(?:se )?(?:ativa|ative|ativar|acorda|acorde|acordar|aparece|apareca|aparecer|desperta|desperte|volta|volte|voltar|vem ca|vem aqui|chega mais|chega ai)" + TALK + "$");
    private static final Pattern OUT = Pattern.compile("^" + LEAD + "(?:(?:se )?(?:fecha|feche|fechar|esconde|esconda|esconder|recolhe|recolha|recolher)(?:-se| se)?|(?:sai|saia|sair|some|suma|sumir)(?: (?:da|dessa|desta|de) (?:minha )?(?:tela|frente))?|(?:desaparece|desapareca|desaparecer)(?: (?:da|dessa|desta) (?:minha )?(?:tela|frente))?"
        + "|(?:(?:fica|fique|ficar) )?(?:quiet[oa]|calad[oa]|(?:em )?silencio)|(?:faz|faca|fazer) silencio|cala a boca|(?:para|pare|parar) de falar|(?:nao )?(?:fala|fale) mais nada|(?:fecha|feche|esconde|esconda|tira|tire) (?:o |a |esse |essa )?(?:robo|painel|capsula|ghost(?: one)?)(?: da (?:minha )?(?:tela|frente))?"
        + "|(?:sai|some) (?:dai|daqui)|(?:descansa|descanse|descansar|dorme|durma|dormir|vai dormir|ir dormir|vai descansar|ir descansar|ir|ir embora|vai embora)|encerra|encerre|encerrar|encerra a conversa|fim de papo|(?:por hoje )?(?:e|era) (?:so|so isso))" + TALK + "$");
    private static final Pattern OFF = Pattern.compile("^" + LEAD + "(?:(?:desliga|desligue|desligar|fecha|feche|fechar|corta|corte|desativa|desative|desativar|pausa|pause|pausar) (?:o |a |seu |sua |o seu |a sua )?(?:microfone|mic|escuta|audicao)"
        + "|(?:para|pare|parar) de (?:me )?(?:ouvir|escutar)|nao (?:me )?(?:ouve|ouca|escuta|escute) mais)" + TALK + "$");

    /** Null when it is anything else: "fecha o WhatsApp" and "ativa o Wi-Fi" are orders, not this. */
    public static Presence of(String said, WakeWord names) {
        if (said == null || said.length() > 80) return null;
        WakeWord.Match m = names.find(said);
        Presence p = m.found ? read(m.command) : null;
        return p != null ? p : read(said);
    }

    private static Presence read(String said) {
        String t = Text.fold(said).replaceAll("[^a-z0-9 -]+", " ").replaceAll("\\s+", " ").trim();
        return t.isEmpty() ? null : OFF.matcher(t).matches() ? DEAFEN : OUT.matcher(t).matches() ? LEAVE : IN.matcher(t).matches() ? COME : null;
    }
}
