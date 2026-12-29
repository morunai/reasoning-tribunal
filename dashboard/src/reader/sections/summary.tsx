/** The first screen: the question, what was concluded, what it turns on, and a bento that answers the next questions. */
import { ArrowDown } from "lucide-react";
import { href } from "@/app/router";
import { goToPart } from "@/app/scroll";
import { Cite } from "@/components/shared/citation";
import { Clamp } from "@/components/shared/clamp";
import { DisclosureLine } from "@/components/shared/disclosure";
import { LayerMark } from "@/components/shared/layer-mark";
import { Headline } from "@/components/shared/two-tone";
import { Button, ButtonLink } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Bento } from "@/components/ui/panel";
import { useMedia } from "@/app/use-media";
import { langOf } from "@/lib/format";
import { uncertainty } from "@/lib/narrative";
import { armAnswer } from "@/lib/selectors";
import type { SectionProps } from "../parts";
import { useReader } from "../reader-context";
import { LanguageSwitch } from "../reader";
import { ChangeCell, CostCell, DisputeCell, PhoneCells, StakesCell, SupportCell, UncertainCell } from "../summary/cells";
import { CheckNote, Disputed } from "../disputed";
import { AnswerFigure, PivotFigure } from "../summary/figure";
import { answerPassages, answerText, changePreview } from "../summary/model";

