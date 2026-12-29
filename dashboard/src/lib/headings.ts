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

/** Gives each id once: the second heading of a name gets `-2`. `taken` counts the names of the page and is changed. */
export const uniqueId = (id: string, taken: Map<string, number>): string => {
  const nth = (taken.get(id) ?? 0) + 1;
  taken.set(id, nth);
  return nth > 1 ? `${id}-${nth}` : id;
};

/** `taken`: for a page of several texts, the same map for all of them, in the order of the page. */
export function headings(markdown: string, levels: readonly number[] = [2], taken = new Map<string, number>()): Heading[] {
  let fenced = false;
  return markdown.split("\n").flatMap((line) => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const match = fenced ? null : /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    if (!match) return [];
    const id = uniqueId(headingId(match[2]!), taken);
    return levels.includes(match[1]!.length) ? [{ level: match[1]!.length, text: strip(match[2]!), id }] : [];
  });
}
