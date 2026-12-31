package tech.elonext.ai.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.view.View;
import android.widget.LinearLayout;
import java.io.IOException;
import java.util.Collections;
import java.util.List;
import tech.elonext.nexus.NexusReleases;
import tech.elonext.nexus.NexusUpdate;

/**
 * New versions of the app itself: it says there is one and opens the official page in the browser. Nothing is fetched or installed from
 * inside the app; Android refuses another signature, and memories, settings and accounts stay. No account is needed, and what is asked
 * says nothing about the phone. With an account linked, NEXUS is asked too: it alone knows who receives a version before everyone. The test edition is another app with its own channel, seen only by a phone linked to an account.
 */
final class Updates {
    static final String SCREEN = "Atualizações", CHANNEL = "updates";
    private static final String TELL = "update_tell", TOLD = "update_told";
    static final int NOTE = 4106;
    enum Step { IDLE, LOOKING }

    private final Core core;
    private final Context app;
    private final NexusReleases releases, mine;
    volatile Step step = Step.IDLE;
    volatile List<NexusUpdate> all = Collections.emptyList();
    volatile String said = "";
    private volatile boolean looked;
    private volatile Runnable onChange;

    Updates(Core core, Context c, String server) { this.core = core; app = c.getApplicationContext(); mine = new NexusReleases(server, () -> core.nexus.tokens.load()); releases = official(app) ? new NexusReleases(server) : mine; }

    boolean tells() { return core.prefs.getBoolean(TELL, true); }
    static boolean official(Context c) { return AppEdition.isOfficial(c.getPackageName()); }
    NexusUpdate newer() { return NexusReleases.newer(all, BuildConfig.VERSION_CODE); }
    private void change(Step s, String text) { step = s; said = text; changed(); }
    private void changed() { Runnable r = onChange; if (r != null) r.run(); }

    /** Blocks: only off the screen's thread. */
    NexusUpdate look() throws IOException {
        all = releases.published(app.getPackageName(), Build.VERSION.SDK_INT, Build.SUPPORTED_ABIS, !official(app)); looked = true;
        if (releases != mine && core.nexus.tokens.load() != null) try {
            for (NexusUpdate u : mine.published(app.getPackageName(), Build.VERSION.SDK_INT, Build.SUPPORTED_ABIS, true)) if (NexusReleases.newer(all, u.versionCode - 1) == null) { List<NexusUpdate> l = new java.util.ArrayList<>(all); l.add(0, u); all = l; }
        } catch (IOException e) { /* what is for everyone was already found */ }
        return newer();
    }

    void lookNow() {
        if (step != Step.IDLE) return;
        change(Step.LOOKING, "Procurando...");
        core.ioThread.execute(() -> {
            try { change(Step.IDLE, look() == null ? "Você já está na versão mais nova." : ""); }
            catch (tech.elonext.nexus.NexusException e) { change(Step.IDLE, e.status == 401 ? "Entre na sua conta para receber versões de teste." : "Não consegui falar com a central. Tente de novo."); }
            catch (IOException e) { change(Step.IDLE, "Não consegui falar com a central. Confira a internet e tente de novo."); }
        });
    }

    /** The official page, in the browser: nothing is fetched or installed from inside the app. */
    static final String PAGE = "/baixar", ACCOUNT = "/app#ajustes";
    static void openPage(MainActivity a) { openPage(a, PAGE); }
    private static void openPage(MainActivity a, String page) { PermissionCenter.open(a, new Intent(Intent.ACTION_VIEW, Uri.parse(BuildConfig.NEXUS_URL + page))); }

