/** The privacy tools. Files are made in a temporary folder; every name is invented. */
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addressesIn, bundlesIn, check, findTerms, termPatterns } from "../../scripts/check-public.mjs";
import { resolveConfig } from "vite";
import { allowed, checkBundle, checkHost, privateServer } from "../../scripts/private.mjs";

let base: string;
let root: string;
const put = (path: string, content: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
};
const list = (files: Record<string, string>) =>
  put("public-allowlist.json", JSON.stringify({ files: Object.entries(files).map(([path, content]) => ({ path, sha256: createHash("sha256").update(content).digest("hex"), reviewed: "test" })) }));
const problems = (more = {}) => check({ root, repository: base, git: false, ...more }).problems;

const DATA = JSON.stringify({ schema_version: "1.0", bundle: { synthetic: true } });

beforeEach(() => {
  base = realpathSync.native(mkdtempSync(join(tmpdir(), "dashboard-")));
  root = join(base, "dashboard");
  put("public/demo.json", DATA);
  put("dist/demo.json", DATA);
  put("dist/index.html", "<p>ok</p>");
  put("dist/assets/a.js", 'const ns="http://www.w3.org/2000/svg"');
  list({ "public/demo.json": DATA });
});
afterEach(() => rmSync(base, { recursive: true }));

describe("check:public", () => {
  it("passes for listed files", () => expect(problems()).toEqual([]));

  it("refuses a file that is not listed, or no longer the reviewed one", () => {
    put("public/more.json", "{}");
    put("dist/more.json", "{}");
    expect(problems()).toEqual(["public/more.json: not on the allowlist", "dist/more.json: neither built code nor a listed file"]);
    rmSync(join(root, "public/more.json"));
    rmSync(join(root, "dist/more.json"));
    put("public/demo.json", `${DATA} `);
    expect(problems()[0]).toMatch(/changed since it was reviewed/);
  });

  it("refuses a private bundle even when it is listed", () => {
    const data = DATA.replace("true", "false");
    put("public/demo.json", data);
    list({ "public/demo.json": data });
    expect(problems()).toContain("public/demo.json: holds a bundle that is not marked synthetic");
    expect(bundlesIn([{ inner: JSON.parse(data) }])).toHaveLength(1);
  });

  it("refuses source maps, web addresses, unknown fonts, recordings and pictures", () => {
    put("dist/assets/a.js.map", "{}");
    put("dist/assets/b.js", 'fetch("https://example.invalid/x")');
    put("dist/assets/f.woff2", "x");
    put("dist/run.log", "x");
    put("shot.png", "x");
    const found = problems().join("\n");
    for (const part of ["a.js.map: a source map", "b.js: contains the web address https://example.invalid/x", "f.woff2: a font", "run.log: a log", "shot.png: a picture"]) {
      expect(found).toContain(part);
    }
  });

  it("allows only exact identifiers", () => {
    expect(addressesIn("http://www.w3.org/2000/svg")).toEqual([]);
    expect(addressesIn('"http://www.w3.org/2000/svg/x" "http://" HTTPS://A.invalid')).toHaveLength(2);
  });

  it("finds private terms without printing them", () => {
    const terms = join(base, "terms.json");
    writeFileSync(terms, JSON.stringify({ terms: [{ term: "Zorblatt", variants: ["Zorb"] }], extra_terms: ["Qux"] }));
    put("src/a.ts", "one\nconst theZorblattCase = 1; // QUX\n");
    put("src/zorblatt.ts", "x");
    const result = check({ root, repository: join(root, "src"), git: false, termsFile: terms });
    const text = result.problems.join("\n");
    expect(text).toContain("a.ts:2: matches private term 0");
    expect(text).toContain("a.ts:2: matches private term 1");
    expect(text).toContain("a file or folder name matches private term 0");
    expect(text).not.toMatch(/zorb|qux/i);
    expect(check({ root, repository: base, git: false }).terms).toBeNull();
    expect(problems({ termsFile: join(base, "missing") }).join()).toMatch(/could not be read/);
  });

  it("finds a bundle and data wherever they lie and however they are written", () => {
    const secret = DATA.replace("true", "false");
    const places = ["x.json", "../docs/x.json", "../docs/assets/x.json", "../examples/x.json", "src/x.JSON", "tests/x.jsonl", "../notes.txt"];
    for (const path of places) {
      put(path, secret);
      expect(problems().join("\n"), path).toContain("holds a bundle that is not marked synthetic");
      rmSync(join(root, path));
    }
    put("tests/x.jsonl", `{"a":1}\n${secret}\n`);
    // Put together here, so that this file does not look like one itself.
    put("src/x.ts", `export default {"schema_version":"1.0","bundle":{${JSON.stringify("synthetic")}: false},"arms":[]}`);
    put("src/arms.json", '[{"id":"A"}]');
    const found = problems();
    expect(found).toContain("tests/x.jsonl: holds a bundle that is not marked synthetic");
    expect(found).toContain("src/x.ts: holds a bundle that is not marked synthetic");
    expect(found).toContain("src/arms.json: a file of data in src/ that is not on the allowlist");
  });

  it("refuses exported private reports, recordings and pictures in any folder", () => {
    put("../docs/research-report-x-PRIVATE.md", "x");
    put("../docs/renamed.md", "# R\n\n**Private data.** This report quotes private material. Do not publish it.");
    put("run.har", "{}");
    put("../examples/x.heic", "x");
    expect(problems().sort()).toEqual(
      [
        "../docs/research-report-x-PRIVATE.md: named like an exported private report",
        "../docs/renamed.md: an exported report of a private bundle",
        "run.har: a log or a recording of a test run",
        "../examples/x.heic: a picture that is not on the allowlist",
      ].sort(),
    );
  });

  it("notes entries that no person has read, without failing", () => {
    const entry = { path: "public/demo.json", sha256: createHash("sha256").update(DATA).digest("hex"), reviewed: "Scanned. Not yet read by a person." };
    put("public-allowlist.json", JSON.stringify({ files: [entry] }));
    const result = check({ root, repository: base, git: false });
    expect(result.problems).toEqual([]);
    expect(result.warnings).toHaveLength(1);
  });

  it("finds a term behind escapes, invisible characters, markup, missing accents and UTF-16", () => {
    const patterns = termPatterns({ terms: [{ term: "Hồ Điệp Zqx" }, "Wuxly Fomp"] });
    for (const text of ['{"a":"H\\u1ed3 \\u0110i\\u1ec7p Zqx"}', "Ho Diep Zqx", "Hồ Đi\u00adệp Zqx", "Hồ\u200b Điệp Zqx"]) expect(findTerms(text, patterns), text).toEqual([{ line: 1, term: 0 }]);
    for (const text of ["x\nWuxly **Fomp**", "x\nWuxly_Fomp", "x\nwuxly-fomp"]) expect(findTerms(text, patterns), text).toEqual([{ line: 2, term: 1 }]);
    const terms = join(base, "../terms-of-this-test.json");
    writeFileSync(terms, JSON.stringify({ terms: ["Vraxolim", {}] }));
    writeFileSync(join(root, "src.txt"), Buffer.from("\ufeffa Vraxolim", "utf16le"));
    writeFileSync(join(root, "blob.bin"), Buffer.from([1, 0, 2]));
    const result = check({ root, repository: base, git: false, termsFile: terms });
    rmSync(terms);
    expect(result.problems).toEqual(["Entry 1 of the private term list holds no text, so nothing was searched for it.", "dashboard/src.txt:1: matches private term 0"]);
    expect(result.terms).toMatchObject({ count: 1, binary: 1 });
  });

  it("matches short terms as whole words, and in either Unicode form", () => {
    const patterns = termPatterns({ terms: [{ term: "An" }, { term: "Hồ Điệp" }] });
    expect(findTerms("answer\nan apple", patterns)).toEqual([{ line: 2, term: 0 }]);
    expect(findTerms("x hồ  điệp".normalize("NFD"), patterns)).toEqual([{ line: 1, term: 1 }]);
  });
});

