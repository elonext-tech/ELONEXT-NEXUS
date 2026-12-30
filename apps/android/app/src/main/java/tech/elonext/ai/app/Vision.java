package tech.elonext.ai.app;

import android.net.Uri;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import java.util.function.BooleanSupplier;
import tech.elonext.ai.governor.ResourceGovernor;
import tech.elonext.ai.knowledge.DocumentParser;
import tech.elonext.ai.knowledge.KnowledgeBase;
import tech.elonext.ai.knowledge.PageReader;
import tech.elonext.ai.knowledge.PageSource;
import tech.elonext.ai.models.ModelInstaller;
import tech.elonext.ai.models.ModelSpec;
import tech.elonext.ai.onnx.OnnxSession;
import tech.elonext.ai.vision.OcrEngine;
import tech.elonext.ai.vision.OcrPage;
import tech.elonext.ai.vision.OrientationClassifier;
import tech.elonext.ai.vision.RgbImage;
import tech.elonext.ai.vision.TextDetector;
import tech.elonext.ai.vision.TextRecognizer;
import tech.elonext.ai.vision.VideoStory;
import tech.elonext.ai.vision.VisualAssistant;
import tech.elonext.ai.engine.LlmEngine;
import tech.elonext.ai.engine.NativeLlm;

/**
 * Offline reading of PDFs and images for the app: the OCR models of the installed bundle are opened for
 * one reading session and closed right after it (never resident), with the thread count the Resource
 * Governor allows. PDFs use their own text layer first; OCR runs only on pages without one.
 * Image understanding (describe, ask, documents, charts, video frames) runs on the local vision model with
 * the OCR text fused in where the text matters; images come only from what the owner picks.
 */
final class Vision {
    /** Largest page or image handed to OCR (≈ A4 at 200 dpi). */
    static final long MAX_PIXELS = 4_200_000L;

    private final Core core;

    Vision(Core core) { this.core = core; }

    ModelSpec ocrModel() {
        for (ModelSpec s : core.catalog) if ("ocr".equals(s.role) && core.installer.state(s.id) == ModelInstaller.State.INSTALLED) return s;
        return null;
    }

    /** The OCR engine of one reading session; closing it unloads every model it opened. */
    static final class Session implements AutoCloseable {
        final OcrEngine engine;
        private final List<OnnxSession> open;

        Session(OcrEngine engine, List<OnnxSession> open) { this.engine = engine; this.open = open; }

        @Override public void close() { for (OnnxSession s : open) s.close(); }
    }

    /** Opens the OCR models, or returns null when none is installed. */
    Session open() throws IOException {
        ModelSpec s = ocrModel();
        if (s == null) return null;
        ResourceGovernor.Budget b = core.ai.budget();
        int threads = Math.max(1, Math.min(4, b.threads));
        List<OnnxSession> open = new ArrayList<>();
        try (Core.Borrowed files = core.borrow(s)) {
            File dir = files.dir;
            OnnxSession det = OnnxSession.open(new File(dir, "det.onnx"), threads, false);
            open.add(det);
            OnnxSession rec = OnnxSession.open(new File(dir, "rec.onnx"), threads, false);
            open.add(rec);
            File oriFile = new File(dir, "ori.onnx");
            OnnxSession ori = oriFile.isFile() ? OnnxSession.open(oriFile, 1, false) : null;
            if (ori != null) open.add(ori);
            List<String> chars = TextRecognizer.dictionary(Files.readAllBytes(new File(dir, "rec.yml").toPath()));
            OcrEngine engine = new OcrEngine(new TextDetector(det, new TextDetector.Settings()), new TextRecognizer(rec, chars, 2400, 4800),
                    ori == null ? null : OrientationClassifier.page(ori), null, new OcrEngine.Options());
            return new Session(engine, open);
        } catch (IOException | RuntimeException | UnsatisfiedLinkError e) {
            for (OnnxSession x : open) x.close();
            throw e instanceof IOException ? (IOException) e : new IOException("não consegui abrir a leitura de textos: " + e.getMessage(), e);
        }
    }

    static boolean paged(String mime) { return "application/pdf".equals(mime) || "image/*".equals(mime); }

    /** Reads a PDF or an image and stores it in the library, page by page. */
    String importPaged(String name, byte[] data, BooleanSupplier cancelled, PageReader.Progress progress) throws Exception {
        KnowledgeBase.Imported dup = core.ai.knowledge.existing(data);
        if (dup != null) return "já existia: " + dup.title;
        String mime = DocumentParser.mimeOf(name);
        String title = name.replaceAll("^.*[/\\\\]", "").replaceAll("\\.[^.]+$", "");
        try (Session ocr = open(); PageSource src = "application/pdf".equals(mime) ? new PdfSource(core.context.getCacheDir(), data) : new ImageSource(data)) {
            if (ocr == null && !"application/pdf".equals(mime)) throw new IOException(ModelNames.absent(ModelNames.READING));
            PageReader.Result r = new PageReader(ocr == null ? null : ocr.engine::read, MAX_PIXELS).read(title, mime, src, cancelled, progress);
            if (r.parsed.sections.isEmpty()) {
                return "sem texto legível: " + title + (AppEdition.test() ? " — " + r.stats.summary() : "") + (r.stats.warnings.isEmpty() ? "" : ". " + r.stats.warnings.get(0));
            }
            KnowledgeBase.Imported k = core.ai.knowledge.importParsed(r.parsed, data, "arquivo local", null, null);
            return "importado: " + k.title + " (" + k.chunks + " trechos)" + (AppEdition.test() ? " — " + r.stats.summary() : "");
        }
    }

