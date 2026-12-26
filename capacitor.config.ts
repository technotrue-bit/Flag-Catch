import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Native shells around the offline app build (`npm run build:app` writes dist-app).
 * How to build and ship them: docs/ios.md and docs/android.md.
 */
const config: CapacitorConfig = {
  // App Store bundle id / Play applicationId. Change it before the first upload if you register a different one; it can't change after.
  appId: "com.trueaigaming.flagpop",
  appName: "Flag Pop",
  webDir: "dist-app",
  // The page's own sky blue behind the web view, so opening the app never flashes white.
  backgroundColor: "#7cc4f2",
  ios: {
    // The page lays itself out under the notch and home bar with env(safe-area-inset-*) (viewport-fit=cover).
    contentInset: "never",
    scrollEnabled: false,
    allowsLinkPreview: false,
    backgroundColor: "#7cc4f2",
    preferredContentMode: "mobile",
  },
  android: {
    backgroundColor: "#7cc4f2",
  },
  // Edge-to-edge: viewport-fit=cover is already on the page, so Capacitor fills env(safe-area-inset-*).
  SystemBars: {
    insetsHandling: "css",
    initialViewportFitValueHint: "cover",
  },
};

export default config;
