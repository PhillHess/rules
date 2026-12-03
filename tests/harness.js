// Loads the <script> from index.html into a sandbox with a minimal fake browser,
// so tests call the real page code without a browser or any dependencies.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const HTML = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const SCRIPT = HTML.match(/<script>([\s\S]*?)<\/script>/)[1];

function fakeElement() {
  return {
    innerHTML: "", textContent: "", value: "", dataset: {}, style: { setProperty() {} },
    offsetHeight: 69, classList: { toggle() {}, contains() { return false; } },
    setAttribute() {}, addEventListener() {}, appendChild() {},
    querySelectorAll() { return []; },
  };
}

// fixtures: { [gid]: csvText } returned by the fake fetch; a gid not listed gives HTTP 404.
function loadPage({ fixtures = {}, hash = "" } = {}) {
  const elements = {};
  const fetched = [];
  const sandbox = {
    console: { log() {}, error() {}, warn() {} },
    document: {
      title: "",
      body: fakeElement(),
      documentElement: fakeElement(),
      getElementById: (id) => (elements[id] ||= fakeElement()),
      querySelector: () => fakeElement(),
      createElement: () => fakeElement(),
      addEventListener() {},
    },
    location: { hash },
    history: { replaceState(_s, _t, url) { sandbox.location.hash = url; } },
    localStorage: { getItem: () => null, setItem() {} },
    matchMedia: () => ({ matches: false }),
    addEventListener() {},
    scrollTo() {},
    fetch: async (url) => {
      fetched.push(url);
      const gid = new URL(url).searchParams.get("gid");
      const body = fixtures[gid];
      return body === undefined
        ? { ok: false, status: 404, text: async () => "" }
        : { ok: true, status: 200, text: async () => body };
    },
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  vm.runInContext(SCRIPT, context, { filename: "index.html" });
  // Top-level `let`/`const` (state, CONFIG…) are not properties of the global object,
  // but code run later in the same context can see them.
  const run = (code) => vm.runInContext(code, context);
  return { run, el: (id) => sandbox.document.getElementById(id), fetched, sandbox };
}

module.exports = { loadPage, HTML };