export function Summary(_: SectionProps) {
  const { bundle, digest, run, arm, sections } = useReader();
  const phone = useMedia("(max-width: 639px)");
  const narrow = useMedia("(max-width: 1099px)");
  const has = (id: string) => sections.some((s) => s.id === id);
  // The key J leads to the part after this one, so it is named on the button that leads there too.
  const next = sections[1]?.id;
  const source = arm ?? bundle.arms[0];
  const answered = source ? armAnswer(source) : { text: null, reason: "The bundle has no run." };
  const own = answered.text ? answerText(answered.text, !run) : null;
  const passages = run && !digest ? answerPassages(run, bundle.case.entries) : [];
  const figure = digest ? digest.pivot && <PivotFigure key="figure" pivot={digest.pivot} lang={digest.lang} /> : passages.length > 0 && <AnswerFigure key="figure" passages={passages} run={run!} />;

  const uncertain = Boolean(digest?.uncertain.length || (run && uncertainty(run).openQuestions.length));
  const stakes = Boolean(digest || run?.change_conditions.length);
  const support = Boolean(digest || run);
  const preview = run && has("changes") ? changePreview(run, digest) : null;
  const disputed = Boolean(run?.challenges.length && has("disagreements"));
  // A cell that is missing leaves its columns to the others, so every row stays full.
  const uncertainSpan = stakes ? 4 : 7;
  const stakesSpan = uncertain ? 3 : 7;
  const [changeSpan, disputeSpan, costSpan] = preview && disputed ? [5, 3, 4] : preview || disputed ? [6, 6, 6] : [12, 12, 12];
  const told = { digest, run };

  const text = (
    <div key="text" className="hero-text">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <LayerMark origin={digest ? "post_hoc_analysis" : "experiment"}>{digest ? "In plain words, written after the run" : "The run's own answer"}</LayerMark>
          {digest && <CheckNote review={digest.conclusion.review} />}
        </div>
        <LanguageSwitch />
      </div>
      {digest ? (
        <p lang={digest.lang} className="mt-3 text-muted-foreground max-sm:mt-2 max-sm:text-[14px]">
          {digest.question}
        </p>
      ) : (
        // Whose question it is and what about. The answer below speaks to the one who asked it.
        <div className="mt-3">
          <Clamp lines={2} lang={langOf(bundle.case.question)} className="type-small text-muted-foreground">
            {`Asked: ${bundle.case.question.replace(/\s+/g, " ").trim()}`}
          </Clamp>
        </div>
      )}
      <div className="mt-2.5">
        <Headline lang={digest ? digest.lang : langOf(own?.headline ?? "")}>{digest ? digest.conclusion.headline : (own?.headline ?? "The run reached no answer.")}</Headline>
      </div>
      <div className="mt-4 max-sm:mt-3">
        {digest ? (
          <>
            <Clamp lang={digest.lang} lines={phone ? 5 : 4} className="type-lead max-w-[41rem] text-muted-foreground max-sm:text-[16px]/[1.55]" after={<Cite refs={digest.conclusion.refs} />}>
              {digest.conclusion.body}
            </Clamp>
            <Disputed review={digest.conclusion.review} />
          </>
        ) : (
          <p lang={langOf(own?.lead ?? "")} className="type-lead measure text-muted-foreground">
            {own ? own.lead : answered.reason}
            <Cite refs={run && own ? ["answer"] : []} />
          </p>
        )}
      </div>
      {!digest &&
        own?.more &&
        (run ? (
          <DisclosureLine line="Read the whole answer" className="mt-3">
            <p lang={langOf(answered.text!)} className="whitespace-pre-line">
              {answered.text}
            </p>
          </DisclosureLine>
        ) : (
          <p className="type-note mt-3">
            <a className="link" href={href("research/benchmark", { tab: "answers" })}>
              Read the whole answer
            </a>
          </p>
        ))}
    </div>
  );
  const actions = (
    <div key="actions" className="hero-actions no-print flex flex-wrap items-center gap-2.5 max-sm:gap-2 max-sm:[&>*]:grow max-sm:[&>*]:px-3">
      {has("findings") && (
        <Button size="lg" onClick={() => goToPart("findings")} iconRight={next === "findings" ? <Kbd onButton>J</Kbd> : undefined}>
          Read the findings
        </Button>
      )}
      {preview && (
        <Button size="lg" variant="secondary" onClick={() => goToPart("changes")} iconRight={next === "changes" ? <Kbd>J</Kbd> : <ArrowDown />}>
          What review changed
        </Button>
      )}
      <ButtonLink size="lg" variant={preview ? "ghost" : "secondary"} href={href(run ? "research/argument" : "research/evidence")} iconRight={<Kbd>R</Kbd>}>
        {run ? "Explore the argument" : "Explore the evidence"}
      </ButtonLink>
    </div>
  );
  const cells = !support ? null : phone ? (
    <PhoneCells key="cells" {...told} uncertain={uncertain} stakes={stakes} />
  ) : (
    <Bento key="cells" className="hero-cells">
      <SupportCell {...told} span={uncertain || stakes ? 5 : 12} spanMd={12} />
      {uncertain && <UncertainCell {...told} span={uncertainSpan} spanMd={stakes ? 6 : 12} />}
      {stakes && <StakesCell {...told} span={stakesSpan} spanMd={uncertain ? 6 : 12} />}
    </Bento>
  );

  return (
    <section id="summary" tabIndex={-1} aria-label="Summary" className="overflow-x-clip">
      {/* What stands behind the figure is wider than the page and may not widen the window. */}
      <div className="page hero" data-figure={figure ? "" : undefined}>
        {/* Below the width for two columns, what supports the conclusion and what is open come before the figure. */}
        {narrow ? [text, cells, actions, figure] : [text, actions, figure, cells]}
      </div>
      <Bento className="page">
        {/* On phones the three that lead on are one row to swipe through. */}
        <div className="swipe">
          {preview && <ChangeCell preview={preview} digest={digest} run={run!} span={changeSpan} spanMd={disputed ? 6 : 12} />}
          {disputed && <DisputeCell {...told} run={run!} arm={arm?.id ?? null} span={disputeSpan} spanMd={preview ? 6 : 12} />}
          <CostCell bundle={bundle} arm={arm?.id ?? null} linked={has("method")} span={costSpan} spanMd={12} />
        </div>
      </Bento>
    </section>
  );
}
