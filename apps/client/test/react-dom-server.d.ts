/** React's renderer to HTML, which tests of hooks render them with, once, without a page. */
declare module "react-dom/server" {
  import type { ReactElement } from "react";

  export function renderToString(element: ReactElement): string;
}
