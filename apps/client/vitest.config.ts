import { defineConfig } from "vitest/config";

const usual = [".mjs", ".js", ".mts", ".ts", ".jsx", ".tsx", ".json"];

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { extensions: [".web.ts", ".web.tsx", ...usual] },
        test: {
          name: "app on the web",
          include: ["test/**/*.test.ts"],
          exclude: ["test/ipad/**"],
        },
      },
      {
        resolve: { extensions: usual },
        test: { name: "app on the iPad", include: ["test/ipad/**/*.test.ts"] },
      },
    ],
  },
});
