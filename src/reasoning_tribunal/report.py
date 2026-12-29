"""Rendering is a pure function of the result. Model and input text is escaped data.

The part above the appendix is meant to be read; the appendix is meant to be checked.
"""

import html
import re
import unicodedata

STATUS = {
    "documented": "quotes a supplied document",
    "user_reported": "quotes your own words",
    "inference": "inference",
    "speculation": "speculation",
    "value_judgment": "value judgment",
    "unresolved": "unresolved",
}
FLOOR = {
    "documented": "a quote from a supplied document",
    "user_reported": "a quote of your own words",
    "inference": "a model's inference",
    "argument": "a participant's argument, with no support of its own",
    "value_judgment": "a value or preference",
    "belief": "a stated belief",
    "assumption": "an assumption",
    "speculation": "speculation",
    "unresolved": "something unresolved",
}
LEDGER = {
    "reported_event": "your report",
    "stated_belief": "your belief",
    "implied_assumption": "an unstated assumption",
    "stated_value": "your value or wish",
    "constraint": "a constraint you gave",
    "open_question": "an open question",
    "document_statement": "a statement in a supplied document",
}
RESOLUTION = {
    "open": "no participant can answer it; it is for you to weigh",
    "unanswered": "never answered",
    "defended": "answered, not conceded",
    "qualified": "partly conceded",
    "revised, not re-examined": "reworded but still asserted; nobody checked whether that meets it",
    "reinstated": "its target was taken back, but the claim is back on the record",
    "revised": "conceded by turning an assertion into a hedge",
    "retracted": "conceded by retraction",
    "withdrawn": "withdrawn by the participant who raised it",
    "target withdrawn": "its target was withdrawn",
}
AGREED = {
    "current": "",
    "earlier wording": " **This was about an earlier wording, which has changed since.**",
    "retracted": " **This was about a claim that has since been taken back.**",
    "challenged later": " **The same participant has since raised a serious challenge to it.**",
}
CONCEDED = {
    "retracted": "took back",
    "withdrawn": "withdrew",
    "hedged": "turned into a hedge",
    "revised": "reworded",
    "support": "changed what it cites or quotes for",
    "given": "now gives an",
    "reason": "changed its reason for giving no",
    "challenge": "withdrew its challenge",
}
AUDITED = {
    "audited": "No serious objection of the auditor stands.",
    "contested": "**Contested: serious objections of the auditor stand.**",
    "unaudited": "**Not audited: no usable reply of the auditor covers this text.**",
}
OBJECTION = {
    "noted": "a minor point; no answer was required",
    "resolved": "resolved, in the auditor's judgment",
    "stands": "stands",
    "not re-examined": "stands; the text was changed, but no usable second audit says that this "
    "settled it",
    "not repeated": "stands; raised in a rejected reply and not repeated. The reply was rejected for "
    "a formal error; this objection had none",
    "verdict changed": "stands; a reply that was rejected for a formal error said that it stands, and "
    "the verdict changed only after that rejection",
}
SHORT = 280
SHOWN = 10  # occurrences of one quote
# Blank or reordering characters outside the control and format categories.
_BLANK = frozenset("\u034f\u115f\u1160\u17b4\u17b5\u2800\u3164\uffa0") | {
    chr(c) for c in range(0xFE00, 0xFE0F)
}


def _visible(char: str) -> str:
    hidden = unicodedata.category(char) in {"Cc", "Cf", "Cs", "Co", "Zl", "Zp"} or char in _BLANK
    return f"U+{ord(char):04X}" if hidden or 0xE0100 <= ord(char) <= 0xE01EF else char


def text(value) -> str:
    """One line of inert text: no HTML, no Markdown, no links, nothing invisible."""
    value = " ".join(str(value).splitlines()) if value is not None else ""
    value = "".join(map(_visible, value.replace("\t", " ")))
    value = html.escape(" ".join(value.split()), quote=False)
    for char in "\\`*_{}[]#+|~":
        value = value.replace(char, "\\" + char)
    # Renderers turn bare addresses into links, and leading marks into lists and rules.
    value = re.sub(r"(?i)\bwww\.", lambda m: m.group()[:-1] + "\\.", value.replace("://", "\\://"))
    return re.sub(r"^(?:([-=])|(\d{1,9})([.)])(?= |$))", r"\2\\\1\3", value)


