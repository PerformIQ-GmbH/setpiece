// Curated template library. Each entry is keyed by a stable slug; the sync
// updates existing rows by slug and inserts new ones, so edits here reach the
// production library without duplicates. The category is part of the update, so a
// changed category (e.g. the Anstoss templates, now «kickoff») reaches existing rows too.
// Run only after the migrations lib/db/migrations/20261125_template_library_media.sql
// (and, for «kickoff», 20261127_kickoff_category.sql; without it the write fails):
//   pnpm --filter @workspace/scripts template-library            (dry run)
//   pnpm --filter @workspace/scripts template-library -- --apply (writes)
// Use --1412 for the four December scenes. SETPIECE_1412_MEDIA_BASE_URL points above clips/.
import { standardtore1412Media } from "./library-standardtore-1412";
import { db, setPieceTemplatesTable } from "@workspace/db";
import { LIBRARY } from "./library-data";
import { standardtore2611Media } from "./library-standardtore-2611";
import { defensiveCorners2611Media } from "./library-defensive-corners-2611";


function readPublishedBase(variable: string): URL | undefined {
  const mediaBase = process.env[variable]?.trim();
  if (!mediaBase) return undefined;
  const url = new URL(mediaBase);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || !url.pathname.endsWith("/")) {
    throw new Error(`${variable} muss eine HTTPS-Basis-URL mit abschliessendem Schrägstrich sein.`);
  }
  return url;
}

async function sync(apply: boolean, novemberOnly: boolean, decemberOnly: boolean): Promise<void> {
  if (novemberOnly && decemberOnly) throw new Error("Nur eine Serie pro Import auswählen.");
  const prefix = novemberOnly ? "2611-" : decemberOnly ? "1412-" : "";
  // Use --slug=<exact key> to update one drawing without touching other templates.
  const selectors = process.argv.filter(arg => arg.startsWith("--slug"));
  const slug = selectors[0]?.match(/^--slug=([a-z0-9-]+)$/)?.[1];
  if (selectors.length && (!slug || selectors.length !== 1 || prefix)) {
    throw new Error("Genau eine Vorlage mit --slug=<Schlüssel> oder eine Serie auswählen.");
  }
  const decemberBase = readPublishedBase("SETPIECE_1412_MEDIA_BASE_URL");
  const goalMediaBase = readPublishedBase("SETPIECE_2611_MEDIA_BASE_URL");
  const defenceMediaBase = readPublishedBase("SETPIECE_2611_DEF_MEDIA_BASE_URL");
  if (apply && novemberOnly && (!goalMediaBase || !defenceMediaBase)) {
    throw new Error("Für --2611 --apply müssen beide Medien-Basis-URLs gesetzt sein.");
  }
  if (apply && decemberOnly && !decemberBase) {
    throw new Error("Für --1412 --apply fehlt SETPIECE_1412_MEDIA_BASE_URL.");
  }
  const entries = LIBRARY.filter(entry => slug ? entry.slug === slug : entry.slug.startsWith(prefix));
  if (slug && entries.length !== 1) throw new Error("Vorlage nicht eindeutig gefunden.");
  const slugs = new Set<string>();
  for (const e of entries) {
    if (slugs.has(e.slug)) throw new Error(`Duplicate slug ${e.slug}`);
    slugs.add(e.slug);
  }
  const rows = await db.select({ slug: setPieceTemplatesTable.slug, boardData: setPieceTemplatesTable.boardData }).from(setPieceTemplatesTable);
  const existing = new Set(rows.map((r) => r.slug));
  // Templates an admin saved from the editor are the source of truth; never overwrite them.
  const handEdited = new Set(rows.filter((r) => r.boardData && "editedByAdminAt" in r.boardData).map((r) => r.slug));
  const pending = entries.filter(e => {
    if (handEdited.has(e.slug)) { console.log(`skip   ${e.slug} – im Editor bearbeitet`); return false; }
    console.log(`${existing.has(e.slug) ? "update" : "insert"} ${e.slug} – ${e.title}`);
    return true;
  });
  if (apply && pending.length) await db.transaction(async tx => {
    for (const e of pending) {
      // Board and clips only overwrite when present, so older entries keep their DB values.
      const { slug, boardData, media: existingMedia, ...text } = e;
      const media = standardtore1412Media(slug, decemberBase) ?? standardtore2611Media(slug, goalMediaBase) ?? defensiveCorners2611Media(slug, defenceMediaBase) ?? existingMedia;
      const set = { ...text, ...(boardData ? { boardData } : {}), ...(media ? { media } : {}) };
      await tx.insert(setPieceTemplatesTable).values({ ...e, media }).onConflictDoUpdate({ target: setPieceTemplatesTable.slug, set });
    }
  });
  console.log(apply ? "Library synced." : "Dry run. Re-run with --apply to write.");
}

sync(process.argv.includes("--apply"), process.argv.includes("--2611"), process.argv.includes("--1412")).then(() => process.exit(0), (err) => { console.error(err); process.exit(1); });
