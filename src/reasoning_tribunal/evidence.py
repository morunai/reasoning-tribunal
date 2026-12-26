"""Bounded ingestion: explicit files only, no directory crawling or remote retrieval."""

import hashlib
import json
import re
from decimal import Decimal, DecimalException
from pathlib import Path, PurePosixPath

import yaml

from .models import Packet

MAX_FILE_BYTES = 1_000_000
MAX_INPUT_BYTES = 8_000_000


class TribunalError(ValueError):
    """Safe, user-facing workflow error."""


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def canonical(value) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2)


# PyYAML normally silently overwrites duplicate mapping keys. Reject ambiguity.
class UniqueLoader(yaml.SafeLoader):
    pass


def unique_mapping(loader, node):
    result = {}
    for key_node, value_node in node.value:
        key = loader.construct_object(key_node, deep=True)
        if key in result:
            raise TribunalError("Duplicate YAML mapping key")
        result[key] = loader.construct_object(value_node, deep=True)
    return result


UniqueLoader.add_constructor(yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG, unique_mapping)
UniqueLoader.add_constructor(
    "tag:yaml.org,2002:float", lambda loader, node: Decimal(loader.construct_scalar(node))
)


def json_pairs(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise TribunalError("Duplicate JSON mapping key")
        result[key] = value
    return result


def structured(text: str, suffix: str):
    try:
        if suffix == ".json":
            return json.loads(text, object_pairs_hook=json_pairs, parse_float=Decimal)
        return yaml.load(text, Loader=UniqueLoader)
    except (yaml.YAMLError, json.JSONDecodeError, RecursionError, DecimalException) as exc:
        raise TribunalError("Invalid structured document") from exc


def read_bounded(path: Path) -> bytes:
    if path.is_symlink() or not path.is_file():
        raise TribunalError("Input must be a regular non-symlink file")
    with path.open("rb") as handle:
        data = handle.read(MAX_FILE_BYTES + 1)
    if len(data) > MAX_FILE_BYTES:
        raise TribunalError("Input file exceeds byte limit")
    return data


def safe_source(base: Path, relative: str) -> Path:
    item = PurePosixPath(relative)
    if (
        item.is_absolute()
        or ".." in item.parts
        or "\\" in relative
        or item.as_posix() != relative
        or relative == "."
    ):
        raise TribunalError("Source path must stay within the input directory")
    path = base
    for part in item.parts:
        path /= part
        if path.is_symlink():
            raise TribunalError("Symlinked source paths are forbidden")
    if not path.resolve().is_relative_to(base.resolve()):
        raise TribunalError("Source escapes input directory")
    return path


def parse_packet(name: str, raw: bytes) -> Packet:
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise TribunalError("Packet must be UTF-8") from exc
    suffix = Path(name).suffix.lower()
    if suffix == ".md":
        lines = text.splitlines(keepends=True)
        if not lines or lines[0].strip() != "---":
            raise TribunalError("Markdown packets require YAML front matter")
        end = next((i for i in range(1, len(lines)) if lines[i].strip() == "---"), None)
        if end is None:
            raise TribunalError("Unclosed Markdown front matter")
        data = structured("".join(lines[1:end]), ".yaml")
    elif suffix in {".yaml", ".yml", ".json"}:
        data = structured(text, suffix)
    else:
        raise TribunalError("Expected Markdown, JSON or YAML")
    return Packet.model_validate(data)


def load_packet(path: Path) -> tuple[Packet, dict[str, bytes], list[dict]]:
    if path.is_dir():
        candidates = [
            p
            for name in ("packet.yaml", "packet.yml", "packet.json", "packet.md")
            if (p := path / name).exists()
        ]
        if len(candidates) != 1:
            raise TribunalError("Input directory must contain exactly one packet file")
        path = candidates[0]
    raw = read_bounded(path)
    packet = parse_packet(path.name, raw)
    files = {path.name: raw}
    source_records = []
    reserved = {path.name}
    for source in packet.sources:
        if source.path in reserved:
            raise TribunalError("Source paths must be unique and separate from the packet")
        reserved.add(source.path)
        contents = read_bounded(safe_source(path.parent, source.path))
        files[source.path] = contents
        if sum(map(len, files.values())) > MAX_INPUT_BYTES:
            raise TribunalError("Total input exceeds byte limit")
        try:
            source_text = contents.decode("utf-8").splitlines()
        except UnicodeDecodeError as exc:
            raise TribunalError("Sources must be UTF-8") from exc
        source_records.append(
            {
                "id": source.id,
                "path": source.path,
                "sha256": digest(contents),
                "parent_ids": source.parent_ids,
            }
        )
        for evidence in packet.evidence:
            for loc in evidence.locators:
                if loc.source_id != source.id:
                    continue
                if loc.end_line > len(source_text):
                    raise TribunalError("Locator exceeds source length")
                excerpt = "\n".join(source_text[loc.start_line - 1 : loc.end_line])
                if loc.excerpt not in excerpt:
                    raise TribunalError("Locator excerpt not found in selected source lines")
    for evidence in packet.evidence:
        # A matching quote alone does not bind the number used in arithmetic. For
        # source-backed numeric facts, the exact value must appear in a cited excerpt.
        if evidence.kind == "source_fact" and evidence.value is not None:
            if not any(evidence.value in excerpt_numbers(loc.excerpt) for loc in evidence.locators):
                raise TribunalError(
                    f"Source-fact value for {evidence.id} not found in its excerpts"
                )
    return packet, files, source_records


def excerpt_numbers(text: str) -> set[Decimal]:
    """Numeric literals in an excerpt; digit-group commas (4,000,000) are accepted."""
    found = set()
    for match in re.finditer(r"(?<![\w.])-?\d[\d,]*(?:\.\d+)?(?![\d¹²³½¼¾⁰-₉⅐-⅞])", text):
        try:
            found.add(Decimal(match.group().rstrip(",").replace(",", "")))
        except DecimalException:
            continue
    return found
