// Evolu schema. Evolu adds id, createdAt, updatedAt, isDeleted and ownerId to every table.
// Decisions (see plan, step 3):
// - section / timeBlock are seed-only: upserted from seed-data.json on every boot.
// - event / actionItem are seeded once (insert if missing, deleted rows included), then user-owned.
// - Actors and legend categories are fixed lists in code; only their keys/labels are stored.
// - resolutionTable is one JSON value: concurrent edits to the same table are last-write-wins.
// - Deleting an event also soft-deletes its action items and attachments.
import {
  array,
  DateIso,
  id,
  json,
  NonNegativeInt,
  nullOr,
  object,
  SqliteBoolean,
  String,
  union,
  type InferType,
} from "@evolu/common";
import type { ActorCategory } from "../types";

export const SectionId = id("Section");
export type SectionId = InferType<typeof SectionId>;
export const TimeBlockId = id("TimeBlock");
export type TimeBlockId = InferType<typeof TimeBlockId>;
export const EventId = id("Event");
export type EventId = InferType<typeof EventId>;
export const ActionItemId = id("ActionItem");
export type ActionItemId = InferType<typeof ActionItemId>;
export const AttachmentId = id("Attachment");
export type AttachmentId = InferType<typeof AttachmentId>;

// Stored keys; display labels live in ACTORS (src/types.ts). Renaming a label needs no migration.
export const Actor = union("bride", "groom", "family", "friends", "vendors", "florist");
// Fails to compile if this list and ACTORS drift apart.
const _actorsMatch: [InferType<typeof Actor>, ActorCategory] extends [ActorCategory, InferType<typeof Actor>] ? true : never = true;

export const Phase = union("prep", "day_of");
export const Status = union("open", "resolved");
export const ResolutionKind = union("text", "table");

export const ResolutionTable = object({ columns: array(String), rows: array(array(String)) });
export const [ResolutionTableJson, resolutionTableToJson, jsonToResolutionTable] = json(ResolutionTable, "ResolutionTableJson");

export const Schema = {
  section: {
    id: SectionId,
    name: String,
    sortOrder: NonNegativeInt,
  },
  timeBlock: {
    id: TimeBlockId,
    sectionId: SectionId,
    label: String,
    startMinutes: NonNegativeInt,
    sortOrder: NonNegativeInt, // position across the whole day
  },
  event: {
    id: EventId,
    startTimeBlockId: TimeBlockId,
    endTimeBlockId: TimeBlockId, // == start for a single slot
    actor: Actor,
    category: nullOr(String), // legend label; null = neutral
    description: String,
    isFiller: SqliteBoolean,
    sortOrder: NonNegativeInt, // order within its start slot; ties broken by id
  },
  actionItem: {
    id: ActionItemId,
    eventId: EventId,
    text: String,
    sortOrder: NonNegativeInt,
    phase: Phase,
    status: Status,
    signedOffBy: String, // "" when not signed off
    resolvedAt: nullOr(DateIso),
    resolutionType: ResolutionKind,
    resolutionText: String,
    resolutionTable: ResolutionTableJson,
  },
  attachment: {
    id: AttachmentId,
    eventId: EventId,
    name: String,
    dataUrl: String, // downscaled JPEG (src/image.ts); checked against maxMutationSize before saving
    width: NonNegativeInt,
    height: NonNegativeInt,
  },
};
