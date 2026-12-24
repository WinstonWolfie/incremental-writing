const assert = require("node:assert/strict");
const test = require("node:test");
const { buildSync } = require("esbuild");

// Run the plugin against an in-memory vault without opening a user vault.
const { text } = buildSync({
  stdin: {
    contents: `
      export { DefaultSettings } from "./src/settings";
      export { default as Plugin } from "./src/main";
      export { queueFilename, relativeQueuePath } from "./src/helpers/str-utils";
      export { MarkdownTableRow } from "./src/markdown";
    `,
    resolveDir: __dirname,
  },
  platform: "browser",
  format: "cjs",
  bundle: true,
  external: ["obsidian"],
  write: false,
}).outputFiles[0];
const notices = [];
const api = {
  Plugin: class {
    constructor(app) {
      this.app = app;
    }
  },
  Platform: { isMobile: true },
  Notice: class {
    constructor(message) {
      notices.push(message);
    }
  },
  getFrontMatterInfo(text) {
    const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
    return match
      ? { exists: true, frontmatter: match[1], contentStart: match[0].length }
      : { exists: false };
  },
  // Fixtures use only scalar scheduler fields.
  parseYaml(text) {
    return Object.fromEntries(
      text.split(/\r?\n/).map((line) => {
        const [key, value] = line.split(": ");
        return [key, JSON.parse(value)];
      })
    );
  },
  Modal: class {},
  AbstractInputSuggest: class {},
  FuzzySuggestModal: class {},
  PluginSettingTab: class {},
  TFile: class {},
  normalizePath: (value) => value,
  getLinkpath: (value) => value,
};
const pluginModule = {};
new Function("module", "require", text)(pluginModule, (name) => {
  assert.equal(name, "obsidian");
  return api;
});
const { Plugin, queueFilename, MarkdownTableRow } = pluginModule.exports;

test("queue paths use vault separators across platforms", () => {
  const { relativeQueuePath } = pluginModule.exports;
  assert.equal(
    relativeQueuePath("iw-queues/", "iw-queues/??/book.md"),
    "??/book.md"
  );
  assert.equal(
    relativeQueuePath("iw-queues", "iw-queues\\work\\a.md"),
    "work/a.md"
  );
  assert.equal(relativeQueuePath("/", "daily.md"), "daily.md");
  assert.equal(relativeQueuePath("work", "workshop/x.md"), "workshop/x.md");
});

test("mobile layout initializes without a desktop status bar", async () => {
  let ready;
  const plugin = new Plugin({
    workspace: {
      onLayoutReady: (fn) => (ready = fn),
      on() {},
      getLeavesOfType: () => [],
    },
    vault: { getMarkdownFiles: () => [] },
  });
  plugin.settings = pluginModule.exports.DefaultSettings;
  plugin.registerEvent = () => {};
  plugin.checkTagsOnModified = () => {};
  plugin.addStatusBarItem = () => assert.fail("desktop status bar");
  plugin.subscribeToEvents();
  await ready();
  assert.equal(plugin.queue.queuePath, "iw-queues/iw-queue.md");
});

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
  const commands = {};
  plugin.addCommand = (command) => (commands[command.id] = command.callback);
  plugin.registerCommands();
  await plugin.loadQueue("Album.md");
  await plugin.queue.add(new MarkdownTableRow("Mind", 30, "test"));
  assert.match(content, /\[\[Mind\]\]/);
  await commands["queue-status"]();
  assert.match(notices.at(-1), /1 due \/ 1 total.*Mind/s);
  await plugin.queue.goToCurrentRep();
  assert.equal(opened, "Mind");
  assert.equal(writes, 1);
  await plugin.queue.dismissCurrent();
  assert.doesNotMatch(content, /Mind/);
});

test("mobile reads Windows queues and reschedules with the stored A-factor", async () => {
  const file = new api.TFile();
  const plugin = new Plugin({
    metadataCache: { getFirstLinkpathDest: () => file },
  });
  plugin.settings = { defaultQueueType: "simple" };
  await plugin.loadQueue("books.md");
  let content = [
    "---",
    'scheduler: "afactor"',
    "afactor: 3",
    "interval: 1",
    "---",
    "",
    "| Link | Priority | Notes | Interval | Next Rep |",
    "| --- | --- | --- | --- | --- |",
    "| [[Book]] | 20 | read | 2 | 1970-01-01 |",
  ].join("\r\n");
  plugin.queue.readQueue = async () => content;
  plugin.queue.writeQueueTable = async (table) => {
    content = table.toString();
  };
  await plugin.queue.nextRepetition();
  const row = (await plugin.queue.loadTable()).currentRep();
  assert.equal(row.interval, 6);
  assert.equal(row.isDue(), false);
  assert.equal(row.notes, "read");
});

test("desktop status bar shows the queue name and empty review state", async () => {
  const plugin = new Plugin({ vault: { getAbstractFileByPath: () => null } });
  const spans = [];
  plugin.settings = pluginModule.exports.DefaultSettings;
  plugin.addStatusBarItem = () => ({
    createEl: () => ({
      createEl: () => {
        const span = {};
        spans.push(span);
        return span;
      },
    }),
  });
  plugin.createStatusBar();
  await plugin.loadQueue("iw-queues/work/Album.md");
  assert.equal(spans[0].innerText, "Rep: None.");
  assert.equal(spans[2].innerText, "Queue: work/Album");
});

test("adding a block reference preserves LF and CRLF notes", async () => {
  for (const eol of ["\n", "\r\n"]) {
    let text = "First" + eol + "Second";
    const plugin = new Plugin({
      vault: {
        read: async () => text,
        modify: async (_, value) => {
          text = value;
        },
      },
      metadataCache: { getFileCache: () => null, fileToLinktext: () => "Book" },
    });
    assert.equal(
      await plugin.blocks.addBlockRef(1, new api.TFile(), "abc"),
      "Book#^abc"
    );
    assert.equal(text, "First" + eol + "Second ^abc");
  }
});
