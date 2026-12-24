import "./helpers/date-utils";
import "./helpers/number-utils";
import { LinkEx } from "./helpers/link-utils";
import { Scheduler, SimpleScheduler, AFactorScheduler } from "./scheduler";
import IW from "./main";
import { getFrontMatterInfo, parseYaml } from "obsidian";
import { LogTo } from "./logger";
import { markdownTable } from "markdown-table";

export class MarkdownTable {
  plugin: IW;
  scheduler: Scheduler;
  private header = ["Link", "Priority", "Notes", "Interval", "Next Rep"];
  rows: MarkdownTableRow[] = [];
  removedDeleted: boolean = false;

  constructor(plugin: IW, text = "") {
    this.plugin = plugin;
    const info = getFrontMatterInfo(text);
    this.scheduler = this.createScheduler(
      info.exists ? parseYaml(info.frontmatter) : undefined
    );
    if (info.exists) {
      const body = text.slice(info.contentStart).trim();
      // Skip the table header and alignment row.
      this.rows = this.parseRows(body.split(/\r?\n/).slice(2));
    }
  }

  removeDeleted() {
    let queuePath = this.plugin.queue.queuePath;
    let exists = this.rows.filter((r) =>
      this.plugin.links.exists(r.link, queuePath)
    );
    let removedNum = this.rows.length - exists.length;
    this.rows = exists;
    if (removedNum > 0) {
      this.removedDeleted = true;
      LogTo.Console(`Removed ${removedNum} reps with non-existent links.`);
    }
  }

  hasRowWithLink(link: string) {
    link = LinkEx.removeBrackets(link);
    return this.rows.some((r) => r.link === link);
  }

  schedule(rep: MarkdownTableRow) {
    this.scheduler.schedule(this, rep);
  }

  private createScheduler(frontMatter?: Record<string, unknown>): Scheduler {
    let scheduler: Scheduler;

    // Default
    if (this.plugin.settings.defaultQueueType === "afactor") {
      scheduler = new AFactorScheduler();
    } else if (this.plugin.settings.defaultQueueType === "simple") {
      scheduler = new SimpleScheduler();
    }

    // Specified in YAML
    if (frontMatter) {
      let schedulerName = frontMatter["scheduler"];
      if (schedulerName && schedulerName === "simple") {
        scheduler = new SimpleScheduler();
      } else if (schedulerName && schedulerName === "afactor") {
        let afactor = Number(frontMatter["afactor"]);
        let interval = Number(frontMatter["interval"]);
        scheduler = new AFactorScheduler(afactor, interval);
      }
    }
    return scheduler;
  }

  parseRows(arr: string[]): MarkdownTableRow[] {
    return arr.map((v) => this.parseRow(v));
  }

  parseRow(text: string): MarkdownTableRow {
    let arr = text
      .substr(1, text.length - 1)
      .split("|")
      .map((r) => r.trim());
    return new MarkdownTableRow(
      arr[0],
      Number(arr[1]),
      arr[2],
      Number(arr[3]),
      new Date(arr[4])
    );
  }

  hasReps() {
    return this.rows.length > 0;
  }

  currentRep() {
    this.sortReps();
    return this.rows[0];
  }

  nextRep() {
    this.sortReps();
    return this.rows[1];
  }

  removeCurrentRep() {
    this.sortReps();
    let removed;
    if (this.rows.length === 1) {
      removed = this.rows.pop();
    } else if (this.rows.length > 1) {
      removed = this.rows[0];
      this.rows = this.rows.slice(1);
    }
    return removed;
  }

  sortReps() {
    this.sortByPriority();
    this.sortByDue();
  }

  getReps() {
    return this.rows;
  }

  private sortByDue() {
    this.rows.sort((a, b) => {
      if (a.isDue() && !b.isDue()) return -1;
      if (a.isDue() && b.isDue()) return 0;
      if (!a.isDue() && b.isDue()) return 1;
    });
  }

  private sortByPriority() {
    this.rows.sort((a, b) => {
      let fst = +a.priority;
      let snd = +b.priority;
      if (fst > snd) return 1;
      else if (fst == snd) return 0;
      else if (fst < snd) return -1;
    });
  }

  addRow(row: MarkdownTableRow) {
    this.rows.push(row);
  }

  sort(compareFn: (a: MarkdownTableRow, b: MarkdownTableRow) => number) {
    if (this.rows) this.rows = this.rows.sort(compareFn);
  }

  toString() {
    const yaml = this.scheduler.toString();
    const rows = this.toArray();
    if (rows && rows.length > 0) {
      const align = { align: ["l", "r", "l", "r", "r"] };
      return [yaml, markdownTable([this.header, ...rows], align)]
        .join("\n")
        .trim();
    } else {
      return yaml.trim();
    }
  }

  toArray() {
    return this.rows.map((x) => x.toArray());
  }
}

export class MarkdownTableRow {
  link: string;
  priority: number;
  notes: string;
  interval: number;
  nextRepDate: Date;

  constructor(
    link: string,
    priority: number,
    notes: string,
    interval: number = 1,
    nextRepDate: Date = new Date("1970-01-01")
  ) {
    this.link = LinkEx.removeBrackets(link);
    this.priority = priority.isValidPriority() ? priority : 30;
    this.notes = notes.replace(/(\r\n|\n|\r|\|)/gm, "");
    this.interval = interval.isValidInterval() ? interval : 1;
    this.nextRepDate = nextRepDate.isValid()
      ? nextRepDate
      : new Date("1970-01-01");
  }

  isDue(): boolean {
    return new Date(Date.now()) >= this.nextRepDate;
  }

  toArray() {
    return [
      LinkEx.addBrackets(this.link),
      this.priority.toString(),
      this.notes,
      this.interval.toString(),
      this.nextRepDate.formatYYMMDD(),
    ];
  }
}
