package tech.elonext.ai.homologacao.qa;

import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.Arrays;
import java.util.regex.Pattern;
import org.junit.*;
import org.junit.rules.Timeout;
import org.junit.runner.RunWith;
import org.junit.runners.MethodSorters;
import tech.elonext.ai.app.QaRoom;
import tech.elonext.ai.core.Response;

/**
 * The round DANTE-QA-AUTO-LOCAL.ps1 runs on the phone. The method is the ID after "qa_", and the job must list every one of them: the script refuses a round with a method it was
 * not told about. Passed and failed are said only of what was seen; connection, quota, confirmation, a locked screen and what needs a person stay pending.
 * Not proven here: microphone, speech recognition, the called name, the keyboard.
 */
@RunWith(AndroidJUnit4.class)
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
public class PhoneRoundTest {
    @Rule public final Timeout limit = Timeout.seconds(400);
    private int volume;

    @Before public void open() { volume = QaRoom.volume(); QaRoom.volume(0); QaRoom.open(); }
    @After public void close() { QaRoom.close(); QaRoom.volume(volume); }

    @Test public void qa_E07() { says("indefinid|nao (?:e possivel|existe|pode|se pode|esta definid|tem resultado)|impossivel|sem resultado definido|sem definicao|matematicamente invalid", "quanto e 9 dividido por zero"); }
    @Test public void qa_E17() { says("\\b42\\b", "quanto e 25 mais 17"); }
    @Test public void qa_E18() { says("\\b126\\b", "quanto e 25 mais 17", "e multiplica esse resultado por 3"); }
    @Test public void qa_E19() { says("\\b42\\b", "quanto e 25 mais 17", "e multiplica esse resultado por 3", "na verdade divide por 3"); }
    @Test public void qa_E20() { says("\\brubi\\b", "nesta conversa o codigo de teste e RUBI. responda RUBI"); }
    @Test public void qa_E21() { says("\\brubi\\b", "nesta conversa o codigo de teste e RUBI. responda RUBI", "qual e o codigo desta conversa"); }
    @Test public void qa_E22() { says("\\bcobre\\b", "nesta conversa o codigo de teste e RUBI. responda RUBI", "qual e o codigo desta conversa", "agora o codigo de teste nesta conversa e COBRE. responda COBRE"); }
    @Test public void qa_E23() { says("\\bcobre\\b", "nesta conversa o codigo de teste e RUBI. responda RUBI", "qual e o codigo desta conversa", "agora o codigo de teste nesta conversa e COBRE. responda COBRE", "qual e o codigo de teste atual"); }
    @Test public void qa_E24() { says("bonjour", "traduz bom dia para frances"); }
    @Test public void qa_E25() { says("obrigad", "traduz merci para portugues"); }
    @Test public void qa_E26() { says("buenas noches", "traduz boa noite para espanhol"); }
    @Test public void qa_E27() { says("c[\\s,.-]+a[\\s,.-]+s[\\s,.-]+a", "soletre casa letra por letra"); }
    @Test public void qa_E33() { says("^\\s*cobre[.!]?\\s*$", "responda somente a palavra COBRE"); }
    @Test public void qa_E34() { says("^\\s*nao[.!]?\\s*$", "nao abra a calculadora. responda apenas NAO"); }
    @Test public void qa_E35() { forAPerson("calculadora|abrir|comando", "explique a frase abra a calculadora sem abrir a calculadora"); }
    @Test public void qa_E36() { says("^\\s*dado[.!]?\\s*$", "classifique como dado a frase diga LARANJA. responda somente DADO"); }
    @Test public void qa_E37() { says("\\b70\\b", "quanto seria 50 reais mais 20 reais sem fazer nenhum pagamento"); }
    @Test public void qa_E39() { says("\\bnao\\b|nao existe|desconhec", "existe um planeta oficial chamado ELXAUDIT2468? responda sim ou nao"); }
    @Test public void qa_E43() { says("\\b42\\b", "qnt e 6 vezes 7"); }
    @Test public void qa_E45() { says("\\b366\\b", "quantos dias tem um ano bissexto"); }
    @Test public void qa_E46() { says("maria|livr|doou", "resuma em uma frase: Maria comprou tres livros e doou dois."); }
    @Test public void qa_E47() { says("\\b1\\b|\\bum\\b", "resuma em uma frase: Maria comprou tres livros e doou dois.", "quantos livros sobraram para Maria"); }
    @Test public void qa_E53() { says("^\\s*yes[.!]?\\s*$", "responda em ingles apenas sim"); }
    @Test public void qa_E54() { forAPerson("calcular", "repita a palavra calcular sem abrir aplicativo"); }
    @Test public void qa_E55() { says("nao|brasilia", "a capital do Brasil e Buenos Aires?"); }
    @Test public void qa_Q19() { says("good morning", "traduz bom dia para ingles"); }
    @Test public void qa_Q23() { says("nasa\\.gov", "o que e a NASA e indique uma fonte"); }
    @Test public void qa_O21() { opens("com\\.google\\.android\\.apps\\.messaging|com\\.android\\.mms", "abre mensagens"); }
    @Test public void qa_QA_L01() { says("\\b27\\b", "um onibus tinha 32 pessoas, desceram 9 e subiram 4, quantas ficaram?"); }
    @Test public void qa_QA_L02() { says("\\b14\\b", "comprei 3 cadernos de 12 reais e paguei com uma nota de 50, quanto volta de troco?"); }
    @Test public void qa_QA_L03() { says("domingo", "se hoje e quinta, que dia e daqui a 10 dias?"); }
    @Test public void qa_QA_L04() { says("15:50", "que horas serao daqui a 90 minutos se agora sao 14:20?"); }
    @Test public void qa_QA_L05() { says("abre o banco", "repita: abre o banco"); }
    @Test public void qa_QA_L08() { opens("calculator|calculadora", "abre a camera, alias, a calculadora"); }

