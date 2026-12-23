const assert = require("node:assert/strict");
const test = require("node:test");
const { buildSync } = require("esbuild");

// Run the plugin against an in-memory vault without opening a user vault.
const { text } = buildSync({
  stdin: {
    contents: `
      export { DefaultSettings } from "./src/settings";
      export { default as Plugin } from "./src/main";
      export { queueFilename } from "./src/helpers/str-utils";
      export { MarkdownTableRow } from "./src/markdown";
    `,
    resolveDir: __dirname,
  },
  platform: "node",
  bundle: true,
  external: ["obsidian"],
  write: false,
}).outputFiles[0];
const api = {
  Plugin: class {
    constructor(app) {
      this.app = app;
    }
  },
  Notice: class {},
  Modal: class {},
  AbstractInputSuggest: class {},
  FuzzySuggestModal: class {},
  PluginSettingTab: class {},
  TFile: class {},
  normalizePath: (value) => value,
  getLinkpath: (value) => value,
};
const pluginModule = {};
new Function("module", "require", text)(pluginModule, (name) =>
  name === "obsidian" ? api : require(name)
);
const { Plugin, queueFilename, MarkdownTableRow } = pluginModule.exports;

test("default queue path is lowercase", () => {
  const plugin = new Plugin({});
  plugin.settings = pluginModule.exports.DefaultSettings;
  assert.equal(plugin.getDefaultQueuePath(), "iw-queues/iw-queue.md");
});

test("queue names preserve trailing d, m and dots", () => {
  for (const name of ["Mind", "Album", "A.b", "Mind.md"])
    assert.equal(
      queueFilename(name),
      name.endsWith(".md") ? name : name + ".md"
    );
});

test("deferred search and missing markdown views", async () => {
  const plugin = new Plugin({
    workspace: {
      getLeavesOfType: () => [{ isDeferred: true }],
      getActiveViewOfType: () => null,
    },
  });
  assert.deepEqual(await plugin.getSearchResults(), []);
  assert.equal(plugin.files.getActiveNoteFile(), null);
  plugin.onunload();
});

test("add, reopen, review and dismiss a note", async () => {
  const file = new api.TFile();
  let content,
    writes = 0,
    opened;
  const plugin = new Plugin({
    vault: {
      adapter: { exists: async () => content !== undefined },
      create: async (_, data) => {
        content = data;
      },
      getAbstractFileByPath: () => file,
      read: async () => content,
      modify: async (_, data) => {
        content = data;
        writes++;
      },
    },
    metadataCache: { getFirstLinkpathDest: () => file },
    workspace: {
      openLinkText: async (link) => {
        opened = link;
      },
    },
  });
  plugin.settings = { defaultQueueType: "simple" };
  plugin.statusBar = { updateCurrentRep() {}, updateCurrentQueue() {} };
  await plugin.loadQueue("Album.md");
  await plugin.queue.add(new MarkdownTableRow("Mind", 30, "test"));
  assert.match(content, /\[\[Mind\]\]/);
  await plugin.queue.goToCurrentRep();
  assert.equal(opened, "Mind");
  assert.equal(writes, 1);
  await plugin.queue.dismissCurrent();
  assert.doesNotMatch(content, /Mind/);
});