describe("pnpm private", () => {
  it("takes an absolute path outside the repository only", () => {
    const outside = join(base, "bundle.json");
    writeFileSync(outside, "{}");
    expect(checkBundle(outside, root)).toBe(outside);
    expect(() => checkBundle(undefined, root)).toThrow(/Usage/);
    expect(() => checkBundle("bundle.json", root)).toThrow(/absolute/);
    expect(() => checkBundle(join(base, "none.json"), root)).toThrow(/readable file/);
    expect(() => checkBundle(join(root, "public/demo.json"), root)).toThrow(/inside the repository/);
    symlinkSync(join(root, "public/demo.json"), join(base, "link.json"));
    expect(() => checkBundle(join(base, "link.json"), root)).toThrow(/inside the repository/);
    symlinkSync(outside, join(root, "link.json"));
    expect(() => checkBundle(join(root, "link.json"), root)).toThrow(/inside the repository/);
  });

  it("never copies the console of the page into the terminal, also when an agent starts it", async () => {
    vi.stubEnv("AI_AGENT", "test");
    vi.stubEnv("CLAUDECODE", "1");
    const root = fileURLToPath(new URL("../..", import.meta.url));
    const served = await resolveConfig({ root, mode: "private", logLevel: "silent", server: privateServer(5174) }, "serve");
    expect(served.server.forwardConsole.enabled).toBe(false);
    expect((await resolveConfig({ root, logLevel: "silent" }, "serve")).server.forwardConsole.enabled).toBe(false);
    vi.unstubAllEnvs();
  });

  it("serves this machine and this page only", () => {
    for (const host of ["0.0.0.0", "192.168.0.2", "example.invalid", ""]) expect(() => checkHost(host)).toThrow();
    expect(() => checkHost("localhost")).not.toThrow();
    const good = { host: "127.0.0.1:5174", address: "127.0.0.1", site: "same-origin" };
    expect(allowed(good, 5174)).toBe(true);
    expect(allowed({ ...good, host: "evil.invalid:5174" }, 5174)).toBe(false);
    expect(allowed({ ...good, host: "127.0.0.1:80" }, 5174)).toBe(false);
    expect(allowed({ ...good, origin: "http://evil.invalid" }, 5174)).toBe(false);
    expect(allowed({ ...good, site: "cross-site" }, 5174)).toBe(false);
    expect(allowed({ ...good, address: "192.168.0.2" }, 5174)).toBe(false);
  });
});
