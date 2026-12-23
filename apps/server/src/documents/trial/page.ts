import { plainPage } from "../../conversion/plain-page";

const content = `
<p>This is a copy of your Foyer. Nothing you do here changes your real one, and the copy is deleted
when the trial ends. Your words and photos stay in your own Cloudflare account, where its models read them. Claude gets only numbers.</p>
<p id="problem" role="alert" hidden></p>

<h2>1. Get everything ready</h2>
<p>This works out the meaning of everything you can see, once. It takes a minute or two, so keep this
page open.</p>
<button type="button" id="prepare">Get everything ready</button>
<ul id="progress" class="plain" role="status"></ul>

<h2>2. Add some photos</h2>
<p id="has"></p>
<p>Add about 15 from your phone: things at home, places, and at least five with words in them, such as
receipts, labels or screenshots. They stay on this copy.</p>
<label class="button">Choose photos<input type="file" id="files" accept="image/*" multiple></label>
<p id="adding" role="status"></p>
<ul id="photos" class="photos plain"></ul>

<h2>3. Write your searches</h2>
<p>Write about 30, as you'd type them when you only half remember. Say what each should find before
you see what it finds. A good mix:</p>
<ul>
  <li>15 for things that are written down, most without using their words</li>
  <li>8 for photos, by what they show</li>
  <li>2 for drawings, if you have any</li>
  <li>5 for things that aren't in Foyer at all</li>
</ul>
<form id="write">
  <label for="typed">What you'd type</label>
  <input id="typed" type="text" autocomplete="off" maxlength="200" required>
  <label for="find">What it should find</label>
  <input id="find" type="text" autocomplete="off" placeholder="Find it by its name">
  <ul id="choices" class="plain"></ul>
  <details><summary>Or pick a photo or a drawing</summary><ul id="pick" class="photos plain"></ul></details>
  <ul id="chosen" class="plain" aria-label="Chosen"></ul>
  <label class="check"><input type="checkbox" id="absent"> It isn't in Foyer, so nothing should show</label>
  <button type="submit">Search</button>
</form>
<p id="score" role="status"></p>
<ol id="searches" class="plain" reversed></ol>

<h2>4. Check the words read in pictures</h2>
<p>Another model wrote out the words it could read. Say how well it did for each.</p>
<ul id="read" class="plain"></ul>

<h2>5. Send the numbers</h2>
<p>Once you're done, send the numbers, then tell Claude. You can send them again if you add more.</p>
<button type="button" id="send">Send the numbers</button>
<p id="sent" role="status"></p>
<details><summary>What was sent</summary><pre id="figures"></pre></details>
`;

const style = `
  h2 { border-top: 1px solid #ddd6c8; padding-top: 1.5rem; }
  .plain { list-style: none; padding: 0; }
  button, .button { font: inherit; display: inline-flex; align-items: center; min-height: 2.75rem;
    padding: .25rem 1rem; border: 1px solid #1a1a1a; border-radius: .5rem; background: none;
    color: inherit; cursor: pointer; }
  button[type=submit], #prepare, #send { background: #1a1a1a; color: #faf8f3; }
  button:disabled { opacity: .5; }
  .button input { position: absolute; opacity: 0; width: 1px; height: 1px; }
  .button:focus-within, :focus-visible { outline: 3px solid #b4552d; outline-offset: 2px; }
  form label:not(.check) { display: block; font-weight: 600; margin-top: 1rem; }
  input[type=text], select { font: inherit; box-sizing: border-box; width: 100%; min-height: 2.75rem;
    padding: .25rem .75rem; border: 1px solid #8a8273; border-radius: .5rem; background: #fff; }
  .check { display: flex; gap: .5rem; align-items: center; min-height: 2.75rem; }
  .check input { width: 1.25rem; height: 1.25rem; }
  #choices button, #chosen button { width: 100%; justify-content: space-between; gap: 1rem;
    border-color: #ddd6c8; margin-top: .25rem; text-align: left; }
  #chosen button { background: #e9efe3; }
  .photos { display: grid; gap: .75rem; grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr)); }
  .photos img { width: 100%; height: 6.5rem; object-fit: cover; border-radius: .5rem; display: block; }
  .photos button { padding: 0; width: 100%; min-height: 0; border: 0; flex-direction: column; }
  .photos .remove { min-height: 2.75rem; font-size: .875rem; text-decoration: underline; }
  .search { border: 1px solid #ddd6c8; border-radius: .75rem; padding: .75rem 1rem; margin: .75rem 0;
    background: #fff; }
  .search h3 { margin: 0; font-size: 1.05rem; } .search p { margin: .25rem 0; }
  .search ol { padding-left: 1.5rem; } .search li { margin: .5rem 0; }
  .search img { width: 3.5rem; height: 3.5rem; object-fit: cover; border-radius: .25rem; float: right; }
  .small { color: #5d564a; font-size: .9rem; } .good { color: #2f6b3c; font-weight: 600; }
  .bad { color: #a3261c; font-weight: 600; } #problem { color: #a3261c; font-weight: 600; }
  .words { white-space: pre-wrap; background: #fff; border: 1px solid #ddd6c8; padding: .5rem;
    max-height: 12rem; overflow: auto; }
  #read li { margin: 1.5rem 0; } #read img { max-width: 100%; max-height: 14rem; }
  pre { overflow: auto; max-height: 20rem; font-size: .75rem; }
`;