def words(value: str) -> str:
    return text(value.replace("_", " "))


def paragraphs(value: str) -> list[str]:
    """Model prose with its line breaks, set off as a quotation so it cannot pose as the engine."""
    parts = [text(part) for part in value.splitlines() if part.strip()]
    return [line for part in parts for line in ("> " + part, ">")][:-1]


def short(value: str) -> str:
    line = " ".join(value.split())
    if len(line) <= SHORT:
        return text(line)
    return text(line[:SHORT].rsplit(maxsplit=1)[0]) + " [...] (full text in the appendix)"


def bullets(items, empty="None recorded.") -> list[str]:
    return ["- " + text(item) for item in items] or ["- " + empty]


def refs(items) -> str:
    return text(", ".join(items))


def _where(place: dict) -> str:
    first, last = place["first_line"], place["last_line"]
    return f"{place['source']}, line {first}" + (f"-{last}" if last != first else "")


def _quotes(quotes, indent="") -> list[str]:
    """Every occurrence in the source's own words, whole sentence first where a quote is cut."""
    lines = []
    for quote in quotes:
        for place in quote["found"][:SHOWN]:
            where = text(_where(place))
            if place["sentence"]:
                asks = "; the source sentence is a question" if place["question"] else ""
                lines.append(
                    f'{indent}- "{text(place["sentence"])}" (the model quoted only: '
                    f'"{text(place["text"])}"{asks}) ({where})'
                )
            else:
                lines.append(f'{indent}- Quote: "{text(place["text"])}" ({where})')
            if place["before"]:
                lines.append(f'{indent}  - Opens a paragraph, after: "{text(place["before"])}"')
            if place["altered"]:
                lines.append(
                    f'{indent}  - **Altered.** The model wrote: "{text(quote["model_wrote"])}"; '
                    f'the source says: "{text(place["text"])}"'
                )
        if more := len(quote["found"]) - SHOWN:
            if more > 0:
                lines.append(f"{indent}- The same words occur in {more} more places.")
    return lines


def _reader(author: str) -> str:
    return "the supplied ledger" if author == "ledger" else text(author)


def _floor(result: dict, traced: dict) -> str:
    """What sits at the bottom, and who says so."""
    source, floor = traced["floor_source"], traced["floor"]
    premises = {item["ref"]: item for item in result["ledger"]["items"]}
    if source in premises:
        item = premises[source]
        return f"what {_reader(item['author'])} classed as {LEDGER[item['kind']]} ({text(source)})"
    if source.startswith("calc:"):
        return f"{FLOOR[floor]} that went into a calculation ({text(source)})"
    if source == "framing":
        return "only the way the question is posed"
    if source == "quote":
        return FLOOR[floor]
    return f"{FLOOR[floor]} ({text(source)})"


NOT_FOUND = "Numbers that do not occur in the input (computed)"


def _numbers(found: dict, indent="") -> list[str]:
    lines = []
    if found["not_in_input"]:
        lines.append(f"{indent}- {NOT_FOUND}: **{refs(found['not_in_input'])}**")
    if found["not_in_quotes"]:
        lines.append(
            f"{indent}- Numbers in the input but not in the quotes given (computed): "
            f"{refs(found['not_in_quotes'])}"
        )
    return lines


def _underneath(found: dict) -> list[str]:
    parts = []
    if found["numbers_not_in_input"]:
        parts.append(
            f"numbers that do not occur in the input: {refs(found['numbers_not_in_input'])}"
        )
    if found["clipped_quotes"]:
        parts.append(f"quotes that leave out part of a sentence: {found['clipped_quotes']}")
    if found["altered_quotes"]:
        parts.append(f"quotes that differ from the source: {found['altered_quotes']}")
    return ["- In what it rests on (computed): " + "; ".join(parts)] if parts else []


def _prose_numbers(result: dict, *prefixes: str) -> list[str]:
    """One line per section of free text, only when there is something to report."""
    found = [x for x in result["trace"]["prose_numbers"] if x["where"].startswith(prefixes)]
    if not found:
        return []
    if len(found) == 1 and found[0]["where"] in prefixes:
        return [f"{NOT_FOUND}: **{refs(found[0]['not_in_input'])}**", ""]
    listed = "; ".join(f"{text(x['where'])}: **{refs(x['not_in_input'])}**" for x in found)
    return [f"{NOT_FOUND}: {listed}", ""]


