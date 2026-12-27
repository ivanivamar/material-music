package com.ivan.materialmusic;

import android.content.ComponentName;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.session.MediaController;
import androidx.media3.session.SessionToken;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.common.util.concurrent.ListenableFuture;

import org.json.JSONObject;

import android.os.Bundle;
import android.util.Base64;

import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * Bridge between the web player store and the native player (phase C). JS: src/player/nativeEngine.ts.
 *
 * Holds a MediaController connected to MaterialMusicPlaybackService (which starts the service). All
 * controller calls happen on the main thread. Sends "state" events (index, media id, position,
 * playing, buffering, ended) on every change and twice a second while playing, and "error" events.
 *
 * In the background (activity stopped, e.g. screen locked) the twice-a-second ticks stop: the
 * WebView sleeps and Android queues every event until wake-up, when the whole backlog was replayed
 * (the slider ran through every song that had played, Oct 29, 2026). Changes (track, play/pause)
 * are still sent; on return to the foreground one fresh state goes out right away.
 */
@CapacitorPlugin(name = "MaterialMusicPlayer")
public class MaterialMusicPlayerPlugin extends Plugin {

    private final Handler main = new Handler(Looper.getMainLooper());
    private final List<Runnable> pending = new ArrayList<>();
    private ListenableFuture<MediaController> future;
    private MediaController controller;
    /** the activity is started (visible); main thread only */
    private boolean foreground = true;

    private final Runnable ticker = new Runnable() {
        @Override
        public void run() {
            if (controller == null) return;
            emitState();
            if (foreground && controller.isPlaying()) main.postDelayed(this, 500);
        }
    };

    @Override
    protected void handleOnStart() {
        super.handleOnStart();
        main.post(() -> {
            foreground = true;
            main.removeCallbacks(ticker);
            if (controller == null) return;
            emitState();
            if (controller.isPlaying()) main.postDelayed(ticker, 500);
        });
    }

    @Override
    protected void handleOnStop() {
        super.handleOnStop();
        main.post(() -> {
            foreground = false;
            main.removeCallbacks(ticker);
        });
    }

    @Override
    public void load() {
        main.post(this::connect);
    }

    private void connect() {
        if (future != null) return;
        SessionToken token = new SessionToken(getContext(), new ComponentName(getContext(), MaterialMusicPlaybackService.class));
        future = new MediaController.Builder(getContext(), token).buildAsync();
        future.addListener(() -> {
            try {
                controller = future.get();
            } catch (Exception e) {
                future = null;
                return;
            }
            controller.addListener(new Player.Listener() {
                @Override
                public void onEvents(@NonNull Player player, @NonNull Player.Events events) {
                    emitState();
                    main.removeCallbacks(ticker);
                    if (foreground && player.isPlaying()) main.postDelayed(ticker, 500);
                }

                @Override
                public void onPlayerError(@NonNull PlaybackException error) {
                    JSObject out = new JSObject();
                    MediaItem item = controller.getCurrentMediaItem();
                    out.put("index", controller.getCurrentMediaItemIndex());
                    out.put("mediaId", item != null ? item.mediaId : null);
                    out.put("code", error.getErrorCodeName());
                    out.put("message", describe(error));
                    notifyListeners("error", out);
                }
            });
            for (Runnable r : pending) r.run();
            pending.clear();
            emitState();
        }, ContextCompat.getMainExecutor(getContext()));
    }

    /** Run on the main thread once the controller is connected. */
    private void withController(PluginCall call, ControllerTask task) {
        main.post(() -> {
            Runnable r = () -> {
                try {
                    task.run(controller);
                    if (call != null) call.resolve();
                } catch (Exception e) {
                    if (call != null) call.reject(e.getMessage() != null ? e.getMessage() : "Player error", e);
                }
            };
            if (controller != null) r.run();
            else {
                pending.add(r);
                connect();
            }
        });
    }

    private interface ControllerTask {
        void run(MediaController c) throws Exception;
    }

    private JSObject snapshot(MediaController c) {
        JSObject out = new JSObject();
        MediaItem item = c.getCurrentMediaItem();
        out.put("index", c.getCurrentMediaItemIndex());
        out.put("mediaId", item != null ? item.mediaId : null);
        out.put("positionMs", c.getCurrentPosition());
        out.put("durationMs", c.getDuration());
        out.put("playing", c.isPlaying());
        out.put("playWhenReady", c.getPlayWhenReady());
        out.put("buffering", c.getPlaybackState() == Player.STATE_BUFFERING);
        out.put("ended", c.getPlaybackState() == Player.STATE_ENDED);
        out.put("idle", c.getPlaybackState() == Player.STATE_IDLE);
        out.put("count", c.getMediaItemCount());
        return out;
    }

    private void emitState() {
        if (controller == null) return;
        notifyListeners("state", snapshot(controller));
    }

    /* ── Plugin methods ─────────────────────────────── */

    /** { email, token, expiresAt } — the signed-in account and its current Drive token. */
    @PluginMethod
    public void setAuth(PluginCall call) {
        DriveAuth.setFromJs(getContext(), call.getString("email"), call.getString("token"), num(call, "expiresAt", 0));
        call.resolve();
    }

