import { defineConfig } from "vitest/config";

const skiaWithoutReactNative = "react-native-skia/lib/commonjs/headless";

const alias = [{ find: /^react-native-skia$/, replacement: skiaWithoutReactNative }];
const usual = [".mjs", ".js", ".mts", ".ts", ".jsx", ".tsx", ".json"];
const setupFiles = ["./test/load-skia.ts"];

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: { name: "app", setupFiles, exclude: ["**/node_modules/**", "test/documents/**"] },
      },
      {
        resolve: { alias, extensions: [".web.ts", ".web.tsx", ...usual] },
        test: {
          name: "new app on the web",
          setupFiles,
          include: ["test/documents/**/*.test.ts"],
          exclude: ["test/documents/ipad/**"],
        },
      },
      {
        resolve: { alias, extensions: usual },
        test: {
          name: "new app on the iPad",
          setupFiles,
          include: ["test/documents/ipad/**/*.test.ts"],
        },
      },
    ],
  },
});
