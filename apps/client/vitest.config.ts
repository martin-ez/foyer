import { defineConfig } from "vitest/config";

const usual = [".mjs", ".js", ".mts", ".ts", ".jsx", ".tsx", ".json"];

export default defineConfig({
  test: {
    projects: [
      {
        test: { name: "tools", exclude: ["**/node_modules/**", "test/documents/**"] },
      },
      {
        resolve: { extensions: [".web.ts", ".web.tsx", ...usual] },
        test: {
          name: "app on the web",
          include: ["test/documents/**/*.test.ts"],
          exclude: ["test/documents/ipad/**"],
        },
      },
      {
        resolve: { extensions: usual },
        test: { name: "app on the iPad", include: ["test/documents/ipad/**/*.test.ts"] },
      },
    ],
  },
});