    /** Sign-out: forget the account and stop. */
    @PluginMethod
    public void clearAuth(PluginCall call) {
        DriveAuth.clear(getContext());
        // home screen widget: no "Resume" of the signed-out account's queue
        WidgetState.clear(getContext());
        MaterialMusicWidget.requestUpdate(getContext());
        withController(call, c -> {
            c.stop();
            c.clearMediaItems();
        });
    }

    /**
     * { items: [{ id, uri, title, artist, album, artworkUri }], index, positionMs, play, keepCurrent, repeat }
     *
     * Same list as now → only jumps (unless keepCurrent). keepCurrent with the current track at
     * `index` → the rest is rebuilt around it without interrupting playback (queue edits).
     * Otherwise the whole queue is replaced.
     */
    @PluginMethod
    public void setQueue(PluginCall call) {
        JSArray arr = call.getArray("items", new JSArray());
        List<MediaItem> items = new ArrayList<>();
        try {
            for (int i = 0; i < arr.length(); i++) items.add(toItem(arr.getJSONObject(i)));
        } catch (Exception e) {
            call.reject("Bad queue", e);
            return;
        }
        int index = (int) num(call, "index", 0);
        long positionMs = num(call, "positionMs", 0);
        boolean play = Boolean.TRUE.equals(call.getBoolean("play", false));
        boolean keepCurrent = Boolean.TRUE.equals(call.getBoolean("keepCurrent", false));
        String repeat = call.getString("repeat", "off");
        // home screen widget: the last queue, for its Resume (also with the app closed)
        if (!items.isEmpty()) WidgetState.saveQueue(getContext(), arr.toString());
        withController(call, c -> {
            if (items.isEmpty()) {
                c.stop();
                c.clearMediaItems();
                return;
            }
            int target = Math.max(0, Math.min(index, items.size() - 1));
            int n = c.getMediaItemCount();
            // same ids AND same URLs: a row whose URL changed (e.g. sent before the catalogue was
            // loaded, so it pointed at "missing") must be replaced, or it fails forever (Dec 8, 2026)
            boolean same = n == items.size();
            for (int i = 0; same && i < n; i++) same = sameItem(c.getMediaItemAt(i), items.get(i));
            MediaItem cur = c.getCurrentMediaItem();

            if (same) {
                if (!keepCurrent) c.seekTo(target, positionMs);
            } else if (keepCurrent && cur != null && sameItem(cur, items.get(target))) {
                int at = c.getCurrentMediaItemIndex();
                if (at + 1 < n) c.removeMediaItems(at + 1, n);
                if (at > 0) c.removeMediaItems(0, at);
                if (target > 0) c.addMediaItems(0, new ArrayList<>(items.subList(0, target)));
                if (target + 1 < items.size()) c.addMediaItems(target + 1, new ArrayList<>(items.subList(target + 1, items.size())));
            } else if (keepCurrent && cur != null && cur.mediaId.equals(items.get(target).mediaId)) {
                // same track, new URL: replace everything, staying where it is
                c.setMediaItems(items, target, c.getCurrentPosition());
            } else {
                c.setMediaItems(items, target, positionMs);
            }
            c.setRepeatMode("one".equals(repeat) ? Player.REPEAT_MODE_ONE : "all".equals(repeat) ? Player.REPEAT_MODE_ALL : Player.REPEAT_MODE_OFF);
            if (play) {
                if (c.getPlaybackState() == Player.STATE_IDLE || c.getPlaybackState() == Player.STATE_ENDED) c.prepare();
                c.play();
            }
        });
    }

    @PluginMethod
    public void play(PluginCall call) {
        withController(call, c -> {
            if (c.getMediaItemCount() == 0) return;
            if (c.getPlaybackState() == Player.STATE_IDLE) c.prepare();
            if (c.getPlaybackState() == Player.STATE_ENDED) c.seekTo(c.getCurrentMediaItemIndex(), 0);
            c.play();
        });
    }

    @PluginMethod
    public void pause(PluginCall call) {
        withController(call, MediaController::pause);
    }

    /** { positionMs } */
    @PluginMethod
    public void seek(PluginCall call) {
        long positionMs = num(call, "positionMs", 0);
        withController(call, c -> c.seekTo(positionMs));
    }

    /** { mode: off | all | one } */
    @PluginMethod
    public void setRepeat(PluginCall call) {
        String mode = call.getString("mode", "off");
        withController(call, c -> c.setRepeatMode("one".equals(mode) ? Player.REPEAT_MODE_ONE : "all".equals(mode) ? Player.REPEAT_MODE_ALL : Player.REPEAT_MODE_OFF));
    }

    /** { volume: 0..1 } */
    @PluginMethod
    public void setVolume(PluginCall call) {
        float volume = (float) Math.max(0, Math.min(1, call.getData().optDouble("volume", 1.0)));
        withController(call, c -> c.setVolume(volume));
    }

    /** Stop and empty the native queue. */
    @PluginMethod
    public void stop(PluginCall call) {
        withController(call, c -> {
            c.stop();
            c.clearMediaItems();
        });
    }

