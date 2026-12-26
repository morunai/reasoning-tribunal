"""Rendering is deterministic for a given structured report; no model-generated HTML."""

import html
import re


def text(value):
    # Escape HTML and Markdown control characters; evidence is untrusted display data.
    value = html.escape(str(value), quote=False)
    value = re.sub(r"[\x00-\x08\x0b-\x1f\x7f]", lambda match: f"U+{ord(match.group()):04X}", value)
    for char in "\\`*_{}[]()#+!|":
        value = value.replace(char, "\\" + char)
    return value


def bullets(items):
    return "\n".join("- " + text(item) for item in items) or "- None recorded."


def render(report: dict) -> str:
    packet = report["evidence"]["packet"]
    final = report["synthesis"]
    lines = [
        "# Reasoning Tribunal — decision review",
        "",
        "**SIMULATED OFFLINE OUTPUT — not genuine independent model reasoning.**"
        if report["mock"]
        else "**Live provider output — fallible model judgments, not verified external facts.**",
        "",
        "## Decision question",
        "",
        text(packet["question"]),
        "",
        "## Alternatives",
        "",
    ]
    lines += [f"- {text(a['id'])}: {text(a['description'])}" for a in packet["alternatives"]]
    lines += ["", "## Evidence inventory", "", f"Synthetic input: {packet['synthetic']}", ""]
    for evidence in packet["evidence"]:
        locators = "; ".join(
            f"{loc['source_id']}:L{loc['start_line']}-L{loc['end_line']}"
            for loc in evidence["locators"]
        )
        lines += [
            f"- {text(evidence['id'])} [{text(evidence['kind'])}]: {text(evidence['statement'])}"
            + (f" — {text(locators)}" if locators else "")
        ]
    lines += [
        "",
        "Source bytes and SHA-256 fingerprints are retained in inputs/ and evidence.json.",
        "",
        "## Verified calculations",
        "",
        "Arithmetic is verified; input assumptions are not.",
        "",
    ]
    for calc in report["calculations"]:
        lines += [
            f"- {text(calc['id'])}: {text(calc['value'])} {text(calc['unit'])}; inputs: "
            + text(", ".join(f"{k} ({v})" for k, v in sorted(calc["input_statuses"].items())))
        ]
    lines += ["", "## Independent assessments", ""]
    for item in report["assessments"]:
        assessment = item["assessment"]
        lines += [
            f"### {text(item['assessor_id'])}",
            "",
            f"Choice: {text(assessment['recommended_alternative'] or 'inconclusive')}; confidence: {text(assessment['confidence'])}.",
            "",
            text(assessment["justification"]),
            "",
            "Supporting evidence: " + text(", ".join(assessment["supporting_evidence_ids"])),
            "",
            "Assumptions: " + text(", ".join(assessment["assumption_ids"]) or "None declared"),
            "",
            "Strongest counterargument: " + text(assessment["strongest_counterargument"]),
            "",
            "Material uncertainties:",
            "",
            bullets(assessment["material_uncertainties"]),
            "",
            "Reversal conditions:",
            "",
            bullets(assessment["decision_changing_conditions"]),
            "",
            "Limitations:",
            "",
            bullets(assessment["limitations"]),
            "",
        ]
    lines += [
        "## Agreements and disagreements",
        "",
        "Synthesizer's comparison; not a vote tally.",
        "",
        bullets(final["agreements"]),
        "",
        bullets(final["disagreements"]),
        "",
        "## Adversarial findings",
        "",
    ]
    for finding in report["review"]["findings"]:
        lines += [
            f"- [{text(finding['severity'])}/{text(finding['category'])}] {text(finding['explanation'])}"
            + f" (target: {text(finding['target_assessor'] or 'shared')}; evidence: {text(', '.join(finding['evidence_ids']) or 'none cited')})"
        ]
    lines += [
        "",
        "Reviewer limits:",
        "",
        bullets(report["review"]["limitations"]),
        "",
        "## Final recommendation",
        "",
        text(final["recommendation"] or "Inconclusive"),
        "",
        text(final["rationale"]),
        "",
        "## Strongest unresolved counterargument",
        "",
        text(final["strongest_unresolved_counterargument"]),
        "",
        "## Reversal conditions",
        "",
        bullets(final["reversal_conditions"]),
        "",
        "## Known limitations",
        "",
        bullets(packet["limitations"] + final["limitations"] + report["limitations"]),
        "",
        "## Audit metadata",
        "",
        f"Run ID: {text(report['run_id'])}",
        "",
        "Frozen evidence SHA-256: " + text(report["evidence_sha256"]),
        "",
        "Full request snapshots, configuration, code fingerprint, response hashes and input hashes are retained in this run. Checksums detect changes against the retained manifest, not malicious replacement of the entire run.",
        "",
    ]
    return "\n".join(lines)
