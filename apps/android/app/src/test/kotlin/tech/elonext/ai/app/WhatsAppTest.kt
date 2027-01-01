package tech.elonext.ai.app

import android.app.Application
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ActivityInfo
import android.content.pm.ApplicationInfo
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.provider.ContactsContract.CommonDataKinds.Phone
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import tech.elonext.ai.agent.ChatPeople
import tech.elonext.ai.core.Asked
import tech.elonext.ai.core.Request

/** O WhatsApp pela voz, com uma agenda de teste (pessoas e números inventados): a conversa certa, nada enviado e nada guardado fora do celular. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class WhatsAppTest {
    private val app: Application = RuntimeEnvironment.getApplication()
    private lateinit var core: Core

    class Agenda : ContentProvider() {
        companion object { var rows = listOf<Array<Any?>>(); var asked = 0 }
        override fun onCreate() = true
        override fun query(u: Uri, p: Array<String>?, s: String?, a: Array<String>?, o: String?): Cursor { asked++; return MatrixCursor(p).apply { rows.forEach { addRow(it) } } }
        override fun getType(u: Uri): String? = null
        override fun insert(u: Uri, v: ContentValues?): Uri? = null
        override fun delete(u: Uri, s: String?, a: Array<String>?) = 0
        override fun update(u: Uri, v: ContentValues?, s: String?, a: Array<String>?) = 0
    }

    @Before fun open() {
        Agenda.rows = listOf(arrayOf(1L, "Pai", "(47) 90000-0001", 1), arrayOf(2L, "João Teste", "+55 47 90000-0002", 0), arrayOf(2L, "João Teste", "47 3000-0002", 0),
            arrayOf(3L, "Bia Teste", "90000-0003", 0))
        Robolectric.setupContentProvider(Agenda::class.java, "com.android.contacts")
        MainActivity.visible = true; shadowOf(app).checkActivities(true)     // as Android does: nobody to open it, exception
        core = Core.get(app); core.ai.setDeviceExecutor(AndroidDevice(app)); core.ai.newConversation()
    }
    @After fun close() { core.ai.dropQuestions(); WhatsApp.forget(app); core.prefs.edit().clear().commit(); core.ai.setDeviceExecutor(AndroidDevice(core.context)); MainActivity.visible = false }

    private fun install(vararg pkgs: String) = pkgs.forEach { p ->
        val main = ActivityInfo().apply { packageName = p; name = "$p.Main"; exported = true; nonLocalizedLabel = if (p == WhatsApp.PERSONAL) "WhatsApp" else "WhatsApp Business"; applicationInfo = ApplicationInfo().apply { packageName = p } }
        val at = android.content.ComponentName(p, main.name)
        shadowOf(app.packageManager).apply {
            installPackage(android.content.pm.PackageInfo().apply { packageName = p; applicationInfo = main.applicationInfo })
            addOrUpdateActivity(main)
            addIntentFilterForActivity(at, IntentFilter(Intent.ACTION_VIEW).apply { addCategory(Intent.CATEGORY_DEFAULT); addDataScheme("https"); addDataAuthority("wa.me", null) })
            addIntentFilterForActivity(at, IntentFilter(Intent.ACTION_MAIN).apply { addCategory(Intent.CATEGORY_LAUNCHER) })
        }
    }
    private fun on() { shadowOf(app).grantPermissions(android.Manifest.permission.READ_CONTACTS); app.getSharedPreferences("elonext", 0).edit().putBoolean("whatsapp_people", true).commit() }
    private fun say(t: String) = core.ai.handle(Request.text(t), null)
    private fun started(): Intent? { var last: Intent? = null; while (true) last = shadowOf(app).nextStartedActivity ?: return last }

    @Test fun `da conversa do pai ate a mensagem pronta, so por voz`() {
        install(WhatsApp.PERSONAL); on()
        assertNull("abrir um aplicativo não pergunta", say("abre o whatsapp").asked); assertEquals(WhatsApp.PERSONAL, started()?.`package` ?: WhatsApp.PERSONAL)
        val at = say("entra na conversa do meu pai")
        (started() ?: error(at.toString())).let { assertEquals("https://wa.me/5547900000001", it.dataString); assertEquals(WhatsApp.PERSONAL, it.`package`) }
        val q = say("pergunta se ele está bem")
        assertEquals("${q.text}", Asked.Kind.DEVICE, q.asked?.kind); assertTrue(q.text, "Pai, você está bem?" in q.text); assertNull("abriu antes do sim", started())
        val r = say("sim")
        assertEquals("https://wa.me/5547900000001?text=Pai%2C%20voc%C3%AA%20est%C3%A1%20bem%3F", started()!!.dataString)
        assertTrue(r.text, "preparada" in r.text && "Falta tocar em enviar" in r.text); assertFalse(r.text, "enviada" in r.text.lowercase())
    }

    @Test fun `desligado, sem permissao ou revogado, a agenda nao e lida`() {
        install(WhatsApp.PERSONAL); Agenda.asked = 0
        assertNull(WhatsApp.people(app))
        app.getSharedPreferences("elonext", 0).edit().putBoolean("whatsapp_people", true).commit(); assertNull("sem a permissão", WhatsApp.people(app))
        on(); assertEquals(3, WhatsApp.people(app).size); assertEquals(1, Agenda.asked)
        shadowOf(app).denyPermissions(android.Manifest.permission.READ_CONTACTS); assertNull("revogada", WhatsApp.people(app)); assertEquals(1, Agenda.asked)
        say("entra na conversa do João Teste no whatsapp"); assertFalse("não travou nem abriu a conversa sozinho", started()?.dataString.orEmpty().startsWith("https://wa.me/55"))
    }

    @Test fun `um numero por pessoa, com o pais, e numero sem DDD nao vira conversa`() {
        on(); val p = WhatsApp.people(app).associateBy { it.name }
        assertEquals("5547900000001", p["Pai"]!!.number); assertTrue(p["Pai"]!!.favorite)
        assertEquals("5547900000002", p["João Teste"]!!.number); assertNull(p["Bia Teste"]!!.number)
    }

    @Test fun `pessoal ou Business, o que foi dito, o escolhido ou o que existe`() {
        install(WhatsApp.BUSINESS); assertEquals("só há o Business", WhatsApp.BUSINESS, WhatsApp.app(app, null))
        install(WhatsApp.PERSONAL); assertEquals(WhatsApp.PERSONAL, WhatsApp.app(app, "whatsapp")); assertEquals(WhatsApp.BUSINESS, WhatsApp.app(app, "whatsapp business"))
        app.getSharedPreferences("elonext", 0).edit().putString("whatsapp_app", WhatsApp.BUSINESS).commit(); assertEquals(WhatsApp.BUSINESS, WhatsApp.app(app, null))
    }

    @Test fun `sem o WhatsApp instalado, diz isso`() {
        on(); say("entra na conversa do João Teste no whatsapp").let { assertTrue(it.text, "não está instalado" in it.text) }
        assertNull(started())
    }

    @Test fun `apelido fica no celular, vale no proximo pedido e sai ao desligar`() {
        install(WhatsApp.PERSONAL); on()
        // The Brazilian number of libphonenumber's tests (Apache-2.0), in the ways it is written there.
        for (n in listOf("031 2128-6979", "(31) 2128-6979", "+55 31 2128-6979", "+553121286979")) assertEquals(n, "553121286979", WhatsApp.whole(app, n))
        for (n in listOf("2128-6979", "12345", "", "abc")) assertNull(n, WhatsApp.whole(app, n))
        WhatsApp.nickname(app, "chefe", ChatPeople.Person("João Teste", "5547900000002", false))
        say("entra na conversa do chefe no whatsapp"); assertEquals("https://wa.me/5547900000002", started()!!.dataString)
        WhatsApp.forget(app); assertTrue(WhatsApp.nicknames(app).isEmpty()); assertFalse(WhatsApp.on(app))
    }

    private fun all(v: android.view.View): List<android.view.View> = listOf(v) + (if (v is android.view.ViewGroup) (0 until v.childCount).flatMap { all(v.getChildAt(it)) } else emptyList())

    @Test @Config(qualifiers = "w393dp-h1400dp-xhdpi") @org.robolectric.annotation.GraphicsMode(org.robolectric.annotation.GraphicsMode.Mode.NATIVE) fun `a tela liga, guarda o apelido e desliga`() {
        install(WhatsApp.PERSONAL, WhatsApp.BUSINESS); core.prefs.edit().putBoolean("setup_done", true).commit()
        val a = Robolectric.buildActivity(MainActivity::class.java).setup().get()
        fun texts(d: android.view.View = a.window.decorView) = all(d).filterIsInstance<android.widget.TextView>().map { it.text.toString() }
        fun shot(n: String) = System.getenv("ELONEXT_TELAS")?.let { dir -> val v = a.window.decorView; val b = android.graphics.Bitmap.createBitmap(v.width, v.height, android.graphics.Bitmap.Config.ARGB_8888); v.draw(android.graphics.Canvas(b)); java.io.File(dir, "$n.png").outputStream().use { b.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) } }
        a.show("Integrações"); shadowOf(android.os.Looper.getMainLooper()).idle(); shot("whatsapp-desligado")
        assertTrue("${texts()}", "Abrir a conversa certa" in texts()); assertFalse("Adicionar favorito" in texts())
        core.prefs.edit().putBoolean("whatsapp_people", true).commit(); on()
        WhatsApp.nickname(app, "meu pai", ChatPeople.Person("Pai", "5547900000001", true))
        a.show("Integrações"); shadowOf(android.os.Looper.getMainLooper()).idle(); shot("whatsapp-ligado")
        assertTrue("${texts()}", texts().containsAll(listOf("Adicionar favorito", "meu pai", "Pessoal", "Business", "Desligar e apagar")))
        assertTrue("o número não aparece na tela", texts().none { "90000" in it })
        a.finish()
    }
}