    /** → state + ids: what the native player has (e.g. kept playing while the app was closed). */
    @PluginMethod
    public void getState(PluginCall call) {
        main.post(() -> {
            Runnable r = () -> {
                JSObject out = snapshot(controller);
                JSArray ids = new JSArray();
                for (int i = 0; i < controller.getMediaItemCount(); i++) ids.put(controller.getMediaItemAt(i).mediaId);
                out.put("ids", ids);
                call.resolve(out);
            };
            if (controller != null) r.run();
            else {
                pending.add(r);
                connect();
            }
        });
    }

    /**
     * { name, base64 } → { uri }: a small file in the app's cache (DJ intro audio, the DJ mark for
     * the lock screen), played / shown by the service from the phone (step 22).
     */
    @PluginMethod
    public void putFile(PluginCall call) {
        String name = call.getString("name", "");
        String data = call.getString("base64", "");
        if (name == null || data == null || !name.matches("[A-Za-z0-9._~-]{1,80}")) {
            call.reject("Bad file name");
            return;
        }
        try {
            File dir = new File(getContext().getCacheDir(), "dj");
            if (!dir.exists() && !dir.mkdirs()) throw new Exception("No cache folder");
            File f = new File(dir, name);
            try (FileOutputStream out = new FileOutputStream(f)) {
                out.write(Base64.decode(data, Base64.DEFAULT));
            }
            // keep the folder small: intros older than two days go
            File[] old = dir.listFiles();
            long cutoff = System.currentTimeMillis() - 2L * 24 * 3600 * 1000;
            if (old != null) for (File o : old) if (o.lastModified() < cutoff && !o.getName().equals(name)) //noinspection ResultOfMethodCallIgnored
                o.delete();
            JSObject out = new JSObject();
            out.put("uri", Uri.fromFile(f).toString());
            call.resolve(out);
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "Could not write the file", e);
        }
    }

    /**
     * A number argument. Not call.getLong(): Capacitor's getLong only accepts values that arrive as
     * Java Longs, and anything below 2^31 (e.g. a seek to 95 000 ms) arrives as an Integer, so it
     * silently returned the default — every seek went to 0:00.
     */
    private static long num(PluginCall call, String name, long fallback) {
        return call.getData().optLong(name, fallback);
    }

    /**
     * Same track at the same URL. The URL travels in requestMetadata (the controller's copy has no
     * localConfiguration); when it isn't there, the id alone decides.
     */
    private static boolean sameItem(MediaItem have, MediaItem want) {
        if (!have.mediaId.equals(want.mediaId)) return false;
        Uri a = have.requestMetadata.mediaUri;
        return a == null || a.equals(want.requestMetadata.mediaUri);
    }

    /** Also used by the widget's Resume (WidgetState.loadQueue). */
    static MediaItem toItem(JSONObject o) throws Exception {
        String uri = o.getString("uri");
        MediaMetadata.Builder meta = new MediaMetadata.Builder()
            .setTitle(o.optString("title", ""))
            .setArtist(o.optString("artist", ""))
            .setAlbumTitle(o.optString("album", ""))
            .setIsPlayable(true);
        String art = o.optString("artworkUri", "");
        if (!art.isEmpty()) meta.setArtworkUri(Uri.parse(art));
        // DJ (step 22): the service shows "Skip session" for DJ items and plays intros at the voice volume
        if (o.optBoolean("dj", false)) {
            Bundle extras = new Bundle();
            extras.putBoolean(MaterialMusicPlaybackService.EXTRA_DJ, true);
            extras.putBoolean(MaterialMusicPlaybackService.EXTRA_INTRO, o.optBoolean("intro", false));
            extras.putFloat(MaterialMusicPlaybackService.EXTRA_VOLUME, (float) Math.max(0, Math.min(1, o.optDouble("volume", 1.0))));
            String line = o.optString("line", "");
            if (!line.isEmpty()) extras.putString(MaterialMusicPlaybackService.EXTRA_LINE, line);
            meta.setExtras(extras);
        }
        return new MediaItem.Builder()
            .setMediaId(o.getString("id"))
            .setUri(uri)
            // survives the trip to the session (see MaterialMusicPlaybackService.onAddMediaItems)
            .setRequestMetadata(new MediaItem.RequestMetadata.Builder().setMediaUri(Uri.parse(uri)).build())
            .setMediaMetadata(meta.build())
            .build();
    }

    private static String describe(PlaybackException e) {
        switch (e.errorCode) {
            case PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED:
            case PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT:
                return "Network error while streaming.";
            case PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS:
                return "Drive refused the stream.";
            case PlaybackException.ERROR_CODE_PARSING_CONTAINER_MALFORMED:
            case PlaybackException.ERROR_CODE_DECODING_FAILED:
            case PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED:
                return "The file couldn't be decoded.";
            default:
                return e.getMessage() != null ? e.getMessage() : "Playback failed.";
        }
    }

    @Override
    protected void handleOnDestroy() {
        main.removeCallbacks(ticker);
        if (future != null) MediaController.releaseFuture(future);
        future = null;
        controller = null;
    }
}
