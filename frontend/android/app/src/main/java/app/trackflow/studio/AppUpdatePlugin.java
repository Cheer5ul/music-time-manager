package app.trackflow.studio;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Updates the app from a new APK: downloads it inside the app (no browser, so no link-capturing app can stall it)
 * and hands it to the system installer. Same signing key and a higher versionCode, so Android updates in place
 * and keeps the sign-in and saved data.
 */
@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {

    private static final String RELEASE_URL =
        "https://github.com/Cheer5ul/music-time-manager/releases/download/android-v%d/trackflow.apk";

    /** { build } → downloads that release with "progress" events ({ percent }), checks it, then opens the installer. */
    @PluginMethod
    public void install(PluginCall call) {
        Integer build = call.getInt("build");
        if (build == null || build <= 0) {
            call.reject("Bad build number");
            return;
        }
        // Only our own release URL: the page cannot point the installer at another file.
        String url = String.format(java.util.Locale.ROOT, RELEASE_URL, build);
        new Thread(() -> {
            File apk = new File(getContext().getCacheDir(), "update.apk");
            try {
                download(url, apk);
                checkIsNewerSelf(apk);
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
                Intent intent = new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
                call.resolve();
            } catch (Exception e) {
                apk.delete();
                call.reject("Update download failed", e);
            }
        }).start();
    }

    /** Same app and a higher version; the installer itself refuses a different signing key for the same package. */
    private void checkIsNewerSelf(File apk) throws Exception {
        PackageManager pm = getContext().getPackageManager();
        PackageInfo update = pm.getPackageArchiveInfo(apk.getPath(), 0);
        PackageInfo installed = pm.getPackageInfo(getContext().getPackageName(), 0);
        if (update == null || !getContext().getPackageName().equals(update.packageName)
            || PackageInfoCompat.getLongVersionCode(update) <= PackageInfoCompat.getLongVersionCode(installed)) {
            throw new Exception("Not a newer TrackFlow APK");
        }
    }

    private void download(String url, File target) throws Exception {
        // HttpURLConnection follows the https redirects to the GitHub file host by itself.
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(30000);
        try {
            if (connection.getResponseCode() != 200) throw new Exception("HTTP " + connection.getResponseCode());
            long total = connection.getContentLengthLong();
            try (InputStream in = connection.getInputStream(); OutputStream out = new FileOutputStream(target)) {
                byte[] buffer = new byte[64 * 1024];
                long done = 0;
                int lastPercent = -1;
                for (int read; (read = in.read(buffer)) != -1; ) {
                    out.write(buffer, 0, read);
                    done += read;
                    int percent = total > 0 ? (int) (done * 100 / total) : -1;
                    if (percent != lastPercent) {
                        lastPercent = percent;
                        JSObject event = new JSObject();
                        event.put("percent", percent);
                        notifyListeners("progress", event);
                    }
                }
            }
        } finally {
            connection.disconnect();
        }
    }
}
