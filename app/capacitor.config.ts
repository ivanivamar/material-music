import type { CapacitorConfig } from '@capacitor/cli'

/**
 * Android app (step 7). The web build in dist/ is bundled into the APK, so the UI works offline;
 * Drive, Google sign-in and audio go through the native MaterialMusicNative plugin
 * (android/app/src/main/java/com/ivan/materialmusic/MaterialMusicNativePlugin.kt).
 */
const config: CapacitorConfig = {
  appId: 'com.ivan.materialmusic',
  appName: 'Material Music',
  webDir: 'dist',
  backgroundColor: '#050505',
  plugins: {
    SystemBars: {
      // edge-to-edge: the page pads itself with env(safe-area-inset-*) (index.html has viewport-fit=cover)
      insetsHandling: 'native',
      initialViewportFitValueHint: 'cover',
      style: 'DARK', // light status-bar icons on the dark UI
    },
    // New Releases reminders (native/releaseNotify.ts): the Material Music glyph in the status bar
    LocalNotifications: {
      smallIcon: 'ic_stat_material_music',
      iconColor: '#C9C1FF', // Material Music lilac
    },
  },
}

export default config
