package tech.elonext.ai.app

import android.app.Application
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.view.ViewGroup
import android.widget.ScrollView
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import tech.elonext.ai.design.Navigation

/**
 * Every screen of the app is really built and drawn, on the computer: it proves that no screen was lost and that none
 * breaks. It is not a phone. With ELONEXT_TELAS=folder the drawings are kept as pictures.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = Application::class, qualifiers = "w393dp-h851dp-xhdpi")
class ScreensTest {
    private val out = System.getenv("ELONEXT_TELAS")?.let { File(it).apply { mkdirs() } }

    @Test fun everyScreenOpens() {
        val app = RuntimeEnvironment.getApplication()
        app.applicationInfo.nativeLibraryDir = app.cacheDir.path   // no engine here: the screens say so
        app.getSharedPreferences("elonext", 0).edit().putBoolean("setup_done", true).commit()
        val c = Robolectric.buildActivity(MainActivity::class.java).setup()
        val a = c.get()
        for ((n, s) in (Navigation.screens() + Navigation.SETUP).distinct().withIndex()) {
            a.show(s)
            repeat(6) { Thread.sleep(40); shadowOf(android.os.Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(300)) }
            val root = a.window.decorView
            assertTrue(s, texts(root).isNotEmpty())
            picture(root, "%02d-%s".format(n, s))
        }
    }

    /**
     * What TextContrastCheck and SpeakableTextPresentCheck of Google's Accessibility Test Framework (Apache-2.0) look for, adapted
     * to the views themselves, without the library: see THIRD_PARTY_NOTICES.md. The background is the commonest colour drawn behind
     * the words. TalkBack itself was not used.
     */
    @Test fun everyControlHasANameAndEveryTextCanBeRead() {
        val app = RuntimeEnvironment.getApplication()
        app.applicationInfo.nativeLibraryDir = app.cacheDir.path
        app.getSharedPreferences("elonext", 0).edit().putBoolean("setup_done", true).commit()
        val a = Robolectric.buildActivity(MainActivity::class.java).setup().get()
        val silent = sortedSetOf<String>(); val faint = sortedSetOf<String>(); var seen = 0
        for (s in Navigation.screens().distinct()) {
            a.show(s)
            repeat(6) { Thread.sleep(40); shadowOf(android.os.Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(300)) }
            val root = a.window.decorView
            val b = Bitmap.createBitmap(root.width, root.height, Bitmap.Config.ARGB_8888); root.draw(Canvas(b))
            each(root) { v ->
                if (v.isClickable && v.contentDescription.isNullOrBlank() && texts(v).isEmpty() && (v as? android.widget.EditText)?.hint.isNullOrBlank()) silent += "$s: ${v.javaClass.simpleName}"
                if (v is android.widget.TextView && v.text.isNotBlank() && v.isEnabled) contrast(v, b)?.let { seen++; if (it < (if (large(v)) 3.0 else 4.5) - 0.01) faint += "$s: \"${v.text.toString().take(40)}\" %.2f".format(java.util.Locale.ROOT, it) }
            }
            b.recycle()
        }
        assertTrue("só $seen textos medidos", seen > 100)
        assertEquals("controles sem nome", emptySet<String>(), silent)
        assertEquals("textos apagados", emptySet<String>(), faint)
    }

    private fun each(v: View, f: (View) -> Unit) { if (v.visibility != View.VISIBLE || v.alpha < 1f) return; f(v); if (v is ViewGroup) for (i in 0 until v.childCount) each(v.getChildAt(i), f) }
    private fun large(t: android.widget.TextView): Boolean { val dp = t.textSize / t.resources.displayMetrics.density; return dp >= 18f || dp >= 14f && t.typeface?.isBold == true }
    private fun contrast(t: android.widget.TextView, b: Bitmap): Double? {
        val at = android.graphics.Rect()
        if (!t.getGlobalVisibleRect(at) || at.width() < 8 || at.height() < 8 || at.right > b.width || at.bottom > b.height) return null
        val px = IntArray(at.width() * at.height()); b.getPixels(px, 0, at.width(), at.left, at.top, at.width(), at.height())
        val back = px.toList().groupingBy { it }.eachCount().maxBy { it.value }.key
        val fore = androidx.core.graphics.ColorUtils.compositeColors(t.currentTextColor, back or 0xFF000000.toInt())
        return androidx.core.graphics.ColorUtils.calculateContrast(fore, back or 0xFF000000.toInt())
    }

    /** A long category name shrinks in the bar instead of losing letters, and the next short one is back to full size. */
    @Test fun theBarNeverCutsATitle() = titlesFit(20f)

    @Test @Config(qualifiers = "w320dp-h640dp-xhdpi") fun theBarNeverCutsATitleOnANarrowPhone() = titlesFit(16f)

    private fun titlesFit(least: Float) {
        val app = RuntimeEnvironment.getApplication()
        app.applicationInfo.nativeLibraryDir = app.cacheDir.path
        app.getSharedPreferences("elonext", 0).edit().putBoolean("setup_done", true).commit()
        val a = Robolectric.buildActivity(MainActivity::class.java).setup().get()
        val sp = android.util.TypedValue.applyDimension(android.util.TypedValue.COMPLEX_UNIT_SP, 1f, a.resources.displayMetrics)
        for (s in listOf(Navigation.HELP, Navigation.DEVICE, Navigation.COMMANDS, Navigation.PRIVACY, Navigation.HELP)) {
            a.show(s)
            repeat(4) { Thread.sleep(30); shadowOf(android.os.Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(300)) }
            val t = title(a.window.decorView, s)!!
            assertEquals("$s perdeu letras em ${t.textSize / sp}sp", 0, t.layout.getEllipsisCount(0))
            assertTrue("$s não cabe", t.layout.getLineWidth(0) <= t.width && t.layout.height <= t.height)
            assertTrue("$s ficou em ${t.textSize / sp}sp", t.textSize / sp >= (if (s == Navigation.HELP) 22f else least) - 0.01f)
        }
    }

    private fun title(v: View, s: String): android.widget.TextView? = when {
        v is android.widget.TextView && v.text.toString() == s && v.ellipsize != null -> v
        v is ViewGroup -> (0 until v.childCount).firstNotNullOfOrNull { title(v.getChildAt(it), s) }
        else -> null
    }

    /** The first run: every step opens, and what is typed and chosen there is what the app uses afterwards. */
    @Test fun theFirstRunIsAppliedAndSaved() {
        val app = RuntimeEnvironment.getApplication()
        app.applicationInfo.nativeLibraryDir = app.cacheDir.path
        val prefs = Core.get(app).prefs   // the one the app reads: Core lives as long as the process
        prefs.edit().clear().commit()
        val a = Robolectric.buildActivity(MainActivity::class.java).setup().get()
        fun settle() = repeat(4) { Thread.sleep(40); shadowOf(android.os.Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(300)) }
        fun tap(name: String) { settle(); val v = clickable(a.window.decorView, name); assertTrue("falta $name em ${texts(a.window.decorView)}", v != null); v!!.performClick(); settle() }
        fun type(hint: String, t: String) { settle(); val e = fields(a.window.decorView).first { it.hint.toString().startsWith(hint) }; e.setText(t) }
        val core0 = Core.get(app)
        settle(); picture(a.window.decorView, "p1"); assertTrue(texts(a.window.decorView).contains("Olá, eu sou Dante.")); tap("Continuar sem conectar")
        picture(a.window.decorView, "p2"); for (t in listOf("Microfone", "Notificações", "Exibir sobre outros apps", "Segundo plano")) assertTrue(t, t in texts(a.window.decorView))
        tap("Continuar"); picture(a.window.decorView, "p3")
        val hears = core0.voice().howCalled("Dante").isNotEmpty()
        assertEquals("promete um nome que não ouve", hears, texts(a.window.decorView).any { it.startsWith("Diga “Dante”") }); assertTrue((if (hears) "Testar chamado" else "Gravar “Dante”") in texts(a.window.decorView))
        tap("Concluir sem ativar")
        assertTrue(prefs.getBoolean("setup_done", false)); assertTrue("DANTE" in texts(a.window.decorView)); assertTrue("responde em voz alta sem ninguém ligar", core0.voice().spokenAnswers())
        // The details left the first run and stayed where they always were.
        a.show("Personalidade"); type("Nome do assistente", "Lia"); type("Como me chamar", "Ana"); type("Tratamentos", "chefe, minha rainha"); tap("Salvar personalidade")
        a.show("Pesquisa online"); type("Sua cidade", "Recife"); tap("Salvar cidade"); tap("Clima e notícias no \"Bom dia\"")
        val core = Core.get(a)
        assertEquals("Ana", core.ai.personality().ownerTreatment)
        assertEquals("Lia", core.ai.personality().assistantName)
        assertEquals(listOf("chefe", "minha rainha"), core.ai.personality().treatments)
        assertEquals("Recife", core.ai.day.city()); assertTrue(core.ai.day.online())
        assertEquals("o nome dado também acorda", "Lia, Dante, Elonext, IT, Jarvis, Javis", prefs.getString("voice_wake", null))
        assertTrue(prefs.getBoolean("setup_done", false))
        // The backup carries these choices to another phone, and never changes what was already chosen there.
        val copy = Personal.pack(core, tech.elonext.ai.memory.Backup(core.ai).exportJson())
        assertTrue("access never travels", !copy.contains("models_dir") && !copy.contains("owner_lock"))
        prefs.edit().clear().putString("voice_wake", "jarvis").commit()
        core.ai.setPersonality(tech.elonext.ai.context.Personality())
        assertTrue(Personal.unpack(core, copy))
        assertEquals("Lia", core.ai.personality().assistantName)
        assertEquals("jarvis", prefs.getString("voice_wake", null))
        prefs.edit().putBoolean("setup_done", true).commit()
    }

    /** Going back, or out to a permission screen, never leaves the setup behind. */
    @Test fun theSetupStaysInItsStepWhenLeft() {
        val app = RuntimeEnvironment.getApplication()
        app.applicationInfo.nativeLibraryDir = app.cacheDir.path
        val core = Core.get(app)
        core.prefs.edit().clear().commit()
        val a = Robolectric.buildActivity(MainActivity::class.java).setup().get()
        fun settle() = repeat(4) { Thread.sleep(40); shadowOf(android.os.Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(300)) }
        fun tap(name: String) { settle(); val v = clickable(a.window.decorView, name); assertTrue("falta $name em ${texts(a.window.decorView)}", v != null); v!!.performClick(); settle() }
        tap("Continuar sem conectar"); tap("Voltar"); tap("Continuar sem conectar")
        assertEquals("sem nome novo, as palavras não mudam", tech.elonext.ai.voice.WakeWord.names(null), tech.elonext.ai.voice.WakeWord.names(core.prefs.getString("voice_wake", null)))
        tap("Configurar outros acessos")
        a.onBackPressed(); settle()
        assertTrue("volta ao mesmo passo: ${texts(a.window.decorView)}", texts(a.window.decorView).contains("Autorize o necessário."))
        core.prefs.edit().putBoolean("setup_done", true).commit()
    }

    private fun clickable(v: View, name: String): View? = when {
        v.visibility != View.VISIBLE -> null
        v is android.widget.TextView && v.isClickable && v.text.toString() == name -> v
        v is ViewGroup -> (0 until v.childCount).firstNotNullOfOrNull { clickable(v.getChildAt(it), name) }
        else -> null
    }

    private fun fields(v: View): List<android.widget.EditText> = when (v) {
        is android.widget.EditText -> listOf(v)
        is ViewGroup -> (0 until v.childCount).flatMap { fields(v.getChildAt(it)) }
        else -> emptyList()
    }

    private fun texts(v: View): List<String> = when {
        v.visibility != View.VISIBLE -> emptyList()
        v is android.widget.TextView -> listOf(v.text.toString()).filter { it.isNotBlank() }
        v is ViewGroup -> (0 until v.childCount).flatMap { texts(v.getChildAt(it)) }
        else -> emptyList()
    }

    private fun picture(v: View, name: String) {
        val dir = out ?: return
        val b = Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888)
        v.draw(Canvas(b))
        File(dir, java.text.Normalizer.normalize(name, java.text.Normalizer.Form.NFD).replace(Regex("[^A-Za-z0-9-]+"), "-").trim('-') + ".png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
}
