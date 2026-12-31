package tech.elonext.ai.app;

import android.app.Dialog;
import android.content.Context;
import android.graphics.PixelFormat;
import android.graphics.Point;
import android.graphics.Rect;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.InsetDrawable;
import android.graphics.drawable.LayerDrawable;
import android.os.Build;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import tech.elonext.ai.design.GhostState;
import tech.elonext.ai.design.GlassPanel;
import tech.elonext.ai.design.Palette;
import tech.elonext.ai.knowledge.DayNews;

/**
 * The panel of GHOST ONE over another app: the character, a heading, the words and the buttons, in a fifth of the usable
 * height at most. The blur behind it is Android's own and only where the phone draws it; without it the glass is nearly
 * solid. It never dims, captures or covers the rest of the screen, and touches outside belong to the app in front.
 */
final class GhostGlass {
    final GhostPill pill;
    private final GhostOverlay over;
    private final Context c;
    private final LinearLayout card, head, names;
    private final TextView title, detail;
    private final GhostState state;
    private View body;
    private LinearLayout row;
    private Dialog window;
    private boolean writes;

    GhostGlass(GhostOverlay over, Context c, String heading, String under, GhostState s) {
        this.over = over; this.c = c; state = s;
        pill = new GhostPill(c, over::still);
        pill.setOnClickListener(v -> over.tapped(pill.state()));
        pill.setOnLongClickListener(v -> { over.openApp(); return true; });
        card = Ui.stack(c);
        card.setPadding(Ui.dp(c, 8), Ui.dp(c, 4), Ui.dp(c, 8), Ui.dp(c, 8));
        head = Ui.row(c); names = Ui.stack(c);
        title = Ui.text(c, heading, 15, Palette.IVORY, true); one(title); Ui.heading(title);
        detail = Ui.text(c, under == null ? "" : under, 12.5f, GlassPanel.SOFT, false); one(detail);
        detail.setVisibility(under == null ? View.GONE : View.VISIBLE);
        names.addView(title); names.addView(detail);
        head.addView(pill);
        LinearLayout.LayoutParams np = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1);
        np.setMarginStart(Ui.dp(c, 4));
        head.addView(names, np);
        card.addView(head, Ui.full());
    }

    private static void one(TextView t) { t.setMaxLines(1); t.setEllipsize(android.text.TextUtils.TruncateAt.END); }

    void words(String text) {
        ScrollView s = new ScrollView(c);
        TextView t = Ui.text(c, text, 14, Palette.IVORY, false);
        t.setPadding(Ui.dp(c, 8), 0, Ui.dp(c, 8), 0);
        s.addView(t); s.setVerticalFadingEdgeEnabled(true); s.setScrollbarFadingEnabled(false);
        middle(s);
    }

    EditText field(String text) {
        EditText f = Ui.input(c, "Mensagem", true);
        f.setText(text); f.setSelection(f.length()); f.setTextColor(Palette.IVORY); f.setBackground(null);
        f.setPadding(Ui.dp(c, 8), 0, Ui.dp(c, 8), 0); f.setMinHeight(0); f.setMinLines(1); f.setGravity(Gravity.TOP);
        f.setFilters(new android.text.InputFilter[] {new android.text.InputFilter.LengthFilter(1000)});
        if (Build.VERSION.SDK_INT >= 26) f.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        f.setImeOptions(f.getImeOptions() | android.view.inputmethod.EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING | android.view.inputmethod.EditorInfo.IME_FLAG_NO_EXTRACT_UI);
        writes = true;
        middle(f);
        return f;
    }

    /** The same forecast the voice tells: an estimate of the source, and a dash where it says nothing. */
    void weather(DayNews.Weather w) {
        LinearLayout all = Ui.stack(c), first = Ui.row(c);
        all.setPadding(Ui.dp(c, 8), 0, Ui.dp(c, 8), 0);
        boolean today = w.day.equals(java.time.LocalDate.now());
        detail.setText((today ? "Previsão de hoje" : "Previsão de amanhã") + (w.stale ? " · pode estar desatualizada" : "")); detail.setVisibility(View.VISIBLE);
        TextView big = Ui.text(c, w.now == null ? w.max + "°" : w.now + "°", 26, Palette.IVORY, true);
        big.setContentDescription((w.now == null ? "Máxima de " + w.max : w.now) + " graus");
        first.addView(big);
        TextView sky = Ui.text(c, Character.toUpperCase(w.sky.charAt(0)) + w.sky.substring(1) + "\nMín. " + w.min + "°  Máx. " + w.max + "°", 13, Palette.IVORY, false);
        sky.setPadding(Ui.dp(c, 12), 0, 0, 0);
        first.addView(sky, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        all.addView(first);
        all.addView(Ui.text(c, "Umidade " + (w.humidity == null ? "—" : w.humidity + "%") + "   Vento " + (w.windKmh == null ? "—" : w.windKmh + " km/h") + "   Chuva " + String.format(Ui.PT, "%.1f", w.rainMm).replace(",0", "") + " mm", 12.5f, GlassPanel.SOFT, false));
        StringBuilder b = new StringBuilder();
        for (int[] h : w.next) b.append(h[0]).append("h ").append(h[1]).append("°   ");
        all.addView(Ui.text(c, b + "MET Norway, " + java.time.Instant.ofEpochMilli(w.updated).atZone(java.time.ZoneId.systemDefault()).format(java.time.format.DateTimeFormatter.ofPattern("HH:mm")), 12.5f, GlassPanel.SOFT, false));
        ScrollView s = new ScrollView(c);
        s.addView(all);
        middle(s);
    }

    private void middle(View v) { body = v; card.addView(v, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, 1)); }

    Button main(String label, View.OnClickListener l) { return button(Ui.primary(c, label, l), Palette.ORANGE, 0, Palette.ON_ORANGE); }
    Button dark(String label, View.OnClickListener l) { return button(Ui.secondary(c, label, l), 0xFF222D27, 0xFF445149, Palette.IVORY); }
    private Button button(Button b, int fill, int line, int ink) {
        b.setBackground(Ui.pressable(c, fill, line)); b.setTextColor(ink); b.setSingleLine(true);
        b.setPadding(Ui.dp(c, 8), 0, Ui.dp(c, 8), 0);
        // A window of another app over this one must not be able to steal the yes.
        b.setFilterTouchesWhenObscured(true);
        return b;
    }

    void buttons(View... all) {
        row = Ui.row(c);
        for (View v : all) if (v != null) {
            LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, Ui.dp(c, GlassPanel.TARGET), 1);
            if (row.getChildCount() > 0) p.setMarginStart(Ui.dp(c, 8));
            row.addView(v, p);
        }
        LinearLayout.LayoutParams rp = Ui.full();
        rp.topMargin = Ui.dp(c, 4);
        card.addView(row, rp);
    }

    void shut(View.OnClickListener l) {
        android.widget.ImageView b = Ui.plainIcon(c, R.drawable.ic_close, "Fechar", l);
        b.setImageTintList(android.content.res.ColorStateList.valueOf(Palette.IVORY));
        head.addView(b, new LinearLayout.LayoutParams(Ui.dp(c, GlassPanel.TARGET), Ui.dp(c, GlassPanel.TARGET)));
    }

    void alert() { card.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_ASSERTIVE); }
    /** TalkBack does not read over the voice that is already telling it. */
    void quiet(boolean spoken) { if (body != null) body.setImportantForAccessibility(spoken ? View.IMPORTANT_FOR_ACCESSIBILITY_YES : View.IMPORTANT_FOR_ACCESSIBILITY_AUTO); }

    /** What is left of the screen between the bars and the cutout, in pixels. */
    private Point usable() {
        android.util.DisplayMetrics m = c.getResources().getDisplayMetrics();
        if (Build.VERSION.SDK_INT < 30) return new Point(m.widthPixels, m.heightPixels - Ui.dp(c, 24));
        android.view.WindowMetrics w = c.getSystemService(WindowManager.class).getCurrentWindowMetrics();
        android.graphics.Insets in = w.getWindowInsets().getInsetsIgnoringVisibility(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
        Rect r = w.getBounds();
        return new Point(r.width() - in.left - in.right, r.height() - in.top - in.bottom);
    }

    void show(int wanted, int readable) {
        Point area = usable();
        float dp = c.getResources().getDisplayMetrics().density;
        GlassPanel.Size z = GlassPanel.size((int) (area.x / dp), (int) (area.y / dp), c.getResources().getConfiguration().fontScale, readable);
        int wide = Ui.dp(c, z.width), cap = (int) (area.y * .2f), tall = cap;
        boolean compact = z.compact;
        if (!compact) {
            card.measure(View.MeasureSpec.makeMeasureSpec(wide, View.MeasureSpec.EXACTLY), View.MeasureSpec.UNSPECIFIED);
            int whole = card.getMeasuredHeight(), words = body == null ? 0 : body.getMeasuredHeight(), line = (int) (20 * c.getResources().getDisplayMetrics().scaledDensity);
            compact = whole - words + Math.min(words, line) > cap;     // not even one line of what has to be read
            tall = Math.min(cap, whole);
        }
        if (compact) {     // whole and small, or in the app: never a question cut in half
            if (body != null) card.removeView(body);
            if (row != null) card.removeView(row);
            head.removeAllViews();
            head.addView(pill);
            head.addView(dark("Abrir para revisar", v -> over.openApp()), new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(c, GlassPanel.TARGET)));
            card.setPadding(Ui.dp(c, 4), 0, Ui.dp(c, 8), 0);
            card.measure(View.MeasureSpec.makeMeasureSpec(wide, View.MeasureSpec.AT_MOST), View.MeasureSpec.UNSPECIFIED);
            wide = card.getMeasuredWidth(); tall = card.getMeasuredHeight();
            writes = false;
        }
        window = new Dialog(c, android.R.style.Theme_Panel);
        window.requestWindowFeature(Window.FEATURE_NO_TITLE);
        window.setCanceledOnTouchOutside(false);
        window.setContentView(card, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        Window w = window.getWindow();
        boolean blurs = Build.VERSION.SDK_INT >= 31 && c.getSystemService(WindowManager.class).isCrossWindowBlurEnabled();
        w.setBackgroundDrawable(glass(blurs));
        if (Build.VERSION.SDK_INT >= 31 && blurs) w.setBackgroundBlurRadius(Ui.dp(c, GlassPanel.BLUR));
        w.setType(WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY);
        w.clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | WindowManager.LayoutParams.FLAG_ALT_FOCUSABLE_IM);
        w.addFlags(WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED | (writes ? 0 : WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE));
        WindowManager.LayoutParams p = w.getAttributes();
        p.format = PixelFormat.TRANSLUCENT;
        p.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
        p.width = wide; p.height = tall;
        p.x = 0; p.y = Math.max(Ui.dp(c, 4), Math.min(wanted, Math.max(0, area.y - tall)));
        p.windowAnimations = android.R.style.Animation_Toast;
        p.setTitle("GHOST ONE painel");
        w.setAttributes(p);
        window.show();
        if (!over.still()) Ui.enter(card, GlassPanel.EXPAND);
        if (writes) { w.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE); body.requestFocus(); }
    }

    private Drawable glass(boolean blurs) {
        GradientDrawable out = new GradientDrawable(), in = new GradientDrawable();
        out.setColor(GlassPanel.tint(blurs)); out.setCornerRadius(Ui.dp(c, GlassPanel.RADIUS));
        out.setStroke(Math.max(1, Ui.dp(c, 1)), state == GhostState.CONFIRM ? GhostCapsule.border(state) : Palette.alpha(GlassPanel.SOFT, GlassPanel.BORDER_ALPHA));
        in.setCornerRadius(Ui.dp(c, GlassPanel.RADIUS - 1)); in.setStroke(Math.max(1, Ui.dp(c, 1)), Palette.alpha(Palette.IVORY, GlassPanel.INNER_ALPHA));
        return new LayerDrawable(new Drawable[] {out, new InsetDrawable(in, Math.max(1, Ui.dp(c, 1)))});
    }

    void dismiss() { if (window != null) window.dismiss(); window = null; }
}
