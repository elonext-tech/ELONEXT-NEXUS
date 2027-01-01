package tech.elonext.ai.app

import android.app.Application
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import org.junit.Assert.*
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadow.api.Shadow
import org.robolectric.shadows.ShadowSettings
import org.robolectric.shadows.ShadowWindowManagerImpl
import tech.elonext.ai.core.Response
import tech.elonext.ai.design.GhostClip
import tech.elonext.ai.design.GhostState
import java.time.Duration

/** A cápsula sobre outros aplicativos: só com permissão, pequena, com um único lugar na tela e sem abrir painel sozinha. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28, 36], application = Application::class, qualifiers = "w393dp-h851dp-xhdpi")
class GhostOverlayTest {
    private val app: Application get() = RuntimeEnvironment.getApplication()
    private val touched = mutableListOf<String>()
    private val over by lazy { GhostOverlay(app, object : GhostOverlay.Touch {
        override fun tap(s: GhostState) { touched += s.name }
        override fun answer(word: String) { touched += word }
        override fun edited(q: tech.elonext.ai.core.Asked, text: String) { touched += "editado: $text" }
    }) }
    private fun windows(): List<View> = (Shadow.extract(app.getSystemService(WindowManager::class.java)) as ShadowWindowManagerImpl).views
    private fun all(v: View): List<View> = listOf(v) + if (v is ViewGroup) (0 until v.childCount).flatMap { all(v.getChildAt(it)) } else emptyList()

    /** As folhas ainda sendo lidas terminam aqui: o próximo teste começa com outra fila e nunca saberia delas. */
    @After fun clean() {
        for (c in GhostClip.values()) for (i in 0 until 500) { if (GhostFrames.ready(app, c) { }) break; Thread.sleep(5); shadowOf(Looper.getMainLooper()).idle() }
        GhostOverlay.stopDemonstration(); over.hide()
    }

    @Test fun offWithoutThePermissionAndWithTheOwnersSwitch() {
        ShadowSettings.setCanDrawOverlays(false); assertFalse(GhostOverlay.on(app))
        ShadowSettings.setCanDrawOverlays(true); assertTrue(GhostOverlay.on(app))
        Core.get(app).prefs.edit().putBoolean(GhostOverlay.PREF, false).commit(); assertFalse(GhostOverlay.on(app))
        Core.get(app).prefs.edit().remove(GhostOverlay.PREF).commit()
    }

    @Test fun oneSmallWindowBelowTheStatusBarForEveryState() {
        ShadowSettings.setCanDrawOverlays(true)
        val wide = mutableSetOf<Int>()
        for (s in GhostState.values()) {
            over.show(s); shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50))
            assertEquals(s.name, 1, windows().size)
            val lp = windows()[0].layoutParams as WindowManager.LayoutParams
            assertEquals(WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, lp.type)
            assertEquals("não pode ocupar a barra de status", 0, lp.flags and (WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS))
            assertTrue("não rouba o teclado", lp.flags and WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE != 0)
            val pill = all(windows()[0]).filterIsInstance<GhostPill>().single()
            pill.measure(0, 0); wide += pill.measuredWidth
            assertTrue(s.name, pill.measuredWidth / app.resources.displayMetrics.density <= 90)
            assertTrue(s.name, pill.contentDescription.startsWith("GHOST ONE"))
            assertTrue("nenhum painel sozinho em " + s, all(windows()[0]).none { it is Button })
        }
        assertEquals("janela que muda de largura desliza na tela", 1, wide.size)
        over.show(null); assertEquals(0, windows().size)
    }

    @Test fun growsOnlyForAQuestionAndAnswersOnce() {
        ShadowSettings.setCanDrawOverlays(true)
        over.show(GhostState.CONFIRM); over.ask("Apagar o alarme das 7h?")
        assertEquals(2, windows().size)
        assertEquals("o robô está no painel, uma vez só", View.GONE, windows()[0].visibility); assertEquals(1, all(windows()[1]).filterIsInstance<GhostPill>().size)
        all(windows()[1]).filterIsInstance<Button>().first { it.text == "Confirmar" }.performClick()
        assertEquals(listOf("confirmo"), touched)
        over.show(GhostState.THINKING)
        assertEquals(1, windows().size); assertTrue(all(windows()[0]).none { it is Button })
        all(windows()[0]).filterIsInstance<GhostPill>().single().performClick()
        assertEquals("THINKING", touched.last())
    }

    private fun answer(text: String, intent: String = "day", route: Response.Route = Response.Route.TOOL) = Response("1", route, text, intent, 1.0, null, null, null, null, 0, null)
    private val news = "• Governo anuncia plano para a Amazônia e o Cerrado (Agência Brasil, hoje às 06:10)\n• Conferência do clima termina com acordo global (Agência Brasil e ONU News, ontem às 20:00)"

    @Test fun onlyAnswersWorthReadingBecomeACard() {
        assertEquals("Notícias", GhostOverlay.heading(answer(news)))
        assertEquals("Notícias", GhostOverlay.heading(answer("2 de 5. Conferência termina (ONU News, hoje às 08:00)")))
        assertEquals("Tempo", GhostOverlay.heading(answer("Hoje em Campinas (SP): sol. Fonte: MET Norway, atualizado hoje às 06:00.")))
        assertEquals("Seu dia", GhostOverlay.heading(answer("Bom dia. Seu dia, terça.")))
        assertNull(GhostOverlay.heading(answer("Essa é a primeira.")))
        assertNull(GhostOverlay.heading(answer("Abrindo o WhatsApp.", "device")))
        val long = "Uma resposta comprida o bastante para valer a pena ler, e não só ouvir de passagem."
        assertEquals("Resposta", GhostOverlay.heading(answer(long, "general", Response.Route.KNOWLEDGE)))
        for (r in listOf(Response.Route.MEMORY, Response.Route.CLARIFY, Response.Route.REFUSE, Response.Route.ERROR)) assertNull("$r", GhostOverlay.heading(answer(long, "general", r)))
    }

    @Test fun theCardStaysWhileSpokenAndLeavesByItself() {
        ShadowSettings.setCanDrawOverlays(true)
        val main = shadowOf(Looper.getMainLooper())
        over.show(GhostState.THINKING); over.result("Notícias", news)
        assertEquals(2, windows().size)
        over.show(GhostState.RESPONDING); main.idleFor(Duration.ofSeconds(40))
        assertEquals("enquanto fala, fica", 2, windows().size)
        all(windows()[1]).filterIsInstance<Button>().first { it.text == "Próxima" }.performClick()
        assertEquals(listOf("próxima notícia"), touched)
        over.show(GhostState.DONE); over.show(GhostState.IDLE); main.idleFor(Duration.ofSeconds(11))
        assertTrue(over.reading())
        main.idleFor(Duration.ofSeconds(2))
        assertFalse(over.reading()); assertEquals(1, windows().size)
        over.result("Tempo", "Hoje em Campinas: sol. Fonte: MET Norway."); over.show(GhostState.THINKING)
        assertEquals("um pedido novo tira o cartão anterior", 1, windows().size)
    }

    private fun lp(v: View) = v.layoutParams as WindowManager.LayoutParams
    private fun texts(v: View) = all(v).filterIsInstance<android.widget.TextView>().filter { it.isShown }.map { it.text.toString() }
    private fun drawn(name: String): View {
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(400))
        val card = windows()[1]; val p = lp(card)
        card.measure(View.MeasureSpec.makeMeasureSpec(p.width, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(p.height, View.MeasureSpec.EXACTLY))
        card.layout(0, 0, p.width, p.height)
        System.getenv("ELX_FOTOS")?.let { dir ->
            val pic = android.graphics.Bitmap.createBitmap(card.width, card.height, android.graphics.Bitmap.Config.ARGB_8888)
            card.draw(android.graphics.Canvas(pic))
            java.io.File(dir, "$name.png").outputStream().use { pic.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
        }
        return card
    }
    private fun draft(text: String) = tech.elonext.ai.core.Asked::class.java.declaredConstructors.single { it.parameterCount == 5 }.apply { isAccessible = true }
        .newInstance(tech.elonext.ai.core.Asked.Kind.DEVICE, "Confirma $text?", Long.MAX_VALUE, Any(), arrayOf("Contato A", "WhatsApp", text)) as tech.elonext.ai.core.Asked
    private val sky = tech.elonext.ai.knowledge.DayNews.Weather::class.java.declaredConstructors.single().apply { isAccessible = true }
        .newInstance("Itajaí (SC)", "sol entre nuvens", java.time.LocalDate.now(), 20, 30, 1.2, 23, System.currentTimeMillis(), 24, 82, 18, false, listOf(intArrayOf(19, 23), intArrayOf(20, 22), intArrayOf(21, 21))) as tech.elonext.ai.knowledge.DayNews.Weather

    @Test @org.robolectric.annotation.GraphicsMode(org.robolectric.annotation.GraphicsMode.Mode.NATIVE) @Config(sdk = [36], qualifiers = "w393dp-h851dp-xhdpi") fun thePanelTakesAFifthOfTheScreenAndEverythingFits() {
        ShadowSettings.setCanDrawOverlays(true)
        val dp = app.resources.displayMetrics.density
        over.show(GhostState.CONFIRM)
        val open = mapOf<String, () -> Unit>("rascunho" to { over.ask(draft("Texto de teste. ".repeat(60))) }, "curto" to { over.ask(draft("Texto de teste")) }, "clima" to { over.result("Tempo", "x", sky) }, "noticias" to { over.result("Notícias", news) })
        for ((name, f) in open) {
            f(); val card = drawn(name); val p = lp(card)
            assertTrue("$name: ${p.height / dp}", p.height / dp <= 851 * .2 + 1); assertTrue("$name: ${p.width / dp}", p.width / dp <= 393 * .94 + 1)
            assertEquals("$name escurece ou toma o resto da tela", 0, p.flags and WindowManager.LayoutParams.FLAG_DIM_BEHIND); assertTrue(p.flags and WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL != 0)
            assertTrue("$name rouba o foco", p.flags and WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE != 0)
            val touch = all(card).filter { it is Button || it is android.widget.ImageView && it.hasOnClickListeners() }; assertTrue(name, touch.isNotEmpty())
            if (name == "clima" || name == "noticias") assertEquals("$name sem o X", 1, touch.count { it.contentDescription == "Fechar" })
            for (b in touch) {
                val at = android.graphics.Rect(); assertTrue("$name ${b.contentDescription}", b.getGlobalVisibleRect(at) && at.height() / dp >= 47.5 && at.width() / dp >= 47.5)
                if (b is Button) assertTrue("$name ${b.text} cortado", b.layout.getEllipsisCount(0) == 0 && b.layout.getLineWidth(0) <= b.width - b.paddingLeft - b.paddingRight)
            }
        }
    }

    @Test @Config(sdk = [36], qualifiers = "w393dp-h851dp-xhdpi") fun aDraftShowsWhoWhereAndTheWholeTextAndAnswersOnce() {
        ShadowSettings.setCanDrawOverlays(true)
        val text = "Texto de teste. ".repeat(60).trim()
        over.show(GhostState.CONFIRM); over.ask(draft(text))
        val t = texts(windows()[1]); assertTrue("$t", t.containsAll(listOf("Enviar para Contato A", "WhatsApp · Posso enviar?", text, "Enviar", "Editar", "Cancelar")))
        all(windows()[1]).filterIsInstance<Button>().first { it.text == "Editar" }.performClick()
        val field = all(windows()[1]).filterIsInstance<android.widget.EditText>().single(); assertEquals(text, field.text.toString())
        assertEquals("sem foco não há teclado", 0, lp(windows()[1]).flags and WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE)
        over.show(GhostState.IDLE); assertEquals("o que está sendo escrito não some", 2, windows().size)
        field.setText("Outro texto"); all(windows()[1]).filterIsInstance<Button>().first { it.text == "Revisar" }.performClick()
        assertEquals("editar não envia", listOf("editado: Outro texto"), touched); assertEquals(1, windows().size)
    }

    @Test @Config(sdk = [36], qualifiers = "w393dp-h851dp-xhdpi", fontScale = 2f) fun hugeLettersOfferTheAppInsteadOfCuttingTheQuestion() = small()
    @Test @Config(sdk = [36], qualifiers = "w851dp-h393dp-land-xhdpi") fun aLowScreenOffersTheAppInsteadOfCuttingTheQuestion() = small()
    private fun small() {
        ShadowSettings.setCanDrawOverlays(true)
        over.show(GhostState.CONFIRM); over.ask(draft("Texto de teste"))
        val b = all(windows()[1]).filterIsInstance<Button>().single(); assertEquals("Abrir para revisar", b.text.toString())
        b.performClick(); assertEquals(MainActivity::class.java.name, shadowOf(app).nextStartedActivity.component!!.className); assertTrue(touched.isEmpty())
    }

    @Test fun theWeatherCardSaysOnlyWhatTheSourceTold() {
        ShadowSettings.setCanDrawOverlays(true)
        over.show(GhostState.RESPONDING); over.result("Tempo", "x", sky)
        val t = texts(windows()[1]).joinToString("\n")
        for (w in listOf("Itajaí (SC)", "24°", "Mín. 20°  Máx. 30°", "Umidade 82%", "Vento 18 km/h", "Chuva 1,2 mm", "19h 23°", "MET Norway", "Previsão de hoje")) assertTrue("$w em $t", t.contains(w))
        assertFalse(t, t.contains("Sensação"))
    }

    @Test fun theDemonstrationEndsByItselfAndLeavesNothing() {
        ShadowSettings.setCanDrawOverlays(true)
        GhostOverlay.demonstrate(app, null)
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(1)); assertEquals(1, windows().size)
        over.show(GhostState.LISTENING); assertEquals("a cápsula real espera a demonstração", 1, windows().size)
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(120))
        assertFalse(GhostOverlay.demonstrating()); assertEquals(0, windows().size)
    }
}
