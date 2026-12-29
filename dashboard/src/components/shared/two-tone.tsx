import { splitHeadline } from "./long-text";

/** Beyond this many characters a headline is set smaller, or it would fill the screen. */
const LONG = 40;
/** The first sentence of a recorded answer can be longer than any headline that was written as one. */
const LONGEST = 90;

/** The large headline of a page: the first sentence, or what stands before a colon, dimmed; what follows bright, on a line of its own. A sentence without such a turn is bright. */
export function Headline({ children, lang, id }: { children: string; lang?: string; id?: string }) {
  const [first, rest] = splitHeadline(children);
  return (
    <h1 id={id} lang={lang} tabIndex={-1} className={children.length > LONGEST ? "type-hero-long type-hero-longest" : children.length > LONG ? "type-hero-long" : "type-hero"}>
      {rest === null ? (
        first
      ) : (
        <>
          <span className="dimmed block">{first}</span> <span className="headline-turn">{rest}</span>
        </>
      )}
    </h1>
  );
}
