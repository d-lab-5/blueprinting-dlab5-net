#!/usr/bin/env node
/**
 * Rewrites an ArchiMate 3.2 blueprint into bp-core terms (ADR-0016).
 *
 *   node scripts/migrate-to-bp-core.mjs <model.ttl> [--out <file>]
 *   node scripts/migrate-to-bp-core.mjs --bundle <dir> [--dry-run]
 *
 * A file is written to --out, or to stdout. A bundle (ADR-0010) is rewritten
 * in place: model.ttl is migrated, its checksum in MANIFEST.json updated, and
 * model.xml removed, because the Open Exchange file is derived from model.ttl
 * and bundle:import re-derives it through the ArchiMate adapter. MANIFEST
 * records the language the bundle came from.
 *
 * Nothing here touches a live backend. The sequence for a product is
 *   bundle:export → this → bundle:import --dry-run → bundle:import
 * and the import half needs the bp-core reader (slice 1, second PR).
 *
 * Needs `npm run build:exchange` first.
 */
import { createHash } from "node:crypto";
import { readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { migrateArchimateTurtle } from "@dlab5/archimate-exchange";

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const dryRun = args.includes("--dry-run");
const bundle = flag("--bundle");
const out = flag("--out");
const file = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));

const sha256 = (s) => createHash("sha256").update(s, "utf8").digest("hex");

function summarise(report) {
  console.error(
    `migrated ${report.elements} elements and ${report.relationships} relationships` +
      ` from ArchiMate ${report.from ?? "(unstamped)"}`
  );
  for (const [change, n] of Object.entries(report.typeChanges).sort()) {
    console.error(`  ${String(n).padStart(4)}  ${change}`);
  }
}

if (bundle) {
  const manifestPath = join(bundle, "MANIFEST.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  if (String(manifest.languageVersion ?? "").startsWith("bp-core/")) {
    console.error(`${bundle} is already ${manifest.languageVersion}; nothing to do`);
    process.exit(0);
  }
  const { turtle, report } = await migrateArchimateTurtle(
    readFileSync(join(bundle, "model.ttl"), "utf8")
  );
  summarise(report);
  if (dryRun) {
    console.error("dry run: bundle not changed");
    process.exit(0);
  }
  writeFileSync(join(bundle, "model.ttl"), turtle);
  manifest.files["model.ttl"] = { ...manifest.files["model.ttl"], sha256: sha256(turtle) };
  delete manifest.files["model.xml"];
  if (existsSync(join(bundle, "model.xml"))) rmSync(join(bundle, "model.xml"));
  manifest.migratedFrom = `ArchiMate ${manifest.languageVersion ?? report.from ?? "3.2"}`;
  manifest.languageVersion = "bp-core/0.1";
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  console.error(`rewrote ${bundle}`);
} else if (file) {
  const { turtle, report } = await migrateArchimateTurtle(readFileSync(file, "utf8"));
  summarise(report);
  if (dryRun) process.exit(0);
  if (out) writeFileSync(out, turtle);
  else process.stdout.write(turtle);
} else {
  console.error("usage: migrate-to-bp-core.mjs <model.ttl> [--out f] | --bundle <dir> [--dry-run]");
  process.exit(2);
}
