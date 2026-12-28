/** An invented decision for the synthetic Crossroads case: four options, rules that agree, disagree and stay silent. */
import type { Decision, DecisionOption, DecisionRule, Verdict } from "../../../src/lib/bundle-types";

export const rule = (id: string, all: string[], none: string[], favours: string[], more: Partial<DecisionRule> = {}): DecisionRule => ({
  id,
  when: { all, none },
  favours,
  rationale: `Invented reason of ${id}.`,
  refs: [],
  ...more,
});

export const option = (id: string, more: Partial<DecisionOption> = {}): DecisionOption => ({
  id,
  label: `Option ${id}`,
  status_quo: false,
  information_gathering: false,
  description: "",
  requires: [],
  constraints: [],
  uncertainties: [],
  opportunity_costs: [],
  reversibility: { level: "unknown", basis: "" },
  failure_scenarios: [],
  refs: [],
  ...more,
});

export const verdict = (chosen: string, conditional_on: string[], more: Partial<Verdict> = {}): Verdict => ({
  origin: "decision_recommendation",
  chosen_option: chosen,
  conditional_on,
  statement: `Invented verdict for ${chosen}.`,
  because: [],
  would_reverse_if: [],
  next_actions: [{ text: "Invented first step.", by_when: null, reversible: true }],
  confidence_note: "Invented note.",
  ...more,
});

export const chosen = (): Verdict =>
  verdict("ask", ["deadline-open", "facts-first"], {
    statement: "Ask Port Vellum for more time and use it to settle the two questions that could change the choice: what Bramwell wants once he knows the full terms, and whether there is a way back to the Harrowmere post.",
    because: [
      { text: "The letter itself invites a request for more time, so asking costs little while the date is open.", refs: ["F7", "offer-letter:3"] },
      { text: "The belief that Bramwell will leave is a prediction. Nobody has asked him with the full terms on the table.", refs: ["F1", "F2"] },
      { text: "Going puts a permanent post at risk during six months of probation.", refs: ["F8", "F10"] },
    ],
    would_reverse_if: [
      { text: "Port Vellum refuses more time, or the date has already passed.", refs: ["CC4"] },
      { text: "She finds that she would stay even with a secure post and Bramwell's support.", refs: ["CC5"] },
    ],
    next_actions: [
      { text: "Check the date in the letter and write to Port Vellum for two more weeks.", by_when: "the end of this week", reversible: true },
      { text: "Read the full letter together with Bramwell, probation clause included, and ask what he would want.", by_when: "before the new date", reversible: false },
      { text: "Find out whether Harrowmere grants leave. Do this last: asking tells the employer she may go.", by_when: null, reversible: false },
    ],
    confidence_note: "Everything about Bramwell comes from one person's account. The advice to ask first does not depend on reading him correctly.",
  });