def _serious(traced: dict) -> str:
    found = traced["serious_challenges"]
    listed = f" ({refs(found)})" if found else ""
    return f"- Standing serious challenges anywhere underneath: {len(found)}{listed}"


# ---------------------------------------------------------------- the part to read


def _same_model(item: dict) -> str:
    if item["same_reported_model"] is not None:
        return ("same" if item["same_reported_model"] else "different") + " reported model"
    if not item["same_requested_model"]:
        return "different requested models"
    asked = "same requested model" if item["requested_model"] else "both on the provider's default"
    return asked + "; provider did not report which model answered"


def _banner(result: dict) -> list[str]:
    lines = [
        "**SIMULATED OFFLINE OUTPUT - scripted text, not model reasoning. It says nothing about the question.**"
        if result["simulated"]
        else "**Model output: fallible judgments, not verified facts.**",
        "",
    ]
    if result["synthetic_input"]:
        lines += ["Synthetic input: the case is invented.", ""]
    if result["degraded"]:
        lines += ["**DEGRADED RUN. Part of the examination is missing:**", ""]
        for item in result["failures"]:
            stage = item["stage"] + (f", round {item['round']}" if item["round"] else "")
            lines.append(
                f"- **{text(item['participant'])}** ({text(item['provider'])}, {text(stage)}): "
                f"{text(item['effect'])}. {words(item['kind'])}: {text(item['message'])}"
            )
        lines += ["", "Nobody was substituted.", ""]
    for role in dict.fromkeys(item["role"] for item in result["shared_roles"]):
        shared = [x for x in result["shared_roles"] if x["role"] == role]
        who = "; ".join(f"{x['participant']} ({x['provider']}; {_same_model(x)})" for x in shared)
        lines += [f"Not independent: the {role} uses the same provider as {text(who)}.", ""]
    if not result["audit"]["independent"]:
        lines += [
            "**The audit is not independent:** the auditor is the same provider and model as the "
            "synthesizer whose text it checked.",
            "",
        ]
    if result["model_notes"]:
        listed = "; ".join(
            f"{x['participant']} requested {x['requested']}, reported {x['reported']}"
            for x in result["model_notes"]
        )
        lines += [
            f"Answered under another model name than requested: {text(listed)}. The program cannot "
            "judge whether these are the same model.",
            "",
        ]
    return lines


CANNOT_TELL = (
    "It cannot tell whether a statement follows from its quote, even when the quote drops a "
    "negation; that is why whole sentences are shown."
)


