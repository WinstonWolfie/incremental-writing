export function queueFilename(name: string): string {
  return /\.md$/i.test(name) ? name : name + ".md";
}

// Obsidian vault paths use forward slashes on every platform.
export function relativeQueuePath(folder: string, file: string): string {
  const base = folder.replace(/\\/g, "/").split("/").filter(Boolean).join("/");
  const path = file.replace(/\\/g, "/").split("/").filter(Boolean).join("/");
  return base && path.startsWith(base + "/")
    ? path.slice(base.length + 1)
    : path;
}
