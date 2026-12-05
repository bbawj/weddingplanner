// Opens the Evolu database for this device's AppOwner (spike results: plan step 2).
import {
  AppName,
  createEvoluApp,
  Mnemonic,
  mnemonicToOwnerSecret,
  WebSocketUrl,
  type AppOwnerEvolu,
} from "@evolu/common";
import { createEvoluDeps, createRun } from "@evolu/web";
import { Schema } from "./schema";

export type Db = AppOwnerEvolu<typeof Schema>;

/** Evolu's free test relay. Swap for a self-hosted relay if it becomes unreliable. */
export const RELAY_URL = "wss://free.evoluhq.com/";

// Dev builds only: `?relay=ws://localhost:1234/` points sync elsewhere, so tests can cut the
// connection through a local proxy. Production ignores it (a crafted link can't redirect sync).
const relayOverride = import.meta.env.DEV ? new URLSearchParams(location.search).get("relay") : null;
export const relayUrl = relayOverride ?? RELAY_URL;

const run = createRun(createEvoluDeps());
const app = await run.orThrow(
  createEvoluApp(Schema, {
    appName: AppName.orThrow("WeddingPlanner"),
    auth: { type: "InstantStart" },
    createFirstAppOwner: true,
    transports: [{ type: "WebSocket", url: WebSocketUrl.orThrow(relayUrl) }],
  }),
);

export async function openDb(): Promise<Db> {
  const current = app.current.get();
  if (!current) throw new Error("No owner open on this device");
  return current.evolu;
}

// ---------- Sync status ----------

export type SyncStatus = "connecting" | "connected" | "offline";

/** State of the connection to the relay, as the shared worker reports it. */
export function syncStatus(): SyncStatus {
  const state = run.deps.syncState.get();
  const conns = (state?.transports ?? []).map((t) => t.connection.type);
  if (conns.includes("Open")) return "connected";
  if (conns.length === 0 || conns.includes("Connecting")) return "connecting";
  return "offline";
}
export const onSyncStatus = (fn: () => void): (() => void) => run.deps.syncState.subscribe(fn);

// ---------- Owner / linking ----------

// Events and action items are seeded only on the device that created the owner. A linked
// device must not seed them: its seed writes would be newer than the other device's edits
// and win every field-level conflict once the two sync.
const seededKey = (ownerId: string) => `weddingplanner:seeded:${ownerId}`;
export const isSeeded = (ownerId: string) => localStorage.getItem(seededKey(ownerId)) !== null;
export const markSeeded = (ownerId: string) => localStorage.setItem(seededKey(ownerId), new Date().toISOString());

/** This device's owner's 24 words: whoever has them can read and edit the planner. */
export const ownerMnemonic = (): string | null => app.current.get()?.appOwner.mnemonic ?? null;

/** "NotPersisted" in e.g. Safari private browsing: unsynced edits are lost when the tab closes. */
export const devicePersistence = async () => (await openDb()).devicePersistence;

/** Normalises pasted words (case, spacing, line breaks); null if they aren't a valid mnemonic. */
export function parseMnemonic(words: string): Mnemonic | null {
  const result = Mnemonic.fromUnknown(words.trim().toLowerCase().split(/\s+/).join(" "));
  return result.ok ? result.value : null;
}

/** Switch this device to another device's owner (its 24-word mnemonic), then reload. */
export async function linkDevice(mnemonic: Mnemonic): Promise<void> {
  const added = await app.add(mnemonicToOwnerSecret(mnemonic));
  if (!added.ok) throw new Error(`Couldn't link: ${added.error.type}`);
  markSeeded(added.value);
  location.reload(); // reopens with the newly added (most recently opened) owner
}
