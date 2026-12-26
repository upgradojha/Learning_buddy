import type { CapacitorConfig } from "@capacitor/cli";
const config: CapacitorConfig = {
  appId: "app.phraseway.learn",
  appName: "Phraseway",
  webDir: "dist",
  ...(process.env.MOBILE_ORIGIN
    ? { server: { url: process.env.MOBILE_ORIGIN, cleartext: false } }
    : {}),
};
export default config;
