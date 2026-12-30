package tech.elonext.ai.app

import android.app.Application
import android.content.pm.PackageManager
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import tech.elonext.ai.design.Navigation

/** Instalação limpa: nenhuma tela oferece baixar ou instalar algo, nada sabe baixar e o aplicativo não pode instalar outro (ordem do dono, 30/12/2026). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class, qualifiers = "w393dp-h851dp-xhdpi")
class NoDownloadsTest {
    private val offers = Regex("""(?<!\p{L})(baix(e|ar|ando)|downloads?|instal(ar|e)|pacotes? (de|opcion|voz))(?!\p{L})""", RegexOption.IGNORE_CASE)
    private fun texts(v: View): List<String> = (if (v is TextView) listOf(v.text.toString()) else emptyList()) + (if (v is ViewGroup) (0 until v.childCount).flatMap { texts(v.getChildAt(it)) } else emptyList())
    private fun folds(v: View): List<View> = (if (v.hasOnClickListeners() && v.contentDescription?.endsWith(", fechado") == true) listOf(v) else emptyList()) + (if (v is ViewGroup) (0 until v.childCount).flatMap { folds(v.getChildAt(it)) } else emptyList())
    private fun settle() = repeat(3) { Thread.sleep(20); shadowOf(android.os.Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(300)) }

    private fun core(): Core { val app = RuntimeEnvironment.getApplication(); app.applicationInfo.nativeLibraryDir = app.cacheDir.path; return Core.get(app) }

    @Test fun noScreenOffersToFetchOrInstallAnything() {
        val core = core()
        core.prefs.edit().putBoolean("setup_done", true).commit()
        val a = Robolectric.buildActivity(MainActivity::class.java).setup().get()
        val screens = (Navigation.screens() + Navigation.SETUP).distinct()
        assertTrue("$screens", screens.size > 20)
        val whole = core.context.assets.list("modelos").orEmpty().isNotEmpty()   // a compilação de teste não traz os modelos: aí, e só aí, a tela diz que a instalação está incompleta
        val found = screens.flatMap { s -> a.show(s); settle(); folds(a.window.decorView).forEach { it.performClick() }; settle(); texts(a.window.decorView).filter { offers.containsMatchIn(if (whole) it else it.replace(DAMAGED, "")) }.map { "$s: $it" } }
        assertEquals(emptyList<String>(), found)
    }

    /** Com os modelos dentro do aplicativo (apps/android/tools/release/completar.py), e sem rede: tudo o que é local fica pronto sozinho. Sem eles, é pulado. */
    @Test fun aCleanInstallIsWholeWithoutTheNetwork() {
        val core = core()
        val inside = core.context.assets.list("modelos").orEmpty()
        org.junit.Assume.assumeTrue("esta compilação não traz os modelos", inside.isNotEmpty())
        for (i in 0 until 600) { if (!core.factory.busy()) break; Thread.sleep(50) }
        for (id in listOf("silero-vad-v5", "ocr-ppocr-latin", "face-owner-yunet-sface-int8", "supertonic-3-compacto", "campplus-sv-en-16k", "sounds-ced-tiny-int8", "vision-objects-yolox-tiny", "vision-hands-mediapipe", "vision-body-mediapipe")) {
            val s = core.fullCatalog.first { it.id == id }
            assertEquals(id, tech.elonext.ai.models.ModelInstaller.State.INSTALLED, core.installer.state(id)); assertTrue(id, core.installer.quickCheck(s))
        }
        val v = core.voice()
        assertTrue("TITAN", v.speechInstalled()); assertTrue("voz do dono", v.speakerInstalled()); assertTrue("sons", v.soundsInstalled())
        for (r in listOf("objects", "hands", "body")) assertTrue(r, SceneEyes.installed(core, r) != null)
        assertTrue("leitura", core.vision().ocrModel() != null); assertTrue("rosto", OwnerRecognition(core).model() != null)
    }

    private companion object { val DAMAGED = Regex("""vem dentro do aplicativo e não está aqui\. Instale de novo a versão oficial""") }

    @Test fun nothingKnowsHowToFetchAModel() {
        val core = core()
        for (s in core.fullCatalog) assertThrows(s.id, IOException::class.java) { core.installer.download(s, null) }
    }

    @Test fun theAppCannotInstallAnother() {
        val app = RuntimeEnvironment.getApplication()
        val asked = app.packageManager.getPackageInfo(app.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions.orEmpty()
        assertTrue(asked.none { it.contains("INSTALL_PACKAGES") || it.contains("UPDATE_PACKAGES") })
    }
}
