package tech.elonext.ai.app

import android.app.Application
import android.app.Notification
import android.app.PendingIntent
import android.app.RemoteInput
import android.content.ComponentName
import android.content.Intent
import android.provider.Settings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import tech.elonext.ai.agent.DeviceCommands
import tech.elonext.ai.agent.Notices

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28, 36], application = Application::class)
class RestrictedAccessTest {
    private val app: Application get() = RuntimeEnvironment.getApplication()
    private val device by lazy { AndroidDevice(app) }

    @Before fun front() { MainActivity.visible = true }

    private fun run(said: String): DeviceCommands.Result = device.execute(DeviceCommands.parse(said), null)

    @Test fun specialAccessesOpenTheirExplanationFirst() {
        for (said in listOf("lê minhas notificações", "rola a tela para baixo")) {
            assertFalse(said, run(said).ok)
            val opened = shadowOf(app).nextStartedActivity
            assertEquals(MainActivity::class.java.name, opened.component?.className)
            assertEquals(PermissionCenter.SCREEN, MainActivity.screenFor(opened))
        }
    }

    @Test fun anotherAppsServiceIsNotMistakenForOurs() {
        val c = app.contentResolver
        Settings.Secure.putString(c, "enabled_notification_listeners", "com.outro/com.outro.Leitor:null")
        Settings.Secure.putString(c, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES, "com.outro/tech.elonext.ai.app.ScreenTouch")
        assertFalse(NoticeReader.allowed(app)); assertFalse(ScreenTouch.allowed(app))
        Settings.Secure.putString(c, "enabled_notification_listeners", "com.outro/com.outro.Leitor:" + NoticeReader.name(app).flattenToString())
        Settings.Secure.putString(c, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES, ComponentName(app, ScreenTouch::class.java).flattenToShortString())
        assertTrue(NoticeReader.allowed(app)); assertTrue(ScreenTouch.allowed(app))
        assertTrue("ligado, mas o Android ainda não conectou", run("rola a tela para baixo").text.contains("ainda não ligou"))
    }

    /** A message as WhatsApp posts it: with a free-form "Responder" that goes back to the app that posted it. */
    private fun post(reader: NoticeReader, id: Int, who: String, text: String) {
        val back = PendingIntent.getBroadcast(app, id, Intent("resposta.$id").setPackage(app.packageName), PendingIntent.FLAG_MUTABLE)
        val n = Notification.Builder(app, "c").setSmallIcon(android.R.drawable.ic_dialog_email).setContentTitle(who).setContentText(text).setCategory(Notification.CATEGORY_MESSAGE)
            .addAction(Notification.Action.Builder(null as android.graphics.drawable.Icon?, "Responder", back).addRemoteInput(RemoteInput.Builder("texto").build()).build()).build()
        shadowOf(reader).addActiveNotification("com.whatsapp", id, n)
    }

    @Test fun readsPeopleHidesCodesAndAnswersOnlyTheChosenOne() {
        Settings.Secure.putString(app.contentResolver, "enabled_notification_listeners", NoticeReader.name(app).flattenToString())
        val reader = Robolectric.buildService(NoticeReader::class.java).create().get().also { it.onListenerConnected() }
        try {
            post(reader, 1, "Ana", "vamos almoçar?"); post(reader, 2, "Loja", "Use 482913 para entrar. Não compartilhe")
            val read = run("resume minhas notificações"); assertTrue(read.text, read.ok && read.text.contains("vamos almoçar?")); assertFalse("código lido", read.text.contains("482913"))
            assertTrue("nada sai só por ler", shadowOf(app).broadcastIntents.none { it.action.orEmpty().startsWith("resposta.") })
            val command = DeviceCommands.parse("responde a Ana dizendo que já vou"); assertEquals(DeviceCommands.Kind.REPLY, command.kind); assertTrue("responder pede confirmação", command.sensitive)
            val one = Notices.toReply(NoticeReader.items(app), "Ana")!!; assertTrue(NoticeReader.reply(app, one.key, one.who, "já vou").ok); shadowOf(android.os.Looper.getMainLooper()).idle()
            val sent = shadowOf(app).broadcastIntents.filter { it.action.orEmpty().startsWith("resposta.") }; assertEquals(listOf("resposta.1"), sent.map { it.action })
            assertEquals("já vou", RemoteInput.getResultsFromIntent(sent[0]).getCharSequence("texto").toString())
            assertEquals("código não aceita resposta", null, Notices.toReply(NoticeReader.items(app), "Loja"))
        } finally { reader.onListenerDisconnected() }
    }
}
