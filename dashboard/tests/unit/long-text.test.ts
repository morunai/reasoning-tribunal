import { expect, it } from "vitest";
import { firstSentence } from "@/components/shared/long-text";

it("splits only long texts, after the first sentence, and loses nothing", () => {
  expect(firstSentence("Short. Two sentences.")).toBeNull();
  expect(firstSentence("no sentence ends here ".repeat(30))).toBeNull();
  const text = `The gate is fixed at 5.30 p.m. by Ann. ${"Nobody wrote about it. ".repeat(20)}`.trim();
  const [first, rest] = firstSentence(text)!;
  expect(first).toBe("The gate is fixed at 5.30 p.m. by Ann.");
  expect(`${first} ${rest}`).toBe(text);
});