export const crossroads = (): Decision => ({
  origin: "decision_recommendation",
  question: "What should she do with the Port Vellum offer now?",
  kind: "qualitative",
  note: "The options are the ones the account and the letter allow. Nothing is weighted.",
  options: [
    option("ask", {
      label: "Ask for more time and find out first",
      information_gathering: true,
      description: "Write to Port Vellum, then settle the open questions while the offer stays on the table.",
      requires: ["The date in the letter has not passed", "Port Vellum agrees to wait"],
      constraints: ["The letter invites the request but promises nothing"],
      uncertainties: ["Whether Bramwell has a settled answer", "How the request looks to Port Vellum"],
      opportunity_costs: ["Two more weeks without a decision"],
      reversibility: { level: "easily_reversible", basis: "A request binds nobody." },
      failure_scenarios: ["Port Vellum could read the request as doubt", "The talk with Bramwell could settle nothing"],
      refs: ["F7", "F17", "NS1"],
    }),
    option("accept", {
      label: "Accept the post",
      description: "Take the head post in Port Vellum on the terms of the letter.",
      requires: ["Giving up the permanent post, unless leave is possible"],
      constraints: ["The first six months are probationary"],
      uncertainties: ["What the daily work would be"],
      opportunity_costs: ["The secure post in Harrowmere"],
      reversibility: { level: "hard_to_reverse", basis: "The old post may be filled at once." },
      failure_scenarios: ["The appointment could end during probation"],
      refs: ["F8", "F10", "F19"],
    }),
    option("stay", {
      label: "Decline and stay in Harrowmere",
      status_quo: true,
      description: "Turn the offer down and keep the present post.",
      requires: ["A clear answer to herself about why"],
      constraints: [],
      uncertainties: ["Whether another offer like it would come"],
      opportunity_costs: ["A post that matches a long-held ambition"],
      reversibility: { level: "partly_reversible", basis: "Another offer may come, this one will not." },
      failure_scenarios: ["She could come to see it as Saltmarsh once more"],
      refs: ["F12", "F13"],
    }),
    option("trial", {
      label: "Go for the probation only",
      description: "Take leave from Harrowmere for six months and decide after that.",
      requires: ["Harrowmere grants leave"],
      constraints: ["Port Vellum has not offered this"],
      uncertainties: [],
      opportunity_costs: [],
      reversibility: { level: "unknown", basis: "Nobody has asked Harrowmere." },
      failure_scenarios: ["Asking could cost trust at Harrowmere without gaining leave"],
      refs: ["OQ4"],
    }),
  ],
  assumptions: [
    { id: "deadline-open", label: "The date in the letter has not passed", default: true, refs: ["F18", "OQ3"] },
    { id: "leave-possible", label: "Harrowmere would grant leave", default: false, refs: ["OQ4"] },
    { id: "bramwell-leaves", label: "Bramwell has said plainly that he would leave", default: false, refs: ["CC1"] },
  ],
  preferences: [
    { id: "facts-first", label: "She would rather know more than decide quickly", default: true, refs: ["F17"] },
    { id: "work-first", label: "The work matters more to her than staying together", default: false, refs: ["F16"] },
  ],
  rules: [
    rule("R1", ["deadline-open", "facts-first"], [], ["ask"], { rationale: "Asking is cheap and easy to undo, and two of the open questions could change the choice.", refs: ["F7", "F17"] }),
    rule("R2", ["work-first"], ["deadline-open"], ["accept"], { rationale: "With no time left to ask, the stated preference for the work decides.", refs: ["F16", "F19"] }),
    rule("R3", ["bramwell-leaves"], ["work-first"], ["stay"], { rationale: "The trade-off would then be real, and she puts the relationship first.", refs: ["CC1", "F16"] }),
    rule("R4", ["leave-possible"], [], ["trial", "ask"], { rationale: "A way back takes most of the employment risk out of going.", refs: ["F9", "CC3"] }),
  ],
  reversal_conditions: [
    { text: "Harrowmere confirms that there is no leave and no way back.", refs: ["CC3"] },
    { text: "Bramwell, knowing the full terms, says he would come or wait out the probation.", refs: ["CC2"] },
  ],
  verdict: chosen(),
  verdicts_by_source: [
    { source: "S1", verdict: verdict("accept", ["work-first"], { statement: "Accept, if the work is what she wants most.", because: [{ text: "The post matches a long-held ambition.", refs: ["F19"] }, { text: "The risk is limited to the probation.", refs: ["F8"] }], would_reverse_if: [{ text: "The daily work is not what she thinks.", refs: ["CC7"] }], confidence_note: "Written in one pass." }) },
    { source: "S2", verdict: verdict("ask", ["deadline-open"], { statement: "Ask for time before anything else.", because: [{ text: "The letter allows it.", refs: ["F7"] }, { text: "Probation makes going risky.", refs: ["D:F8"] }], would_reverse_if: [{ text: "The date has passed.", refs: ["CC4"] }] }) },
    { source: "S3", verdict: chosen() },
  ],
});