    // ------------------------------------------------------------------ once a day, a notice
    static void schedule(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        if (js == null || js.getPendingJob(Check.ID) != null) return;
        js.schedule(new JobInfo.Builder(Check.ID, new ComponentName(c, Check.class)).setPeriodic(24 * 3_600_000L).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setRequiresBatteryNotLow(true).setPersisted(true).build());
    }
    public static final class Check extends JobService {
        static final int ID = 4106;
        @Override public boolean onStartJob(JobParameters params) {
            Core core = Core.get(this);
            if (core.safeMode || !core.updates.tells()) return false;
            core.ioThread.execute(() -> {
                try { NexusUpdate u = core.updates.look(); if (u != null) core.updates.tell(u); } catch (IOException | RuntimeException e) { /* tomorrow again */ }
                jobFinished(params, false);
            });
            return true;
        }
        @Override public boolean onStopJob(JobParameters params) { return false; }
    }
    /** Each version is announced once. */
    void tell(NexusUpdate u) {
        if (!Reminders.shown(app, CHANNEL) || core.prefs.getLong(TOLD, 0) >= u.versionCode) return;
        core.prefs.edit().putLong(TOLD, u.versionCode).apply();
        note(app, "ELONEXT " + u.versionName + " disponível", "Toque para ver as novidades.", PendingIntent.getActivity(app, 14, new Intent(app, MainActivity.class).putExtra("screen", "atualizacoes"), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
    }
    private static void note(Context c, String title, String text, PendingIntent open) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Versões novas", NotificationManager.IMPORTANCE_DEFAULT));
        nm.notify(NOTE, new Notification.Builder(c, CHANNEL).setSmallIcon(R.drawable.ic_mark).setContentTitle(title).setContentText(text).setContentIntent(open).setAutoCancel(true).build());
    }

    // ------------------------------------------------------------------ screen
    static View build(MainActivity a, Core core) {
        Updates u = core.updates;
        View[] root = new View[1];
        LinearLayout col = a.page(root);
        LinearLayout now = Ui.stack(a);
        col.addView(now);
        LinearLayout set = Ui.group(col, "Como receber");
        set.addView(Ui.switchRow(a, R.drawable.ic_bell, "Avisar quando sair versão nova", on -> on ? "Procuro uma vez por dia, sem enviar nada seu" : "Só quando você procurar", u.tells(), on -> core.prefs.edit().putBoolean(TELL, on).apply()));
        Runnable[] draw = new Runnable[1];
        draw[0] = () -> { if (!a.isDestroyed()) { now.removeAllViews(); u.state(a, now); } };
        u.onChange = () -> a.runOnUiThread(draw[0]);
        now.addOnAttachStateChangeListener(new View.OnAttachStateChangeListener() {
            @Override public void onViewAttachedToWindow(View v) { }
            @Override public void onViewDetachedFromWindow(View v) { u.onChange = null; }
        });
        draw[0].run();
        if (!u.looked) u.lookNow();
        return root[0];
    }

    private void state(MainActivity a, LinearLayout col) {
        Ui.intro(col, null, "Versões novas do ELONEXT. A instalada está em Ajustes › Ajuda › Sobre o ELONEXT.");
        if (!official(a)) Ui.add(col, Ui.body(a, "Este é o ELONEXT TESTE. Ele fica ao lado do oficial, com dados separados."));
        NexusUpdate n = newer();
        if (n != null) {
            LinearLayout card = Ui.card(a, Ui.label(a, "Versão " + n.versionName + ("beta".equals(n.channel) ? " Beta" : "") + " disponível"));
            if (!n.notes.isEmpty()) card.addView(Ui.body(a, n.notes.replaceAll("(?m)^- ", "• ")));
            boolean early = official(a) && "beta".equals(n.channel);
            card.addView(Ui.muted(a, (early ? "Esta versão é só da sua conta, por enquanto. Entre com ela na página que vai abrir e toque em Baixar, em Aplicativos." : "A versão nova fica na página oficial.") + " Instale por cima desta: memórias, conta e ajustes continuam."));
            card.addView(Ui.actions(a, Ui.button(a, early ? "Abrir a minha conta" : "Abrir a página oficial", true, v -> openPage(a, early ? ACCOUNT : PAGE))));
            Ui.add(col, card);
        }
        if (!said.isEmpty()) Ui.add(col, Ui.body(a, said));
        if (n == null) Ui.add(col, Ui.actions(a, Ui.button(a, "Procurar atualização", step == Step.IDLE, v -> lookNow())));
        if (all.isEmpty()) return;
        LinearLayout old = Ui.group(col, "Histórico");
        for (NexusUpdate h : all) old.addView(Ui.listRow(a, 0, h.versionName + ("beta".equals(h.channel) ? " Beta" : ""), Ui.size(h.size) + (h.versionCode == BuildConfig.VERSION_CODE ? " · instalada" : ""), v -> Ui.confirm(a, "ELONEXT " + h.versionName, (h.notes.isEmpty() ? "Sem notas para esta versão." : h.notes.replaceAll("(?m)^- ", "• ")) + (AppEdition.test() ? "\n\nSHA-256\n" + h.sha256 : ""), "Fechar", () -> { })));
    }
}
