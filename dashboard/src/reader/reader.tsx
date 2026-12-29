/** The Reader: one continuous page. The first screen has the whole width; below it the rail stands beside the sections. */
import { ArmScope } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { CitationNumbers } from "@/components/shared/citation";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useEvidence } from "@/evidence/evidence-context";
import { pivotRef } from "@/lib/resolver";
import { useReader } from "./reader-context";
import { ContentsButton, SectionRail } from "./section-rail";

function languageName(code: string): string {
  try {
    return new Intl.DisplayNames([code], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Only where the account was written in more than one language. */
export function LanguageSwitch() {
  const { digest, langs, setLang } = useReader();
  const { resolver } = useBundle();
  const { current, replace, close } = useEvidence();
  if (!digest || langs.length < 2) return null;
  const choose = (lang: string) => {
    setLang(lang);
    // The claim of the figure has a text in each language. What the panel shows of it goes along.
    if (current?.kind === "pivot") (resolver.resolveRef(pivotRef(lang)) ? () => replace(pivotRef(lang)) : close)();
  };
  return <SegmentedControl size="sm" label="Language of the account" value={digest.lang} onChange={choose} segments={langs.map((lang) => ({ value: lang, label: <span lang={lang}>{languageName(lang)}</span> }))} />;
}

export function Reader() {
  const { sections, arm, bundle } = useReader();
  const [summary, ...rest] = sections;
  const First = summary!.view;
  return (
    <CitationNumbers of={bundle}>
      {/* A reference in the Reader belongs to the run it tells, whichever is chosen in Research. */}
      <ArmScope arm={arm?.id ?? null}>
        {/* Its own width decides the layout, because the evidence panel takes some of the window's. */}
        <div className="reader-frame">
          <First sources={summary!.sources} />
          <div className="page reader-body">
            <SectionRail sections={sections} />
            <div className="min-w-0">
              {rest.map(({ id, view: View, sources }) => (
                <View key={id} sources={sources} />
              ))}
            </div>
          </div>
          <footer className="page type-note mt-(--space-section) border-t border-border pt-6 pb-24 text-faint">
            {bundle.bundle.synthetic ? "An invented example. Every person, place and event in it is made up." : "Private. This page was read from a file on this device and is kept in memory only."}
          </footer>
        </div>
        <ContentsButton sections={sections} />
      </ArmScope>
    </CitationNumbers>
  );
}
