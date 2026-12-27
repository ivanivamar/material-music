package com.ivan.materialmusic;

import android.content.Context;
import android.content.SharedPreferences;

import java.util.Map;
import java.util.Set;

/**
 * The app's preference files, "material-music.<name>". Until Dec 2026 they were "pelagic.<name>": the
 * first time one is opened, what the old file holds (the account, the downloads, the widget) moves over.
 */
final class Prefs {
    private Prefs() {}

    static synchronized SharedPreferences open(Context ctx, String name) {
        Context app = ctx.getApplicationContext();
        SharedPreferences now = app.getSharedPreferences("material-music." + name, Context.MODE_PRIVATE);
        SharedPreferences old = app.getSharedPreferences("pelagic." + name, Context.MODE_PRIVATE);
        Map<String, ?> all = old.getAll();
        if (all.isEmpty()) return now;
        SharedPreferences.Editor e = now.edit();
        for (Map.Entry<String, ?> x : all.entrySet()) {
            String k = x.getKey();
            Object v = x.getValue();
            if (now.contains(k)) continue;
            if (v instanceof String) e.putString(k, (String) v);
            else if (v instanceof Boolean) e.putBoolean(k, (Boolean) v);
            else if (v instanceof Integer) e.putInt(k, (Integer) v);
            else if (v instanceof Long) e.putLong(k, (Long) v);
            else if (v instanceof Float) e.putFloat(k, (Float) v);
            else if (v instanceof Set) {
                @SuppressWarnings("unchecked")
                Set<String> s = (Set<String>) v;
                e.putStringSet(k, s);
            }
        }
        if (e.commit()) old.edit().clear().commit();
        return now;
    }
}