def _digest(result: dict) -> list[str]:
    found = result["digest"]
    lines = [
        "## What the participants hold",
        "",
        "Taken from the record by the program, in the participants' own words. The synthesizer had no "
        "part in it.",
        "",
        "### Where each participant ended",
        "",
    ]
    for item in found["positions"]:
        name = f"- **{text(item['participant'])}**"
        if item["status"] == "dropped":
            lines.append(f"{name}: dropped, no usable first reading")
            continue
        facts = (
            f"{'changed since its first reading' if item['changed'] else 'unchanged throughout'}; "
            f"{text(item['confidence'])} confidence, stated with the first reading"
        )
        said = item["answer"] or "no answer. " + item["inconclusive_reason"]
        lines.append(f"{name} ({facts}): {text(said)}")
    lines += [
        "",
        "### What each participant took back or changed",
        "",
        "Computed by comparing before and after.",
        "",
    ]
    for change in found["concessions"]:
        before, after = change["before"], change["after"]
        move = f", {_status(before)} to {_status(after)}" if _status(after) else ""
        was = before["text"] if isinstance(before, dict) else before
        now = after["text"] if isinstance(after, dict) else after
        lines.append(
            f"- **{text(change['participant'])}** {CONCEDED[change['concession']]} "
            f"{text(change['what'])} (round {change['round']}{move})"
        )
        lines += [f"  - Before: {text(was)}"] if was else []
        lines += [f"  - Now: {text(now)}"] if now else []
    lines += [*([] if found["concessions"] else ["- Nothing."]), ""]
    lines += [
        "### Explicit agreements",
        "",
        "Only what a participant said outright. Nothing is inferred from similar wording or from "
        "silence, and agreement is not confirmation.",
        "",
    ]
    lines += [
        f"- **{text(x['participant'])}** agrees with {text(x['target'])} (round {x['round']}): "
        f"{text(x['text'])}{AGREED[x['state']]}"
        for x in found["agreements"]
    ]
    lines += [*([] if found["agreements"] else ["- None stated."]), ""]
    if own := found["own_agreements_removed"]:
        who = ", ".join(f"{text(x['participant'])} {x['count']} (round {x['round']})" for x in own)
        lines += [f"Agreements of a participant with its own claims, left out: {who}.", ""]
    lines += [
        "### Open disagreements",
        "",
        "Standing serious challenges of one participant to what another one said, or to how it read "
        "the input: defended, partly conceded or never answered.",
        "",
    ]
    for item in found["disagreements"]:
        lines += _dispute(item)
    lines += [*([] if found["disagreements"] else ["- None standing. That is not agreement."]), ""]
    if found["conceded_and_reworded"]:
        lines += [
            "### Conceded and reworded, not re-examined",
            "",
            "The author took the point up and still asserts something in new words. The challenge "
            "stands until somebody has looked at them.",
            "",
        ]
        for item in found["conceded_and_reworded"]:
            lines += _dispute(item)
        lines.append("")
    if found["unrepeated_challenges"]:
        lines += [
            "### Raised in a rejected reply and not repeated",
            "",
            "Serious challenges in a review that was rejected for a formal error elsewhere in it. The "
            "corrected review left them out. Nobody was asked to answer them.",
            "",
        ]
        lines += [
            f"- {text(x['raised_by'])} against {text(x['target'])} (round {x['round']}, "
            f"{text(x['severity'])}, {words(x['issue'])}): {text(x['text'])}"
            for x in found["unrepeated_challenges"]
        ]
        lines.append("")
    if found["classification_conflicts"]:
        lines += ["### Passages they read differently", ""]
        lines += _conflicts(found["classification_conflicts"])
        lines.append("")
    return lines


def _dispute(item: dict, indent="") -> list[str]:
    """A standing challenge and the last word of whoever it is aimed at, both uncut."""
    lines = [
        f"{indent}- **{text(item['ref'])}**, {text(item['raised_by'])} against {_target(item)} "
        f"({text(item['severity'])}, {words(item['issue'])}{_self(item)}): {text(item['text'])}"
    ]
    if item["reply"]:
        action = item.get("reply_action") or item.get("action")
        lines.append(f"{indent}  - Last reply ({text(action)}): {text(item['reply'])}")
    return [*lines, f"{indent}  - Outcome: {RESOLUTION[item['resolution']]}"]


def _conflicts(groups) -> list[str]:
    lines = []
    for group in groups:
        places = [
            f'"{text(x["text"])}" ({text(x["source"])}, line {x["line"]})'
            for x in group["passages"]
        ]
        lines.append("- " + "; ".join(places))
        lines += [f"  - {text(x['ref'])}: {LEDGER[x['kind']]}" for x in group["premises"]]
    return lines


def _objection(item: dict, repaired: bool) -> list[str]:
    old = repaired and item["version"] == "first"
    lines = [
        f"- **{text(item['id'])}** about {text(item['target'])}{' of the first version' if old else ''} "
        f"({text(item['severity'])}, {words(item['issue'])}): {text(item['text'])}",
        f"  - Points at: {refs(item['evidence'])}",
    ]
    if old and item["target_text"]:
        lines.insert(1, f"  - {text(item['target'])} then said: {text(item['target_text'])}")
    if said := item["response"]:
        lines.append(
            f"  - The synthesizer's response ({text(said['action'])}): {text(said['text'])}"
        )
    if said := item["earlier_verdict"]:
        lines.append(
            f"  - The auditor's verdict in a rejected reply ({text(said['verdict'])}): "
            f"{text(said['text'])}"
        )
    if said := item["verdict"]:
        lines.append(f"  - The auditor's verdict ({text(said['verdict'])}): {text(said['text'])}")
    return [*lines, f"  - Outcome: {OBJECTION[item['outcome']]}"]


