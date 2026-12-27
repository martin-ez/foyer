/**
 * The config plugin that gives the iPad app the id in `BUILD_APP_ID`, which `scripts/ipad.mjs` sets
 * as it builds for an iPad. Without it, as on a simulator, the app has the id in `app.json`.
 * @param {import("expo/config").ExpoConfig} config
 */
export default function withAppId(config) {
  const id = process.env.BUILD_APP_ID;
  return id ? { ...config, ios: { ...config.ios, bundleIdentifier: id } } : config;
}
