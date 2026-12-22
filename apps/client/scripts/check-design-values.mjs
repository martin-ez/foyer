// `pnpm --filter @foyer/client check-design-values [folder]`, which `pnpm check` runs, fails when
// code in src/, or the folder given, writes a colour, font, type size, spacing, corner, line width,
// or a move's duration, curve or spring of its own outside each app's design/, in place of tokens.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const source = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, "..", "src"));
const designFolders = [path.join(source, "design"), path.join(source, "documents", "design")];

const rules = [
  { name: "a colour", pattern: /#[0-9a-fA-F]{3,8}\b|["'`](rgba?|hsla?)\(/ },
  { name: "a named colour", pattern: /\b(color|[a-z]+Color)\s*[:=]\s*\{?\s*["'][a-z]/ },
  {
    name: "a font or type size",
    pattern: /\b(fontSize|fontWeight|fontFamily|lineHeight|letterSpacing)\s*:\s*(["'`]|-?\.?[0-9])/,
  },
  {
    name: "a spacing",
    pattern:
      /\b(padding|margin|gap|rowGap|columnGap)(Top|Bottom|Left|Right|Horizontal|Vertical|Start|End)?\s*:\s*-?(0*[1-9]|0*\.[0-9]*[1-9])/,
  },
  {
    name: "a corner or line width",
    pattern: /\b(border\w*(Radius|Width)|outlineWidth)\s*:\s*-?(0*[1-9]|0*\.[0-9]*[1-9])/,
  },
  { name: "a line width", pattern: /\bstrokeWidth=\{\s*[0-9.]/ },
  { name: "a move's duration", pattern: /\bduration\s*:\s*[0-9.]|\bAnimated\.timing\(/ },
  { name: "a move's curve", pattern: /\bEasing\./ },
  { name: "a spring", pattern: /\bAnimated\.spring\(/ },
];

function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return designFolders.includes(file) ? [] : sourceFiles(file);
    return /\.tsx?$/.test(entry.name) ? [file] : [];
  });
}

const found = [];
for (const file of sourceFiles(source)) {
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((line, index) => {
      if (/^\s*(\/\/|\/\*|\*)/.test(line)) return;
      for (const { name, pattern } of rules) {
        if (pattern.test(line)) {
          found.push(`${path.relative(source, file)}:${index + 1} writes ${name}: ${line.trim()}`);
        }
      }
    });
}

if (found.length > 0) {
  console.error(found.join("\n"));
  console.error(
    `\n${found.length} value(s) belong in the app's design/ folder: use its tokens and styles, adding a token there first if the design needs a new one.`,
  );
  process.exit(1);
}
