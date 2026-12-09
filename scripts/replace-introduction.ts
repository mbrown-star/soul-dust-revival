/**
 * Replaces a study's Introduction lesson text with the Introduction parsed
 * from a new edition of its manuscript (the same parser as the importer,
 * lib/import/parseStudyDocument.ts), for a study whose week text was
 * reloaded with backfill-study-content.ts but whose Introduction still holds
 * the earlier edition.
 *
 * A published Introduction goes through the builder's own draft-and-publish
 * steps in one transaction, as repair-introductions.ts does: freeze what
 * readers see, change the working copy, publish it. Only an Introduction
 * with exactly one text block and no question blocks is touched, and the new
 * one must have the same shape, so no reader's answers are involved.
 *
 *   npx tsx --env-file=.env.local scripts/replace-introduction.ts \
 *     --study <slug> --manuscript "<web-version PDF>" [--apply]
 *
 * Dry run by default: prints the new outline and how the text differs.
 */
import { readFileSync } from "node:fs";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "../lib/db/client";
import { contentBlocks, lessons, studies } from "../lib/db/schema";
import { ensureSnapshot, publishChanges } from "../lib/lessons/publishedContent";
import { parseStudyDocument } from "../lib/import/parseStudyDocument";
import { sanitizeHtml } from "../lib/sanitize/html";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

const plainText = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

async function main() {
  const slug = arg("--study");
  const manuscriptPath = arg("--manuscript");
  const apply = process.argv.includes("--apply");
  if (!slug || !manuscriptPath) throw new Error('Usage: --study <slug> --manuscript "<pdf>" [--apply]');

  const parsed = await parseStudyDocument(readFileSync(manuscriptPath), { isDocx: false, kind: "study" });
  const newIntro = parsed.find((l) => l.title === "Introduction");
  const newText = newIntro?.blocks.filter((b) => b.type === "text") ?? [];
  if (!newIntro || newText.length !== 1 || newIntro.blocks.some((b) => b.type === "question")) {
    throw new Error("The manuscript's Introduction isn't one text block with no questions; nothing written.");
  }
  const html = sanitizeHtml(newText[0]!.body ?? "");

  const db = await getDb();
  const study = await db.query.studies.findFirst({ where: eq(studies.slug, slug) });
  if (!study) throw new Error(`Study not found: ${slug}`);
  const [lesson] = await db
    .select({ id: lessons.id, published: lessons.published })
    .from(lessons)
    .where(and(eq(lessons.studyId, study.id), eq(lessons.title, "Introduction")));
  if (!lesson) throw new Error(`${study.title} has no lesson titled "Introduction".`);
  const blocks = await db
    .select({ id: contentBlocks.id, type: contentBlocks.type, body: contentBlocks.body })
    .from(contentBlocks)
    .where(and(eq(contentBlocks.lessonId, lesson.id), isNull(contentBlocks.removedAt)));
  const text = blocks.filter((b) => b.type === "text");
  if (text.length !== 1 || blocks.length !== 1) {
    throw new Error(`The stored Introduction has ${blocks.length} blocks (${text.length} text); expected one text block. Nothing written.`);
  }
  const block = text[0]!;

  const before = plainText(block.body ?? "");
  const after = plainText(html);
  console.log(`${study.title} (${slug}) — ${apply ? "APPLYING" : "dry run"}`);
  const outline = [...html.matchAll(/<(h[234])>(.*?)<\/\1>/g)].map((m) => `${m[1]} ${m[2]}`);
  console.log(`  new outline: ${outline.join(" · ") || "(no headings)"}`);
  if (before === after && block.body === html) {
    console.log("  unchanged; nothing to do.");
    return;
  }
  let at = 0;
  while (at < before.length && before[at] === after[at]) at++;
  console.log(`  text ${before.length} -> ${after.length} characters; first difference at ${at}:`);
  console.log(`    old: …${before.slice(Math.max(0, at - 40), at + 80)}…`);
  console.log(`    new: …${after.slice(Math.max(0, at - 40), at + 80)}…`);
  if (!apply) return console.log("  Dry run: nothing written. Pass --apply to replace it.");

  await db.transaction(async (tx) => {
    await ensureSnapshot(tx, lesson.id);
    await tx.update(contentBlocks).set({ body: html }).where(and(eq(contentBlocks.id, block.id), eq(contentBlocks.lessonId, lesson.id)));
    if (lesson.published) await publishChanges(tx, lesson.id);
  });
  console.log(`  ✓ replaced${lesson.published ? " and published" : " (draft)"}.`);
}

main()
  .then(() => process.exit(0))
  .catch((err: unknown) => {
    console.error(`✗ ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