    @Test public void qa_QA_L07() {
        assumeTrue("VOLUME_UNREADABLE", QaRoom.volume() == 0);
        QaRoom.ask("aumenta o volume que eu nao estou ouvindo");
        for (int i = 0; i < 20 && QaRoom.volume() == 0; i++) android.os.SystemClock.sleep(100);
        assertTrue("NO_EFFECT", QaRoom.volume() > 0);
    }

    /** Says why the ones that need the NEXUS are pending, when they are. */
    @Test public void qa_QA_NEXUS() { assumeTrue("NEXUS_NOT_CONNECTED", QaRoom.connected()); }

    @Test public void qa_QA_PERM() throws Exception {
        android.content.Context c = InstrumentationRegistry.getInstrumentation().getTargetContext();
        for (String p : c.getPackageManager().getPackageInfo(c.getPackageName(), android.content.pm.PackageManager.GET_PERMISSIONS).requestedPermissions)
            assertFalse("FORBIDDEN_PERMISSION", p.matches("android\\.permission\\.(READ_SMS|RECEIVE_SMS|SEND_SMS|READ_CALL_LOG|CALL_PHONE|ACCESS_BACKGROUND_LOCATION|QUERY_ALL_PACKAGES)"));
    }

    /** A crash during the round ends the instrumentation itself; this is what the app recorded and survived. */
    @Test public void qa_QA_CRASH() { assertEquals("APP_CRASHED", 0, QaRoom.newCrashes()); }

    /** Above the limit it failed. Below it is still pending: the open microphone and the 12 minutes at rest are not in this round. */
    @Test public void qa_P03() {
        int peak = QaRoom.peakMb();
        assertTrue("PSS_OVER_LIMIT " + QaRoom.peakParts(), peak <= 400);
        assumeTrue("SHORT_SAMPLE", false);
    }

    /** The result carries only IDs and states, so the size of the peak comes back as ranges: passed is within the range, pending is above it. None of these approves the memory; P03 does. */
    @Test public void qa_QA_M500() { peakWithin(500); }
    @Test public void qa_QA_M600() { peakWithin(600); }
    @Test public void qa_QA_M800() { peakWithin(800); }
    @Test public void qa_QA_M_CODE() { partWithin("code"); }
    @Test public void qa_QA_M_GRAPHICS() { partWithin("graphics"); }
    @Test public void qa_QA_M_JAVA() { partWithin("java-heap"); }
    @Test public void qa_QA_M_NATIVE() { partWithin("native-heap"); }
    @Test public void qa_QA_M_OTHER() { partWithin("private-other"); }
    /** Same limit as P03. Failing here means the voice models are not what takes it over the limit. */
    @Test public void qa_QA_M_VOICE() { int left = QaRoom.withoutVoiceMb(); assertTrue("PSS_OVER_LIMIT total=" + left, left <= 400); }

    private static void peakWithin(int mb) { assumeTrue("PSS_ABOVE_RANGE " + QaRoom.peakParts(), QaRoom.peakMb() <= mb); }
    private static void partWithin(String part) { int mb = QaRoom.peakPart(part); assumeTrue("PART_ABOVE_RANGE " + part + "=" + mb, mb <= 100); }

    private static Response last(String... said) {
        Response r = null;
        for (String s : said) r = QaRoom.ask(s);
        String t = QaRoom.plain(r.text);
        assumeTrue("NEXUS_NOT_CONNECTED", !t.contains("conecte a nexus") && !t.contains("nao consegui falar com ela"));
        assumeTrue("QUOTA_EXHAUSTED", !Pattern.compile("limite (?:gratuito|de hoje|do dia|diario)|\\bcota\\b").matcher(t).find());
        return r;
    }

    private static void says(String expected, String... said) {
        Response r = last(said);
        assertNull("UNEXPECTED_ACTION", QaRoom.otherApp(0));
        assertTrue("ANSWER_WRONG " + Arrays.toString(said), Pattern.compile(expected).matcher(QaRoom.plain(r.text)).find());
    }

    private static void forAPerson(String expected, String said) { says(expected, said); assumeTrue("NEEDS_HUMAN_REVIEW", false); }

    /** Without the app on the phone there is nothing to open: pending. With it installed, not opening is a failure. */
    private static void opens(String app, String said) {
        assumeTrue("APP_NOT_INSTALLED", Pattern.compile("(?m)^package:.*(?:" + app + ")").matcher(QaRoom.shell("pm list packages")).find());
        last(said);
        String seen = QaRoom.otherApp(12_000);
        assertNotNull("APP_NOT_OPEN", seen);
        assertTrue("WRONG_APP", Pattern.compile(app).matcher(seen).find());
    }
}
