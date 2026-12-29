import ReactMarkdown, { type Components, type Options } from "react-markdown";
import remarkGfm from "remark-gfm";
import { useMemo } from "react";
import { headingId, uniqueId } from "@/lib/headings";
import { cn } from "@/lib/utils";
import { RefLink } from "./ref-link";

interface MdNode {
  type: string;
  depth?: number;
  value?: string;
  children?: MdNode[];
  data?: Record<string, unknown>;
}

const REF = /\[\[([^[\]\n]+)\]\]/g;

/** Turns `[[F3]]` in running text into a reference. Code is left alone. */
function remarkRefs() {
  const visit = (node: MdNode) => {
    node.children = node.children?.flatMap((child): MdNode[] => {
      if (child.type !== "text" || !child.value?.includes("[[")) {
        visit(child);
        return [child];
      }
      const parts: MdNode[] = [];
      let end = 0;
      for (const match of child.value.matchAll(REF)) {
        if (match.index > end) parts.push({ type: "text", value: child.value.slice(end, match.index) });
        parts.push({ type: "bundleRef", data: { hName: "bundle-ref", hProperties: { to: match[1]!.trim() } } });
        end = match.index + match[0].length;
      }
      if (end < child.value.length) parts.push({ type: "text", value: child.value.slice(end) });
      return parts;
    });
  };
  return visit;
}

const plainText = (node: unknown): string => {
  const { value, children } = node as { value?: string; children?: unknown[] };
  return value ?? children?.map(plainText).join("") ?? "";
};

/** Names every heading for the table of contents, no name twice. */
const remarkIds = (taken: ReadonlyMap<string, number>) => () => (tree: MdNode) => {
  const seen = new Map(taken);
  const visit = (node: MdNode) => {
    if (node.type === "heading") node.data = { ...node.data, hProperties: { id: uniqueId(headingId(plainText(node)), seen) } };
    else node.children?.forEach(visit);
  };
  visit(tree);
};

/** The page around it has the only `h1`, so every heading stands one level lower. It keeps the look of its own level. */
const heading = (level: 1 | 2 | 3 | 4 | 5 | 6): Components["h1"] => {
  const Tag = `h${Math.min(6, level + 1)}` as "h2";
  return function Heading({ id, children }) {
    return (
      <Tag id={id} tabIndex={-1} data-level={level}>
        {children}
      </Tag>
    );
  };
};

const components = {
  h1: heading(1),
  h2: heading(2),
  h3: heading(3),
  h4: heading(4),
  h5: heading(5),
  h6: heading(6),
  // Bundle text is written by models. Its links are shown but cannot be followed, and nothing is loaded for an image.
  a: ({ href, children }) => (
    <span>
      {children}
      {href && plainText({ children: [children] }) !== href && !href.startsWith("#") ? <code> ({href})</code> : null}
    </span>
  ),
  img: ({ alt }) => <span>[image not loaded{alt ? `: ${alt}` : ""}]</span>,
  table: ({ children }) => (
    <div className="prose-table" tabIndex={0} role="group" aria-label="Table">
      <table>{children}</table>
    </div>
  ),
  "bundle-ref": ({ to }: { to: string }) => <RefLink to={to} />,
} as Components;

const NONE_TAKEN: ReadonlyMap<string, number> = new Map();

/** Markdown from a bundle. HTML in it is not interpreted. `taken`: the names of headings that stand further up on the same page. */
export function Markdown({ children, className, taken = NONE_TAKEN }: { children: string; className?: string; taken?: ReadonlyMap<string, number> }) {
  const plugins = useMemo((): Options["remarkPlugins"] => [remarkGfm, remarkIds(taken) as never, remarkRefs as never], [taken]);
  return (
    <div className={cn("prose measure", className)}>
      <ReactMarkdown remarkPlugins={plugins} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
