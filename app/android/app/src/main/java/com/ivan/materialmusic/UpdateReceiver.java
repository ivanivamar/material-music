package com.ivan.materialmusic;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;
import android.util.Log;

import androidx.core.app.NotificationCompat;

/**
 * What Android's installer answers (AppUpdate.install): it may need the person's confirmation, or it
 * failed. When the new version is in place the app has been closed, so a notification brings it back.
 */
public class UpdateReceiver extends BroadcastReceiver {
    static final String ACTION_RESULT = "com.ivan.materialmusic.UPDATE_RESULT";
    private static final String CHANNEL = "updates";
    private static final int NOTE = 7301;

    @Override
    @SuppressWarnings("deprecation") // getParcelableExtra(String): the typed one needs Android 13
    public void onReceive(Context ctx, Intent intent) {
        if (Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) {
            boolean ours = AppUpdate.wasUpdating(ctx);
            AppUpdate.updating(ctx, false);
            if (ours) tell(ctx);
            return;
        }
        if (!ACTION_RESULT.equals(intent.getAction())) return;
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm != null) MaterialMusicNativePlugin.show(ctx, confirm);
            return;
        }
        if (status == PackageInstaller.STATUS_SUCCESS) return;
        AppUpdate.updating(ctx, false);
        Log.w("AppUpdate", "Install failed (" + status + "): " + intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
        MaterialMusicNativePlugin.updateEnded(AppUpdate.reason(status));
    }

    private static void tell(Context ctx) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (nm == null || open == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Updates", NotificationManager.IMPORTANCE_DEFAULT));
        }
        Notification n = new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_material_music)
            .setContentTitle("Material Music is up to date")
            .setContentText("Tap to open it")
            .setContentIntent(PendingIntent.getActivity(ctx, NOTE, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
            .setAutoCancel(true)
            .setTimeoutAfter(10 * 60_000)
            .build();
        nm.notify(NOTE, n);
    }
}
