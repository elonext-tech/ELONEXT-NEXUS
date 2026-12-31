package tech.elonext.ai.design;

/**
 * GHOST ONE opened over another app: how much of the screen it may take, and how it looks. Never more than a fifth of the
 * height, header included. When the words and the buttons do not fit in that, it stays a capsule that offers to open the app.
 * The same numbers are in packages/design, for the computer.
 */
public final class GlassPanel {
    private GlassPanel() {}

    public static final int TINT = 0xFF121C19, SURFACE = 0xFF161C1B, SOFT = 0xFFC4D2CA, RADIUS = 22, BLUR = 24, EXPAND = 220, SHRINK = 180, TARGET = 48, WIDEST = 420, MARGIN = 12,
        BORDER_ALPHA = 97, INNER_ALPHA = 26;
    /** With a real blur behind it, or without: then it is nearly solid, so the words can always be read. */
    public static final float OVER_BLUR = .57f, SOLID = .97f;
    public static final int DRAFT = 146, WEATHER = 130;

    /** In dp, the whole panel. {@code compact}: only the capsule and the button that opens the app. */
    public static final class Size {
        public final int width, height; public final boolean compact;
        Size(int width, int height, boolean compact) { this.width = width; this.height = height; this.compact = compact; }
    }

    /** @param width,height the usable area in dp, without the bars and the cutout. {@code height} of the result is the most it may take. */
    public static Size size(int width, int height, float fontScale, int readable) {
        int cap = (int) Math.floor(height * .2), wide = Math.max(0, Math.min(Math.min(WIDEST, (int) Math.floor(width * .94)), width - 2 * MARGIN));
        float font = Math.max(1, fontScale);
        return cap < Math.ceil(readable * font) || wide < Math.ceil(300 * font) ? new Size(wide, TARGET + 8, true) : new Size(wide, cap, false);
    }

    public static int tint(boolean blurred) { return Palette.alpha(TINT, Math.round(255 * (blurred ? OVER_BLUR : SOLID))); }
}
