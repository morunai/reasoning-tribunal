import ReactMarkdown, { type Components, type Options } from "react-markdown";
import remarkGfm from "remark-gfm";
import { headingId } from "@/lib/headings";
import { cn } from "@/lib/utils";
import { RefLink } from "./ref-link";

interface MdNode {
  type: string;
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

const heading = (Tag: "h1" | "h2" | "h3" | "h4" | "h5" | "h6"): Components["h1"] =>
  function Heading({ node, children }) {
    return (
      <Tag id={headingId(plainText(node))} tabIndex={-1}>
        {children}
      </Tag>
    );
  };

const components = {
  h1: heading("h1"),
  h2: heading("h2"),
  h3: heading("h3"),
  h4: heading("h4"),
  h5: heading("h5"),
  h6: heading("h6"),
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

const plugins: Options["remarkPlugins"] = [remarkGfm, remarkRefs as never];

/** Markdown from a bundle. HTML in it is not interpreted. */
export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("prose measure", className)}>
      <ReactMarkdown remarkPlugins={plugins} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
