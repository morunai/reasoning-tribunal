/**
 * pnpm check:public [--dist]
 *
 * Fails when something that was not reviewed could be published. The gate is public-allowlist.json: a file of data or a
 * picture passes only with the SHA-256 listed there. The other checks are a second net, not a substitute for reading.
 * With --dist a missing dist/ is an error; without it, dist/ is checked if it exists.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const DASHBOARD = fileURLToPath(new URL("..", import.meta.url));
const IMAGES = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif", ".svg", ".ico", ".bmp", ".tif", ".tiff", ".heic", ".heif", ".jxl", ".pdf"]);
/** Files that hold data, not code. In src/ each one needs a listed hash, because an import would build it into the app. */
const DATA = new Set([".json", ".jsonl", ".ndjson", ".csv", ".tsv", ".txt", ".md", ".yaml", ".yml"]);
const FONTS = new Set([".woff", ".woff2", ".ttf", ".otf"]);
/** What a build may hold besides listed files. */
const BUILT = [/^index\.html$/, /^assets\/[\w.-]+\.(?:js|css)$/, /^licenses\/(?:packages\.md|copied\.txt)$/];
const TRACES = /(?:\.(?:log|webm|mp4|mov|har|zip|heapsnapshot|cpuprofile)$)|(?:^|\/)(?:test-results|playwright-report|blob-report)\//;
/** Names that code must contain word for word. They look like addresses but nothing ever requests them. */
const IDENTIFIERS = new Set([
  "http://www.w3.org/2000/svg",
  "http://www.w3.org/1999/xhtml",
  "http://www.w3.org/1999/xlink",
  "http://www.w3.org/1998/Math/MathML",
  "http://www.w3.org/XML/1998/namespace",
  // React Flow, then the unmodified worker of ELK.
  "http://www.w3.org/2000/xmlns/",
  "http://www.w3.org/2001/XMLSchema#boolean",
  "http://www.w3.org/2001/XMLSchema#byte",
  "http://www.w3.org/2001/XMLSchema#decimal",
  "http://www.w3.org/2001/XMLSchema#double",
  "http://www.w3.org/2001/XMLSchema#float",
  "http://www.w3.org/2001/XMLSchema#hexBinary",
  "http://www.w3.org/2001/XMLSchema#int",
  "http://www.w3.org/2001/XMLSchema#integer",
  "http://www.w3.org/2001/XMLSchema#long",
  "http://www.w3.org/2001/XMLSchema#short",
  "http://www.w3.org/2001/XMLSchema#string",
  "http://www.eclipse.org/elk/ElkGraph",
  "http://www.eclipse.org/emf/2002/Ecore",
  "http://www.eclipse.org/emf/2003/XMLType",
]);
const ADDRESS = /https?:\/\/[\w[%-][^\s"'`\\)<>]*/gi;
/** Where test tools would write recordings of the screen. Git must ignore all of them. */
const MUST_BE_IGNORED = ["dashboard/dist/x", "dashboard/node_modules/x", "dashboard/.private/x", "dashboard/.shots/x.png", "dashboard/test-results/x/trace.zip", "dashboard/playwright-report/index.html", "dashboard/blob-report/x", "dashboard/x.log", "x.log", "docs/x.har", "docs/x.webm", "dashboard/x.mp4", "trace-1.zip", "test-results/x", "dashboard/tests/e2e/x.spec.ts-snapshots/x.png", "x.bundle.private.json", "docs/x-PRIVATE.md", "x-PRIVATE.pdf"];
/** The first words of an exported research report of a private bundle; see src/lib/report.ts. */
const PRIVATE_REPORT = "**Private data.** This report quotes private material.";
const PROSE = new Set([".md", ".markdown", ".txt", ".html", ".htm"]);

const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const slashes = (path) => path.split("\\").join("/");

function* walk(folder, skip = new Set()) {
  if (!existsSync(folder)) return;
  for (const item of readdirSync(folder, { withFileTypes: true })) {
    if (skip.has(item.name)) continue;
    const path = join(folder, item.name);
    if (item.isDirectory()) yield* walk(path, skip);
    else yield { path, link: item.isSymbolicLink() };
  }
}

const extension = (path) => extname(path).toLowerCase();

/** Every bundle inside a JSON value, also when it is nested in something else. */
export function bundlesIn(value) {
  if (typeof value !== "object" || value === null) return [];
  const own = typeof value.schema_version === "string" && "bundle" in value ? [value] : [];
  return [...own, ...Object.values(value).flatMap(bundlesIn)];
}

/** Whether a file of any kind holds a bundle that is not marked synthetic: as JSON, as lines of JSON, or written into code. */
export function holdsPrivateBundle(text) {
  if (!text.includes("schema_version")) return false;
  const refused = (json) => bundlesIn(JSON.parse(json)).some((bundle) => bundle.bundle?.synthetic !== true);
  try {
    return refused(text);
  } catch {
    // Not one JSON value.
  }
  const lines = text.split("\n").filter((line) => /^\s*[{[].*schema_version/.test(line));
  if (
    lines.some((line) => {
      try {
        return refused(line);
      } catch {
        return false;
      }
    })
  ) {
    return true;
  }
  return /"schema_version"\s*:/.test(text) && /"synthetic"\s*:\s*false/.test(text) && /"arms"\s*:/.test(text);
}

export function addressesIn(text) {
  return [...text.matchAll(ADDRESS)].map((m) => m[0]).filter((a) => !IDENTIFIERS.has(a));
}

/** Without accents, in the simple letters that people type instead. The number of lines stays the same. */
const plain = (text) =>
  text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");

/** Undoes what hides a name from a search: `\u1ed3` in JSON, soft hyphens and characters without width. */
const readable = (text) =>
  text
    .replace(/\\u([0-9a-f]{4})/gi, (whole, code) => (parseInt(code, 16) < 32 ? whole : String.fromCharCode(parseInt(code, 16))))
    .replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, "")
    .normalize("NFC");

const LONG = 6;

/**
 * Terms as patterns, one group per entry of the list; an entry may be a string or `{ term, variants }`. Short ones match
 * whole words only; longer ones also inside other words, and as whole words without their accents.
 */
export function termPatterns(list) {
  const spelled = (entry) => (typeof entry === "string" ? [entry] : [entry?.term, ...(Array.isArray(entry?.variants) ? entry.variants : [])]);
  const body = (term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[\s_-]+/g, "[\\s_*-]+");
  const word = (text) => `(?<![\\p{L}\\p{N}])${text}(?![\\p{L}\\p{N}])`;
  return [...(list.terms ?? []), ...(list.extra_terms ?? [])].map((entry) =>
    spelled(entry)
      .filter((term) => typeof term === "string" && term.trim())
      .flatMap((given) => {
        const term = given.normalize("NFC").trim();
        const long = [...term].length >= LONG;
        const own = { pattern: new RegExp(long ? body(term) : word(body(term)), "giu"), plain: false };
        return long && plain(term) !== term.normalize("NFD") ? [own, { pattern: new RegExp(word(body(plain(term))), "giu"), plain: true }] : [own];
      }),
  );
}

/** Line numbers and term indexes only; the terms themselves are never returned. */
export function findTerms(text, patterns) {
  const hits = new Map();
  const whole = readable(text);
  const simple = plain(whole);
  patterns.forEach((group, term) => {
    for (const { pattern, plain: without } of group) {
      const searched = without ? simple : whole;
      for (const match of searched.matchAll(pattern)) {
        const line = searched.slice(0, match.index).split("\n").length;
        hits.set(`${term}:${line}`, { line, term });
      }
    }
  });
  return [...hits.values()];
}

/** The text of a file, or null when it is binary. */
function decode(data) {
  if (data[0] === 0xff && data[1] === 0xfe) return new TextDecoder("utf-16le").decode(data);
  if (data[0] === 0xfe && data[1] === 0xff) return new TextDecoder("utf-16be").decode(data);
  return data.includes(0) ? null : data.toString("utf8");
}

/**
 * All problems, as text. `root` is the dashboard folder and `repository` the folder above it; tests pass their own.
 */
export function check({ root = DASHBOARD, repository = join(root, ".."), needDist = false, termsFile, git = true } = {}) {
  const problems = [];
  const warnings = [];
  const name = (path) => slashes(relative(root, path));
  const allowlist = JSON.parse(readFileSync(join(root, "public-allowlist.json"), "utf8")).files;
  const listed = new Map(allowlist.map((item) => [item.path, item.sha256]));
  const hashes = new Set(listed.values());

  for (const item of allowlist) {
    if (!item.reviewed) problems.push(`${item.path}: the allowlist entry has no review note`);
    else if (/not (?:yet )?read by a person|not reviewed again/i.test(item.reviewed)) warnings.push(`${item.path}: its note says that no person has read it for this list`);
    const path = join(root, item.path);
    if (!existsSync(path)) problems.push(`${item.path}: listed but missing`);
    else if (sha256(readFileSync(path)) !== item.sha256) problems.push(`${item.path}: changed since it was reviewed (its hash is not the listed one)`);
  }

  const files = { public: [...walk(join(root, "public"))], dist: [...walk(join(root, "dist"))] };
  if (needDist && !files.dist.length) problems.push("dist/ is missing; run the build first");

  for (const { path, link } of files.public) {
    if (link) problems.push(`${name(path)}: a link, not a file`);
    else if (!listed.has(name(path))) problems.push(`${name(path)}: not on the allowlist`);
  }

  const fonts = new Set();
  for (const { path } of walk(join(root, "node_modules", "@fontsource-variable"))) {
    if (FONTS.has(extension(path))) fonts.add(sha256(readFileSync(path)));
  }
  // pnpm installs packages as links, which walk() does not follow.
  const scope = join(root, "node_modules", "@fontsource-variable");
  if (existsSync(scope)) {
    for (const item of readdirSync(scope)) {
      for (const { path } of walk(realpathSync(join(scope, item)))) if (FONTS.has(extension(path))) fonts.add(sha256(readFileSync(path)));
    }
  }

  for (const { path, link } of files.dist) {
    const inside = slashes(relative(join(root, "dist"), path));
    const data = link ? Buffer.alloc(0) : readFileSync(path);
    if (link) problems.push(`${name(path)}: a link, not a file`);
    else if (inside.endsWith(".map")) problems.push(`${name(path)}: a source map`);
    else if (FONTS.has(extension(path))) {
      if (!fonts.has(sha256(data))) problems.push(`${name(path)}: a font that is not from the installed font packages`);
    } else if (!BUILT.some((pattern) => pattern.test(inside)) && listed.get(`public/${inside}`) !== sha256(data)) {
      problems.push(`${name(path)}: neither built code nor a listed file`);
    }
    if (/\.(?:js|css|html)$/.test(path)) {
      const text = data.toString("utf8");
      if (/[#@]\s*sourceMappingURL=/.test(text)) problems.push(`${name(path)}: refers to a source map`);
      for (const address of new Set(addressesIn(text))) problems.push(`${name(path)}: contains the web address ${address}`);
    }
  }

  // Everything that Git tracks or would add, in the whole repository, whatever the folder.
  const skip = new Set(["node_modules", "dist", ".git", ".shots", ".private", "test-results", "playwright-report", "blob-report"]);
  const trackable = (
    git
      ? execFileSync("git", ["-C", repository, "ls-files", "-co", "--exclude-standard", "-z"], { encoding: "utf8", maxBuffer: 1 << 28 }).split("\0").filter(Boolean).map((p) => join(repository, p))
      : [...walk(repository, skip)].map((f) => f.path)
  ).filter((path) => existsSync(path) && statSync(path).isFile());
  const published = [...new Set([...trackable, ...files.public.map((f) => f.path), ...files.dist.map((f) => f.path)])].filter((path) => existsSync(path));
  for (const path of published) {
    const shown = name(path);
    const kind = extension(path);
    if (TRACES.test(shown)) problems.push(`${shown}: a log or a recording of a test run`);
    if (/-PRIVATE\./i.test(shown)) problems.push(`${shown}: named like an exported private report`);
    if (FONTS.has(kind)) continue;
    const data = readFileSync(path);
    // Pictures: a program cannot read a screenshot, so each one must have been looked at. Those in public/ and dist/ are checked above.
    if (IMAGES.has(kind)) {
      if (!/^(?:public|dist)\//.test(shown) && !hashes.has(sha256(data))) problems.push(`${shown}: a picture that is not on the allowlist`);
      if (kind !== ".svg") continue;
    }
    if (shown.startsWith("src/") && DATA.has(kind) && listed.get(shown) !== sha256(data)) problems.push(`${shown}: a file of data in src/ that is not on the allowlist`);
    const text = decode(data);
    if (text === null) continue;
    if (PROSE.has(kind) && text.includes(PRIVATE_REPORT)) problems.push(`${shown}: an exported report of a private bundle`);
    if (holdsPrivateBundle(text)) problems.push(`${shown}: holds a bundle that is not marked synthetic`);
    // tsconfig.json may have comments.
    if (kind === ".json" && /^(?:public|dist|src|tests|scripts|schema)\//.test(shown)) {
      try {
        JSON.parse(text);
      } catch {
        problems.push(`${shown}: is not valid JSON`);
      }
    }
  }

  if (git) {
    for (const path of MUST_BE_IGNORED) {
      try {
        execFileSync("git", ["-C", repository, "check-ignore", "-q", path], { stdio: "ignore" });
      } catch {
        problems.push(`${path}: Git does not ignore files like this one`);
      }
    }
  }

  let terms = null;
  if (termsFile) {
    let patterns;
    try {
      patterns = termPatterns(JSON.parse(readFileSync(termsFile, "utf8")));
    } catch {
      // The path and the parser's message could both give something away.
      return { problems: [...problems, "The private term list could not be read. Nothing was searched for it."], warnings, terms, counts: null };
    }
    if (!patterns.some((group) => group.length)) problems.push("The private term list holds no terms.");
    patterns.forEach((group, term) => {
      if (!group.length) problems.push(`Entry ${term} of the private term list holds no text, so nothing was searched for it.`);
    });
    let binary = 0;
    const searched = published;
    for (const path of searched) {
      const shown = slashes(relative(repository, path));
      if (findTerms(shown, patterns).length) {
        // Naming the file would print the term.
        const [hit] = findTerms(shown, patterns);
        problems.push(`a file or folder name matches private term ${hit.term} (file ${sha256(shown).slice(0, 12)} by SHA-256 of its path)`);
        continue;
      }
      let data;
      try {
        data = readFileSync(path);
      } catch {
        continue;
      }
      const text = decode(data);
      if (text === null) {
        binary += 1;
        continue;
      }
      for (const { line, term } of findTerms(text, patterns)) problems.push(`${shown}:${line}: matches private term ${term}`);
    }
    terms = { count: patterns.filter((group) => group.length).length, files: searched.length - binary, binary };
  }
  return { problems, warnings, terms, counts: { public: files.public.length, dist: files.dist.length, listed: listed.size } };
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const { problems, warnings, terms, counts } = check({ needDist: process.argv.includes("--dist"), termsFile: process.env.TRIBUNAL_PRIVATE_TERMS });
  if (problems.length) {
    console.error(`check:public failed with ${problems.length} problem${problems.length === 1 ? "" : "s"}:`);
    for (const problem of problems) console.error(`  ${problem}`);
    process.exitCode = 1;
  } else {
    console.log(`check:public passed: ${counts.public} public, ${counts.dist} built and ${counts.listed} listed files.`);
  }
  for (const warning of warnings) console.warn(`  Note: ${warning}`);
  console.log(
    terms
      ? `Searched ${terms.files} files for ${terms.count} private terms; ${terms.binary} binary files were skipped. Names in other spellings and text in pictures are not found.`
      : "Ran WITHOUT a list of private terms: nothing was searched for names. Set TRIBUNAL_PRIVATE_TERMS to the path of the list.",
  );
}
