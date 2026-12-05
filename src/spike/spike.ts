// Step 2 spike: verifies the Evolu behaviours the plan depends on. Throwaway; not part of the app.
import {
  AppName,
  createEvoluApp,
  createIdFromString,
  createQueryBuilder,
  id,
  maxMutationSize,
  Mnemonic,
  mnemonicToOwnerSecret,
  NonNegativeInt,
  nullOr,
  sqliteTrue,
  String,
} from "@evolu/common";
import { createEvoluDeps, createRun } from "@evolu/web";

const SectionId = id("Section");
const Schema = {
  section: { id: SectionId, name: String, sortOrder: NonNegativeInt },
  attachment: { id: id("Attachment"), name: String, dataUrl: String },
  note: { id: id("Note"), text: String, author: nullOr(String) },
};

const $ = (s: string) => document.getElementById(s)!;
const logLines: string[] = [];
const log = (...a: unknown[]) => {
  const line = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ");
  logLines.push(line);
  $("log").textContent = logLines.join("\n");
  console.log("[spike]", line);
};

const run = createRun(createEvoluDeps());
const app = await run.orThrow(
  createEvoluApp(Schema, {
    appName: AppName.orThrow("WeddingSpike"),
    auth: { type: "InstantStart" },
    createFirstAppOwner: true,
    // transports omitted -> Evolu's default relay, wss://free.evoluhq.com/
  }),
);
const current = app.current.get();
if (!current) throw new Error("no AppOwner open");
const evolu = await current.evolu;
const owner = evolu.appOwner;
$("owner").textContent = owner.id;
$("mnemonic").textContent = owner.mnemonic ?? "(none)";
log("booted", { name: evolu.name, persistence: await evolu.devicePersistence, crossOriginIsolated, maxMutationSize });

run.deps.syncState.subscribe(() => {
  const s = run.deps.syncState.get();
  if (s) log("sync", s.transports.map((t) => [t.label, t.connection.type]));
});

const q = createQueryBuilder(Schema);
const sections = q((db) => db.selectFrom("section").selectAll());
const notes = q((db) => db.selectFrom("note").select(["id", "text", "author"]).where("isDeleted", "is not", sqliteTrue).orderBy("createdAt"));

const drawNotes = () => ($("notes").textContent = evolu.getQueryRows(notes).map((n) => `• ${n.text}`).join("\n"));
evolu.subscribeQuery(notes)(drawNotes);
await evolu.loadQuery(notes);
drawNotes();

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const save = (fn: (onSuccess: () => void) => void) => new Promise<void>((r) => fn(r));

async function runChecks() {
  const results: Record<string, unknown> = {};
  const secId = SectionId.orThrow(createIdFromString("sec:spike", owner.id));

  // 1. Same deterministic id upserted 3x -> exactly one row.
  for (let i = 0; i < 3; i++) await save((onSuccess) => evolu.upsert("section", { id: secId, name: "Seed name", sortOrder: NonNegativeInt.orThrow(0) }, { onSuccess }));
  const rows1 = (await evolu.loadQuery(sections)).filter((r) => r.id === secId);
  results.upsertRowCount = rows1.length;

  // 2. A user edit followed by a re-seed upsert: is the edit overwritten?
  await save((onSuccess) => evolu.update("section", { id: secId, name: "User edit" }, { onSuccess }));
  await save((onSuccess) => evolu.upsert("section", { id: secId, name: "Seed name", sortOrder: NonNegativeInt.orThrow(0) }, { onSuccess }));
  results.upsertOverwritesEdit = (await evolu.loadQuery(sections)).find((r) => r.id === secId)?.name === "Seed name";

  // 3. Soft delete: is the row still visible to an unfiltered "does it exist?" query?
  await save((onSuccess) => evolu.update("section", { id: secId, isDeleted: sqliteTrue }, { onSuccess }));
  const del = (await evolu.loadQuery(sections)).find((r) => r.id === secId);
  results.softDeletedRowVisible = !!del;
  results.softDeletedFlag = del?.isDeleted;

  // 4. Row size: ~400 KB data URL (a downscaled photo) should save; ~800 KB should be refused.
  const big = (n: number) => "data:image/jpeg;base64," + "A".repeat(n);
  results.size400k = evolu.getMutationSize("attachment", { name: "a.jpg", dataUrl: big(400_000) });
  try {
    await save((onSuccess) => evolu.insert("attachment", { name: "a.jpg", dataUrl: big(400_000) }, { onSuccess }));
    results.insert400k = "saved";
  } catch (e) {
    results.insert400k = `threw: ${e}`;
  }
  try {
    evolu.insert("attachment", { name: "b.jpg", dataUrl: big(800_000) });
    results.insert800k = "saved (unexpected)";
  } catch (e) {
    results.insert800k = `threw: ${(e as Error).message?.slice(0, 80)}`;
  }

  log("checks", results);
  return results;
}

async function restore(words: string) {
  const mnemonic = Mnemonic.orThrow(words.trim());
  const added = await app.add(mnemonicToOwnerSecret(mnemonic));
  log("restore", added.ok ? { added: added.value } : added.error);
  await wait(200);
  location.reload(); // re-open with the newly added (now most recent) owner
}

const addNote = (text: string) => save((onSuccess) => evolu.insert("note", { text, author: navigator.userAgent.slice(-20) }, { onSuccess }));

$("checks-btn").onclick = () => void runChecks();
$("restore-btn").onclick = () => void restore(($("restore") as HTMLInputElement).value);
$("note-btn").onclick = () => void addNote(($("note") as HTMLInputElement).value);

// Hooks for the automated two-profile test.
Object.assign(window, {
  spike: { ownerId: owner.id, mnemonic: owner.mnemonic, runChecks, restore, addNote, notes: () => evolu.getQueryRows(notes).map((n) => n.text) },
});
