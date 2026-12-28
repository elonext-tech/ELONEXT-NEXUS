import tech.elonext.ai.knowledge.*;
import tech.elonext.ai.nexus.*;
import tech.elonext.nexus.*;
import com.sun.net.httpserver.HttpServer;
import java.io.*;
import java.net.InetSocketAddress;
import java.nio.file.*;
import java.util.*;
import java.util.function.Consumer;

/** Roda o adaptador contra a interface verdadeira do POCO. Sem framework: qualquer falha derruba com código 1. */
public class NexusCentralCheck {
    static String reply;
    static void that(boolean ok, String what) { if (!ok) throw new AssertionError(what); System.out.println("ok  " + what); }
    static CentralSource source(boolean ready, CentralSource.Answer a, boolean fails) {
        return new CentralSource() { public boolean ready() { return ready; } public Answer ask(String q, Consumer<String> p) throws IOException { if (fails) throw new IOException("fora"); return a; } };
    }
    public static void main(String[] x) throws Exception {
        Path fx = Paths.get(x[0]);
        HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        s.createContext("/", e -> { e.getRequestBody().readAllBytes(); byte[] b = reply.getBytes("UTF-8"); e.getResponseHeaders().add("Content-Type", "application/json"); e.sendResponseHeaders(200, b.length); e.getResponseBody().write(b); e.close(); }); s.start();
        NexusClient.TokenStore t = new NexusClient.TokenStore() { public String load() { return "nxd_x"; } public void save(String v) { } };
        NexusCentral c = new NexusCentral(new NexusClient("http://127.0.0.1:" + s.getAddress().getPort(), t, null, System::currentTimeMillis), () -> true);
        String known = Files.readString(fx.resolve("ask-knowledge.json"));
        reply = known; CentralSource.Answer a = c.ask("o que é fotossíntese?", null);
        that(a.pages.size() == 1 && a.pages.get(0).license.equals("CC BY-SA 4.0") && a.pages.get(0).date.equals("2026-10-02"), "fonte, licença e data chegam ao aplicativo"); that(!a.text.isEmpty(), "texto conferido é usado");
        reply = known.replaceAll("\"verified\"\\s*:\\s*true", "\"verified\":false"); that(c.ask("x", null).text.isEmpty(), "texto não conferido não é usado, só os trechos");
        reply = Files.readString(fx.resolve("ask-unavailable.json")); that(c.ask("x", null).pages.isEmpty(), "sem resposta vira lista vazia");
        reply = Files.readString(fx.resolve("ask-command.json")); that(c.ask("x", null).pages.isEmpty(), "comando vindo da rede nunca chega ao aparelho");
        that(!new NexusCentral(null, () -> false).ready(), "desligada pelo dono: nunca pronta");
        s.stop(0);
        CentralSource.Answer none = new CentralSource.Answer("", false, Collections.emptyList()), home = new CentralSource.Answer("casa", true, Collections.singletonList(new OnlineSource.Page("t", "x", "", "", "")));
        that(new CentralChain(source(true, home, false), source(true, a, false)).ask("q", null) == home, "a central de casa vem primeiro");
        that(new CentralChain(source(true, none, false), source(true, a, false)).ask("q", null) == a, "casa sem resposta: segue para a próxima");
        that(new CentralChain(source(true, home, true), source(true, a, false)).ask("q", null) == a, "casa com falha: segue para a próxima");
        that(new CentralChain(source(false, home, false), source(true, a, false)).ready(), "basta uma pronta"); that(!new CentralChain(source(false, home, false)).ready(), "nenhuma pronta");
        boolean threw = false; try { new CentralChain(source(true, null, true)).ask("q", null); } catch (IOException e) { threw = true; } that(threw, "todas falharam: IOException, como o contrato pede");
    }
}
