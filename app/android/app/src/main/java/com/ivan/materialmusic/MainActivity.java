package com.ivan.materialmusic;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // local plugins must be registered before the bridge starts
        registerPlugin(MaterialMusicNativePlugin.class);
        registerPlugin(MaterialMusicPlayerPlugin.class);
        registerPlugin(MaterialMusicDownloadsPlugin.class);
        registerPlugin(MaterialMusicWidgetPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
