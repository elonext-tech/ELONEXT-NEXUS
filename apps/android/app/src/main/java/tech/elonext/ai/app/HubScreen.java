package tech.elonext.ai.app;

import android.content.Intent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.Switch;
import android.widget.TextView;
import java.util.List;
import java.util.function.Consumer;
import tech.elonext.ai.agent.Proactive;
import tech.elonext.ai.design.Navigation;

/**
 * Ajustes and the hubs below it. The rows come from {@link Navigation#SECTIONS}; the switches read and write
 * the same settings as the detailed screens, and say what is missing instead of pretending to be on.
 */
final class HubScreen {
    private HubScreen() {}

    static int icon(String screen) {
        switch (screen) {
            case Navigation.AGENDA: return R.drawable.ic_calendar;
            case Navigation.TASKS: case "Biblioteca": case "Execuções": return R.drawable.ic_note;
            case Navigation.MEMORY: return R.drawable.ic_memory;
            case Navigation.APPS: case Navigation.MODULES: case "Ferramentas": return R.drawable.ic_modules;
            case Navigation.GHOST: return R.drawable.robot_line;
            case Navigation.MUSIC: return R.drawable.ic_music;
            case Navigation.STORAGE: return R.drawable.ic_model;
            case Navigation.NEXUS: return R.drawable.ic_wifi;
            case "Cópias": return R.drawable.ic_download;
            case "Permissões": return R.drawable.ic_shield;
            case "Personalidade": case Navigation.HELP: return R.drawable.ic_chat;
            case Navigation.MIND: return R.drawable.ic_note;
            case "Pesquisa online": return R.drawable.ic_search;
            case "Imagens": return R.drawable.ic_camera;
            case "Rotinas": return R.drawable.ic_repeat;
            case Navigation.COMMANDS: return R.drawable.ic_repeat;
            case "Casa inteligente": return R.drawable.ic_home;
            case "Meu rosto": case "Agentes": return R.drawable.ic_person;
            case Navigation.SPEECH: case WakeNamesScreen.SCREEN: case "Voz": case "Minha voz": case "Assistente do Android": return R.drawable.ic_mic;
            case Navigation.PRIVACY: case "Privacidade": case "Proteção": return R.drawable.ic_lock;
            case "Desempenho": return R.drawable.ic_gauge;
            case Navigation.DEVICE: case Updates.SCREEN: return R.drawable.ic_download;
            case PhoneTest.SCREEN: return R.drawable.ic_check;
            case Navigation.ABOUT: case "Diagnóstico": return R.drawable.ic_info;
            case "Integrações": return R.drawable.ic_modules;
            case "Aprendizado": case "Habilidades": return R.drawable.ic_check;
            default: return R.drawable.ic_settings;
        }
    }

    static View build(MainActivity a, Core core, String hub) {
        View[] root = new View[1];
        LinearLayout col = a.page(root);
        String intro = intro(hub, core.assistantName());
        if (Navigation.SETTINGS.equals(hub)) presence(a, core, col); else if (!intro.isEmpty()) Ui.intro(col, null, intro);
        if (Navigation.MODULES.equals(hub)) ready(a, core, col);
        if (Navigation.HELP.equals(hub)) {
            LinearLayout say = Ui.group(col, "Peça assim");
            String[][] ways = {{"acorda", "Apareço e começo a ouvir"}, {"manda uma mensagem", "Confirmo com você antes de enviar"}, {"como está o clima?", "Mostro a previsão no painel"},
                {"pode descansar", "Saio da tela e sigo esperando o nome"}, {"desliga o microfone", "Paro de ouvir"}};
            for (String[] w : ways) say.addView(Ui.listRow(a, R.drawable.ic_mic, core.assistantName() + ", " + w[0], w[1], (View) null, null));
            help(a, Ui.group(col, "Dúvidas comuns"));
        }
        for (Navigation.Section s : Navigation.of(hub)) {
            LinearLayout list = Ui.group(col, Navigation.HELP.equals(hub) ? "Mais ajuda" : s.name);
            rows(a, core, list, s.items);
            if (Navigation.SPEECH.equals(hub)) { if (s.name.isEmpty()) speech(a, core, list, col); else more(a, core, list); }
        }
        return root[0];
    }

