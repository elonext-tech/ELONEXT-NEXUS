package tech.elonext.ai.vision;

/** Optional Android/JVM adapter; no Android or model dependency.
 * Source of this small companion stays in NEXUS; compile into Android only on next approved
 * native update. No dynamic code loading. Operates on the already decoded RgbImage.argb. */
public final class CaptureQuality {
    private CaptureQuality() {}
    public static final class Report {
        public final int samples;
        public final double mean, darkRatio, brightRatio, contrast;
        public final String issue;
        public final boolean small;
        Report(int n, double mean, double darkRatio, double brightRatio, double contrast, String issue, boolean small) {
            this.samples=n; this.mean=mean; this.darkRatio=darkRatio; this.brightRatio=brightRatio;
            this.contrast=contrast; this.issue=issue; this.small=small;
        }
    }
    private static Report unknown() { return new Report(0,0,0,0,0,"not_assessed",false); }
    public static Report inspect(int[] argb, int width, int height) {
        if (argb==null || width<1 || height<1 || (long)width*height>32_000_000L || (long)width*height!=argb.length) return unknown();
        int sx=Math.min(width,32), sy=Math.min(height,32), n=0, dark=0, bright=0;
        double sum=0, squares=0;
        for(int y=0;y<sy;y++) for(int x=0;x<sx;x++){
            int px=argb[(int)((y+.5)*height/sy)*width+(int)((x+.5)*width/sx)];
            if((px>>>24)<250) continue;
            double l=(54*((px>>>16)&255)+183*((px>>>8)&255)+19*(px&255))/256.0;
            n++; sum+=l; squares+=l*l;
            if(l<32)dark++; if(l>245)bright++;
        }
        if(n<64)return unknown();
        double mean=sum/n, dr=(double)dark/n, br=(double)bright/n, contrast=Math.sqrt(Math.max(0,squares/n-mean*mean));
        String issue=mean<45&&dr>=.65?"low_light":mean>220&&br>=.65?"overexposed":contrast<12?"low_contrast":"none";
        return new Report(n,mean,dr,br,contrast,issue,Math.min(width,height)<160);
    }
    /** Advisory only; never blocks sending the owner's selected image. */
    public static String hint(Report r) {
        if(r.samples==0)return null;
        if("low_light".equals(r.issue))return "A imagem parece escura. Se precisar ler detalhes, tente mais luz.";
        if("overexposed".equals(r.issue))return "A imagem parece muito clara. Evite reflexos ou luz direta.";
        if(r.small)return "A imagem é pequena. Se precisar ler texto, aproxime ou faça um recorte.";
        if("low_contrast".equals(r.issue))return "Há pouco contraste. Se os detalhes não aparecerem, tente outro ângulo.";
        return null;
    }
    /** CameraSession keeps its own bounded deadline. Explicit PASSIVE_UNFOCUSED is not focus.
     * Fixed-focus devices and unavailable AF metadata don't wait for a nonexistent autofocus.
     * elapsedMillis is from this capture/preview's existing deadline, not a new timer. */
    public static boolean settled(int frames, boolean exposureReady, boolean continuousAF, boolean afKnown,
                                  boolean focused, long elapsedMillis, long settleDeadlineMillis) {
        return (frames>5 && exposureReady && (!continuousAF || !afKnown || focused))
                || (settleDeadlineMillis>0 && elapsedMillis>settleDeadlineMillis);
    }
}
