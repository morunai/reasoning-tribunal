"""Turn a 0.1 evidence packet into a Case. All packet checks run first (evidence.py)."""

import re
import tempfile
from pathlib import Path

from pydantic import Field, ValidationError

from .contracts import RESERVED_IDS, Case, Document, Ledger, LedgerItem, Quantity
from .evidence import TribunalError, digest, excerpt_numbers, load_packet, parse_packet, safe_source
from .quoting import Source, normalize

# A packet's assumptions stay assumptions: whatever rests on one shows it as its weakest support.
KINDS = {
    "assumption": "implied_assumption",
    "unknown": "open_question",
    "preference": "stated_value",
    "constraint": "constraint",
}
# These are the packet author's own classification, so they are quoted from the packet notes, not
# from the document they were found in.
FROM_THE_AUTHOR = frozenset({"unknown", "preference", "constraint"})


class PacketCase(Case):
    """A Case that remembers the packet it came from, so that a run can keep it."""

    packet_name: str = Field(exclude=True)
    packet_bytes: bytes = Field(exclude=True, repr=False)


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
    if bare := [e for e in packet.evidence if not e.locators or e.kind in FROM_THE_AUTHOR]:
        lines.append("Statements by the author of the packet:")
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


def check_packet(name: str, raw: bytes, case: Case):
    """Repeat the conversion from the kept packet and documents, and compare."""
    packet = parse_packet(name, raw)
    names, texts = _document_names(packet.sources), {d.name: d.text for d in case.documents}
    with tempfile.TemporaryDirectory() as temporary:
        base = Path(temporary)
        for source in packet.sources:
            path = safe_source(base, source.path)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(texts.get(names[source.id], "").encode())
        original = base / (digest(raw) + Path(name).suffix)
        original.write_bytes(raw)
        again = load_case(original)
    # The mode is the caller's choice, not the packet's.
    if again.model_dump(exclude={"mode"}) != case.model_dump(exclude={"mode"}):
        raise TribunalError("The case is not what its packet converts to")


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
        if evidence.kind in FROM_THE_AUTHOR:
            quotes = []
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
    return PacketCase(
        packet_name="packet" + Path(packet_name).suffix.lower(),
        packet_bytes=raw,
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
