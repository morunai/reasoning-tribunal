/**
 * pnpm check:public [--dist]
 *
 * Fails when something that was not reviewed could be published. The gate is public-allowlist.json: a file of data or a
 * picture passes only with the SHA-256 listed there. The other checks are a second net, not a substitute for reading.
 * With --dist a missing dist/ is an error; without it, dist/ is checked if it exists.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const DASHBOARD = fileURLToPath(new URL("..", import.meta.url));
const IMAGES = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif", ".svg", ".ico", ".bmp", ".tif", ".tiff", ".pdf"]);
const FONTS = new Set([".woff", ".woff2", ".ttf", ".otf"]);
/** What a build may hold besides listed files. */
const BUILT = [/^index\.html$/, /^assets\/[\w.-]+\.(?:js|css)$/, /^licenses\/(?:packages\.md|copied\.txt)$/];
const TRACES = /(?:\.(?:log|webm|mp4|har|zip|heapsnapshot|cpuprofile)$)|(?:^|\/)(?:test-results|playwright-report|blob-report)\//;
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
const MUST_BE_IGNORED = ["dashboard/dist/x", "dashboard/node_modules/x", "dashboard/.private/x", "dashboard/.shots/x.png", "dashboard/test-results/x/trace.zip", "dashboard/playwright-report/index.html", "dashboard/blob-report/x", "dashboard/x.log", "x.bundle.private.json"];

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

/** Every bundle inside a JSON value, also when it is nested in something else. */
export function bundlesIn(value) {
  if (typeof value !== "object" || value === null) return [];
  const own = typeof value.schema_version === "string" && "bundle" in value ? [value] : [];
  return [...own, ...Object.values(value).flatMap(bundlesIn)];
}

export function addressesIn(text) {
  return [...text.matchAll(ADDRESS)].map((m) => m[0]).filter((a) => !IDENTIFIERS.has(a));
}

/** Terms as patterns. Short ones match whole words only; longer ones also inside other words. */
export function termPatterns(list) {
  const variants = (list.terms ?? []).map((t) => [t.term, ...(t.variants ?? [])]);
  const extra = (list.extra_terms ?? []).map((t) => [typeof t === "string" ? t : t.term, ...(t.variants ?? [])]);
  return [...variants, ...extra].map((group) =>
    group
      .filter((term) => typeof term === "string" && term.trim())
      .map((term) => {
        const body = term
          .normalize("NFC")
          .trim()
          .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
          .replace(/\s+/g, "\\s+");
        return new RegExp([...term].length < 6 ? `(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])` : body, "iu");
      }),
  );
}

/** Line numbers and term indexes only; the terms themselves are never returned. */
export function findTerms(text, patterns) {
  const hits = [];
  const whole = text.normalize("NFC");
  patterns.forEach((group, term) => {
    for (const pattern of group) {
      for (const match of whole.matchAll(new RegExp(pattern.source, "giu"))) {
        hits.push({ line: whole.slice(0, match.index).split("\n").length, term });
      }
    }
  });
  return hits;
}

/**
 * All problems, as text. `root` is the dashboard folder and `repository` the folder above it; tests pass their own.
 */
export function check({ root = DASHBOARD, repository = join(root, ".."), needDist = false, termsFile, git = true } = {}) {
  const problems = [];
  const name = (path) => slashes(relative(root, path));
  const allowlist = JSON.parse(readFileSync(join(root, "public-allowlist.json"), "utf8")).files;
  const listed = new Map(allowlist.map((item) => [item.path, item.sha256]));
  const hashes = new Set(listed.values());

  for (const item of allowlist) {
    if (!item.reviewed) problems.push(`${item.path}: the allowlist entry has no review note`);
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
    if (FONTS.has(extname(path))) fonts.add(sha256(readFileSync(path)));
  }
  // pnpm installs packages as links, which walk() does not follow.
  const scope = join(root, "node_modules", "@fontsource-variable");
  if (existsSync(scope)) {
    for (const item of readdirSync(scope)) {
      for (const { path } of walk(realpathSync(join(scope, item)))) if (FONTS.has(extname(path))) fonts.add(sha256(readFileSync(path)));
    }
  }

  for (const { path, link } of files.dist) {
    const inside = slashes(relative(join(root, "dist"), path));
    const data = link ? Buffer.alloc(0) : readFileSync(path);
    if (link) problems.push(`${name(path)}: a link, not a file`);
    else if (inside.endsWith(".map")) problems.push(`${name(path)}: a source map`);
    else if (FONTS.has(extname(path))) {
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

  const source = ["src", "tests", "scripts", "schema"].flatMap((folder) => [...walk(join(root, folder))]);
  for (const { path } of [...files.public, ...files.dist, ...source]) {
    if (TRACES.test(name(path))) problems.push(`${name(path)}: a log or a recording of a test run`);
    if (extname(path) !== ".json") continue;
    try {
      for (const bundle of bundlesIn(JSON.parse(readFileSync(path, "utf8")))) {
        if (bundle.bundle?.synthetic !== true) problems.push(`${name(path)}: holds a bundle that is not marked synthetic`);
      }
    } catch {
      problems.push(`${name(path)}: is not valid JSON`);
    }
  }

  // Pictures: a program cannot read a screenshot, so each one must have been looked at.
  const skip = new Set(["node_modules", "dist", ".shots", ".private", "test-results", "playwright-report", "blob-report", "public"]);
  for (const { path } of [...walk(join(repository, "docs"), skip), ...walk(root, skip)]) {
    if (IMAGES.has(extname(path).toLowerCase()) && !hashes.has(sha256(readFileSync(path)))) problems.push(`${name(path)}: a picture that is not on the allowlist`);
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
      return { problems: [...problems, "The private term list could not be read. Nothing was searched for it."], terms, counts: null };
    }
    if (!patterns.some((group) => group.length)) problems.push("The private term list holds no terms.");
    const paths = git
      ? execFileSync("git", ["-C", repository, "ls-files", "-co", "--exclude-standard", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean).map((p) => join(repository, p))
      : [...walk(repository, new Set(["node_modules", ".git"]))].map((f) => f.path);
    const searched = [...new Set([...paths, ...files.dist.map((f) => f.path), ...files.public.map((f) => f.path)])].filter((p) => existsSync(p));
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
      if (data.includes(0)) continue;
      for (const { line, term } of findTerms(data.toString("utf8"), patterns)) problems.push(`${shown}:${line}: matches private term ${term}`);
    }
    terms = { count: patterns.length, files: searched.length };
  }
  return { problems, terms, counts: { public: files.public.length, dist: files.dist.length, listed: listed.size } };
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const { problems, terms, counts } = check({ needDist: process.argv.includes("--dist"), termsFile: process.env.TRIBUNAL_PRIVATE_TERMS });
  if (problems.length) {
    console.error(`check:public failed with ${problems.length} problem${problems.length === 1 ? "" : "s"}:`);
    for (const problem of problems) console.error(`  ${problem}`);
    process.exitCode = 1;
  } else {
    console.log(`check:public passed: ${counts.public} public, ${counts.dist} built and ${counts.listed} listed files.`);
  }
  console.log(
    terms
      ? `Searched ${terms.files} files for ${terms.count} private terms. Names in other spellings and text in pictures are not found.`
      : "Ran WITHOUT a list of private terms: nothing was searched for names. Set TRIBUNAL_PRIVATE_TERMS to the path of the list.",
  );
}