def _standing_objections(result: dict) -> list[str]:
    """Directly under the answer, so that nobody reads one without the other."""
    audit = result["audit"]
    lines = [
        f"Audit of this synthesis by another model call: {AUDITED[audit['status']]} The auditor is a "
        "fallible model too; its verdict is recorded, not proof."
        + ("" if audit["independent"] else " It is the synthesizer's own model."),
        "",
    ]
    if standing := [x for x in audit["objections"] if x["standing"]]:
        lines += ["Objections that stand:", ""]
        for item in standing:
            lines += _objection(item, audit["repaired"])
        lines.append("")
    if settled := len(audit["objections"]) - len(standing):
        lines += [f"{settled} resolved objection(s) are in the appendix (A5).", ""]
    return lines


def _answer(result: dict) -> list[str]:
    final, traced = result["synthesis"], result["trace"]["answer"]
    everywhere = traced["serious_challenges_in_record"]
    title = "## Contested answer" if result["audit"]["answer_contested"] else "## Answer"
    if traced["given"]:
        lines = [title, "", *paragraphs(final["answer"]["text"]), ""]
        lines += _standing_objections(result)
        lines += _prose_numbers(result, "answer")
        lines += [
            f"Written by a model. The program checked only which findings it cites. {CANNOT_TELL}"
        ]
        lines += [
            "",
            f"- Cites: {refs(traced['basis'])}",
            f"- Weakest thing among what it cites (computed): {_floor(result, traced)}",
            f"- In everything it rests on (computed): quotes that leave out part of a sentence: "
            f"{traced['clipped_quotes']}; quotes that differ from the source: "
            f"{traced['altered_quotes']}; numbers that do not occur in the input: "
            f"{refs(traced['numbers_not_in_input']) or 'none'}",
            _serious(traced),
        ]
    else:
        lines = [title, "", "**Inconclusive.**", ""]
        lines += [*paragraphs(final["inconclusive_reason"]), ""]
        lines += _standing_objections(result)
        lines += _prose_numbers(result, "inconclusive_reason")
        lines += [f"Written by a model and not checked by the program. {CANNOT_TELL}", ""]
    lines += [
        f"- Standing serious challenges in the whole record: {len(everywhere)}"
        + (f" ({refs(everywhere)})" if everywhere else ""),
        "",
    ]
    return lines


def _findings(result: dict) -> list[str]:
    lines = [
        "## Findings",
        "",
        "The label is **assigned by a model**. The program checked that quotes occur in the input and "
        "that references exist, not that a finding is true or follows from its quote. An inference may "
        "rest on nothing firmer than a belief: the weakest thing underneath, which is computed, says "
        "so.",
        "",
    ]
    challenges = {item["ref"]: item for item in result["challenges"]}
    for item in result["synthesis"]["findings"]:
        traced = result["trace"]["findings"][item["id"]]
        lines += [
            f"**{text(item['id'])}**",
            "",
            *paragraphs(item["text"]),
            "",
            f"- Label (by a model): **{STATUS[item['status']]}** | Weakest thing underneath "
            f"(computed): **{_floor(result, traced)}**",
            *_numbers(traced["numbers"]),
            *_quotes(traced["quotes"]),
            *_underneath(traced["underneath"]),
        ]
        if item["contested"]:
            lines.append(
                f"- Contested. Dissent, in the synthesizer's words: {text(item['dissent'])}"
            )
        lines.append(_serious(traced))
        if item["contested"]:
            # The challenges themselves, so that the dissent above can be held against them.
            for ref in traced["serious_challenges"]:
                lines += _dispute(challenges[ref], "  ")
        lines.append("")
        lines += _prose_numbers(result, f"{item['id']} dissent")
    return lines


def _target(item: dict) -> str:
    moved = f", now {refs(item['moved_to'])}" if item["moved_to"] else ""
    return text(item["target"]) + moved


def _self(item: dict) -> str:
    # The digest lists only challenges between participants, and carries no flag.
    return ", self-directed" if item.get("self_directed") else ""


