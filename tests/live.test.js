// Checks the real Google Sheet: every configured tab must download and parse.
// Needs internet, so it only runs when LIVE=1:
//   bash:        LIVE=1 node --test tests/
//   PowerShell:  $env:LIVE=1; node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadPage } = require("./harness");

const { run } = loadPage();
const pubId = run("CONFIG.pubId");
const sheets = JSON.parse(run("JSON.stringify(CONFIG.sheets)"));

for (const sheet of sheets) {
  test(`live: "${sheet.name}" (gid ${sheet.gid}) loads`, { skip: !process.env.LIVE && "set LIVE=1" }, async () => {
    const url = `https://docs.google.com/spreadsheets/d/e/${pubId}/pub?output=csv&gid=${sheet.gid}`;
    const res = await fetch(url);
    assert.equal(res.status, 200, "is the sheet published to the web and is the gid right?");
    const text = await res.text();
    assert.doesNotMatch(text.slice(0, 200), /<html/i, "got an HTML page instead of CSV");
    const s = JSON.parse(run(`JSON.stringify(shape(parseCSV(${JSON.stringify(text)})))`));
    assert.ok(s.lead.length + s.rows.length > 0, "sheet is empty");
  });
}
