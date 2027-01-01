package tech.elonext.ai.app;

import android.content.Context;
import android.content.res.Configuration;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import tech.elonext.ai.design.Navigation;
import tech.elonext.ai.design.RobotState;

/** Início: the robot, its name, what it is really doing, one button to talk, one field to write and the listening on or off. */
final class HomeScreen {
    final ScrollView view;
    private final MainActivity a;
    private final LinearLayout col;
    private final FrameLayout stage;
    private final TextView name, state;
    private final Button nexus, call, listening;
    private final View dot;

    HomeScreen(MainActivity a) {
        this.a = a;
        view = new ScrollView(a);
        view.setFillViewport(true);
        FrameLayout page = new FrameLayout(a);
        view.addView(page);
        col = Ui.stack(a);
        col.setGravity(Gravity.CENTER_HORIZONTAL);
        page.addView(col);
        stage = new FrameLayout(a);
        col.addView(stage);

        name = Ui.display(a, "");
        name.setTextSize(33); name.setLetterSpacing(.05f); name.setGravity(Gravity.CENTER);
        name.setPadding(0, Ui.dp(a, 12), 0, 0);
        col.addView(name, Ui.full());
        TextView sub = Ui.text(a, "Seu assistente pessoal.", 15, Ui.MUTED, false);
        sub.setGravity(Gravity.CENTER); sub.setPadding(0, Ui.dp(a, 4), 0, Ui.dp(a, 14));
        col.addView(sub, Ui.full());

        LinearLayout now = Ui.row(a);
        dot = new View(a);
        now.addView(dot, new LinearLayout.LayoutParams(Ui.dp(a, 7), Ui.dp(a, 7)));
        state = Ui.text(a, "", 13, Ui.TEXT, false);
        state.setPadding(Ui.dp(a, 8), 0, 0, 0);
        state.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        now.addView(state);
        col.addView(now, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        nexus = link(v -> a.show(Navigation.NEXUS));

        call = Ui.wide(a, R.drawable.ic_mic, "", v -> a.talk(true));
        LinearLayout.LayoutParams cp = Ui.full();
        cp.topMargin = Ui.dp(a, 6);
        col.addView(call, cp);
        LinearLayout.LayoutParams lp = Ui.full();
        lp.topMargin = Ui.dp(a, 12);
        col.addView(new Composer(a, "Escreva um comando", false, a::askInChat).view, lp);
        listening = link(v -> { if (HubScreen.listens(a)) { Core.get(a).voice().pause(); a.later(a::refresh, 700); } else HubScreen.listen(a, true); });
        fit();
    }

    /** Quiet and blue: goes somewhere or changes one thing, without the weight of a button. */
    private Button link(View.OnClickListener l) {
        Button b = Ui.tertiary(a, "", l);
        b.setTextColor(Ui.theme.infoText); b.setTextSize(13);
        col.addView(b, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return b;
    }

    /** One column in the middle, never wider than a phone; a smaller robot when the height is short. */
    void fit() {
        Configuration k = a.getResources().getConfiguration();
        int m = Ui.margin(a), side = Ui.dp(a, k.screenHeightDp < 480 ? 104 : k.screenHeightDp < 700 ? 142 : 176);
        col.setPadding(m, Ui.dp(a, 14), m, Ui.dp(a, 14));
        col.setLayoutParams(new FrameLayout.LayoutParams(Ui.dp(a, Math.min(k.screenWidthDp, 468)), ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        stage.setLayoutParams(new LinearLayout.LayoutParams(side, side));
        if (stage.getChildCount() > 0) stage.getChildAt(0).setLayoutParams(new FrameLayout.LayoutParams(side, side, Gravity.CENTER));
    }

    void mount(RobotView robot) {
        Ui.place(robot, stage, new FrameLayout.LayoutParams(1, 1));
        fit();
        String who = a.assistantName();
        name.setText(who.toUpperCase(Ui.PT)); name.setContentDescription(who);
        call.setText("Falar com " + who);
        nexus.setText(HubScreen.nexus(a));
        listens();
    }

    private void listens() {
        VoiceStack v = Core.get(a).voice();
        listening.setText(v.pausedByOwner() ? "Retomar segundo plano" : HubScreen.listens(a) ? "Pausar segundo plano" : "Ativar segundo plano");
    }

    /** At rest and with nothing written yet: the first words appear at once, the measured ones a moment later. */
    boolean idle() { return state.length() == 0; }

    void status(RobotState s, String text) {
        if (!text.contentEquals(state.getText())) state.setText(text);
        dot.setBackground(Ui.round(a, GhostCapsule.light(s), 4, 0));
        listens();
    }
}
