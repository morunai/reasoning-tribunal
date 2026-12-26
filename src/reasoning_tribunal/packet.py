"""Turn a 0.1 evidence packet into a Case. All packet checks run first (evidence.py)."""

import re
from pathlib import Path

from pydantic import ValidationError

from .contracts import RESERVED_IDS, Case, Document, Ledger, LedgerItem, Quantity
from .evidence import TribunalError, excerpt_numbers, load_packet
from .quoting import Source, normalize

# A packet's assumptions stay assumptions: they can never ground an inference.
KINDS = {
    "assumption": "implied_assumption",
    "unknown": "open_question",
    "preference": "stated_value",
    "constraint": "constraint",
}


def _document_names(sources) -> dict[str, str]:
    names, used = {}, set(RESERVED_IDS)
    for source in sources:
        name = re.sub(r"[^A-Za-z0-9._-]+", "-", source.path)[-64:].lstrip("._-")
        if not name or name.casefold() in used:
            name = f"{source.id}-{name}"[:64]
        while name.casefold() in used:
            name = "x" + name[:63]
        used.add(name.casefold())
        names[source.id] = name
    return names


def _notes(packet, names) -> str:
    lines = [
        "Packet notes supplied with this case.",
        f"Selection method: {packet.selection_method}",
    ]
    lines += ["Limitations:", *(f"- {item}" for item in packet.limitations), "Sources:"]
    for source in packet.sources:
        parents = ", ".join(names[p] for p in source.parent_ids)
        lines.append(
            f"- {names[source.id]}: {source.description}"
            + (f" (derived from {parents}; not independent)" if parents else "")
        )
    if bare := [e for e in packet.evidence if not e.locators]:
        lines.append("Statements supplied without a source:")
        lines += [f"- {e.id}: {e.statement}" for e in bare]
    return "\n".join(lines)


def _excerpt(locator, texts) -> str:
    """The packet's excerpt, or whole lines when it is too short or cuts a word."""
    text = texts[locator.source_id]
    quote = locator.excerpt
    source, lines = Source("", True, text), text.splitlines()
    first, last = locator.start_line - 1, locator.end_line
    if not source.spans(normalize(quote)):
        quote = "\n".join(lines[first:last]).strip()
    while not source.spans(normalize(quote)) and (first > 0 or last < len(lines)):
        # Even the cited lines are too short to identify a passage: add their neighbours.
        first, last = max(0, first - 1), last + 1
        quote = "\n".join(lines[first:last]).strip()
    return quote if len(quote) <= 2000 else quote[:2000].rsplit(maxsplit=1)[0]


def load_case(path: Path) -> Case:
    packet, files, _ = load_packet(path)
    try:
        return _convert(packet, files)
    except ValidationError as exc:
        where = ".".join(map(str, exc.errors()[0]["loc"]))
        raise TribunalError(f"The packet does not fit the inquiry input ({where})") from exc


def _convert(packet, files) -> Case:
    names = _document_names(packet.sources)
    texts = {source.id: files[source.path].decode("utf-8") for source in packet.sources}
    documents = [Document(name=names[key], text=text) for key, text in texts.items()]
    packet_name, raw = next(iter(files.items()))
    if packet_name.lower().endswith(".md"):
        lines = raw.decode("utf-8").splitlines(keepends=True)
        end = next(i for i in range(1, len(lines)) if lines[i].strip() == "---")
        body = "".join(lines[end + 1 :])
        if body.strip():
            documents.append(Document(name="packet-body.md", text=body))
    items, quantities = [], []
    for number, evidence in enumerate(packet.evidence, 1):
        quotes = [_excerpt(locator, texts) for locator in evidence.locators]
        kind = KINDS.get(evidence.kind) or (
            # Without a source it is somebody's say-so, not a reported event.
            "document_statement" if quotes else "stated_belief"
        )
        if len(packet.evidence) > 80 or len(quotes) > 6 or len(evidence.statement) > 1900:
            raise TribunalError(
                "This packet is too large for a ledger: at most 80 evidence entries, 6 locators each "
                "and 1900 characters per statement. Supply the sources as plain documents instead"
            )
        items.append(
            LedgerItem(
                id=f"C{number}",
                kind=kind,
                text=f"{evidence.id} ({evidence.kind.replace('_', ' ')}): {evidence.statement}",
                quotes=quotes or [f"{evidence.id}: {evidence.statement}"],
            )
        )
        if evidence.value is not None:
            bound = next((q for q in quotes if evidence.value in excerpt_numbers(q)), None)
            quoted = evidence.kind == "source_fact"
            quantities.append(
                Quantity(
                    id=evidence.id,
                    statement=evidence.statement,
                    value=evidence.value,
                    unit=evidence.unit,
                    kind="quoted"
                    if quoted
                    else "assumption"
                    if evidence.kind == "assumption"
                    else "supplied",
                    quote=bound if quoted else None,
                )
            )
    options = [f"- {a.id}: {a.description}" for a in packet.alternatives]
    return Case(
        question="\n".join([packet.question, "", "Alternatives the user listed:", *options]),
        context=_notes(packet, names),
        documents=documents,
        mode="decision_review",
        quantities=quantities,
        calculations=packet.calculations,
        ledger=Ledger(
            restated_question=packet.question[:4000],
            items=items,
            ambiguities=["The listed alternatives may not be the only ones."],
        ),
        synthetic=packet.synthetic,
    )
