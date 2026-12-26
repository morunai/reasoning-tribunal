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


def _floor(result: dict, traced: dict) -> str:
    """What sits at the bottom, and who says so."""
    source, floor = traced["floor_source"], traced["floor"]
    kinds = {item["id"]: item["kind"] for item in result["ledger"]["items"]}
    if source in kinds:
        judge = "the supplied ledger" if result["ledger"]["source"] == "caller" else "the clerk"
        return f"what {judge} classed as {LEDGER[kinds[source]]} ({text(source)})"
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


def _answer(result: dict) -> list[str]:
    final, traced = result["synthesis"], result["trace"]["answer"]
    everywhere = traced["serious_challenges_in_record"]
    if traced["given"]:
        lines = ["## Answer", "", *paragraphs(final["answer"]["text"]), ""]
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
        lines = ["## Answer", "", "**Inconclusive.**", ""]
        lines += [*paragraphs(final["inconclusive_reason"]), ""]
        lines += _prose_numbers(result, "inconclusive_reason")
        lines += [f"Written by a model and not checked by the program. {CANNOT_TELL}", ""]
    lines += [
        f"- Standing serious challenges in the whole record: {len(everywhere)}"
        + (f" ({refs(everywhere)})" if everywhere else ""),
        "",
        "Where each participant ended (computed):",
        "",
    ]
    for item in result["participants"]:
        if item["status"] == "dropped":
            position = "dropped, no usable first reading"
        else:
            position = short(item["answer"]["text"]) if item["answer"] else "no answer"
        lines.append(f"- {text(item['id'])}: {position}")
    return [*lines, ""]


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
        lines += [_serious(traced), ""]
        lines += _prose_numbers(result, f"{item['id']} dissent")
    return lines


def _disagreements(result: dict) -> list[str]:
    lines = [
        "## Disagreements",
        "",
        "Written by the synthesizer about the participants. Not checked against what they said, and "
        "not a vote count.",
        "",
        *_prose_numbers(result, "disagreement "),
    ]
    for item in result["synthesis"]["disagreements"]:
        lines.append(f"- {text(item['topic'])} ({text(item['kind'])})")
        lines += [f"  - {text(p['participant'])}: {text(p['text'])}" for p in item["positions"]]
    if not result["synthesis"]["disagreements"]:
        lines.append("- None recorded. Agreement is not confirmation.")
    return [*lines, ""]


def _target(item: dict) -> str:
    moved = f", now {refs(item['moved_to'])}" if item["moved_to"] else ""
    return text(item["target"]) + moved


def _standing(result: dict) -> list[str]:
    entries = {item["ref"]: item for item in result["challenges"]}
    standing = [entries[ref] for ref in result["trace"]["standing_challenges"]]
    serious = [item for item in standing if item["severity"] != "note"]
    lines = [
        "## Standing challenges",
        "",
        "Selected by the program, whether or not the synthesizer mentioned them. The wording is the "
        "participants'.",
        "",
    ]
    for title, group in (
        ("Against your premises and framing", [x for x in serious if x["resolution"] == "open"]),
        ("Between participants", [x for x in serious if x["resolution"] != "open"]),
    ):
        lines += [f"### {title}", ""]
        for item in group:
            outcome = "" if item["resolution"] == "open" else f" - {RESOLUTION[item['resolution']]}"
            lines.append(
                f"- **{text(item['ref'])}** against {_target(item)} "
                f"({text(item['severity'])}, {words(item['issue'])}{outcome}): {short(item['text'])}"
            )
        lines += [*([] if group else ["- None."]), ""]
    if minor := len(standing) - len(serious):
        lines += [f"{minor} minor standing challenge(s) are listed in the appendix.", ""]
    return lines


def _status(value) -> str:
    return words(value["status"]) if isinstance(value, dict) else ""


def _changed(result: dict) -> list[str]:
    lines = ["## What each participant changed", "", "Computed by comparing before and after.", ""]
    for item in result["participants"]:
        if item["status"] == "dropped":
            lines.append(f"- **{text(item['id'])}**: dropped, no usable first reading.")
            continue
        lines.append(f"- **{text(item['id'])}**:" + ("" if item["changes"] else " nothing."))
        for change in item["changes"]:
            before, after = change["before"], change["after"]
            move = f"{_status(before)} to {_status(after)}, " if after and _status(after) else ""
            now = after["text"] if isinstance(after, dict) else after
            lines.append(
                f"  - {text(change['what'])} {text(change['action'])} ({move}round {change['round']})"
                + (f": {short(now)}" if now else "")
            )
    return [*lines, ""]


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
    source = (
        "It was supplied with the case."
        if ledger["source"] == "caller"
        else "A model, the clerk, extracted it. The program checked only that the quotes occur."
    )
    lines = [
        "## A1. How the input was read",
        "",
        f'{source} The computed "weakest thing underneath" lines depend on this classification, so '
        "check it: an interpretation listed as an event would be a mistake.",
        "",
        f"Question as understood: {text(ledger['restated_question'])}",
        "",
    ]
    for item in ledger["items"]:
        lines.append(f"- **{text(item['id'])}** ({words(item['kind'])}) {text(item['text'])}")
        lines += [*_numbers(item["numbers"], "  "), *_quotes(item["quotes"], "  ")]
    lines += ["", "Ambiguities:", "", *bullets(ledger["ambiguities"]), ""]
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


def _traces(result: dict) -> list[str]:
    lines = ["## A2. Everything underneath each finding", "", "Computed from the references.", ""]
    for item in result["synthesis"]["findings"]:
        traced = result["trace"]["findings"][item["id"]]
        under = [f"{x['ref']} [{x['kind']}]".replace("_", " ") for x in traced["ledger"]]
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
            f"({text(item['severity'])}, {words(item['issue'])}): {text(item['text'])}",
            *_quotes(item["quotes"], "  "),
            f"  - Outcome: {state}; {RESOLUTION[item['resolution']]}",
        ]
        if item["reply"]:
            lines.append(f"  - Reply ({text(item['action'])}): {text(item['reply'])}")
    return [*lines, *([] if result["challenges"] else ["- None."]), ""]


def _calls(result: dict) -> list[str]:
    totals = result["totals"]
    lines = ["## A5. Calls, and where your input went", ""]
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


def _audit(result: dict) -> list[str]:
    return [
        "## A6. Limitations",
        "",
        *bullets(result["limitations"]),
        "",
        "## A7. Audit",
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
            *_answer(result),
            *_findings(result),
            *_disagreements(result),
            *_standing(result),
            *_changed(result),
            *_open_ends(result),
            "---",
            "",
            "# Appendix",
            "",
            *_ledger(result),
            *_traces(result),
            *_readings(result),
            *_exchange(result),
            *_calls(result),
            *_audit(result),
        ]
    )