    /** Image understanding needs a projector and its language model installed. */
    boolean understandingAvailable() { return core.engines.visionAvailable(); }

    /** The model answering about an image right now, so a closed camera does not leave it working for nobody. */
    private volatile NativeLlm working;

    /** Stops the answer in progress about an image, if there is one; text answers are not touched. */
    void cancel() { NativeLlm m = working; if (m != null) m.cancel(); }

    /** Describes or answers about one image the owner picked; nothing is stored. */
    VisualAssistant.Result understand(byte[] data, VisualAssistant.Task task, String question, LlmEngine.TokenSink sink) throws Exception {
        if (!core.ai.guardian.allow("vision")) throw new IOException("parei de olhar imagens depois de falhas seguidas; tente em alguns minutos");
        RgbImage img = ImageSource.decode(data, MAX_PIXELS);
        try {
            NativeLlm vlm = core.engines.acquireVision(core.ai.budget());
            working = vlm;
            try (Session ocr = VisualAssistant.fusesByDefault(task) ? open() : null) {
                VisualAssistant.Result r = new VisualAssistant(vlm, ocr == null ? null : ocr.engine).answer(img, task, question, sink);
                core.ai.guardian.success("vision");
                return r;
            } finally {
                working = null;
            }
        } catch (Exception e) {
            core.ai.guardian.failure("vision", String.valueOf(e.getMessage()));
            throw e;
        }
    }

    /** Scenes of one video described at the central: enough to tell what happens, few enough for the free allowance. */
    static final int SCENES = 4;

    /**
     * Reads a video in steps, each with its own model and none at the same time: the scenes, the text on screen and the
     * speech. A step that cannot be done is left out and said in {@code missing}; with none, nothing can be read. The scenes and the
     * speech go to the central only when the owner allowed it for this video ({@code scenes}, {@code far}).
     */
    VideoStory readVideo(Uri uri, List<String> missing, java.util.function.Consumer<String> progress, BooleanSupplier cancelled,
            tech.elonext.ai.nexus.NexusTranscriber far, boolean scenes) throws Exception {
        if (!core.ai.guardian.allow("vision")) throw new IOException("parei de olhar imagens depois de falhas seguidas; tente em alguns minutos");
        VideoStory story = new VideoStory();
        List<VisualAssistant.Frame> frames = VisualAssistant.distinctFrames(VideoFrames.sample(core.context, uri, 8, 768), 12, 8);
        if (understandingAvailable()) {
            progress.accept("Olhando as cenas…");
            try {
                NativeLlm vlm = core.engines.acquireVision(core.ai.budget());
                working = vlm;
                VisualAssistant eyes = new VisualAssistant(vlm, null);
                for (VisualAssistant.Frame f : frames) { if (cancelled.getAsBoolean()) return story; story.add(VideoStory.Kind.SEEN, f.timeMs, eyes.moment(f)); }
                core.ai.guardian.success("vision");
            } catch (Exception e) {
                core.ai.guardian.failure("vision", String.valueOf(e.getMessage()));
                missing.add("as cenas (" + e.getMessage() + ")");
            } finally { working = null; }
        } else if (scenes) {
            progress.accept("Olhando as cenas…");
            int step = Math.max(1, (frames.size() + SCENES - 1) / SCENES);
            try {
                for (int i = 0; i < frames.size(); i += step) {
                    if (cancelled.getAsBoolean()) return story;
                    VisualAssistant.Frame f = frames.get(i);
                    story.add(VideoStory.Kind.SEEN, f.timeMs, core.nexus.scene(f.image, "O que aparece nesta cena de um vídeo? Responda em uma frase curta, sem dizer quem é a pessoa."));
                }
            } catch (IOException e) { missing.add("parte das cenas (" + e.getMessage() + ")"); }
        } else missing.add("as cenas (elas são descritas pela NEXUS, quando você permite)");
        if (ocrModel() != null) {
            progress.accept("Lendo o texto na tela…");
            try (Session ocr = open()) {
                for (VisualAssistant.Frame f : frames) { if (cancelled.getAsBoolean()) return story; story.add(VideoStory.Kind.WRITTEN, f.timeMs, ocr.engine.read(f.image).text()); }
            } catch (IOException | RuntimeException e) { missing.add("o texto na tela (" + e.getMessage() + ")"); }
        } else missing.add("o texto na tela (a leitura de textos não está nesta instalação)");
        if (far != null || core.voice().recognitionInstalled()) {
            progress.accept("Ouvindo a fala…");
            try (tech.elonext.ai.voice.FileTranscriber.PcmSource src = AudioFileSource.open(core.context, uri)) {
                for (tech.elonext.ai.voice.FileTranscriber.Segment s : core.voice().transcribeFile(src, null, cancelled, far)) story.length(s.endMs).add(VideoStory.Kind.SAID, s.startMs, s.text);
                if (far != null && far.stopped() != null) missing.add("parte da fala (" + far.stopped() + ")");
            } catch (IOException | RuntimeException e) { missing.add("a fala (" + e.getMessage() + ")"); }
        } else missing.add("a fala (ela é transcrita pela NEXUS, quando você permite)");
        return story;
    }

    /** Reads the text of one image without storing anything (quick read). */
    OcrPage readImage(byte[] data) throws IOException {
        try (Session ocr = open()) {
            if (ocr == null) throw new IOException(ModelNames.absent(ModelNames.READING));
            RgbImage img = ImageSource.decode(data, MAX_PIXELS);
            return ocr.engine.read(img);
        }
    }
}
