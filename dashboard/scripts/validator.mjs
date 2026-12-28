import Ajv2020 from "ajv/dist/2020.js";
import standalone from "ajv/dist/standalone/index.js";

/** Descriptions and the dialect URL do nothing at run time. `title` and `description` can also be property names. */
const prune = (key, value) =>
  ["title", "description", "$schema"].includes(key) && typeof value === "string" ? undefined : value;

/** Source text of an ES module whose default export validates a value against `schema`. */
export function validatorModule(schema) {
  const ajv = new Ajv2020({ allErrors: true, allowUnionTypes: true, code: { source: true, esm: true } });
  const code = standalone(ajv, ajv.compile(JSON.parse(JSON.stringify(schema, prune))));
  // Ajv writes `require` for its small helpers even in ES modules.
  const helpers = new Map();
  const body = code.replace(/require\("(ajv\/dist\/runtime\/[\w/]+)"\)/g, (_, path) => {
    if (!helpers.has(path)) helpers.set(path, `helper${helpers.size}`);
    return helpers.get(path);
  });
  if (body.includes("require(")) throw new Error("The compiled validator needs a module that is not bundled");
  // Node and the bundler wrap CommonJS defaults differently, so take the function wherever it is.
  const imports = [...helpers].map(([path, name]) => {
    const raw = `${name}Module`;
    return `import * as ${raw} from "${path}.js";\nconst ${name} = [${raw}.default?.default, ${raw}.default, ${raw}].map((f) => ({ default: f })).find((m) => typeof m.default === "function");`;
  });
  return [...imports, body].join("\n");
}
