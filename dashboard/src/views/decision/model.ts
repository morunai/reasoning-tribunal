/**
 * The logic of a decision, evaluated in the browser. Rules are applied exactly as the analysis wrote them: nothing is
 * weighted, counted or ranked, and two rules that disagree stay two rules that disagree.
 */
import type { Condition, Decision, DecisionOption, DecisionRule, SourcedVerdict, Verdict } from "@/lib/bundle-types";

/** Which assumptions and preferences are on, by id. An id that is missing is off. */
export type Toggles = Readonly<Record<string, boolean>>;

export const conditionsOf = (decision: Decision): Condition[] => [...decision.assumptions, ...decision.preferences];

export const defaultToggles = (decision: Decision): Toggles => Object.fromEntries(conditionsOf(decision).map((c) => [c.id, c.default]));

const isOn = (toggles: Toggles, id: string) => Object.hasOwn(toggles, id) && toggles[id] === true;

export interface RuleResult {
  rule: DecisionRule;
  /** `unusable`: the rule names no condition, or one that the analysis does not define. It is never applied. */
  state: "applies" | "does_not_apply" | "unusable";
  /** Conditions of `all` that are off. */
  missing: string[];
  /** Conditions of `none` that are on. */
  blocking: string[];
  /** Conditions that do not exist. */
  unknownConditions: string[];
  /** Existing options the rule favours, without repeats. */
  favours: string[];
  /** Options it names that do not exist. */
  unknownOptions: string[];
}

/** A rule applies when everything in `all` is on and nothing in `none` is. */
export function evaluateRule(rule: DecisionRule, toggles: Toggles, conditions: ReadonlySet<string>, options: ReadonlySet<string>): RuleResult {
  const { all, none } = rule.when;
  const missing = all.filter((id) => conditions.has(id) && !isOn(toggles, id));
  const blocking = none.filter((id) => conditions.has(id) && isOn(toggles, id));
  const unknownConditions = [...new Set([...all, ...none])].filter((id) => !conditions.has(id));
  const favoured = [...new Set(rule.favours)];
  const usable = all.length + none.length > 0 && unknownConditions.length === 0;
  return {
    rule,
    state: !usable ? "unusable" : missing.length || blocking.length ? "does_not_apply" : "applies",
    missing,
    blocking,
    unknownConditions,
    favours: favoured.filter((id) => options.has(id)),
    unknownOptions: favoured.filter((id) => !options.has(id)),
  };
}

export interface Favoured {
  option: DecisionOption;
  /** Ids of the rules that favour it now, in the order of the analysis. */
  rules: string[];
}

export interface Evaluation {
  rules: RuleResult[];
  applying: RuleResult[];
  /** In the order of the options, not of preference. */
  favoured: Favoured[];
  /** Several rules apply and no option is favoured by all of them. The analysis does not say which rule goes first. */
  conflict: boolean;
}

export function evaluate(decision: Decision, toggles: Toggles): Evaluation {
  const conditions = new Set(conditionsOf(decision).map((c) => c.id));
  const options = new Set(decision.options.map((o) => o.id));
  const rules = decision.rules.map((rule) => evaluateRule(rule, toggles, conditions, options));
  const applying = rules.filter((r) => r.state === "applies");
  const favoured = decision.options.flatMap((option): Favoured[] => {
    const by = applying.filter((r) => r.favours.includes(option.id)).map((r) => r.rule.id);
    return by.length ? [{ option, rules: by }] : [];
  });
  const speaking = applying.filter((r) => r.favours.length > 0).length;
  return { rules, applying, favoured, conflict: speaking > 1 && !favoured.some((f) => f.rules.length === speaking) };
}

/** Conditions that a rule names or that the verdict lists. Switching any other changes nothing that the browser can work out. */
export const usedConditions = ({ rules, verdict }: Decision): ReadonlySet<string> => new Set([...verdict.conditional_on, ...rules.flatMap((r) => [...r.when.all, ...r.when.none])]);

