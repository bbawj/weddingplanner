// The UI talks only to this module. State lives in Evolu (SQLite in OPFS); this module keeps a
// synchronous in-memory copy so the UI can read it directly and see its own edits at once.
// - Local mutations update the copy, notify, and write to Evolu.
// - Evolu query subscriptions (other tabs, and sync from step 5) refresh the copy. While our
//   own writes are in flight the refresh waits, and it only notifies when the database
//   differs from the copy, so our own writes echoing back don't re-render mid-typing.
import {
  createQueryBuilder,
  maxMutationSize,
  NonNegativeInt,
  sqliteFalse,
  sqliteTrue,
  type MutationOptions,
} from "@evolu/common";
import seedJson from "./seed/seed-data.json";
import { openDb, type Db } from "./db/client";
import { jsonToResolutionTable, resolutionTableToJson, Schema, type EventId } from "./db/schema";
import { EMPTY_TABLE, seedDatabase } from "./db/seed-loader";
import type {
  ActionItemPhase,
  ActionItemStatus,
  ActorCategory,
  ResolutionTable,
  ResolutionType,
  SeedData,
} from "./types";

export interface Section { id: string; name: string; sortOrder: number }
export interface TimeBlock { id: string; sectionId: string; label: string; startMinutes: number; sortOrder: number }
export interface TimelineEvent {
  id: string;
  startTimeBlockId: string;
  endTimeBlockId: string;
  actor: ActorCategory;
  category: string | null;
  description: string;
  isFiller: boolean;
  sortOrder: number; // order within its start slot when several events stack
}
export interface ActionItem {
  id: string;
  eventId: string;
  text: string;
  sortOrder: number;
  phase: ActionItemPhase;
  status: ActionItemStatus;
  signedOffBy: string;
  resolvedAt: string | null;
  resolutionType: ResolutionType;
  resolutionText: string;
  resolutionTable: ResolutionTable;
}
// Images attached to an event as a whole (not to individual action items).
export interface Attachment {
  id: string;
  eventId: string;
  name: string;
  dataUrl: string; // downscaled JPEG, see src/image.ts
  width: number;
  height: number;
}

export const categories = (seedJson as SeedData).categories;
export let sections: Section[] = [];
export let timeBlocks: TimeBlock[] = [];
export let events: TimelineEvent[] = [];
let actionItems: ActionItem[] = [];
let attachments: Attachment[] = [];
let blockOrder = new Map<string, number>();

// ---------- Database ----------

let db: Db;
const q = createQueryBuilder(Schema);
// Rows can arrive partially synced, so every column may be null; incomplete rows are skipped.
const queries = {
  section: q((d) => d.selectFrom("section").select(["id", "name", "sortOrder"]).where("isDeleted", "is not", sqliteTrue).orderBy("sortOrder")),
  timeBlock: q((d) =>
    d.selectFrom("timeBlock").select(["id", "sectionId", "label", "startMinutes", "sortOrder"]).where("isDeleted", "is not", sqliteTrue).orderBy("sortOrder"),
  ),
  event: q((d) =>
    d
      .selectFrom("event")
      .select(["id", "startTimeBlockId", "endTimeBlockId", "actor", "category", "description", "isFiller", "sortOrder"])
      .where("isDeleted", "is not", sqliteTrue),
  ),
  actionItem: q((d) =>
    d
      .selectFrom("actionItem")
      .select(["id", "eventId", "text", "sortOrder", "phase", "status", "signedOffBy", "resolvedAt", "resolutionType", "resolutionText", "resolutionTable"])
      .where("isDeleted", "is not", sqliteTrue),
  ),
  attachment: q((d) => d.selectFrom("attachment").select(["id", "eventId", "name", "dataUrl", "width", "height"]).where("isDeleted", "is not", sqliteTrue).orderBy("createdAt")),
};

const parseTable = (json: string | null): ResolutionTable => {
  try {
    if (json) return jsonToResolutionTable(json as Parameters<typeof jsonToResolutionTable>[0]) as ResolutionTable;
  } catch { /* fall through */ }
  return { columns: ["Column 1"], rows: [[""]] };
};

