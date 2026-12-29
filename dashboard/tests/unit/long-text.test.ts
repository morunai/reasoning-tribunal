import { expect, it } from "vitest";
import { sentencesShown } from "@/components/shared/clamp";
import { firstSentence, sentences, splitLead, wholeSentences } from "@/components/shared/long-text";

it("splits only long texts, after the first sentence, and loses nothing", () => {
  expect(firstSentence("Short. Two sentences.")).toBeNull();
  expect(firstSentence("no sentence ends here ".repeat(30))).toBeNull();
  const text = `The gate is fixed at 5.30 p.m. by Ann. ${"Nobody wrote about it. ".repeat(20)}`.trim();
  const [first, rest] = firstSentence(text)!;
  expect(first).toBe("The gate is fixed at 5.30 p.m. by Ann.");
  expect(`${first} ${rest}`).toBe(text);
});

it("gives the first whole sentence of a text of any length", () => {
  expect(splitLead("Short. Two sentences.")).toEqual(["Short.", "Two sentences."]);
  expect(splitLead(" No end here ")).toEqual(["No end here", null]);
});

it("takes a text apart into sentences that together are the text", () => {
  const text = "She asked Dr. Ade first. He said “no.” Then what?\n\nnothing more";
  expect(sentences(text)).toEqual(["She asked Dr. Ade first. ", "He said “no.” ", "Then what?\n\n", "nothing more"]);
  expect(sentences(text).join("")).toBe(text);
  expect(sentences("")).toEqual([""]);
});

it("shortens to whole sentences, never inside one", () => {
  expect(wholeSentences("One. Two. Three.", 9)).toBe("One. Two.");
  expect(wholeSentences("One. Two. Three.", 8)).toBe("One.");
  expect(wholeSentences("A first sentence that is longer than allowed. Two.", 10)).toBe("A first sentence that is longer than allowed.");
  expect(wholeSentences("no sentence ends in here", 5)).toBe("no sentence ends in here");
});

it("shows the sentences that fit, the first one always, and all where a button would save no room", () => {
  expect(sentencesShown([2, 3, 6, 9], 4)).toBe(2);
  expect(sentencesShown([6, 9], 4)).toBe(1);
  expect(sentencesShown([2, 5], 4)).toBe(1);
  expect(sentencesShown([4, 5], 4)).toBe(2);
  expect(sentencesShown([7], 4)).toBe(1);
  expect(sentencesShown([1, 2], 4)).toBe(2);
});
