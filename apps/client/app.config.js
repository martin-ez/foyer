const { expo } = require("./app.json");

/** Foyer's settings, where the new app follows the iPad's light and dark. Which app the iPad opens
 *  is `EXPO_PUBLIC_IPAD_APP`: today's, or the `new` one. */
module.exports = () => ({
  ...expo,
  userInterfaceStyle:
    process.env.EXPO_PUBLIC_IPAD_APP === "new" ? "automatic" : expo.userInterfaceStyle,
});