interface State { sections: Section[]; timeBlocks: TimeBlock[]; events: TimelineEvent[]; actionItems: ActionItem[]; attachments: Attachment[] }

function readDb(): State {
  return {
    sections: db.getQueryRows(queries.section).flatMap((r) => (r.name != null && r.sortOrder != null ? [{ id: r.id, name: r.name, sortOrder: r.sortOrder }] : [])),
    timeBlocks: db.getQueryRows(queries.timeBlock).flatMap((r) =>
      r.sectionId && r.label != null && r.startMinutes != null && r.sortOrder != null
        ? [{ id: r.id, sectionId: r.sectionId, label: r.label, startMinutes: r.startMinutes, sortOrder: r.sortOrder }]
        : [],
    ),
    events: db.getQueryRows(queries.event).flatMap((r) =>
      r.startTimeBlockId && r.endTimeBlockId && r.actor
        ? [{
            id: r.id,
            startTimeBlockId: r.startTimeBlockId,
            endTimeBlockId: r.endTimeBlockId,
            actor: r.actor,
            category: r.category ?? null,
            description: r.description ?? "",
            isFiller: r.isFiller === sqliteTrue,
            sortOrder: r.sortOrder ?? 0,
          }]
        : [],
    ),
    actionItems: db.getQueryRows(queries.actionItem).flatMap((r) =>
      r.eventId
        ? [{
            id: r.id,
            eventId: r.eventId,
            text: r.text ?? "",
            sortOrder: r.sortOrder ?? 0,
            phase: r.phase ?? "day_of",
            status: r.status ?? "open",
            signedOffBy: r.signedOffBy ?? "",
            resolvedAt: r.resolvedAt ?? null,
            resolutionType: r.resolutionType ?? "text",
            resolutionText: r.resolutionText ?? "",
            resolutionTable: parseTable(r.resolutionTable),
          }]
        : [],
    ),
    attachments: db.getQueryRows(queries.attachment).flatMap((r) =>
      r.eventId && r.dataUrl
        ? [{ id: r.id, eventId: r.eventId, name: r.name ?? "", dataUrl: r.dataUrl, width: r.width ?? 0, height: r.height ?? 0 }]
        : [],
    ),
  };
}

// Order-independent fingerprint of the state (image data excluded: it never changes).
const byId = <T extends { id: string }>(xs: T[]) => [...xs].sort((a, b) => a.id.localeCompare(b.id));
const fingerprint = (s: State) =>
  JSON.stringify([s.sections, s.timeBlocks, byId(s.events), byId(s.actionItems), byId(s.attachments).map((a) => [a.id, a.eventId, a.name])]);
const local = (): State => ({ sections, timeBlocks, events, actionItems, attachments });

function refresh(): void {
  const next = readDb();
  if (fingerprint(next) === fingerprint(local())) return;
  ({ sections, timeBlocks, events, actionItems, attachments } = next);
  blockOrder = new Map(timeBlocks.map((t) => [t.id, t.sortOrder]));
  notify();
}

let inFlight = 0;
let refreshQueued = false;
function scheduleRefresh(): void {
  if (inFlight > 0 || refreshQueued) return;
  refreshQueued = true;
  queueMicrotask(() => {
    refreshQueued = false;
    if (inFlight === 0) refresh();
  });
}
/** Runs a mutation; the in-memory copy is reconciled with the database once all writes land. */
function write<R>(mutate: (options: MutationOptions) => R): R {
  inFlight++;
  const settle = () => {
    inFlight--;
    scheduleRefresh();
  };
  try {
    return mutate({ onSuccess: settle, onError: settle });
  } catch (e) {
    settle();
    throw e;
  }
}

