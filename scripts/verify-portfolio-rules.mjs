#!/usr/bin/env node
/**
 * The save function's rule engine against the ontology's own examples. Offline.
 *
 *   npm run verify:portfolio-rules
 *
 * pySHACL decides what is right (verify:operating-model); this proves that the
 * JavaScript engine inside the Lambda says the same about the good example and
 * every wrong one. It runs the function's real module, bundled the way Amplify
 * bundles it.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";

const ROOT = new URL("..", import.meta.url).pathname;
const PY = process.env.BP_PYTHON ?? join(ROOT, ".venv/bin/python");
const { buildSync } = createRequire(join(ROOT, "backend/package.json"))("esbuild");
const work = mkdtempSync(join(tmpdir(), "portfolio-rules-"));
let failed = 0;
const check = (ok, text, detail = []) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${text}`);
  if (!ok) { failed++; detail.forEach((d) => console.log(`     ${d}`)); }
};

try {
  const generated = join(ROOT, "backend/amplify/functions/portfolioStore/rules.generated.ts");
  const before = readFileSync(generated, "utf8");
  execFileSync(process.execPath, [join(ROOT, "scripts/gen-portfolio-rules.mjs")]);
  check(before === readFileSync(generated, "utf8"), "the function carries the current rules", ["regenerated; commit the result"]);

  const bundle = join(work, "validate.mjs");
  const built = buildSync({
    entryPoints: [join(ROOT, "backend/amplify/functions/portfolioStore/validate.ts")],
    outfile: bundle, bundle: true, platform: "node", format: "esm", target: "node22", metafile: true,
    banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  });
  const size = Object.values(built.metafile.outputs)[0].bytes;
  const { validatePortfolio } = await import(bundle);

  const casesFile = join(work, "cases.json");
  execFileSync(PY, [join(ROOT, "scripts/verify-operating-model.py"), "--write-cases", casesFile]);
  const cases = JSON.parse(readFileSync(casesFile, "utf8"));

  const good = await validatePortfolio(readFileSync(join(ROOT, "ontology/operating-model/example/garden-network.ttl"), "utf8"));
  check(!good.violations.length, "the example is accepted", good.violations);
  check(good.warnings.length === 1 && good.warnings[0].startsWith("This key result only counts output."), "with its one warning", good.warnings);

  const started = performance.now();
  const wrong = [];
  for (const { turtle, refusedBecause } of cases) {
    const { violations } = await validatePortfolio(turtle);
    // The function adds the name of the thing in brackets after the rule.
    const rules = [...new Set(violations.map((v) => v.replace(/ \([^()]*\)$/, "")))].sort();
    if (JSON.stringify(rules) !== JSON.stringify(refusedBecause)) {
      wrong.push(`expected ${JSON.stringify(refusedBecause)}, got ${JSON.stringify(violations)}`);
    }
  }
  check(cases.length > 60 && !wrong.length, `all ${cases.length} wrong examples are refused for the same reasons as in pySHACL`, wrong);
  check((await validatePortfolio("this is not turtle")).violations.length === 1, "something that is not Turtle is refused");
  console.log(`INFO ${Math.round((performance.now() - started) / cases.length)} ms per graph, ${Math.round(size / 1024)} KB bundled`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
console.log(failed ? `\n${failed} check(s) failed` : "\nportfolio rules verified");
process.exit(failed ? 1 : 0);