def _standing(result: dict) -> list[str]:
    entries = {item["ref"]: item for item in result["challenges"]}
    standing = [entries[ref] for ref in result["trace"]["standing_challenges"]]
    serious = [item for item in standing if item["severity"] != "note"]
    held = result["digest"]
    above = {x["ref"] for x in held["disagreements"] + held["conceded_and_reworded"]}
    lines = [
        "## Standing challenges",
        "",
        "Selected by the program, whether or not the synthesizer mentioned them. The wording is the "
        "participants'.",
        "",
    ]
    for title, group in (
        (
            "Against your premises and framing",
            [x for x in serious if x["resolution"] == "open" and x["ref"] not in above],
        ),
        (
            "Against a participant's own words",
            [x for x in serious if x["resolution"] != "open" and x["ref"] not in above],
        ),
    ):
        if not group and title.startswith("Against a"):
            continue
        lines += [f"### {title}", ""]
        for item in group:
            outcome = "" if item["resolution"] == "open" else f" - {RESOLUTION[item['resolution']]}"
            lines.append(
                f"- **{text(item['ref'])}** against {_target(item)} "
                f"({text(item['severity'])}, {words(item['issue'])}{_self(item)}{outcome}): "
                f"{short(item['text'])}"
            )
        lines += [*([] if group else ["- None."]), ""]
    if above:
        lines += [
            f"{len(above)} between participants, printed above under What the participants hold ({refs(sorted(above))}).",
            "",
        ]
    if minor := len(standing) - len(serious):
        lines += [f"{minor} minor standing challenge(s) are listed in the appendix.", ""]
    return lines


def _status(value) -> str:
    return words(value["status"]) if isinstance(value, dict) else ""


def _open_ends(result: dict) -> list[str]:
    final = result["synthesis"]
    note = "Written by the synthesizer and not checked by the program."
    lines = ["## Open questions", "", note, "", *_prose_numbers(result, "open question ")]
    lines += [*bullets(final["open_questions"]), ""]
    lines += [
        "## What would change this",
        "",
        note,
        "",
        *_prose_numbers(result, "change condition "),
    ]
    lines += [*bullets(final["change_conditions"]), ""]
    lines += ["## Possible next steps", "", "Suggestions written by the synthesizer.", ""]
    lines += _prose_numbers(result, "next step ")
    lines += [f"- {text(x['text'])} (from {refs(x['basis'])})" for x in final["next_steps"]]
    return [*lines, *([] if final["next_steps"] else ["- None recorded."]), ""]


# ---------------------------------------------------------------- the part to check


def _ledger(result: dict) -> list[str]:
    ledger = result["ledger"]
    lines = [
        "## A1. How the input was read",
        "",
        "Each participant classified the input by itself, before it saw anybody else's reading. "
        "Nothing was merged or reworded. The program checked only that the quotes occur. The computed "
        '"weakest thing underneath" lines depend on these classifications, so check them: an '
        "interpretation listed as an event would be a mistake.",
        "",
        "### Classified differently",
        "",
        "Quotes that cover a common stretch of the input. The weaker reading counts wherever the "
        "passage is relied on.",
        "",
        *(
            _conflicts(x for x in ledger["overlaps"] if x["conflict"])
            or ["- No passage that more than one reader quoted was classed differently."]
        ),
        "",
    ]
    readings = list(ledger["readings"])
    if ledger["supplied"]:
        readings.insert(0, {"participant": "ledger", **ledger["supplied"]})
    for reading in readings:
        author = reading["participant"]
        title = "The ledger supplied with the case" if author == "ledger" else text(author)
        lines += [
            f"### {title}",
            "",
            f"Question as understood: {text(reading['restated_question'])}",
            "",
        ]
        own = [item for item in ledger["items"] if item["author"] == author]
        for item in own:
            lines.append(f"- **{text(item['ref'])}** ({words(item['kind'])}) {text(item['text'])}")
            lines += [*_numbers(item["numbers"], "  "), *_quotes(item["quotes"], "  ")]
        if not own:
            lines.append("- No premises of its own.")
        lines += ["", "Ambiguities:", "", *bullets(reading["ambiguities"]), ""]
    if result["calculations"]:
        lines += [
            "### Calculations",
            "",
            "The arithmetic was done by a program. Its inputs are not verified.",
            "",
        ]
        lines += [
            f"- {text(c['id'])}: {text(c['value'])} {text(c['unit'])}; inputs: "
            + text(", ".join(f"{k} ({v})" for k, v in sorted(c["input_statuses"].items())))
            for c in result["calculations"]
        ]
        lines.append("")
    return lines


