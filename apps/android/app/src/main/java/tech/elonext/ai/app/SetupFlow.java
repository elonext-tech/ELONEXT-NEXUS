package tech.elonext.ai.app;

import android.Manifest;
import android.os.Build;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import tech.elonext.ai.design.Navigation;
import tech.elonext.ai.nexus.NexusLink;

/**
 * Short first-run setup, shown once: who the assistant is and the account, what Android has to allow, and the first call.
 * Nothing here is required; names, voice, manners and weather have their places in Ajustes.
 */
final class SetupFlow {
    static final int STEPS = 3;
    private final MainActivity a;
    private final Core core;
    private final LinearLayout box;
    private final ScrollView scroll;
    private int step;

    SetupFlow(MainActivity a) {
        this.a = a;
        core = Core.get(a);
        step = Math.min(STEPS - 1, core.prefs.getInt("setup_step", 0));
        scroll = new ScrollView(a);
        scroll.setFillViewport(true);
        box = Ui.column(a);
        int m = Ui.margin(a);
        box.setPadding(m, Ui.dp(a, 16), m, Ui.dp(a, 20));
        scroll.addView(box);
        draw();
    }

    View view() { return scroll; }

    private void go(int to) {
        step = to;
        core.prefs.edit().putInt("setup_step", step).apply();
        draw();
    }

    private void done(boolean activate) {
        core.prefs.edit().putBoolean("setup_done", true).remove("setup_step").apply();
        a.show(Navigation.HOME);
        if (activate) a.activate();
    }

    private void question(String title, String why) {
        TextView t = Ui.title(a, title), w = Ui.text(a, why, 15, Ui.MUTED, false);
        t.setTextSize(26);
        t.setPadding(0, Ui.dp(a, 22), 0, 0);
        w.setPadding(0, Ui.dp(a, 10), 0, Ui.dp(a, 14));
        box.addView(t); box.addView(w);
    }

    private void robot() {
        FrameLayout stage = new FrameLayout(a);
        int side = Ui.stage(a, 148);
        a.robotIn(stage, side);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, side);
        lp.topMargin = Ui.dp(a, 20);
        box.addView(stage, lp);
    }

    /** What came in the app is being put in place: the real count, and the step is drawn again when it ends. */
    private void progress(TextView t) {
        if (a.isDestroyed() || step != 0) return;
        if (!core.factory.busy()) { if (t.getParent() != null) draw(); return; }
        t.setText("Preparando: " + core.factory.percent() + "%");
        t.postDelayed(() -> { if (t.isAttachedToWindow()) progress(t); }, 700);
    }

    private void bar() {
        LinearLayout all = Ui.row(a);
        for (int i = 0; i < STEPS; i++) {
            View v = new View(a);
            v.setBackground(Ui.round(a, i <= step ? Ui.ACCENT : Ui.LINE, 2, 0));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, Ui.dp(a, 3), 1);
            if (i > 0) lp.setMarginStart(Ui.dp(a, 6));
            all.addView(v, lp);
        }
        all.setContentDescription("Passo " + (step + 1) + " de " + STEPS);
        all.setFocusable(true);
        box.addView(all, Ui.full());
    }

    private void action(View v) {
        LinearLayout.LayoutParams lp = Ui.full();
        lp.topMargin = Ui.dp(a, 10);
        box.addView(v, lp);
    }

    /** The buttons stay at the bottom, whatever the step has above. */
    private void air() { box.addView(new View(a), new LinearLayout.LayoutParams(1, Ui.dp(a, 12), 1)); }

    private void quiet(String words, View.OnClickListener l) {
        Button b = Ui.tertiary(a, words, l);
        b.setTextColor(Ui.theme.infoText);
        action(b);
    }

    /** A real access: the switch shows what Android says, and moving it opens Android's own question or screen. */
    private void access(int icon, String title, String why, boolean on, View.OnClickListener ask) {
        box.addView(Ui.switchRow(a, icon, title, x -> why, on, x -> { if (x) ask.onClick(box); else PermissionCenter.open(a, PermissionCenter.app(a)); }));
    }

    private void draw() {
        box.removeAllViews();
        scroll.scrollTo(0, 0);
        bar();
        String name = core.assistantName();
        switch (step) {
            case 0: {
                robot();
                question("Olá, eu sou " + name + ".", "Conecte sua conta e configure o assistente para usar por voz, sem precisar abrir o aplicativo.");
                if (core.factory.busy()) { TextView t = Ui.muted(a, ""); box.addView(t); progress(t); }
                boolean off = core.nexus.link() == NexusLink.OFF;
                if (!off) core.nexus.card(a, box);
                air();
                if (off) action(Ui.wide(a, R.drawable.ic_person, "Conectar com Google", v -> core.nexus.google(a, false)));
                action(off ? Ui.secondary(a, "Continuar sem conectar", v -> go(1)) : Ui.primary(a, "Continuar", v -> go(1)));
                break;
            }
            case 1: {
                question("Autorize o necessário.", "Você decide o que " + name + " pode acessar.");
                access(R.drawable.ic_mic, "Microfone", "Para ouvir quando você chamar", a.hasMic(), v -> PermissionCenter.ask(a, core, Manifest.permission.RECORD_AUDIO));
                access(R.drawable.ic_bell, "Notificações", "Lembretes e a escuta ligada", a.getSystemService(android.app.NotificationManager.class).areNotificationsEnabled(), v -> {
                    if (Build.VERSION.SDK_INT >= 33) PermissionCenter.ask(a, core, Manifest.permission.POST_NOTIFICATIONS); else PermissionCenter.open(a, PermissionCenter.app(a));
                });
                access(R.drawable.robot_line, "Exibir sobre outros apps", "Painel flutuante e abrir aplicativos por voz", GhostOverlay.allowed(a), v -> PermissionCenter.open(a, GhostOverlay.settings(a), PermissionCenter.app(a)));
                access(R.drawable.ic_repeat, "Segundo plano", "Sem o Android encerrar a escuta", a.getSystemService(android.os.PowerManager.class).isIgnoringBatteryOptimizations(a.getPackageName()),
                    v -> Ui.confirm(a, "Segundo plano", "Este celular usa " + PhoneRead.maker().system + ". " + PhoneRead.maker().guide(), "Abrir o Android", () -> PermissionCenter.open(a, PermissionCenter.app(a))));
                air();
                action(Ui.primary(a, "Continuar", v -> go(2)));
                quiet("Configurar outros acessos", v -> a.show(PermissionCenter.SCREEN));
                break;
            }
            default: {
                boolean heard = !core.voice().howCalled(name).isEmpty();
                robot();
                question("Pronto, vamos conversar.", heard ? "Diga “" + name + "” e faça seu pedido. A voz TITAN e o GHOST ONE funcionam com as autorizações dadas."
                    : "Para eu atender por “" + name + "”, grave o nome 3 vezes. Leva uns 15 segundos e o som não é guardado. Enquanto isso, atendo por " + core.voice().callableNames() + ".");
                air();
                action(HubScreen.test(a, heard ? "Testar chamado" : "Gravar “" + name + "”", v -> a.show(heard ? PhoneTest.SCREEN : WakeNamesScreen.SCREEN)));
                action(Ui.wide(a, R.drawable.ic_check, "Ativar " + name, v -> done(true)));
                quiet("Concluir sem ativar", v -> done(false));
            }
        }
        if (step > 0) quiet("Voltar", v -> go(step - 1));
    }
}
