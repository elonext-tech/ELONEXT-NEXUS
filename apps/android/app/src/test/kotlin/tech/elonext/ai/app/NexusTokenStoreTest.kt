package tech.elonext.ai.app

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import javax.crypto.SecretKey
import javax.crypto.spec.SecretKeySpec
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** O Keystore do aparelho é trocado por uma chave comum; o que se prova é a conta não cair quando ele falha. */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class)
class NexusTokenStoreTest {
    private class Keystore { var key: SecretKey? = null; var failures = 0; var made = 0; var time = 1000L }
    private val keystore = Keystore()
    private fun store() = object : NexusTokenStore(ApplicationProvider.getApplicationContext()) {
        override fun key(create: Boolean): SecretKey? {
            if (keystore.failures > 0) { keystore.failures--; throw java.security.ProviderException("Keystore ocupado") }
            if (keystore.key == null && create) keystore.key = SecretKeySpec(ByteArray(16) { (++keystore.made).toByte() }, "AES")
            return keystore.key
        }
        override fun forgetKey() { keystore.key = null }
        override fun now() = keystore.time
    }

    @Test fun `falha passageira ao abrir nao desconecta a conta`() {
        store().save("nxd_a"); keystore.failures = 1
        val s = store()
        assertNull(s.load()); assertNull("sem insistir a cada pergunta", s.load())
        keystore.time += 3001; assertEquals("nxd_a", s.load())
    }

    @Test fun `falha ao gravar tenta de novo e a conta continua depois de reabrir`() {
        store().save("nxd_a"); keystore.failures = 1
        store().save("nxd_b")
        assertEquals("nxd_b", store().load())
    }

    @Test fun `sair apaga a credencial`() {
        val s = store(); s.save("nxd_a"); s.save(null)
        assertNull(store().load())
    }
}