export interface Comparison {
  /** Ids whose setting differs from the one of the analysis. */
  changed: string[];
  /** Conditions of the verdict that are off now. */
  unmet: string[];
  /** Conditions the verdict names that the analysis does not define. */
  unknown: string[];
  /** Changed ids that no rule names and the verdict does not list. The logic of the analysis cannot say what they change. */
  unused: string[];
  /** What the rules say about the option the verdict chose. */
  rules: "only_chosen" | "chosen_and_others" | "others" | "none";
  /**
   * What the banner shows. `reader`: the reader changed something, and the verdict no longer follows, because one of its
   * conditions is off or the rules do not favour its option. Otherwise the verdict stands as `recorded`.
   */
  banner: "recorded" | "reader";
}

export function compareWithVerdict(decision: Decision, toggles: Toggles, evaluation = evaluate(decision, toggles)): Comparison {
  const conditions = conditionsOf(decision);
  const known = new Set(conditions.map((c) => c.id));
  const { chosen_option, conditional_on } = decision.verdict;
  const changed = conditions.filter((c) => isOn(toggles, c.id) !== c.default).map((c) => c.id);
  const unmet = conditional_on.filter((id) => known.has(id) && !isOn(toggles, id));
  const { favoured } = evaluation;
  const chosen = favoured.some((f) => f.option.id === chosen_option);
  const rules = !favoured.length ? "none" : !chosen ? "others" : favoured.length > 1 ? "chosen_and_others" : "only_chosen";
  const follows = unmet.length === 0 && chosen;
  const used = usedConditions(decision);
  return {
    changed,
    unmet,
    unused: changed.filter((id) => !used.has(id)),
    unknown: conditional_on.filter((id) => !known.has(id)),
    rules,
    banner: changed.length > 0 && !follows ? "reader" : "recorded",
  };
}

export interface NamedVerdict {
  /** `null` is the verdict that the analysis itself records. */
  source: string | null;
  verdict: Verdict;
  /** The method's verdict is, word for word, the one the analysis records. */
  adopted: boolean;
}

/** The columns of the comparison. The recorded verdict has its own column unless it is that of one of the methods. */
export function verdictColumns(recorded: Verdict, sourced: readonly SourcedVerdict[]): NamedVerdict[] {
  const own = JSON.stringify(recorded);
  const columns = sourced.map(({ source, verdict }): NamedVerdict => ({ source, verdict, adopted: JSON.stringify(verdict) === own }));
  return columns.some((c) => c.adopted) ? columns : [{ source: null, verdict: recorded, adopted: false }, ...columns];
}

export interface Shared {
  /** In all columns. */
  all: string[];
  /** In some of the columns, with their positions. */
  some: { id: string; columns: number[] }[];
}

function share(lists: string[][]): Shared {
  const ids = [...new Set(lists.flat())];
  const at = (id: string) => lists.flatMap((list, i) => (list.includes(id) ? [i] : []));
  return {
    all: ids.filter((id) => at(id).length === lists.length),
    some: ids.map((id) => ({ id, columns: at(id) })).filter((item) => item.columns.length < lists.length),
  };
}

export interface VerdictComparison {
  /** Which columns chose which option, in the order in which the options first appear. */
  choices: { option: string; columns: number[] }[];
  /** Among the columns that list conditions at all. Empty when fewer than two do. */
  conditions: Shared;
  /** Columns with an empty list. Their statements may name conditions all the same, so they are not compared. */
  unlisted: number[];
  /** References named among the reasons. That two methods name the same one does not mean that they read it alike. */
  refs: Shared;
}

/** `refId` makes two spellings of one reference equal, such as `F3` and `D:F3`. */
export function compareVerdicts(verdicts: readonly Verdict[], refId: (ref: string) => string = (ref) => ref): VerdictComparison {
  const chosen = share(verdicts.map((v) => [v.chosen_option]));
  const everyone = verdicts.map((_, i) => i);
  const listed = everyone.filter((i) => verdicts[i]!.conditional_on.length > 0);
  const { all, some } = share(listed.map((i) => verdicts[i]!.conditional_on));
  return {
    choices: [...chosen.all.map((option) => ({ option, columns: everyone })), ...chosen.some.map(({ id, columns }) => ({ option: id, columns }))],
    conditions: listed.length > 1 ? { all, some: some.map(({ id, columns }) => ({ id, columns: columns.map((i) => listed[i]!) })) } : { all: [], some: [] },
    unlisted: everyone.filter((i) => !listed.includes(i)),
    refs: share(verdicts.map((v) => v.because.flatMap((b) => b.refs.map(refId)))),
  };
}
