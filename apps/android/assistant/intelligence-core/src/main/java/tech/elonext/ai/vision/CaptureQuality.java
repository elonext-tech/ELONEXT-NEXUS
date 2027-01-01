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
        String issue=mean<45&&dr>=.65?"low_light":mean>220&&br>=.65?"overexposed":contrast<12?"low_contrast":blurry(argb,width,height)?"blurry":"none";
        return new Report(n,mean,dr,br,contrast,issue,Math.min(width,height)<160);
    }
    /** Under this, on the reduced copy, no edge of the picture is sharp. Measured on 28 synthetic pictures, not on a phone's camera:
     * the sharp ones gave 349 or more. Conservative: a light blur, strong noise or only the centre out of focus is not noticed. */
    static final double SOFT = 15, EDGES = 0.002;
    /** Variance of the 4-neighbour Laplacian in one pass (Welford), adapted to Java from iZenrix/blur-check, MIT: see THIRD_PARTY_NOTICES.md.
     * Needs real edges to judge: a wall, the sky or a smooth gradient is not called blurred. */
    static boolean blurry(int[] argb, int width, int height) {
        double k=Math.min(1,384.0/Math.max(width,height));
        int w=(int)Math.round(width*k), h=(int)Math.round(height*k), n=0, edges=0;
        if(w<64||h<64)return false;
        float[] g=new float[w*h];
        for(int y=0;y<h;y++)for(int x=0;x<w;x++){
            double l=0;
            for(int j=1;j<4;j+=2)for(int i=1;i<4;i+=2){
                int px=argb[Math.min(height-1,(int)((y+j/4.0)*height/h))*width+Math.min(width-1,(int)((x+i/4.0)*width/w))];
                if((px>>>24)<250)l=Double.NaN;
                l+=(54*((px>>>16)&255)+183*((px>>>8)&255)+19*(px&255))/1024.0;
            }
            g[y*w+x]=(float)l;
        }
        double mean=0, m2=0;
        for(int y=1;y<h-1;y++)for(int x=1;x<w-1;x++){
            int p=y*w+x;
            double l=g[p-w]+g[p-1]-4.0*g[p]+g[p+1]+g[p+w], d=l-mean;
            if(Double.isNaN(l))continue;
            mean+=d/++n; m2+=d*(l-mean);
            if(Math.hypot(g[p+1]-g[p-1],g[p+w]-g[p-w])>=16)edges++;
        }
        return n>=(w-2)*(h-2)/2 && edges>=n*EDGES && m2/n<SOFT;
    }
    /** Advisory only; never blocks sending the owner's selected image. */
    public static String hint(Report r) {
        if(r.samples==0)return null;
        if("low_light".equals(r.issue))return "A imagem parece escura. Se precisar ler detalhes, tente mais luz.";
        if("overexposed".equals(r.issue))return "A imagem parece muito clara. Evite reflexos ou luz direta.";
        if(r.small)return "A imagem é pequena. Se precisar ler texto, aproxime ou faça um recorte.";
        if("low_contrast".equals(r.issue))return "Há pouco contraste. Se os detalhes não aparecerem, tente outro ângulo.";
        if("blurry".equals(r.issue))return "A imagem parece desfocada. Para ler os detalhes, segure o celular firme e tire outra foto.";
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
