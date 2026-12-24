if (process.env.EXPO_PUBLIC_IPAD_APP === "new") {
  require("./src/documents/start");
  require("./src/switch/in-new-ipad-app").followInNewIPadApp();
} else require("./src/register-app");
