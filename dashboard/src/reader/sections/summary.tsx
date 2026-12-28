/** The first screen: the question, what was concluded, what it turns on, and a bento that answers the next questions. */
import { href } from "@/app/router";
import { goToPart } from "@/app/scroll";
import { Cite } from "@/components/shared/citation";
import { DisclosureLine } from "@/components/shared/disclosure";
import { LayerMark } from "@/components/shared/layer-mark";
import { Headline } from "@/components/shared/two-tone";
import { Button, ButtonLink } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Bento } from "@/components/ui/panel";
import { useMedia } from "@/app/use-media";
import { uncertainty } from "@/lib/narrative";
import { armAnswer } from "@/lib/selectors";
import type { SectionProps } from "../parts";
import { useReader } from "../reader-context";
import { LanguageSwitch } from "../reader";
import { ChangeCell, CostCell, DisputeCell, StakesCell, SupportCell, SupportLine, UncertainCell } from "../summary/cells";
import { Disputed } from "../disputed";
import { AnswerFigure, PivotFigure } from "../summary/figure";
import { Told } from "../told";
import { answerPassages, answerText, changePreview } from "../summary/model";

export function Summary(_: SectionProps) {
  const { bundle, digest, run, arm, sections } = useReader();
  const phone = useMedia("(max-width: 639px)");
  const has = (id: string) => sections.some((s) => s.id === id);
  const source = arm ?? bundle.arms[0];
  const answered = source ? armAnswer(source) : { text: null, reason: "The bundle has no run." };
  const own = answered.text ? answerText(answered.text, !run) : null;
  const passages = run && !digest ? answerPassages(run, bundle.case.entries) : [];
  const figure = digest ? digest.pivot && <PivotFigure pivot={digest.pivot} lang={digest.lang} /> : passages.length > 0 && <AnswerFigure passages={passages} run={run!} />;

  const uncertain = Boolean(digest?.uncertain.length || (run && uncertainty(run).openQuestions.length));
  const stakes = Boolean(digest || run?.change_conditions.length);
  const support = Boolean(digest || run);
  const preview = run && has("changes") ? changePreview(run, digest) : null;
  const disputed = Boolean(run?.challenges.length && has("disagreements"));
  // A cell that is missing leaves its columns to the others, so every row stays full.
  const uncertainSpan = stakes ? 4 : 7;
  const stakesSpan = uncertain ? 3 : 7;
  const ways = 1 + Number(preview !== null) + Number(disputed);

  return (
    <section id="summary" tabIndex={-1} aria-label="Summary" className="overflow-x-clip">
      {/* The glow behind the figure is wider than the page and may not widen the window. */}
      <div className="page hero" data-figure={figure ? "" : undefined}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <LayerMark origin={digest ? "post_hoc_analysis" : "experiment"}>{digest ? "In plain words, written after the run" : "The run's own answer"}</LayerMark>
            <LanguageSwitch />
          </div>
          {digest && (
            <p lang={digest.lang} className="mt-4 text-muted-foreground sm:text-[17px] max-sm:mt-3">
              {digest.question}
            </p>
          )}
          <div className={digest ? "mt-3" : "mt-5"}>
            <Headline lang={digest?.lang}>{digest ? digest.conclusion.headline : (own?.headline ?? "The run reached no answer.")}</Headline>
          </div>
          <div className="mt-5 max-sm:mt-3.5">
            {digest ? (
              <>
                <Told text={digest.conclusion.body} refs={digest.conclusion.refs} lang={digest.lang} limit={phone ? 160 : 300} more="Read the whole conclusion" className="type-lead measure text-muted-foreground" />
                <Disputed review={digest.conclusion.review} />
              </>
            ) : (
              <p className="type-lead measure text-muted-foreground">
                {own ? own.lead : answered.reason}
                <Cite refs={run && own ? ["answer"] : []} />
              </p>
            )}
          </div>
          {!digest &&
            own?.more &&
            (run ? (
              <DisclosureLine line="Read the whole answer" className="mt-3">
                <p className="whitespace-pre-line">{answered.text}</p>
              </DisclosureLine>
            ) : (
              <p className="type-note mt-3">
                <a className="link" href={href("research/benchmark", { tab: "answers" })}>
                  Read the whole answer
                </a>
              </p>
            ))}
          <SupportLine digest={digest} run={run} type="type-small font-medium" className="mt-4 border-l border-border-strong pl-3.5 sm:hidden" />
          <div className="mt-7 flex flex-wrap gap-2.5 max-sm:mt-5 max-sm:gap-2 max-sm:[&>*]:grow max-sm:[&>*]:px-3">
            {has("findings") && (
              <Button size="lg" onClick={() => goToPart("findings")} iconRight={<Kbd onButton>J</Kbd>}>
                Read the findings
              </Button>
            )}
            <ButtonLink size="lg" variant="secondary" href={href(run ? "research/argument" : "research/evidence")} iconRight={<Kbd>R</Kbd>}>
              {run ? "Explore the argument" : "Explore the evidence"}
            </ButtonLink>
          </div>
        </div>
        {figure}
      </div>
      <Bento className="page">
        {support && <SupportCell digest={digest} run={run} span={uncertain || stakes ? 5 : 12} spanMd={12} />}
        {uncertain && <UncertainCell digest={digest} run={run} span={uncertainSpan} spanMd={stakes ? 6 : 12} />}
        {stakes && <StakesCell digest={digest} run={run} span={stakesSpan} spanMd={uncertain ? 6 : 12} />}
        {/* On phones the three that lead on are one row to swipe through. */}
        <div className="swipe">
        {preview && <ChangeCell preview={preview} digest={digest} run={run!} span={12 / ways} spanMd={disputed ? 6 : 12} />}
        {disputed && <DisputeCell run={run!} span={12 / ways} spanMd={preview ? 6 : 12} />}
        <CostCell bundle={bundle} arm={arm?.id ?? null} linked={has("method")} span={12 / ways} spanMd={12} />
        </div>
      </Bento>
    </section>
  );
}
