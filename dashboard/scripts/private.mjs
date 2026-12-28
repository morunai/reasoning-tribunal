/**
 * pnpm private --bundle /abs/path/bundle.json
 *
 * Serves one private bundle to this machine's browser. The file is read where it lies: it is never copied, cached or
 * logged. This script does not print its path, but pnpm repeats the whole command line; `pnpm --silent private` does not.
 */
import { readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const HOST = "127.0.0.1";
const ROUTE = "/__private/bundle.json";
const REPOSITORY = realpathSync.native(fileURLToPath(new URL("../..", import.meta.url)));

export const inside = (folder, path) => {
  const way = relative(folder, path);
  return way === "" || (way !== ".." && !way.startsWith(`..${sep}`) && !isAbsolute(way));
};

/** The checked real path of the bundle, or an error whose message is safe to print. */
export function checkBundle(path, repository = REPOSITORY) {
  if (!path) throw new Error("Usage: pnpm private --bundle /absolute/path/to/bundle.json");
  if (!isAbsolute(path)) throw new Error("--bundle needs an absolute path.");
  let real;
  try {
    real = realpathSync.native(path);
    if (!statSync(real).isFile()) throw new Error();
  } catch {
    throw new Error("--bundle does not name a readable file.");
  }
  // Both ends are checked: a link inside the repository could be committed, and a link can point into it.
  if (inside(repository, real) || inside(repository, path)) {
    throw new Error("The bundle lies inside the repository, where it could be committed by mistake. Move it out first.");
  }
  return real;
}

export function checkHost(host) {
  if (host !== undefined && host !== HOST && host !== "localhost") {
    throw new Error(`A private bundle is served to this machine only. --host may be ${HOST} or localhost.`);
  }
}

/** True for requests that this page itself makes from this machine. */
export function allowed({ host, origin, site, address }, port) {
  const hosts = [`${HOST}:${port}`, `localhost:${port}`];
  return (
    hosts.includes(host) &&
    (origin === undefined || hosts.some((h) => origin === `http://${h}`)) &&
    (site === undefined || site === "same-origin" || site === "none") &&
    [HOST, "::1", `::ffff:${HOST}`].includes(address)
  );
}

export function privateBundle(file) {
  return {
    name: "private-bundle",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const refuse = (status, text) => {
          response.statusCode = status;
          response.setHeader("Content-Type", "text/plain");
          response.end(text);
        };
        const from = {
          host: request.headers.host,
          origin: request.headers.origin,
          site: request.headers["sec-fetch-site"],
          address: request.socket.remoteAddress,
        };
        // A page elsewhere could point its own name at 127.0.0.1; the host header gives it away.
        if (!allowed(from, server.config.server.port)) return refuse(403, "Refused: not a request of this page.");
        if (request.url?.split("?")[0] !== ROUTE) return next();
        // Typing the address into the browser would put the bundle into its history and cache.
        if (request.method !== "GET" || from.site === "none") return refuse(403, "Refused: open the page instead.");
        let body;
        try {
          body = readFileSync(file);
        } catch {
          return refuse(404, "The bundle can no longer be read.");
        }
        response.setHeader("Content-Type", "application/json; charset=utf-8");
        response.setHeader("Cache-Control", "no-store");
        response.setHeader("X-Content-Type-Options", "nosniff");
        response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
        response.end(body);
      });
    },
  };
}

/**
 * What this server does differently from `pnpm dev`. Vite copies the console of the page into the terminal when it thinks
 * that a coding agent has started it. Messages of the page can quote the bundle, so that stays off.
 */
export const privateServer = (port) => ({ host: HOST, port, strictPort: true, cors: false, hmr: false, allowedHosts: [], forwardConsole: false });

async function main() {
  const { values } = parseArgs({
    // pnpm passes a separating `--` on.
    args: process.argv.slice(2).filter((arg) => arg !== "--"),
    options: { bundle: { type: "string" }, host: { type: "string" }, port: { type: "string", default: "5174" } },
  });
  checkHost(values.host);
  const file = checkBundle(values.bundle);
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("--port needs a number from 1024 to 65535.");
  const { createServer } = await import("vite");
  const server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    mode: "private",
    clearScreen: false,
    plugins: [privateBundle(file)],
    server: privateServer(port),
  });
  await server.listen();
  console.log(`Private bundle open at http://${HOST}:${port}/ for this machine only. Stop with Ctrl+C.`);
}

if (process.argv[1] && realpathSync.native(process.argv[1]) === realpathSync.native(fileURLToPath(import.meta.url))) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
