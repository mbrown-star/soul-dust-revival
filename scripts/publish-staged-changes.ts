/**
 * Publishes a study's staged lesson changes, the same as clicking "Publish
 * changes" on each lesson in the admin (publishChanges, one transaction per
 * lesson). Only touches lessons that are published and have unpublished
 * changes; drafts and up-to-date lessons are left alone.
 *
 *   npx tsx --env-file=.env.local scripts/publish-staged-changes.ts --study <slug> [--apply]
 *
 * Dry run by default: lists the lessons it would publish.
 */
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "../lib/db/client";
import { lessons, studies } from "../lib/db/schema";
import { publishChanges } from "../lib/lessons/publishedContent";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function main() {
  const slug = arg("--study");
  const apply = process.argv.includes("--apply");
  if (!slug) throw new Error("Usage: --study <slug> [--apply]");

  const db = await getDb();
  const study = await db.query.studies.findFirst({ where: eq(studies.slug, slug) });
  if (!study) throw new Error(`Study not found: ${slug}`);
  const staged = await db
    .select({ id: lessons.id, title: lessons.title })
    .from(lessons)
    .where(and(eq(lessons.studyId, study.id), eq(lessons.published, true), eq(lessons.hasDraftChanges, true)))
    .orderBy(asc(lessons.orderIndex));

  console.log(`${study.title} (${slug}) — ${apply ? "APPLYING" : "dry run"}: ${staged.length} lessons with unpublished changes`);
  for (const lesson of staged) {
    if (apply) await db.transaction((tx) => publishChanges(tx, lesson.id));
    console.log(`  ${apply ? "published" : "would publish"}: ${lesson.title}`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
