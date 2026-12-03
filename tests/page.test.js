// Run: node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadPage, HTML } = require("./harness");

const page = loadPage();
const { run } = page;
// Values made inside the sandbox come from another realm, so deepEqual would
// fail on their prototypes; a JSON round-trip (Sets as arrays) makes them plain.
const plain = (code) => JSON.parse(run(`JSON.stringify(${code}, (k, v) => v instanceof Set ? [...v] : v)`));

test("CONFIG is well-formed", () => {
  const cfg = plain("CONFIG");
  assert.ok(cfg.title);
  assert.match(cfg.pubId, /^2PACX-[\w-]+$/, "pubId must be the published (/d/e/…) id");
  assert.ok(cfg.sheets.length > 0);
  const gids = new Set();
  for (const s of cfg.sheets) {
    assert.ok(s.name.trim(), "every sheet needs a name");
    assert.match(s.gid, /^\d+$/, `gid of "${s.name}" must be a string of digits`);
    assert.ok(!gids.has(s.gid), `duplicate gid ${s.gid}`);
    gids.add(s.gid);
  }
});

test("page loads no external scripts and keeps the UI in Ukrainian", () => {
  assert.doesNotMatch(HTML, /<script[^>]+src=/i, "no external scripts or CDNs");
  assert.match(HTML, /<html lang="uk">/);
});

test("parseCSV handles quotes, escaped quotes, newlines in cells and CRLF", () => {
  assert.deepEqual(plain(`parseCSV('a,b\\r\\n"x, y","say ""hi"""\\n"line1\\nline2",')`), [
    ["a", "b"], ["x, y", 'say "hi"'], ["line1\nline2", ""],
  ]);
});

test("toNum accepts spaces and decimal commas, rejects text", () => {
  assert.equal(run(`toNum("1 500")`), 1500);
  assert.equal(run(`toNum("2,5")`), 2.5);
  assert.equal(run(`toNum("-3")`), -3);
  assert.equal(run(`toNum("12 грн")`), null);
  assert.equal(run(`toNum("")`), null);
});

test("esc and linkify neutralise HTML from the sheet", () => {
  assert.equal(run(`esc('<img src=x onerror="a()">&')`), "&lt;img src=x onerror=&quot;a()&quot;&gt;&amp;");
  const out = run(`linkify('see https://example.com/a?b=1 <b>x</b>')`);
  assert.match(out, /<a href="https:\/\/example\.com\/a\?b=1" target="_blank" rel="noopener">/);
  assert.doesNotMatch(out, /<b>/);
  assert.doesNotMatch(run(`linkify('https://x.com/"onmouseover="alert(1)')`), /href="[^"]*"onmouseover/);
});

test("shape: single-column sheet becomes a text page", () => {
  const s = plain(`shape(parseCSV('Правила\\n,\\n1. Перше\\n2. Друге'))`);
  assert.deepEqual(s.lead, ["Правила", "1. Перше", "2. Друге"]);
  assert.equal(s.rows.length, 0);
});

test("shape: intro text, header, numeric columns, empty rows/cols dropped", () => {
  const csv = [
    "Топ донатерів,,,",
    ",,,",
    "Нік,,Сума,",
    "anna,,1 500,",
    "bob,,700,",
    ",,,",
  ].join("\\n");
  const s = plain(`shape(parseCSV('${csv}'))`);
  assert.deepEqual(s.lead, ["Топ донатерів"]);
  assert.deepEqual(s.header, ["Нік", "Сума"]);
  assert.deepEqual(s.rows, [["anna", "1 500"], ["bob", "700"]]);
  assert.deepEqual(s.numCols, [1]);
});

