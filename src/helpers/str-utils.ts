export function queueFilename(name: string): string {
  return /\.md$/i.test(name) ? name : name + ".md";
}
