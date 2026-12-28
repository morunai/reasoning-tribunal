"""Write dashboard/src/lib/bundle-types.ts from dashboard/schema/bundle.schema.json.

python3 scripts/bundle_types.py            rewrite the file
python3 scripts/bundle_types.py --check    fail if it is out of date
"""

import json
import sys
import textwrap
from pathlib import Path

DASHBOARD = Path(__file__).resolve().parents[1] / "dashboard"
SCHEMA = DASHBOARD / "schema" / "bundle.schema.json"
TYPES = DASHBOARD / "src" / "lib" / "bundle-types.ts"
HEAD = """\
// Generated from dashboard/schema/bundle.schema.json. Do not edit by hand.
// Command: python3 scripts/bundle_types.py
"""
PLAIN = {
    "string": "string",
    "boolean": "boolean",
    "integer": "number",
    "number": "number",
    "null": "null",
}


def comment(text: str | None, indent: str = "") -> str:
    if not text:
        return ""
    lines = textwrap.wrap(text, 96 - len(indent))
    if len(lines) == 1:
        return f"{indent}/** {lines[0]} */\n"
    return f"{indent}/**\n" + "".join(f"{indent} * {line}\n" for line in lines) + f"{indent} */\n"


def body(schema: dict, indent: str) -> str:
    inner = indent + "  "
    fields = ""
    for name, item in schema["properties"].items():
        mark = "" if name in schema["required"] else "?"
        fields += comment(item.get("description"), inner)
        fields += f"{inner}{name}{mark}: {expression(item, inner)};\n"
    return "{\n" + fields + indent + "}"


def expression(schema: dict, indent: str = "") -> str:
    if "$ref" in schema:
        return schema["$ref"].removeprefix("#/$defs/")
    if "anyOf" in schema:
        return " | ".join(expression(option, indent) for option in schema["anyOf"])
    if "const" in schema:
        return json.dumps(schema["const"])
    if "enum" in schema:
        return " | ".join(json.dumps(value, ensure_ascii=False) for value in schema["enum"])
    names = schema["type"] if isinstance(schema["type"], list) else [schema["type"]]
    parts = []
    for name in names:
        if name == "array":
            item = expression(schema["items"], indent)
            parts.append(f"({item})[]" if " | " in item and "\n" not in item else f"{item}[]")
        elif name == "object" and "properties" in schema:
            parts.append(body(schema, indent))
        elif name == "object":
            parts.append(f"Record<string, {expression(schema['additionalProperties'], indent)}>")
        else:
            parts.append(PLAIN[name])
    return " | ".join(parts)


def generate(schema: dict) -> str:
    text = HEAD
    for name, item in [("Bundle", schema), *schema["$defs"].items()]:
        text += "\n" + comment(item.get("description"))
        if "properties" in item:
            text += f"export interface {name} {body(item, '')}\n"
        else:
            text += f"export type {name} = {expression(item)};\n"
    return text


def main() -> None:
    text = generate(json.loads(SCHEMA.read_text(encoding="utf-8")))
    if "--check" not in sys.argv[1:]:
        TYPES.write_text(text, encoding="utf-8")
    elif TYPES.read_text(encoding="utf-8") != text:
        raise SystemExit("bundle-types.ts is out of date: run python3 scripts/bundle_types.py")


if __name__ == "__main__":
    main()