/** Opens the database, seeds it, and loads everything. Call once before rendering. */
export async function initStore(): Promise<void> {
  db = await openDb();
  await seedDatabase(db);
  const { section, timeBlock, event, actionItem, attachment } = queries;
  await Promise.all([db.loadQuery(section), db.loadQuery(timeBlock), db.loadQuery(event), db.loadQuery(actionItem), db.loadQuery(attachment)]);
  for (const query of [section, timeBlock, event, actionItem, attachment] as const) db.subscribeQuery(query as typeof section)(scheduleRefresh);
  refresh();
}

// IDs come back from the database branded; the UI passes them around as plain strings.
type AnyId = Parameters<Db["update"]>[1]["id"];
const asId = <T = AnyId>(id: string) => id as unknown as T;
const n = (x: number) => NonNegativeInt.orThrow(x);

// ---------- Events ----------

const startOf = (e: TimelineEvent) => blockOrder.get(e.startTimeBlockId)!;
const endOf = (e: TimelineEvent) => blockOrder.get(e.endTimeBlockId)!;

// Stable order within a slot. Ties (two devices adding at once, same sortOrder) break on id.
export function eventsStartingAt(timeBlockId: string, actor: ActorCategory): TimelineEvent[] {
  return events
    .filter((e) => e.actor === actor && e.startTimeBlockId === timeBlockId)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
}

// Slots an event may end at, within its section. Multi-slot events may cover slots that
// hold single-slot events (those render in a lane beside it) but never another
// multi-slot event. Overlaps can still arrive via sync; the timeline tolerates them.
export function allowedEndBlocks(e: TimelineEvent): TimeBlock[] {
  const start = timeBlocks.find((t) => t.id === e.startTimeBlockId)!;
  const spans = events.filter((o) => o.actor === e.actor && o.id !== e.id && startOf(o) !== endOf(o));
  const coveredBySpan = (order: number) => spans.some((o) => startOf(o) <= order && order <= endOf(o));
  if (coveredBySpan(start.sortOrder)) return [start];
  const result: TimeBlock[] = [];
  for (const t of timeBlocks) {
    if (t.sectionId !== start.sectionId || t.sortOrder < start.sortOrder) continue;
    if (coveredBySpan(t.sortOrder)) break;
    result.push(t);
  }
  return result;
}

export function addEvent(startTimeBlockId: string, actor: ActorCategory): string {
  const sortOrder = Math.max(-1, ...eventsStartingAt(startTimeBlockId, actor).map((e) => e.sortOrder)) + 1;
  const { id } = write((o) =>
    db.insert(
      "event",
      { startTimeBlockId: asId(startTimeBlockId), endTimeBlockId: asId(startTimeBlockId), actor, category: null, description: "", isFiller: sqliteFalse, sortOrder: n(sortOrder) },
      o,
    ),
  );
  events = [...events, { id, startTimeBlockId, endTimeBlockId: startTimeBlockId, actor, category: null, description: "", isFiller: false, sortOrder }];
  notify();
  return id;
}

export function updateEvent(id: string, patch: Partial<Omit<TimelineEvent, "id">>): void {
  events = events.map((e) => (e.id === id ? { ...e, ...patch } : e));
  notify();
  const { startTimeBlockId, endTimeBlockId, isFiller, sortOrder, ...rest } = patch;
  write((o) =>
    db.update(
      "event",
      {
        id: asId<EventId>(id),
        ...rest,
        ...(startTimeBlockId && { startTimeBlockId: asId(startTimeBlockId) }),
        ...(endTimeBlockId && { endTimeBlockId: asId(endTimeBlockId) }),
        ...(isFiller != null && { isFiller: isFiller ? sqliteTrue : sqliteFalse }),
        ...(sortOrder != null && { sortOrder: n(sortOrder) }),
      },
      o,
    ),
  );
}

/** Soft-deletes the event together with its action items and images. */
export function deleteEvent(id: string): void {
  const items = actionItems.filter((a) => a.eventId === id);
  const images = attachments.filter((a) => a.eventId === id);
  events = events.filter((e) => e.id !== id);
  actionItems = actionItems.filter((a) => a.eventId !== id);
  attachments = attachments.filter((a) => a.eventId !== id);
  notify();
  write((o) => db.update("event", { id: asId(id), isDeleted: sqliteTrue }, o));
  for (const a of items) write((o) => db.update("actionItem", { id: asId(a.id), isDeleted: sqliteTrue }, o));
  for (const a of images) write((o) => db.update("attachment", { id: asId(a.id), isDeleted: sqliteTrue }, o));
}