def _classed(item: dict) -> str:
    also = [f"{x['kind'].replace('_', ' ')} by {x['ref']}" for x in item["weakened_by"]]
    return f"{item['ref']} [{item['kind'].replace('_', ' ')}" + (
        f"; also classed as {', '.join(also)}]" if also else "]"
    )


def _traces(result: dict) -> list[str]:
    lines = ["## A2. Everything underneath each finding", "", "Computed from the references.", ""]
    for item in result["synthesis"]["findings"]:
        traced = result["trace"]["findings"][item["id"]]
        under = [_classed(x) for x in traced["ledger"]]
        under += [
            f"{x['ref']} [{', '.join(sorted(set(x['input_statuses'].values())))} inputs]"
            for x in traced["calculations"]
        ]
        under += [f"{x['ref']} [{x['status'].replace('_', ' ')}]" for x in traced["statements"]]
        lines += [
            f"- **{text(item['id'])}** cites {refs(item['derived_from'])}",
            f"  - Everything underneath: {text('; '.join(under + traced['other'])) or 'nothing'}",
        ]
        if standing := [x for x in traced["challenges"] if x["standing"]]:
            shown = "; ".join(
                f"{x['ref']} against {x['target']} ({x['severity']})" for x in standing
            )
            lines.append(f"  - Standing challenges underneath: {text(shown)}")
    return [*lines, ""]


def _readings(result: dict) -> list[str]:
    lines = [
        "## A3. The participants' readings",
        "",
        "Each wrote its first reading from the same request, without seeing the others. Shown as they "
        "stand after the last round.",
        "",
    ]
    for item in result["participants"]:
        models = ", ".join(item["reported_models"]) or "not reported"
        asked = item["requested_model"] or "provider default"
        lines += [
            f"### {text(item['id'])}",
            "",
            f"- {text(item['provider'])}; model requested: {text(asked)}; model reported: {text(models)}",
        ]
        if item["status"] == "dropped":
            lines += ["- **Dropped: no usable first reading.**", ""]
            continue
        position = item["answer"]["text"] if item["answer"] else None
        lines += [
            f"- Confidence it stated: {text(item['confidence'])}",
            "- Position: "
            + (text(position) if position else "no answer. " + text(item["inconclusive_reason"])),
            *_numbers(item["answer_numbers"], "  "),
        ]
        for statement in item["statements"]:
            state = ", retracted" if statement["retracted"] else ""
            basis = f" (cites {refs(statement['basis'])})" if statement["basis"] else ""
            lines.append(
                f"- **{text(statement['id'])}** ({STATUS[statement['status']]}{state}) "
                f"{text(statement['text'])}{basis}"
            )
            lines += [*_numbers(statement["numbers"], "  "), *_quotes(statement["quotes"], "  ")]
        for change in item["changes"]:
            if before := change["before"]:
                was = before["text"] if isinstance(before, dict) else before
                label = f" ({_status(before)})" if _status(before) else ""
                lines.append(
                    f"- Before round {change['round']}, {text(change['what'])}{label}: {text(was)}"
                )
        lines += ["", "Other readings it took seriously:", ""]
        lines += [*bullets(item["alternative_readings"]), ""]
    if result["shared_blind_spots"]:
        lines += ["### Blind spots the reviewers say everyone shared", ""]
        lines += [
            f"- {text(x['text'])} ({text(x['participant'])}, round {x['round']})"
            for x in result["shared_blind_spots"]
        ]
        lines.append("")
    return lines


def _exchange(result: dict) -> list[str]:
    lines = ["## A4. Every challenge and reply", ""]
    for item in result["challenges"]:
        state = "standing" if item["standing"] else "settled"
        lines += [
            f"- **{text(item['ref'])}** against {_target(item)} "
            f"({text(item['severity'])}, {words(item['issue'])}{_self(item)}): {text(item['text'])}",
            *_quotes(item["quotes"], "  "),
            f"  - Outcome: {state}; {RESOLUTION[item['resolution']]}",
        ]
        if item["reply"]:
            lines.append(f"  - Reply ({text(item['action'])}): {text(item['reply'])}")
    return [*lines, *([] if result["challenges"] else ["- None."]), ""]


