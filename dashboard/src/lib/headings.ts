/** Headings of a Markdown text, for tables of contents. */
export interface Heading {
  level: number;
  text: string;
  id: string;
}

const strip = (text: string) =>
  text
    .replace(/\[\[([^[\]\n]+)\]\]/g, "")
    .replace(/\\([\\`*_{}[\]()#+\-.!|<>~])/g, "$1")
    .replace(/[*`]/g, "")
    .trim();

export const headingId = (text: string) =>
  `h-${strip(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "")}`;

export function headings(markdown: string, levels: readonly number[] = [2]): Heading[] {
  let fenced = false;
  return markdown.split("\n").flatMap((line) => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const match = fenced ? null : /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    if (!match || !levels.includes(match[1]!.length)) return [];
    return [{ level: match[1]!.length, text: strip(match[2]!), id: headingId(match[2]!) }];
  });
}
