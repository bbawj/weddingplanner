// Writes seed-data.json into the database. Runs on every boot.
// - section / timeBlock: upserted every time (seed-only tables; a corrected sheet flows in).
// - event / actionItem: inserted once per owner, only on the device that created it, and only
//   if the owner has no events yet (deleted ones included). After that they belong to the user.
import { createIdFromString, createQueryBuilder, NonNegativeInt, sqliteFalse, sqliteTrue } from "@evolu/common";
import seedJson from "../seed/seed-data.json";
import type { SeedData } from "../types";
import { isSeeded, markSeeded, type Db } from "./client";
import { resolutionTableToJson, Schema } from "./schema";

const seed = seedJson as SeedData;
const n = (x: number) => NonNegativeInt.orThrow(x);
export const EMPTY_TABLE = resolutionTableToJson({ columns: ["Column 1"], rows: [[""]] });

const anyEvent = createQueryBuilder(Schema)((db) => db.selectFrom("event").select("id").limit(1));

export async function seedDatabase(db: Db): Promise<void> {
  const ownerId = db.appOwner.id;
  const sec = (k: string) => createIdFromString<"Section">(k, ownerId);
  const tb = (k: string) => createIdFromString<"TimeBlock">(k, ownerId);
  const evt = (k: string) => createIdFromString<"Event">(k, ownerId);
  const ai = (k: string) => createIdFromString<"ActionItem">(k, ownerId);

  for (const s of seed.sections) db.upsert("section", { id: sec(s.key), name: s.name, sortOrder: n(s.sortOrder) });
  for (const t of seed.timeBlocks) {
    db.upsert("timeBlock", {
      id: tb(t.key),
      sectionId: sec(t.sectionKey),
      label: t.label,
      startMinutes: n(t.startMinutes),
      sortOrder: n(t.sortOrder),
    });
  }

  if (!isSeeded(ownerId) && (await db.loadQuery(anyEvent)).length === 0) {
    for (const e of seed.events) {
      db.upsert("event", {
        id: evt(e.key),
        startTimeBlockId: tb(e.startTimeBlockKey),
        endTimeBlockId: tb(e.endTimeBlockKey),
        actor: e.actor,
        category: e.category,
        description: e.description,
        isFiller: e.isFiller ? sqliteTrue : sqliteFalse,
        sortOrder: n(0),
      });
    }
    for (const a of seed.actionItems) {
      db.upsert("actionItem", {
        id: ai(a.key),
        eventId: evt(a.eventKey),
        text: a.text,
        sortOrder: n(a.sortOrder),
        phase: "day_of",
        status: "open",
        signedOffBy: "",
        resolutionType: "text",
        resolutionText: "",
        resolutionTable: EMPTY_TABLE,
      });
    }
  }
  markSeeded(ownerId);
  // Resolve once the writes above are stored, so the store's first load sees them
  // (mutations from one instance are applied in order).
  const s = seed.sections[0];
  await new Promise<void>((onSuccess) => db.upsert("section", { id: sec(s.key), name: s.name, sortOrder: n(s.sortOrder) }, { onSuccess }));
}
