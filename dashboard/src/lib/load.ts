/** Reading a bundle: parse, then validate against the schema. Nothing here stores or sends anything. */
import type { Bundle } from "./bundle-types";

export interface Problem {
  /** Where in the file, for example `arms[3].tribunal.findings[0].status`. */
  path: string;
  message: string;
}

export type LoadResult = { ok: true; bundle: Bundle } | { ok: false; summary: string; problems: Problem[]; more: number };

const SHOWN = 40;
/** 1.1 added the digests. A 1.0 bundle is read as it is, so `bundle.digests` can be undefined. */
const VERSIONS: Bundle["schema_version"][] = ["1.0", "1.1"];

/** `/arms/3/label` becomes `arms[3].label`. */
export function readablePath(pointer: string): string {
  const parts = pointer
    .split("/")
    .slice(1)
    .map((part) => part.replaceAll("~1", "/").replaceAll("~0", "~"));
  const path = parts.map((part, i) => (/^\d+$/.test(part) ? `[${part}]` : i ? `.${part}` : part)).join("");
  return path || "(whole file)";
}

function detail(params: Record<string, unknown>): string {
  if ("additionalProperty" in params) return `: "${String(params.additionalProperty)}"`;
  if ("allowedValues" in params) return `: ${(params.allowedValues as unknown[]).join(", ")}`;
  if ("allowedValue" in params) return `: ${JSON.stringify(params.allowedValue)}`;
  return "";
}

/** What the schema cannot say: at most one digest per language. */
function repeatedLanguages({ digests = [] }: Bundle): Problem[] {
  const langs = digests.map((digest) => digest.lang.toLowerCase());
  return digests.flatMap(({ lang }, i) =>
    langs.indexOf(langs[i]!) < i ? [{ path: `digests[${i}].lang`, message: `there is already a digest in this language: ${JSON.stringify(lang)}` }] : [],
  );
}

export async function validateBundle(value: unknown): Promise<LoadResult> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, summary: "This file is JSON, but not a result bundle.", problems: [], more: 0 };
  }
  const version = (value as { schema_version?: unknown }).schema_version;
  if (version === undefined) {
    return {
      ok: false,
      summary: "This file is JSON, but not a result bundle: it has no schema_version.",
      problems: [],
      more: 0,
    };
  }
  const { default: validate } = await import("virtual:bundle-validator");
  const valid = validate(value);
  const problems: Problem[] = valid ? repeatedLanguages(value as Bundle) : [];
  if (valid && !problems.length) return { ok: true, bundle: value as Bundle };
  const seen = new Set<string>();
  for (const error of validate.errors ?? []) {
    const problem = { path: readablePath(error.instancePath), message: (error.message ?? "is not valid") + detail(error.params) };
    const key = `${problem.path} ${problem.message}`;
    if (!seen.has(key)) problems.push(problem);
    seen.add(key);
  }
  return {
    ok: false,
    summary:
      VERSIONS.some((known) => known === version)
        ? `This file does not match the bundle format, version ${version}.`
        : `This file says it has format version ${JSON.stringify(version)}. This dashboard reads versions ${VERSIONS.join(" and ")}.`,
    problems: problems.slice(0, SHOWN),
    more: Math.max(0, problems.length - SHOWN),
  };
}

export async function parseBundle(text: string): Promise<LoadResult> {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    // The parser's own message can quote the file, so it is not repeated.
    return { ok: false, summary: "This file is not valid JSON.", problems: [], more: 0 };
  }
  return validateBundle(value);
}

/** Reads a bundle from this page's own server. `path` is relative; other origins are blocked by the page's policy. */
export async function fetchBundle(path: string): Promise<LoadResult> {
  let response: Response;
  try {
    response = await fetch(path, { cache: "no-store" });
  } catch {
    return { ok: false, summary: "The bundle could not be read from the local server.", problems: [], more: 0 };
  }
  if (!response.ok) {
    return { ok: false, summary: `The local server did not return the bundle (HTTP ${response.status}).`, problems: [], more: 0 };
  }
  return parseBundle(await response.text());
}