// ---------- Attachments ----------

export function attachmentsForEvent(eventId: string): Attachment[] {
  return attachments.filter((a) => a.eventId === eventId);
}

/** Throws if the image is over Evolu's per-change limit (src/image.ts keeps it under). */
export function addAttachment(a: Omit<Attachment, "id">): void {
  const values = { eventId: asId<EventId>(a.eventId), name: a.name, dataUrl: a.dataUrl, width: n(a.width), height: n(a.height) };
  if (db.getMutationSize("attachment", values) > maxMutationSize) throw new Error("Image too large to sync");
  const { id } = write((o) => db.insert("attachment", values, o));
  attachments = [...attachments, { ...a, id }];
  notify();
}

export function deleteAttachment(id: string): void {
  attachments = attachments.filter((a) => a.id !== id);
  notify();
  write((o) => db.update("attachment", { id: asId(id), isDeleted: sqliteTrue }, o));
}

// ---------- Action items ----------

const listeners = new Set<() => void>();
export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const notify = () => listeners.forEach((fn) => fn());

export function itemsForEvent(eventId: string, phase?: ActionItemPhase): ActionItem[] {
  return actionItems
    .filter((a) => a.eventId === eventId && (!phase || a.phase === phase))
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

/** All prep items whose event still exists (orphans from a concurrent delete are skipped). */
export function prepItems(): ActionItem[] {
  const live = new Set(events.map((e) => e.id));
  return actionItems.filter((a) => a.phase === "prep" && live.has(a.eventId)).sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getActionItem(id: string): ActionItem | undefined {
  return actionItems.find((a) => a.id === id);
}

export function addActionItem(eventId: string, phase: ActionItemPhase): string {
  const sortOrder = Math.max(-1, ...itemsForEvent(eventId).map((a) => a.sortOrder)) + 1;
  const { id } = write((o) =>
    db.insert(
      "actionItem",
      {
        eventId: asId<EventId>(eventId),
        text: "",
        sortOrder: n(sortOrder),
        phase,
        status: "open",
        signedOffBy: "",
        resolutionType: "text",
        resolutionText: "",
        resolutionTable: EMPTY_TABLE,
      },
      o,
    ),
  );
  actionItems = [
    ...actionItems,
    {
      id,
      eventId,
      text: "",
      sortOrder,
      phase,
      status: "open",
      signedOffBy: "",
      resolvedAt: null,
      resolutionType: "text",
      resolutionText: "",
      resolutionTable: { columns: ["Column 1"], rows: [[""]] },
    },
  ];
  notify();
  return id;
}

export function updateActionItem(id: string, patch: Partial<Omit<ActionItem, "id" | "eventId">>): void {
  const item = actionItems.find((a) => a.id === id);
  if (!item) return;
  if (patch.status && patch.status !== item.status) {
    patch = { ...patch, resolvedAt: patch.status === "resolved" ? new Date().toISOString() : null };
  }
  Object.assign(item, patch); // in place: rows rendered before a quiet save still hold this object
  notify();
  const { resolutionTable, sortOrder, resolvedAt, ...rest } = patch;
  write((o) =>
    db.update(
      "actionItem",
      {
        id: asId(id),
        ...rest,
        ...(resolutionTable && { resolutionTable: resolutionTableToJson(resolutionTable) }),
        ...(sortOrder != null && { sortOrder: n(sortOrder) }),
        ...(resolvedAt !== undefined && { resolvedAt: resolvedAt as never }),
      },
      o,
    ),
  );
}

export function deleteActionItem(id: string): void {
  actionItems = actionItems.filter((a) => a.id !== id);
  notify();
  write((o) => db.update("actionItem", { id: asId(id), isDeleted: sqliteTrue }, o));
}
