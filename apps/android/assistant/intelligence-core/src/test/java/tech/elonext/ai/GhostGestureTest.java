package tech.elonext.ai;

import java.nio.file.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import tech.elonext.ai.core.Response;
import tech.elonext.ai.design.*;
import static org.junit.jupiter.api.Assertions.*;

class GhostGestureTest {
    private static GhostGesture of(Response.Route route, String text, String tool, String... sources) {
        return GhostGesture.of(new Response("1", route, text, "x", 1, Arrays.asList(sources), tool == null ? null : Collections.singletonList(tool), null, null, 5, null));
    }

    @Test void aFinishedTaskMakesItProudAndAMissingOneDoesNot() {
        assertEquals(GhostGesture.PROUD, GhostGesture.of(new Response("1", Response.Route.RULE, "Tarefa concluída: ligar.", "tasks", 1, null, null, null, null, 5, null)));
        assertNull(GhostGesture.of(new Response("1", Response.Route.RULE, "Achei mais de uma tarefa assim.", "tasks", 1, null, null, null, null, 5, null)));
        assertNull(of(Response.Route.GENERATIVE, "Tarefa concluída: ligar.", null));
    }

    @Test void everySheetHasTheRightSizeAndIsTheOneOfTheSite() throws Exception {
        for (GhostGesture g : GhostGesture.values()) {
            byte[] b = Files.readAllBytes(Paths.get("../../app/src/main/assets", g.file()));
            assertEquals("VP8X", new String(b, 12, 4, "US-ASCII"));
            assertEquals(GhostClip.COLUMNS * GhostClip.SIDE, 1 + (b[24] & 255 | (b[25] & 255) << 8 | (b[26] & 255) << 16), g.file());
            assertEquals((g.frames + GhostClip.COLUMNS - 1) / GhostClip.COLUMNS * GhostClip.SIDE, 1 + (b[27] & 255 | (b[28] & 255) << 8 | (b[29] & 255) << 16), g.file());
            String name = g.name().toLowerCase(Locale.ROOT), site = new String(Files.readAllBytes(Paths.get("../../../../packages/design/src/ghost.ts")), "UTF-8");
            assertTrue(site.contains(name + ": [" + g.frames + ", " + g.ms + ", '" + g.label + "']"), name);
            assertArrayEquals(b, Files.readAllBytes(Paths.get("../../../web/public/ghost/gesto_" + name + ".webp")), name);
        }
    }

    @Test void theGestureComesFromWhatHappened() {
        assertEquals(GhostGesture.FOUND, of(Response.Route.KNOWLEDGE, "Lima. Fonte: IBGE", null, "IBGE"));
        assertNull(of(Response.Route.KNOWLEDGE, "Lima.", null));
        assertNull(of(Response.Route.ERROR, "Sim", null, "IBGE"));
        assertEquals(GhostGesture.CURIOUS, of(Response.Route.CLARIFY, "Qual cidade?", null));
        assertEquals(GhostGesture.REMEMBER, of(Response.Route.TOOL, "Lembrete marcado", "reminder.create"));
        assertNull(of(Response.Route.TOOL, "Não consegui criar o lembrete.", "reminder.create"));
        assertEquals(GhostGesture.MUSIC, of(Response.Route.TOOL, "Tocando.", "device.media"));
        assertNull(of(Response.Route.TOOL, "Pausei a música.", "device.media"));
        assertEquals(GhostGesture.YES, of(Response.Route.GENERATIVE, "Sim, é verdade.", null));
        assertEquals(GhostGesture.NO, of(Response.Route.GENERATIVE, "Não, são diferentes.", null));
        assertNull(of(Response.Route.GENERATIVE, "Simples: some os dois.", null));
    }

    @Test void theToneOfASentenceIsNotTakenFromAQuestion() {
        assertEquals(Arrays.asList(GhostGesture.BYE, GhostGesture.LAUGH, GhostGesture.LAUGH, GhostGesture.SHY, GhostGesture.SURPRISE),
            Arrays.asList(GhostGesture.tone("Tchau!"), GhostGesture.tone("kkkkk boa"), GhostGesture.tone("hahaha"), GhostGesture.tone("muito obrigado"), GhostGesture.tone("Nossa!")));
        for (String q : new String[] {"Nossa Senhora Aparecida fica em que cidade do Brasil?", "onde fica a Croácia?", "me obrigaram a pagar, o que faço?", "abre o WhatsApp", null}) assertNull(GhostGesture.tone(q), q);
    }

    @Test void itRestsOnlyAfterAnHourAndNeverWhileItWorks() {
        assertNull(GhostGesture.alone(GhostState.IDLE, GhostGesture.NAP_AFTER - 1));
        assertEquals(GhostGesture.NAP, GhostGesture.alone(GhostState.IDLE, GhostGesture.NAP_AFTER));
        assertEquals(GhostGesture.SLEEP, GhostGesture.alone(GhostState.IDLE, GhostGesture.SLEEP_AFTER));
        assertEquals(GhostGesture.DEEP, GhostGesture.alone(GhostState.THINKING, GhostGesture.DEEP_AFTER));
        for (GhostState s : GhostState.values()) if (s != GhostState.IDLE && s != GhostState.THINKING) assertNull(GhostGesture.alone(s, GhostGesture.SLEEP_AFTER), s.name());
        assertEquals(GhostGesture.NAP.frames - 1, GhostGesture.NAP.frame(60_000));
    }
}
