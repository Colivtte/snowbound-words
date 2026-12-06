import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "io.github.colivtte.snowboundwords",
  appName: "雪笺",
  webDir: "dist",
  server: {
    androidScheme: "https",
    allowNavigation: [
      "colivtte.github.io",
      "static.wikia.nocookie.net",
      "*.nocookie.net",
    ],
  },
  android: {
    backgroundColor: "#071326",
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