test("shape: merged cells (columns never filled together) are joined", () => {
  const s = plain(`shape(parseCSV('Гра,Статус\\nA,\\n,пройдено\\nB,кинуто'))`);
  // column 0 and 1 overlap on row "B", so they must NOT be merged
  assert.deepEqual(s.header, ["Гра", "Статус"]);
  const m = plain(`shape(parseCSV('Гра,,Статус\\nA,,так\\n,B,ні'))`);
  assert.deepEqual(m.header, ["Гра", "Статус"]);
  assert.deepEqual(m.rows, [["A", "так"], ["B", "ні"]]);
});

test("shape: first row with a number is data, not a header", () => {
  const s = plain(`shape(parseCSV('anna,5\\nbob,7'))`);
  assert.deepEqual(s.header, ["", ""]);
  assert.equal(s.rows.length, 2);
});

test("filterCols: few repeated values -> dropdown, numbers -> range", () => {
  const f = plain(`filterCols(shape(parseCSV('Назва,Статус,Оцінка\\nA,так,1\\nB,ні,2\\nC,так,3\\nD,ні,4\\nE,так,5')))`);
  assert.deepEqual(f, { cats: [1], nums: [2] });
  // too few rows -> no filters
  assert.deepEqual(plain(`filterCols(shape(parseCSV('A,B\\nx,1\\ny,2')))`), { cats: [], nums: [] });
});

test("textHTML: title, headings, list items, notes, wrapped lines joined", () => {
  const out = run(`textHTML(["Правила ауків", "Загальне:\\n1. Перше правило,\\nпродовження\\n• пункт", "P.S. примітка"], true)`);
  assert.match(out, /^<h2>Правила ауків<\/h2>/);
  assert.match(out, /<h3>Загальне:<\/h3>/);
  assert.match(out, /<p class="item">1\. Перше правило, продовження<\/p>/);
  assert.match(out, /<p class="item">• пункт<\/p>/);
  assert.match(out, /<p class="note">P\.S\. примітка<\/p>/);
});

test("renderBody: search, category filter, number range and sorting", () => {
  run(`state = shape(parseCSV('Нік,Тип,Сума\\nanna,VIP,10\\nbob,звичайний,200\\ncarl,VIP,30\\ndan,звичайний,4\\neve,VIP,50'));
       sortCol = -1; sortDir = 1; query = ""; filters = { cat: {}, num: {} }; render();`);
  const rows = () => [...page.el("tableArea").innerHTML.matchAll(/<tr><td>([^<]*)<\/td>/g)].map(m => m[1]);
  assert.deepEqual(rows(), ["anna", "bob", "carl", "dan", "eve"]);

  run(`query = "AR"; renderBody()`);
  assert.deepEqual(rows(), ["carl"], "search is case-insensitive");

  run(`query = ""; filters.cat[1] = "VIP"; renderBody()`);
  assert.deepEqual(rows(), ["anna", "carl", "eve"]);
  assert.match(page.el("tableArea").innerHTML, /Показано 3 з 5/);

  run(`filters.num[2] = { min: 20, max: 40 }; renderBody()`);
  assert.deepEqual(rows(), ["carl"]);

  run(`filters = { cat: {}, num: {} }; sortCol = 2; sortDir = -1; renderBody()`);
  assert.deepEqual(rows(), ["bob", "eve", "carl", "anna", "dan"], "numeric sort, not text sort");

  run(`query = "немає такого"; renderBody()`);
  assert.match(page.el("tableArea").innerHTML, /Нічого не знайдено/);
});

test("renderBody never outputs raw HTML from cells", () => {
  run(`state = shape(parseCSV('A,B\\n<script>x()</script>,<img src=x onerror=y()>'));
       sortCol = -1; query = ""; filters = { cat: {}, num: {} }; render();`);
  const html = page.el("lead").innerHTML + page.el("tableArea").innerHTML;
  assert.doesNotMatch(html, /<script|<img/);
});

const DONORS = [
  "НАЙКРАЩІ ГЛЯДАЧІ", "Od1ns0n - 63000 🌠", "vlad – 42342🧊", "Humanmantis - 24046💤", "Flint - 3204",
  "Drocheslave 200", "chopa_ua (маленький донат, можливо 167 грн)", "Валентин Бондар - 1 100", "Akella - 210 🎖️",
];

