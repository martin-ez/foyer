/** Where Claude reaches Foyer's tools, which is the address someone gives it. */
export const connectorPath = "/mcp";

/** Where an app exchanges a member's yes, or its refresh key, for keys. */
export const keysPath = "/auth/token";

/** The page where a member says whether an app may connect. */
export const askingPath = "/connect";

/** Where Foyer says how to sign in to the connector. */
export const resourcePath = `/.well-known/oauth-protected-resource${connectorPath}`;

/** Where Foyer says how apps sign in to it. */
export const signInPath = "/.well-known/oauth-authorization-server";