const script = String.raw`
const by = (id) => document.getElementById(id);
const make = (tag, props = {}, ...inside) => {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...inside);
  return element;
};
const ask = async (act, more = {}) => {
  const answer = await fetch("/search-trial/ask", {
    method: "POST", body: JSON.stringify({ act, ...more }),
  });
  const said = await answer.json().catch(() => ({ problem: "Foyer answered " + answer.status }));
  if (!answer.ok) throw new Error(said.problem ?? "Foyer answered " + answer.status);
  return said;
};
const imageOf = (id) => "/search-trial/images/" + id + ".jpg";
let state;
let chosen = [];

const trying = (does) => async (event) => {
  event?.preventDefault?.();
  by("problem").hidden = true;
  try { await does(event); } catch (error) {
    by("problem").textContent = "That didn't work: " + error.message;
    by("problem").hidden = false;
    by("problem").scrollIntoView({ block: "center" });
  }
};

const says = (id, text) => {
  let line = document.getElementById("step-" + id);
  if (!line) { line = make("li", { id: "step-" + id }); by("progress").append(line); }
  line.textContent = text;
};

const drawn = async (source, width, height, crop) => {
  const canvas = make("canvas", { width, height });
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = "high";
  context.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height);
  return canvas;
};
const bothFiles = async (source, crop) => {
  const at = async (side) => {
    const by = Math.min(side / Math.max(crop.width, crop.height), 4);
    const size = [crop.width, crop.height].map((each) => Math.max(1, Math.round(each * by)));
    return (await drawn(source, size[0], size[1], crop)).toDataURL("image/jpeg", 0.8);
  };
  return { picture: await at(1920), thumbnail: await at(512) };
};
const inkOf = async (image) => {
  const [width, height] = [image.naturalWidth, image.naturalHeight];
  const canvas = await drawn(image, width, height, { x: 0, y: 0, width, height });
  const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
  let [left, top, right, bottom] = [width, height, 0, 0];
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const at = (y * width + x) * 4;
    if (data[at] + data[at + 1] + data[at + 2] > 740) continue;
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  if (right < left) return null;
  const x = Math.max(left - 24, 0), y = Math.max(top - 24, 0);
  return { x, y, width: Math.min(right + 24, width) - x, height: Math.min(bottom + 24, height) - y };
};

const prepare = async () => {
  by("prepare").disabled = true;
  try {
    for (let left = 1; left > 0;) {
      const done = await ask("words");
      left = done.left;
      says("words", "Words: " + (done.pieces - left) + " of " + done.pieces + " pieces");
    }
    for (let left = state.picturesLeft; left > 0;) {
      left = (await ask("pictures")).left;
      says("pictures", "Pictures in your Foyer: " + left + " to go");
    }
    let to = state.drawingsLeft.length;
    for (const id of state.drawingsLeft) {
      says("drawings", "Drawings: " + to + " to go");
      to -= 1;
      const image = new Image();
      image.src = "/conversion/drawings/" + id + ".svg";
      await image.decode();
      const crop = await inkOf(image);
      if (!crop) continue;
      await ask("add", { id, kind: "drawing", ...(await bothFiles(image, crop)) });
    }
    says("drawings", "Drawings: ready");
    await load();
    const unread = state.shown.filter(({ words }) => words === null).slice(0, 25);
    let reading = unread.length;
    for (const { id } of unread) {
      says("reading", "Reading the words in pictures: " + reading + " to go");
      reading -= 1;
      await ask("read", { id });
    }
    says("reading", "Words in pictures: read");
    if (!state.hasTimes) {
      for (const size of [256, 768]) for (const pieces of [0, 2000, 10000]) {
        for (let turn = 0; turn < 5; turn += 1) {
          says("times", "Timing: " + pieces + " pieces");
          await ask("time", { pieces, size });
        }
      }
    }
    says("times", "Timing: done");
    await load();
  } finally { by("prepare").disabled = false; }
};

const addPhotos = async () => {
  const files = [...by("files").files];
  by("files").value = "";
  let done = 0;
  for (const file of files) {
    by("adding").textContent = "Adding " + (done + 1) + " of " + files.length + "…";
    const image = await createImageBitmap(file, { imageOrientation: "from-image" });
    const whole = { x: 0, y: 0, width: image.width, height: image.height };
    const id = crypto.randomUUID();
    await ask("add", { id, kind: "photo", ...(await bothFiles(image, whole)) });
    await ask("read", { id });
    done += 1;
  }
  by("adding").textContent = done === 0 ? "" : "Added " + done + ".";
  await load();
};

const show = () => {
  const own = state.shown.filter(({ kind }) => kind === "own");
  const photos = state.shown.filter(({ kind }) => kind === "photo");
  const pictures = own.length + state.picturesLeft;
  by("has").textContent = "Your Foyer holds " + pictures + (pictures === 1 ? " picture" : " pictures")
    + ". You've added " + photos.length + " here.";
  by("prepare").textContent = state.wordsLeft + state.picturesLeft + state.drawingsLeft.length > 0
    || !state.hasTimes ? "Get everything ready" : "Everything is ready";
  by("photos").replaceChildren(...photos.map(({ id }) => make("li", {},
    make("img", { src: imageOf(id), alt: "A photo you added", loading: "lazy" }),
    make("button", { type: "button", className: "remove", textContent: "Remove", onclick:
      trying(async () => { await ask("remove", { id }); await load(); }) }))));
  by("pick").replaceChildren(...state.shown.map(({ id, kind, page }) => make("li", {},
    make("button", { type: "button", onclick: () => choose(kind === "own"
      ? { key: state.things.find((thing) => thing.title === page)?.key ?? id, title: page || "A picture" }
      : { key: id, title: kind === "photo" ? "A photo you added" : "A drawing", image: imageOf(id) }) },
      make("img", { src: imageOf(id), alt: kind === "drawing" ? "A drawing" : page || "A photo", loading: "lazy" })))));
  by("read").replaceChildren(...state.shown.filter(({ words }) => words !== null).map((each) => {
    const answers = each.words === ""
      ? [["none", "Right, it has no words"], ["missed", "It has words, and they were missed"]]
      : [["all", "It got everything that matters"], ["most", "It got most of it"], ["little", "It got little, or got it wrong"], ["invented", "It has no words, these are made up"]];
    const select = make("select", { ariaLabel: "How well it was read", onchange: trying(async () => {
      each.verdict = select.value;
      await ask("judge", { id: each.id, verdict: select.value });
    }) }, make("option", { value: "", textContent: "How did it do?" }),
      ...answers.map(([value, textContent]) => make("option", { value, textContent })));
    select.value = each.verdict ?? "";
    return make("li", {}, make("img", { src: imageOf(each.id), alt: "", loading: "lazy" }),
      make("p", { className: "words", textContent: each.words || "No words found." }), select);
  }));
  showSearches();
};

const placeSaid = ({ isAbsent, place, count }) => {
  if (isAbsent) return count === 0 ? ["good", "Showed nothing, as it should"]
    : ["bad", "Showed " + count + (count === 1 ? " thing" : " things") + ", and should show nothing"];
  if (place === null) return ["bad", "Not found"];
  return place <= 5 ? ["good", "Found, number " + place] : ["bad", "Found, but only at number " + place];
};
const showSearches = () => {
  const { searches } = state;
  const wanted = searches.filter(({ isAbsent }) => !isAbsent);
  const absent = searches.filter(({ isAbsent }) => isAbsent);
  const good = (all) => all.filter((each) => placeSaid(each)[0] === "good").length;
  by("score").textContent = searches.length === 0 ? "" : searches.length + " of about 30 written. "
    + good(wanted) + " of " + wanted.length + " found in the first five. "
    + good(absent) + " of " + absent.length + " showed nothing, as they should. The settings aren't tuned yet.";
  by("searches").replaceChildren(...[...searches].reverse().map((search) => {
    const [className, textContent] = placeSaid(search);
    const top = search.top.map(({ key, title, where, said, image, isRight }) => make("li", {},
      ...(image ? [make("img", { src: imageOf(image), alt: "" })] : []),
      make("b", { textContent: title }), " ", make("span", { className: "small", textContent: where }),
      ...(said ? [make("div", { className: "small", textContent: said })] : []),
      ...(isRight ? [make("div", { className: "good", textContent: "What you wanted" })]
        : search.isAbsent ? [] : [make("div", {}, make("button", { type: "button", textContent: "This is right too",
          onclick: trying(async () => replace(await ask("right", { id: search.id, key }))) }))])));
    return make("li", { className: "search" }, make("h3", { textContent: "“" + search.typed + "”" }),
      make("p", { className, textContent }),
      make("details", {}, make("summary", { textContent: "What it showed" }), make("ol", {}, ...top)),
      make("button", { type: "button", textContent: "Delete this search", onclick: trying(async () => {
        await ask("forget", { id: search.id });
        state.searches = state.searches.filter(({ id }) => id !== search.id);
        showSearches();
      }) }));
  }));
};
const replace = (search) => {
  const at = state.searches.findIndex(({ id }) => id === search.id);
  if (at < 0) state.searches.push(search); else state.searches[at] = search;
  showSearches();
};

const fold = (words) => words.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const choose = (thing) => {
  if (!chosen.some(({ key }) => key === thing.key)) chosen.push(thing);
  by("find").value = "";
  by("absent").checked = false;
  showChoices();
};
const showChoices = () => {
  const asked = fold(by("find").value.trim());
  const found = asked.length < 2 ? []
    : state.things.filter(({ title }) => fold(title).includes(asked)).slice(0, 12);
  by("choices").replaceChildren(...found.map((thing) => make("li", {}, make("button", { type: "button",
    onclick: () => choose(thing) }, make("span", { textContent: thing.title }),
    make("span", { className: "small", textContent: thing.where })))));
  by("chosen").replaceChildren(...chosen.map((thing) => make("li", {}, make("button", { type: "button",
    onclick: () => { chosen = chosen.filter((each) => each !== thing); showChoices(); } },
    make("span", { textContent: "✓ " + thing.title }), make("span", { className: "small", textContent: "Take off" })))));
};

const search = async () => {
  const absent = by("absent").checked;
  if (!absent && chosen.length === 0) throw new Error("say what it should find, or that it isn't in Foyer.");
  replace(await ask("search", { typed: by("typed").value, right: absent ? [] : chosen.map(({ key }) => key) }));
  by("write").reset();
  chosen = [];
  showChoices();
  by("score").scrollIntoView({ block: "center" });
};

const load = async () => { state = await ask("state"); show(); };
by("prepare").onclick = trying(async () => { await load(); await prepare(); });
by("files").onchange = trying(addPhotos);
by("find").oninput = showChoices;
by("absent").onchange = () => { if (by("absent").checked) { chosen = []; showChoices(); } };
by("write").onsubmit = trying(search);
by("send").onclick = trying(async () => {
  const { sent, figures } = await ask("figures");
  by("sent").textContent = "Sent, for " + sent + " searches. Now tell Claude you're done.";
  by("figures").textContent = JSON.stringify(figures, null, 1);
});
trying(load)();
`;

/** The page of the throwaway trial of search by meaning. */
export const trialPage = plainPage({
  title: "Try search by meaning",
  heading: "Try search by meaning",
  content,
  style,
  script,
});
