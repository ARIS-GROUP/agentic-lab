#!/usr/bin/env node
// Prints the conversations with Aris that the director flagged, with the turns just before each one.
//
//   node scripts/aris-review.mjs            flagged turns of today
//   node scripts/aris-review.mjs --all      every turn of today
//   node scripts/aris-review.mjs 2026-12-17 another day
import { readJournal } from "../relay/journal.mjs";

const args = process.argv.slice(2);
const all = args.includes("--all");
const day = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a));
const turns = readJournal(10_000, day);
const time = (ts) => new Date(ts).toLocaleTimeString("fr-FR");
const show = (t, mark = " ") =>
  console.log(
    `${mark} ${time(t.ts)} [${t.step}] ${t.said}\n    → ${String(t.text).replace(/\s+/g, " ").slice(0, 400)}`,
  );

if (!turns.length) {
  console.log("No conversation recorded for that day.");
} else if (all) {
  for (const t of turns) show(t, t.feedback.some((f) => f.verdict === "bad") ? "✗" : t.feedback.length ? "✓" : " ");
} else {
  const flagged = turns.filter((t) => t.feedback.some((f) => f.verdict === "bad"));
  console.log(`${turns.length} turns, ${flagged.length} flagged as wrong.\n`);
  for (const t of flagged) {
    const i = turns.indexOf(t);
    for (const before of turns.slice(Math.max(0, i - 2), i)) show(before);
    show(t, "✗");
    for (const f of t.feedback) if (f.note) console.log(`    note: ${f.note}`);
    console.log("");
  }
}
