package tech.elonext.ai.app;

import android.content.Context;
import com.google.android.gms.tasks.Tasks;
import com.google.android.play.core.integrity.IntegrityManagerFactory;
import com.google.android.play.core.integrity.IntegrityTokenRequest;
import java.util.concurrent.TimeUnit;
import tech.elonext.ai.nexus.AppCheck;

/** The proof of the official app for the central. The central only counts who has one; it refuses nobody until the owner turns that on. */
final class AppProof {
    /** Public name of the app in the owner's Firebase project. */
    private static final String APP_ID = "1:817099801989:android:02b0593f14059d9b8230ec", OFFICIAL = "tech.elonext.ai";
    private AppProof() {}

    /** Null in the test edition: only the official one is registered. */
    static AppCheck of(Context c) {
        if (!OFFICIAL.equals(c.getPackageName())) return null;
        Context app = c.getApplicationContext();
        return new AppCheck(BuildConfig.NEXUS_URL, GoogleSheet.identity(app), APP_ID, (challenge, project) ->
            Tasks.await(IntegrityManagerFactory.create(app).requestIntegrityToken(IntegrityTokenRequest.builder().setNonce(challenge).setCloudProjectNumber(project).build()), 20, TimeUnit.SECONDS).token(),
            android.os.SystemClock::elapsedRealtime);
    }
}
