# Instructions for AI coding agents

This repo is a static website hosted on **GitHub Pages**. Its only data source is a
**Google Sheet** published to the web. There is no backend, no build step and no package manager.

## Project at a glance

- **Everything is in `index.html`**: HTML, CSS (`<style>`) and JavaScript (`<script>`).
  Keep it that way unless the user asks for a split.
- GitHub Pages serves the repo root from the `main` branch. Every push to `main` goes live,
  usually within a minute or two.
- The site shows the channel rules and lists for the streamer *PhillHess*. Each sheet tab is
  a section in the side menu.
- **UI language is Ukrainian.** All text users see (buttons, placeholders, messages, `aria-label`s)
  must be in Ukrainian. Code comments are also in Ukrainian; match that when you add comments.

## How data flows

1. `CONFIG` (top of the script) holds the site title, the published sheet's `pubId` and the list
   of `sheets` (`{ name, gid }`).
2. `show(sheet)` fetches the sheet as CSV:
   `https://docs.google.com/spreadsheets/d/e/<pubId>/pub?output=csv&gid=<gid>&t=<timestamp>`
   The `t=` parameter defeats browser caching. Google's own publish cache still delays edits by a few minutes.
3. `parseCSV(text)` turns the text into a 2D array (handles quotes, `""` and line breaks inside cells).
4. `shape(raw)` decides what the sheet is:
   - trims cells, drops empty rows and empty columns;
   - merges neighbouring columns that are never both filled (this undoes merged cells);
   - rows before the first row with 2+ filled cells become `lead` (intro text);
   - the first table row becomes the `header` if none of its cells is a number;
   - a column is numeric (`numCols`) if >70% of its values parse with `toNum`.
   - Sheets with a single column become **text pages** (`lead` only, no table).
5. `render()` builds the search box and filters. `renderBody()` applies search, filters and sorting
   and draws the table or text. Text pages go through `textHTML()`, which joins wrapped lines and
   recognises headings (ending with `:`), list items (`1.`, `•`, `◉`, `-`…) and notes (`P.S.`, `ОФК`).
   **Leaderboards:** if at least 5 lines of a text page, and 80% or more of its list, look like
   `Нік - 1500 🌠`, `boardOf()` turns the page into a ranked card grid (`boardHTML()`). Top 3 get
   gold, silver and bronze cards; the rest share a grid. The order and ranks come from the sheet, not from sorting.
   Today only "Топ-Донатерів" matches.
6. Fetched sheets are cached in memory (`cache[gid]`) for the session.

Routing uses the URL hash `#gid=<gid>`, so links to a specific section work.

## Common tasks

### Add, rename or remove a section
Edit `CONFIG.sheets`. The `gid` is the number after `gid=` in the sheet's URL when that tab is open.
The order of the array is the order in the menu, and the first entry is the default page.
A new tab in the Google Sheet does **not** appear on the site until it is added here.

### Point the site at a different spreadsheet
Replace `CONFIG.pubId` with the part between `/d/e/` and `/pubhtml` of the link from
*File → Share → Publish to web*. This is **not** the normal `/d/<id>/edit` ID.
Then update every `gid`.

### Change how a sheet is displayed
Prefer adjusting the generic heuristics in `shape()`, `filterCols()` or `textHTML()` over adding
special cases for one sheet name. If a special case is truly needed, key it on `gid`, not on the
display name. After changing a heuristic, check **every** sheet, because they all share the same logic.

## Rules

- **Treat sheet content as untrusted.** Other people edit the spreadsheet. Pass every cell value
  through `esc()` or `linkify()` before it goes into `innerHTML`. Never insert raw cell text as HTML.
- **No API keys, no Google Sheets API, no OAuth.** The site uses only the public CSV endpoint.
  Never commit credentials or tokens.
- **No frameworks, bundlers or CDN libraries.** Plain HTML, CSS and modern vanilla JavaScript only.
- **Do not change the spreadsheet** from code. The site is read-only.
- Use the existing CSS variables (`--bg`, `--card`, `--accent`…) for colours. Every colour needs a
  dark-mode value in the `prefers-color-scheme: dark` block.
- Keep the mobile layout working. The breakpoint is `800px`: below it, the menu becomes an overlay.
- Sort text with `localeCompare(..., "uk", { numeric: true })` so Ukrainian letters sort correctly.
- Keep `CONFIG` at the top of the script, inside the `НАЛАШТУВАННЯ` banner, so non-programmers can find it.

## Testing changes

**Run the tests after every change to `index.html` or `CONFIG`.** They use Node's built-in test
runner (Node 18+), with no dependencies and no install step:

```sh
node --test                      # offline tests, about 0.1 s
LIVE=1 node --test               # also download every configured tab from the real sheet (bash)
$env:LIVE=1; node --test         # same, in PowerShell
```

Run `node --test` with no arguments. On Node 22+ a folder argument such as `tests/` fails.

- `tests/harness.js` loads the `<script>` from `index.html` into a sandbox with a fake DOM and a
  fake `fetch`. The tests call the real page code, not a copy of it.
  If you rename a function, update the tests.
- `tests/page.test.js` covers CSV parsing, `shape()` heuristics, filters, search, sorting,
  `textHTML()`, HTML escaping, loading a sheet and the error message, and checks that `CONFIG` is valid.
- `tests/live.test.js` runs only with `LIVE=1`. It checks that every `gid` in `CONFIG.sheets`
  downloads as CSV. Run it after editing `CONFIG` or `pubId`.
- When you change behaviour, add or update a test for it in `page.test.js`.
  When you change a `shape()` heuristic, also run the live tests, because real sheets are messier than fixtures.

Do not open the page in a browser, start a local server or take screenshots to check a change
unless the user asks. The tests are the check.

If a sheet shows "Не вдалося завантажити аркуш", the spreadsheet is probably not published to
the web, or the `gid` is wrong. This is not a code bug. The live test will show which tab is failing.

## Git

- Work on `main` unless the user asks for a branch. Remember that pushing `main` deploys the site.
- Commit only when asked. Use short, imperative English messages, like the existing history
  (e.g. "Add filters to tables").