def _audit_record(result: dict) -> list[str]:
    audit = result["audit"]
    lines = [
        "## A5. The audit of the synthesis",
        "",
        "Every objection ever raised, with what became of it. audit1 is about the first synthesis, "
        "audit2 about the repaired one. At most one repair is made.",
        "",
    ]
    for item in audit["objections"]:
        lines += _objection(item, audit["repaired"])
    if not audit["objections"]:
        lines.append("- None.")
    if audit["faithful_reason"]:
        lines += [
            "",
            f"The auditor's reason for calling it faithful: {text(audit['faithful_reason'])}",
        ]
    if first := audit["first_synthesis"]:
        said = first["answer"]["text"] if first["answer"] else first["inconclusive_reason"]
        lines += [
            "",
            "The first synthesis, which the repair replaced:",
            "",
            f"- {'Answer' if first['answer'] else 'No answer'}: {text(said)}",
        ]
        lines += [
            f"- {text(x['id'])} ({STATUS[x['status']]}): {text(x['text'])}"
            + (f" Dissent: {text(x['dissent'])}" if x["dissent"] else "")
            for x in first["findings"]
        ]
        lines += [f"- Next step: {text(x['text'])}" for x in first["next_steps"]]
    return [*lines, ""]


def _calls(result: dict) -> list[str]:
    totals = result["totals"]
    lines = ["## A6. Calls, and where your input went", ""]
    for item in result["data_egress"]:
        endpoint = f" at {item['base_url']}" if item["base_url"] else ""
        lines.append(
            f"- Sent to {text(item['provider'] + endpoint)}: {refs(item['participants'])} "
            f"({refs(item['roles'])})"
        )
    if not result["data_egress"]:
        lines.append("- Your input was sent nowhere. No provider outside this machine was called.")

    def tokens(value):
        return "not reported" if value is None else str(value)

    lines += [
        "",
        f"{totals['calls']} calls, {totals['attempts']} attempts, {totals['call_seconds']} s of model "
        f"time. Tokens in, cached ones included: {tokens(totals['input_tokens'])}; out: "
        f"{tokens(totals['output_tokens'])}. Attempts that reported no usage: "
        f"{totals['attempts_without_usage']}.",
        "",
    ]
    lines += [
        f"- {text(c['name'])}: {text(c['outcome'])}, {len(c['attempts'])} attempt(s), {c['seconds']} s, "
        + (
            f"model requested: {text(c['requested_model'])}; "
            if c["requested_model"] and c["requested_model"] != c["reported_model"]
            else ""
        )
        + f"model reported: {text(c['reported_model'] or 'not reported')}"
        for c in result["calls"]
    ]
    return [*lines, ""]


def _closing(result: dict) -> list[str]:
    return [
        "## A7. Limitations",
        "",
        *bullets(result["limitations"]),
        "",
        "## A8. Checking this record",
        "",
        f"Run ID: {text(result['run_id'])}",
        "",
        "Every request, raw reply (rejected ones included), hash and event is kept in the run folder. "
        "Verification replays the protocol from them without calling a model. It detects files that do "
        "not fit together. It does not detect a rewrite of the whole folder that does fit together, "
        "and it does not prove which model, if any, wrote a reply.",
        "",
    ]


def render(result: dict) -> str:
    if result.get("status") != "complete":
        return "\n".join(
            [
                "# Reasoning Tribunal - INCOMPLETE RUN",
                "",
                "**There is no result.** The run failed and nothing was consolidated.",
                "",
                f"- Run ID: {text(result['run_id'])}",
                f"- Reason: {words(result['failure']['kind'])}: {text(result['failure']['message'])}",
                f"- During: {text(result['failure']['stage'])}",
                "",
            ]
        )
    return "\n".join(
        [
            "# Reasoning Tribunal",
            "",
            *_banner(result),
            "## Question",
            "",
            *paragraphs(result["input"]["question"]),
            "",
            *_digest(result),
            *_answer(result),
            *_findings(result),
            *_standing(result),
            *_open_ends(result),
            "---",
            "",
            "# Appendix",
            "",
            *_ledger(result),
            *_traces(result),
            *_readings(result),
            *_exchange(result),
            *_audit_record(result),
            *_calls(result),
            *_closing(result),
        ]
    )
