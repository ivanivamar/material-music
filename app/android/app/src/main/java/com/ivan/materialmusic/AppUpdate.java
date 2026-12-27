package com.ivan.materialmusic;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.annotation.Nullable;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * The app updating itself (Dec 2026): the APK of a GitHub release is downloaded here and handed to
 * Android's installer, without the browser. JS decides when (src/native/updates.ts).
 *
 * Android asks once to allow installs from this app. After that, Android 12+ may install an update of
 * the app by itself without asking again; when it wants a confirmation it shows its own dialog. The
 * new APK must be signed with the same key: the system checks that. A finished download stays in the
 * cache, so it can still be installed after a restart.
 */
final class AppUpdate {
    /** only this repository's releases */
    private static final String HOST = "github.com", PATH = "/ivanivamar/";
    static final String PREFS = "app-update";

    interface Progress {
        void at(int percent);
    }

    private AppUpdate() {}

    /* ── The downloaded file ─────────────────────────── */

    private static File dir(Context ctx) {
        File d = new File(ctx.getCacheDir(), "update");
        //noinspection ResultOfMethodCallIgnored
        d.mkdirs();
        return d;
    }

    private static File file(Context ctx, long code) {
        return new File(dir(ctx), "material-music-" + code + ".apk");
    }

    static long codeOf(PackageInfo info) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? info.getLongVersionCode() : info.versionCode;
    }

    static long currentCode(Context ctx) {
        try {
            return codeOf(ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0));
        } catch (PackageManager.NameNotFoundException e) {
            return Long.MAX_VALUE;
        }
    }

    /** The version of an APK of this app; 0 when it isn't one (or is damaged). */
    private static long versionOf(Context ctx, File apk) {
        PackageInfo info = ctx.getPackageManager().getPackageArchiveInfo(apk.getPath(), 0);
        return info != null && ctx.getPackageName().equals(info.packageName) ? codeOf(info) : 0;
    }

    /** The newest downloaded version above the installed one, else 0. Anything else in the folder goes. */
    static synchronized long ready(Context ctx) {
        long now = currentCode(ctx), best = 0;
        File[] files = dir(ctx).listFiles((d, name) -> name.endsWith(".apk"));
        if (files == null) return 0;
        for (File f : files) {
            long code = versionOf(ctx, f);
            if (code > now && f.equals(file(ctx, code))) best = Math.max(best, code);
        }
        for (File f : files) {
            if (best == 0 || !f.equals(file(ctx, best))) //noinspection ResultOfMethodCallIgnored
                f.delete();
        }
        return best;
    }

    static boolean metered(Context ctx) {
        ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
        return cm == null || cm.isActiveNetworkMetered();
    }

    static void download(Context ctx, String url, long code, Progress progress) throws IOException {
        Uri u = Uri.parse(url);
        if (!"https".equals(u.getScheme()) || !HOST.equals(u.getHost()) || u.getPath() == null || !u.getPath().startsWith(PATH)) {
            throw new IOException("Not an update of this app.");
        }
        File to = file(ctx, code), part = new File(to.getPath() + ".part");
        if (versionOf(ctx, to) == code) return;
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15_000);
        c.setReadTimeout(30_000);
        try {
            if (c.getResponseCode() != 200) throw new IOException("GitHub answered " + c.getResponseCode() + ".");
            long total = c.getContentLengthLong(), done = 0;
            int shown = -1;
            try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(part)) {
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n);
                    done += n;
                    int pct = total > 0 ? (int) (done * 100 / total) : 0;
                    if (pct != shown) progress.at(shown = pct);
                }
            }
            if (total > 0 && done != total) throw new IOException("The download was cut short.");
            if (versionOf(ctx, part) != code) throw new IOException("The downloaded file isn't this version.");
            if (!part.renameTo(to)) throw new IOException("Couldn't store the update.");
        } finally {
            c.disconnect();
            //noinspection ResultOfMethodCallIgnored
            part.delete();
        }
    }

    /* ── Installing ──────────────────────────────────── */

    /** May this app install apps? (Android's one-time permission) */
    static boolean allowed(Context ctx) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.O || ctx.getPackageManager().canRequestPackageInstalls();
    }

    /** The page of Android's settings where it is allowed. */
    static Intent allowPage(Context ctx) {
        return new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName()));
    }

    /** Hand the downloaded APK to the system. What happens next arrives in UpdateReceiver. */
    static void install(Context ctx, long code) throws IOException {
        File apk = file(ctx, code);
        if (versionOf(ctx, apk) != code) throw new IOException("The update has to be downloaded again.");
        PackageInstaller installer = ctx.getPackageManager().getPackageInstaller();
        for (PackageInstaller.SessionInfo old : installer.getMySessions()) {
            try {
                installer.abandonSession(old.getSessionId());
            } catch (Exception ignored) {
                // already finished
            }
        }
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(ctx.getPackageName());
        params.setSize(apk.length());
        if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = installer.createSession(params);
        PackageInstaller.Session session = installer.openSession(id);
        try {
            try (InputStream in = new FileInputStream(apk); OutputStream out = session.openWrite("app", 0, apk.length())) {
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                session.fsync(out);
            }
            // the system fills in the result: the intent has to be mutable
            Intent result = new Intent(ctx, UpdateReceiver.class).setAction(UpdateReceiver.ACTION_RESULT);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            updating(ctx, true);
            session.commit(PendingIntent.getBroadcast(ctx, id, result, flags).getIntentSender());
        } catch (IOException | RuntimeException e) {
            updating(ctx, false);
            session.abandon();
            throw e;
        } finally {
            session.close();
        }
    }

    /** Remembered across the restart, so the new version can say it's done. */
    static void updating(Context ctx, boolean on) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("updating", on).commit();
    }

    static boolean wasUpdating(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("updating", false);
    }

    /** Why it didn't install, in words; null when the person said no. */
    @Nullable
    static String reason(int status) {
        switch (status) {
            case PackageInstaller.STATUS_FAILURE_ABORTED:
                return null;
            case PackageInstaller.STATUS_FAILURE_STORAGE:
                return "There isn't enough space on the phone for the update.";
            case PackageInstaller.STATUS_FAILURE_BLOCKED:
                return "The phone blocked the update.";
            case PackageInstaller.STATUS_FAILURE_CONFLICT:
                return "The update isn't signed like the installed app.";
            default:
                return "The update couldn't be installed.";
        }
    }
}
