/** The fixture of the other tests with dated passages that are quoted, disputed and linked. All text is invented. */
import type { Bundle, Entry, Quote } from "../../src/lib/bundle-types";
import { full } from "../fixtures/bundles";

export const letter = (id: string, sent: string | null, text: string, more: Partial<Entry> = {}): Entry => ({
  origin: "experiment",
  id,
  header_id: id,
  source_kind: "document",
  document: "letters.txt",
  first_line: 1,
  last_line: 2,
  sent,
  thread: "garden",
  flags: [],
  text,
  ...more,
});

export const quote = (entry_ids: string[], more: Partial<Quote> = {}): Quote => ({
  origin: "experiment",
  text: "invented words",
  model_wrote: null,
  found: true,
  altered: false,
  clipped: false,
  ambiguous: entry_ids.length > 1,
  source: "letters.txt",
  first_line: 1,
  last_line: 2,
  entry_ids,
  places: entry_ids.map((id) => ({ source: "letters.txt", first_line: 1, last_line: 2, text: "invented words", sentence: null, altered: false, entry_ids: [id] })),
  ...more,
});

export function dated(): Bundle {
  const bundle = full();
  bundle.case.entries.push(
    letter("E0004", "2020-06-02T08:15", "I have not opened the seed catalogue once this month.", { first_line: 10, last_line: 11, flags: ["edited"] }),
    letter("E0005", "2020-06-03T22:40", "Ordered seeds from the catalogue again. Every page is marked.", { first_line: 13, last_line: 14, thread: "kitchen" }),
    letter("E0006", null, "A note without a date.", { first_line: 16, last_line: 17 }),
  );
  const run = bundle.arms.find((arm) => arm.id === "D")!.tribunal!;
  const [f1, f2, f3, f4] = run.findings;
  f1!.quotes.push(quote(["E0001"]), quote(["E0003"]));
  f2!.quotes.push(quote(["E0002"]));
  f3!.quotes.push(quote(["E0004", "E0005"]));
  f4!.quotes.push(quote(["E0005"]), quote(["E0002"]), quote(["E0004"]));
  // The run files this challenge under contradictory evidence: E0005 against what its target quotes.
  const statement = run.statements[0]!;
  statement.quotes = [quote(["E0004"])];
  Object.assign(run.challenges[0]!, { issue: "contradictory_evidence", target: statement.ref, quotes: [quote(["E0004"]), quote(["E0005"])] });
  // This one names no dated passage on the other side.
  Object.assign(run.challenges[1]!, { issue: "contradictory_evidence", target: "framing", quotes: [quote(["E0001"]), quote(["E0002"])] });
  const [h1] = bundle.analysis!.hypotheses;
  const review = { status: "unreviewed", reviewer_model: null, note: null } as const;
  h1!.supporting.push({ ref: "E0002", note: "She writes about the post.", review });
  h1!.counter.push({ ref: "E0003", note: "Nobody mentions it.", review });
  return bundle;
}