    private static String intro(String hub, String name) {
        switch (hub) {
            case Navigation.SPEECH: return "Controle quando " + name + " ouve, fala e aparece.";
            case Navigation.MODULES: return "Peça por voz, escreva ou abra por aqui.";
            case Navigation.COMMANDS: return "O que já sei fazer e o que você me ensina.";
            case Navigation.MIND: return "De onde tiro respostas além do que já sei.";
            case Navigation.PRIVACY: return "Você controla seus acessos e informações.";
            case Navigation.DEVICE: return "Este aparelho, as versões e as suas cópias.";
            default: return "";
        }
    }

    /** Who the assistant is and whether it is listening now, on top of Ajustes. */
    private static void presence(MainActivity a, Core core, LinearLayout col) {
        LinearLayout top = Ui.row(a), words = Ui.stack(a);
        top.setPadding(0, Ui.dp(a, 18), 0, 0);
        android.widget.ImageView face = new android.widget.ImageView(a);
        face.setImageBitmap(RobotView.avatar(a));
        face.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        LinearLayout.LayoutParams fp = new LinearLayout.LayoutParams(Ui.dp(a, 52), Ui.dp(a, 52));
        fp.setMarginEnd(Ui.dp(a, 14));
        top.addView(face, fp);
        words.addView(Ui.label(a, core.assistantName()));
        words.addView(Ui.muted(a, listening(a)));
        top.addView(words, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        top.addView(toggle(a, "Segundo plano", listens(a), on -> listen(a, on)));
        col.addView(top);
    }

    /** What "Voz e segundo plano" turns on and off without opening another screen. */
    private static void speech(MainActivity a, Core core, LinearLayout list, LinearLayout col) {
        switchable(a, list, R.drawable.ic_bell, "Segundo plano", listening(a), listens(a), on -> listen(a, on), "Voz");
        list.addView(Ui.switchRow(a, R.drawable.ic_sound_off, "Modo silencioso", on -> on ? "Respondo só em texto" : "Falo quando você usa a voz", !core.voice().spokenAnswers(), on -> a.sound(!on)));
        calm(a, core, list);
        Ui.add(col, test(a, "Testar “" + core.assistantName() + "”", v -> a.show(PhoneTest.SCREEN)));
    }

    /** Wide as the main action of a screen, without its weight. */
    static android.widget.Button test(MainActivity a, String words, View.OnClickListener l) {
        android.widget.Button b = Ui.wide(a, R.drawable.ic_mic, words, l);
        b.setBackground(Ui.pressable(a, Ui.SOFT, Ui.SOFT_LINE)); b.setTextColor(Ui.TEXT);
        b.getCompoundDrawablesRelative()[0].setTint(Ui.TEXT);
        return b;
    }

    private static void rows(MainActivity a, Core core, LinearLayout to, List<Navigation.Item> items) {
        for (Navigation.Item i : items) {
            if (!AppEdition.shows(i.screen)) continue;
            String detail = i.detail;
            if ("Aparência".equals(i.screen)) {
                String t = core.prefs.getString("theme", "escuro");
                detail = "claro".equals(t) ? "Tema claro" : "auto".equals(t) ? "Tema automático" : "Tema escuro";
            }
            if (Navigation.NEXUS.equals(i.screen)) detail = nexus(a);
            if (WakeNamesScreen.SCREEN.equals(i.screen)) detail = WakeNamesScreen.summary(core.voice());
            if ("Voz".equals(i.screen)) detail = !core.voice().canHear() && !core.voice().phoneCanHelp() ? "Falta liberar quem me ajuda a ouvir" : !a.hasMic() ? "Falta permitir o microfone" : i.detail;
            if (Navigation.GHOST.equals(i.screen)) { ghost(a, to); continue; }
            to.addView(Ui.listRow(a, icon(i.screen), i.title, detail, v -> a.show(i.screen)));
        }
    }

    /** What came with the app is being put in place, once, without internet; after that there is nothing to say here. */
    private static void ready(MainActivity a, Core core, LinearLayout col) {
        if (!core.factory.busy()) { a.freeSpace(col); return; }
        LinearLayout box = Ui.card(a);
        android.graphics.drawable.GradientDrawable g = new android.graphics.drawable.GradientDrawable(android.graphics.drawable.GradientDrawable.Orientation.TL_BR,
            Ui.theme.dark ? new int[] {0xFF1D322B, 0xFF151C19} : new int[] {Ui.SURFACE, Ui.SURFACE_2});
        g.setCornerRadius(Ui.dp(a, 20)); g.setStroke(Ui.dp(a, 1), Ui.theme.dark ? 0xFF3A5548 : Ui.LINE);
        box.setBackground(g);
        LinearLayout line = Ui.row(a), words = Ui.stack(a);
        line.addView(Ui.tile(a, R.drawable.ic_modules));
        words.addView(Ui.label(a, "Preparando o aplicativo"));
        words.addView(Ui.muted(a, "Só na primeira vez, sem internet: " + core.factory.percent() + "% pronto."));
        line.addView(words, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        box.addView(line);
        Ui.add(col, box);
    }

    static boolean listens(MainActivity a) { VoiceStack v = Core.get(a).voice(); return v.handsFree() && !v.pausedByOwner(); }

    private static String listening(MainActivity a) { return listens(a) ? "Disponível em segundo plano" : Core.get(a).voice().pausedByOwner() ? "Segundo plano pausado" : "Só ouço quando você toca"; }

    static void listen(MainActivity a, boolean on) {
        if (on) a.activate(); else a.startService(new Intent(a, VoiceService.class).setAction(VoiceService.STOP));
        a.later(a::refresh, 700);   // what the service really did, not what was asked
    }

    static String nexus(MainActivity a) {
        tech.elonext.ai.nexus.NexusLink now = Core.get(a).nexus.link();
        return now == tech.elonext.ai.nexus.NexusLink.ACTIVE ? "NEXUS conectada" : now == tech.elonext.ai.nexus.NexusLink.OFF ? "NEXUS desconectada" : "NEXUS: " + now.text.toLowerCase(Ui.PT);
    }

    static void ghost(MainActivity a, LinearLayout to) {
        Core core = Core.get(a);
        boolean on = core.prefs.getBoolean(GhostScreen.PREF, true);
        switchable(a, to, R.drawable.robot_line, "GHOST ONE", on ? "Aparece quando você chama" : "Cápsula escondida", on,
            yes -> { core.prefs.edit().putBoolean(GhostScreen.PREF, yes).apply(); a.refresh(); }, Navigation.GHOST);
    }

    /** The row opens the detailed screen; the switch at its end is a target of its own. */
    private static void switchable(MainActivity a, LinearLayout to, int icon, String title, String detail, boolean on, Consumer<Boolean> change, String opens) {
        to.addView(Ui.listRow(a, icon, title, detail, toggle(a, title, on, change), v -> a.show(opens)));
    }

    private static Switch toggle(MainActivity a, String title, boolean on, Consumer<Boolean> change) {
        Switch sw = Ui.target(new Switch(a));
        sw.setChecked(on);
        sw.setContentDescription(title);
        sw.setOnCheckedChangeListener((b, yes) -> change.accept(yes));
        return sw;
    }

    // ------------------------------------------------------------------ Ajustes

    private static void more(MainActivity a, Core core, LinearLayout box) {
        game(a, core, box);
        core.ioThread.execute(() -> {   // the rules live in the database
            Proactive.Rules r = core.ai.proactive.rules();
            a.runOnUiThread(() -> { if (!a.isDestroyed()) box.addView(Ui.switchRow(a, R.drawable.ic_bell, "Avisos por minha conta",
                on -> on ? "Até " + r.perDay + " por dia, em silêncio das " + r.quietFrom + "h às " + r.quietTo + "h" : "Só falo quando você chama", r.on,
                on -> SkillsScreen.change(a, core, () -> { core.ai.proactive.setRules(new Proactive.Rules(on, r.perDay, r.gapMinutes, r.quietFrom, r.quietTo)); return null; }, false))); });
        });
    }

    static void game(MainActivity a, Core core, LinearLayout box) {
        GameWatcher games = core.device.games;
        box.addView(Ui.switchRow(a, R.drawable.ic_gauge, "Modo jogo", on -> !on ? "Não muda nada quando você joga" : games.allowed() ? "Recolho e poupo o celular quando um jogo abre"
            : "Falta liberar o Acesso ao uso em Desempenho", games.enabled(), on -> core.prefs.edit().putBoolean("game_detect", on).apply()));
    }

    static void calm(MainActivity a, Core core, LinearLayout box) {
        box.addView(Ui.switchRow(a, R.drawable.ic_repeat, "Movimento reduzido", on -> on ? "Sem animações no ELONEXT" : "Animações ligadas", core.prefs.getBoolean(MainActivity.CALM, false),
            on -> { core.prefs.edit().putBoolean(MainActivity.CALM, on).apply(); a.motionChanged(); }));
    }

    static View about(MainActivity a) {
        View[] root = new View[1];
        LinearLayout col = a.page(root);
        android.widget.ImageView name = new android.widget.ImageView(a);
        name.setImageResource(Ui.theme.dark ? R.drawable.wordmark : R.drawable.wordmark_light);
        name.setContentDescription("ELONEXT"); name.setAdjustViewBounds(true); name.setPadding(0, Ui.dp(a, 24), 0, Ui.dp(a, 8));
        col.addView(name, new LinearLayout.LayoutParams(Ui.dp(a, 176), LinearLayout.LayoutParams.WRAP_CONTENT));
        col.addView(Ui.muted(a, "Assistente pessoal que funciona neste aparelho."));
        LinearLayout version = Ui.group(col, "Versão");
        version.addView(Ui.listRow(a, 0, "Aplicativo", null, Ui.technical(a, BuildConfig.VERSION_NAME), null));
        if (AppEdition.test()) {
            version.addView(Ui.listRow(a, 0, "Código da versão", null, Ui.technical(a, String.valueOf(BuildConfig.VERSION_CODE)), null));
            version.addView(Ui.listRow(a, 0, "Pacote", a.getPackageName(), null, null));
        }
        version.addView(Ui.listRow(a, 0, "Android", null, Ui.technical(a, android.os.Build.VERSION.RELEASE), null));
        if (AppEdition.test()) Ui.add(col, Ui.muted(a, "Edição de teste, instalada ao lado da oficial. Não é a versão final."));
        LinearLayout more = Ui.group(col, "Mais informações");
        more.addView(Ui.listRow(a, R.drawable.robot_line, "Estados do GHOST ONE", "O que cada sinal quer dizer", v -> a.show(Navigation.GHOST)));
        more.addView(Ui.listRow(a, R.drawable.ic_info, "Licenças", "Vozes, modelos e letras de terceiros", v -> licences(a)));
        return root[0];
    }

    /** The usual problems, each with the screen that solves it. */
    private static void help(MainActivity a, LinearLayout to) {
        String[][] all = {
            {"Não respondo quando você chama", "Confira se o microfone está liberado e se o assistente está ativado. Nomes longos funcionam melhor.", "Voz"},
            {"Não falo as respostas", "Ligue as respostas por voz e ouça a amostra da voz escolhida.", "Voz"},
            {"Paro de ouvir com a tela apagada", "Alguns celulares fecham aplicativos em segundo plano. Veja o que falta liberar.", "Permissões"},
            {"O aplicativo fechou sozinho", "Depois de falhas seguidas eu abro em modo seguro. O motivo fica registrado no aparelho.", "Diagnóstico"},
            {"Quero levar tudo para outro celular", "Faça uma cópia protegida por senha e restaure no celular novo.", "Cópias"},
            {"Quero apagar meus dados", "Apague memórias, histórico ou tudo o que guardei.", "Privacidade"},
            {"O que posso pedir", "Veja os comandos disponíveis neste celular.", "Ferramentas"}};
        for (String[] h : all) to.addView(Ui.listRow(a, 0, h[0], h[1], v -> a.show(h[2])));
    }

    /** Who made each model, under which licence, and the texts that must travel with the app. */
    private static void licences(MainActivity a) {
        StringBuilder b = new StringBuilder();
        for (tech.elonext.ai.models.ModelSpec s : Core.get(a).fullCatalog) b.append(s.name).append('\n').append(s.license).append('\n').append(s.source.replaceAll("@.*", "")).append("\n\n");
        LinearLayout body = Ui.stack(a);
        try {
            for (String f : a.getAssets().list("licenses")) body.addView(Ui.listRow(a, 0, f.replace(".txt", "").replace('-', ' '), "Texto completo", v -> {
                try (java.util.Scanner in = new java.util.Scanner(a.getAssets().open("licenses/" + f), "UTF-8").useDelimiter("\\A")) { Ui.info(a, f.replace(".txt", ""), in.hasNext() ? in.next() : ""); }
                catch (java.io.IOException e) { a.toast("Não consegui abrir este texto."); }
            }));
        } catch (java.io.IOException e) { /* the list below still says each licence */ }
        body.addView(Ui.body(a, b.toString().trim()));
        android.widget.ScrollView scroll = new android.widget.ScrollView(a);
        scroll.addView(body);
        Ui.sheet(a, "Licenças", scroll);
    }
}
