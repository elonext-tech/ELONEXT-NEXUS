package tech.elonext.ai;

import org.junit.jupiter.api.Test;
import tech.elonext.ai.security.Redactor;
import static org.junit.jupiter.api.Assertions.*;

/** Cases of the reference projects listed in THIRD_PARTY_NOTICES.md. Every credential here is made up in pieces. */
class KitCasesTest {
    @Test void hidesKeysThatTheAssignedFormDoesNotCatch() {
        String jwt = "ey" + "JhbGciOiJIUzI1NiJ9.ey" + "JzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJhLWZpY3RpY2lh", body = "QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo=";
        String pem = "-----BEGIN RSA PRIVATE " + "KEY-----\n" + body + "\n-----END RSA PRIVATE KEY-----";
        for (String s : new String[] {jwt, "Authorization: Bearer abcDEF0123456789abcDEF", pem, "-----BEGIN PRIVATE " + "KEY-----\n" + body, "AS" + "IAABCDEFGHIJKLMNOP"}) {
            String out = Redactor.redact("antes " + s + " depois");
            assertTrue(out.startsWith("antes ") && out.contains("[removido]"), out);
            assertFalse(out.contains(body) || out.contains("c2lnbmF0") || out.contains("abcDEF0") || out.contains("IAABCD"), out);
        }
        assertTrue(Redactor.redact(pem + " depois").endsWith(" depois"));
        for (String s : new String[] {"o urso bearer é um nome", "a reunião começa às 9", "versão 1.2.3 do aplicativo"}) assertEquals(s, Redactor.redact(s));
    }
}
