import type { NoticeKind } from "./ledger";
import type { Count, ReportForMember } from "./report";

/** The page a member reads a conversion's report on, or one that says there's none yet. */
export function reportPage(report: ReportForMember | null): string {
  if (!report) return pageOf("<p>Nothing has been converted here yet.</p>");
  const failed = report.checks.filter(({ wrong }) => wrong > 0).length;
  const verdict =
    failed === 0
      ? "Every check passed."
      : `${failed} of ${report.checks.length} checks failed, so the household can't switch yet.`;
  const at = new Date(report.at).toISOString().replace("T", " ").slice(0, 16);
  const unseen =
    report.unseen === 0
      ? ""
      : `<p>${report.unseen} more, about things only someone else sees, are on their own report.</p>`;
  return pageOf(`
    <p class="verdict">${escaped(verdict)}</p>
    <p>Converted ${at} UTC.</p>
    <h2>Checks</h2>
    <ul class="checks">${report.checks.map(checkOf).join("")}</ul>
    <h2>To look at before the switch</h2>
    ${noticesOf(report)}
    ${unseen}
    <h2>What became of everything</h2>
    <table>
      <tr><th>What</th><th>How many</th><th>What became of it</th></tr>
      ${report.counts.map(rowOf).join("")}
    </table>`);
}

function checkOf({ name, compared, wrong, problems }: ReportForMember["checks"][number]): string {
  const passed = compared === 0 ? "had nothing to compare" : `passed, comparing ${compared} things`;
  const said = wrong === 0 ? passed : `failed: ${wrong} of the ${compared} things compared`;
  const list = problems.map(({ space, words, detail }) => {
    const about = [words, space].filter((part) => part !== "").map(escaped);
    return `<li>${about.length > 0 ? `<b>${about.join(", in ")}</b>: ` : ""}${escaped(detail)}</li>`;
  });
  const more = list.length > 0 ? `<ul>${list.join("")}</ul>` : "";
  return `<li class="${wrong === 0 ? "passed" : "failed"}"><b>${name}</b> ${said}.${more}</li>`;
}

const about: Record<NoticeKind, { title: string; says: string }> = {
  "hidden note": {
    title: "Untitled notes that hold only drawings",
    says: "They stay stored and out of view. Save any you want to look at after the switch.",
  },
  "series apart": {
    title: "Repeating events that stay separate events",
    says: "Each of their dates is an event of its own, as it was.",
  },
  "calendar page": {
    title: "Words typed on calendar pages",
    says: "Each page is now a note, dated with its first day.",
  },
  "old description": {
    title: "Tasks with an old description",
    says: "It's now the first lines of the task's document.",
  },
  "nested lists": {
    title: "Lists inside lists",
    says: "Their inner items are now beside the outer ones, in the same order.",
  },
  "budget heading": {
    title: "Lines at the top of the Budget that weren't headings",
    says: "They're now small headings.",
  },
  "missing picture": {
    title: "Pictures that never finished uploading",
    says: "Their place and caption are kept, but there's no picture to show.",
  },
  "other calendar": {
    title: "Other calendars you chose to see",
    says: "They move with your Google connection, on the day of the switch.",
  },
};

function noticesOf({ notices }: ReportForMember): string {
  const kinds = Map.groupBy(notices, ({ kind }) => kind);
  const sections = (Object.keys(about) as NoticeKind[]).flatMap((kind) => {
    const found = kinds.get(kind);
    if (!found) return [];
    const { title, says } = about[kind];
    const items = found.map((notice) =>
      kind === "hidden note" ? drawingOf(notice) : itemOf(notice),
    );
    const list = `<ul class="${kind === "hidden note" ? "drawings" : ""}">${items.join("")}</ul>`;
    return [`<h3>${title}</h3><p>${says}</p>${list}`];
  });
  return sections.length > 0 ? sections.join("") : "<p>Nothing.</p>";
}

type NoticeSeen = ReportForMember["notices"][number];

function itemOf({ words, space, detail = "" }: NoticeSeen): string {
  const where = words === "" || space === "" || words === space ? "" : `, in ${escaped(space)}`;
  const more = detail === "" ? "" : `: ${escaped(detail)}`;
  return `<li><b>${escaped(words || space || "Untitled")}</b>${where}${more}</li>`;
}

function drawingOf({ id, space, detail = "" }: NoticeSeen): string {
  const name = `Drawing of ${detail}, in ${space}`;
  const address = `/conversion/drawings/${encodeURIComponent(id)}.svg`;
  return `<li><img src="${address}" alt="${escaped(name)}" loading="lazy">
    <p>${escaped(name)}</p><button type="button">Save as a picture</button></li>`;
}

function rowOf({ was, fate, why, count }: Count): string {
  const said = {
    moved: "Moved",
    folded: "Folded in",
    "left out": "Left out",
    undecided: "Waiting",
  };
  const reason = why === "" ? "" : `. ${escaped(why)}`;
  return `<tr><td>${escaped(was)}</td><td>${count}</td><td>${said[fate]}${reason}</td></tr>`;
}

function escaped(text: string): string {
  const characters: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };
  return text.replace(/[&<>"']/g, (character) => characters[character] ?? character);
}

function pageOf(content: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Foyer's conversion</title>
<style>
  body { font: 16px/1.5 system-ui, sans-serif; color: #1a1a1a; background: #faf8f3;
    max-width: 44rem; margin: 0 auto; padding: 2rem 1rem 4rem; }
  h1 { font-size: 1.6rem; } h2 { font-size: 1.25rem; margin-top: 2.5rem; }
  h3 { font-size: 1rem; margin: 1.5rem 0 0; } h3 + p { margin: 0; }
  .verdict { font-size: 1.15rem; font-weight: 600; }
  .checks { list-style: none; padding: 0; }
  .checks > li { margin: .5rem 0; padding-left: 1.5rem; position: relative; }
  .checks > li::before { content: "✓"; position: absolute; left: 0; color: #2f6b3c; }
  .checks > .failed::before { content: "✕"; color: #a3261c; }
  table { border-collapse: collapse; width: 100%; }
  th, td { text-align: left; vertical-align: top; padding: .35rem .75rem .35rem 0;
    border-bottom: 1px solid #ddd6c8; }
  .drawings { list-style: none; padding: 0; display: grid; gap: 1.5rem;
    grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr)); }
  .drawings img { width: 100%; border: 1px solid #ddd6c8; background: #fff; }
  .drawings p { margin: .25rem 0; }
  button { font: inherit; padding: .5rem .75rem; min-height: 2.75rem; border: 1px solid #1a1a1a;
    border-radius: .5rem; background: none; color: inherit; }
</style>
</head>
<body>
<h1>What moving Foyer's data would do</h1>
${content}
<script>
  document.addEventListener("click", async (event) => {
    const item = event.target.closest("button")?.closest("li");
    const image = item?.querySelector("img");
    if (!image) return;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth * 3;
    canvas.height = image.naturalHeight * 3;
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    const file = new File([blob], image.alt + ".png", { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] }).catch(() => undefined);
      return;
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = file.name;
    link.click();
    URL.revokeObjectURL(link.href);
  });
</script>
</body>
</html>`;
}
