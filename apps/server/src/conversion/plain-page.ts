/** A page the backend answers by itself, without the web app, in Foyer's colours. `style` and
 *  `script` are added to its own. */
export function plainPage({
  title,
  heading,
  content,
  style = "",
  script = "",
}: {
  title: string;
  heading: string;
  content: string;
  style?: string;
  script?: string;
}): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escaped(title)}</title>
<style>
  body { font: 16px/1.5 system-ui, sans-serif; color: #1a1a1a; background: #faf8f3;
    max-width: 44rem; margin: 0 auto; padding: 2rem 1rem 4rem; }
  h1 { font-size: 1.6rem; } h2 { font-size: 1.25rem; margin-top: 2.5rem; }
${style}</style>
</head>
<body>
<h1>${escaped(heading)}</h1>
${content}
${script === "" ? "" : `<script>\n${script}</script>`}
</body>
</html>`;
}

/** Words as HTML shows them. */
export function escaped(text: string): string {
  const characters: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };
  return text.replace(/[&<>"']/g, (character) => characters[character] ?? character);
}

/** Answers with one of these pages, which nothing keeps. */
export function answerPage(html: string): Response {
  const headers = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy":
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' blob:",
  };
  return new Response(html, { headers });
}
