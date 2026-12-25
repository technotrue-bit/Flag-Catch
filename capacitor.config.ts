import type { CapacitorConfig } from "@capacitor/cli";

/**
 * The iPhone app: Capacitor's native shell around the offline app build (`npm run build:app` writes dist-app).
 * How to build and ship it is in docs/ios.md.
 */
const config: CapacitorConfig = {
  // The App Store bundle id. Change it before the first upload if you register a different one; it can't change after.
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
};

export default config;