test("boardOf: reads 'name - amount emoji' lines, keeps order and odd lines", () => {
  const b = plain(`boardOf(${JSON.stringify(DONORS)})`);
  assert.deepEqual(b.intro, ["НАЙКРАЩІ ГЛЯДАЧІ"]);
  assert.equal(b.max, 63000);
  const pick = (x) => [x.rank, x.name, x.amount, x.icon];
  assert.deepEqual(b.items.map(pick), [
    [1, "Od1ns0n", 63000, "🌠"], [2, "vlad", 42342, "🧊"], [3, "Humanmantis", 24046, "💤"],
    [4, "Flint", 3204, ""], [5, "Drocheslave", 200, ""],
    [6, "chopa_ua (маленький донат, можливо 167 грн)", null, ""],
    [7, "Валентин Бондар", 1100, ""], [8, "Akella", 210, "🎖️"],
  ]);
});

test("boardOf: ordinary text pages are not leaderboards", () => {
  assert.equal(run(`boardOf(["Правила", "1. Донат від 100 грн", "2. Не спамити", "3. Без образ", "4. Тощо", "5. Ще"])`), null);
  assert.equal(run(`boardOf(["a - 1", "b - 2", "c - 3", "d - 4"])`), null, "needs at least 5 entries");
});

test("leaderboard renders podium, grid, letter avatars, search and escaping", () => {
  run(`state = { lead: ${JSON.stringify([...DONORS, "<b>x</b> - 5"])}, header: [], rows: [], numCols: new Set() };
       sortCol = -1; query = ""; filters = { cat: {}, num: {} }; render();`);
  const html = page.el("lead").innerHTML;
  assert.equal(page.el("lead").className, "board-page");
  assert.match(html, /<h2 class="board-title">НАЙКРАЩІ ГЛЯДАЧІ<\/h2>/);
  const podium = html.match(/<div class="podium">([\s\S]*?)<div class="board">/)[1];
  assert.deepEqual([...podium.matchAll(/class="donor top (top\d)"/g)].map(m => m[1]), ["top1", "top2", "top3"]);
  assert.match(podium, /🥇[\s\S]*Od1ns0n[\s\S]*63\s000/);
  assert.match(html, /<span class="rank">#4<\/span><span class="avatar letter">F<\/span>/);
  assert.match(html, /width:100\.0%/, "top donor has a full bar");
  assert.doesNotMatch(html, /<b>/);

  run(`query = "flint"; renderBody()`);
  const found = page.el("lead").innerHTML;
  assert.doesNotMatch(found, /podium|board-title/);
  assert.match(found, /#4[\s\S]*Flint/, "keeps the original rank while searching");

  run(`query = "немає"; renderBody()`);
  assert.match(page.el("lead").innerHTML, /Нічого не знайдено/);
});

test("show(): loads a sheet, uses the URL hash, reports load errors", async () => {
  const p = loadPage({ fixtures: { "562179369": "Правила ауків\n1. Перше" }, hash: "#gid=562179369" });
  await p.run("show(fromHash())");
  assert.match(p.fetched.at(-1), /\/d\/e\/2PACX-[^/]+\/pub\?output=csv&gid=562179369&t=\d+$/);
  assert.match(p.el("lead").innerHTML, /<h2>Правила ауків<\/h2>/);
  assert.match(p.el("meta").textContent, /^Оновлено /);

  await p.run(`show(CONFIG.sheets.find(s => s.gid === "1733411919"))`); // no fixture -> 404
  assert.match(p.el("content").innerHTML, /Не вдалося завантажити аркуш/);
  assert.equal(p.el("meta").textContent, "Помилка завантаження");
});

test("unknown hash falls back to the first sheet", () => {
  const p = loadPage({ hash: "#gid=999" });
  assert.equal(p.run("fromHash().gid"), p.run("CONFIG.sheets[0].gid"));
});
