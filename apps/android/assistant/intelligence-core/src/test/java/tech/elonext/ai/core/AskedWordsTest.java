package tech.elonext.ai.core;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** The Portuguese yes and no of OVOS YesNo, against the rule of this project: a doubt or a no anywhere never authorizes. */
class AskedWordsTest {
    @Test void hearsTheYesAndTheNoOfThePortugueseList() {
        Asked a = new Asked(Asked.Kind.DEVICE, "Posso?", 0, null);
        for (String s : new String[] {"sim", "afirmativo", "confirmo", "confirmada", "concordo", "sim pode abrir"}) assertEquals("confirmo", a.button(s), s);
        for (String s : new String[] {"não", "negativo", "discordo", "errada", "não precisa abrir", "sim não", "não sim", "cancela", "deixa pra lá não", "não concordo"}) assertNotEquals("confirmo", a.button(s), s);
        for (String s : new String[] {"talvez", "não sei", "claro", "verdade", "mentira", ""}) assertNull(a.button(s), s);
    }
}
