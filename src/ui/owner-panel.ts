// "Sync & devices": connection status, this planner's 24 words, and linking this device to
// another device's planner. The status button updates itself, without redrawing the page.
import {
  devicePersistence,
  linkDevice,
  onSyncStatus,
  ownerMnemonic,
  parseMnemonic,
  plannerCode,
  syncError,
  syncStatus,
  type SyncStatus,
} from "../db/client";
import { ask } from "./confirm";
import { h } from "./dom";
import { inIosBrowser } from "./install-hint";

const LABEL: Record<SyncStatus, string> = { synced: "Synced", syncing: "Syncing…", offline: "Offline", error: "Sync error" };
const DETAIL: Record<SyncStatus, string> = {
  synced: " Synced. Everything on this device is backed up, and changes from linked devices have arrived.",
  syncing: " Syncing changes with the relay…",
  offline: " Offline. Changes are saved on this device and sync when you're back online.",
  error: " Sync problem. Changes are saved on this device; syncing will retry.",
};

const buttons = new Set<HTMLElement>();
const paint = (b: HTMLElement) => {
  const s = syncStatus();
  b.className = `sync-btn ${s}`;
  b.textContent = `● ${LABEL[s]} · ${plannerCode()}`;
};
onSyncStatus(() => {
  for (const b of buttons) b.isConnected ? paint(b) : buttons.delete(b);
  if (dialog.open) renderStatus();
});

/** Status button that opens the panel. */
export function syncButton(): HTMLElement {
  const b = h("button", { title: "Sync & devices", onClick: openOwnerPanel });
  paint(b);
  buttons.add(b);
  return b;
}

const dialog = h("dialog", { class: "confirm owner-panel" });
document.body.append(dialog);
const status = h("p", { class: "owner-status" });
let notPersisted = false;

function renderStatus(): void {
  const s = syncStatus();
  status.replaceChildren(
    h("span", { class: `sync-dot ${s}` }, "●"),
    DETAIL[s],
    ...(s === "error" ? [h("span", { class: "muted" }, ` (${syncError()})`)] : []),
    h("span", { class: "owner-code" }, " Planner code: ", h("strong", {}, plannerCode()), ". Linked devices show the same code."),
    ...(notPersisted ? [h("strong", { class: "warn" }, " This browser isn't keeping data on this device (private browsing?), so unsynced changes are lost when the tab closes.")] : []),
  );
}

export async function openOwnerPanel(): Promise<void> {
  notPersisted = (await devicePersistence()) === "NotPersisted";
  renderStatus();

  const words = ownerMnemonic() ?? "";
  const reveal = h("div", { class: "owner-words" });
  const showWords = () =>
    reveal.replaceChildren(
      h("textarea", { readOnly: true, rows: 6, value: words, class: "words", onFocus: (ev: Event) => (ev.target as HTMLTextAreaElement).select() }),
      h("button", { class: "btn", onClick: () => navigator.clipboard?.writeText(words) }, "Copy"),
    );
  reveal.append(h("button", { class: "btn", onClick: showWords }, "Show this planner's 24 words"));

  const paste = h("textarea", { rows: 3, class: "words", placeholder: "Paste the 24 words from the other device", autocomplete: "off", autocapitalize: "off" });
  const error = h("p", { class: "owner-error" });
  const link = async () => {
    const mnemonic = parseMnemonic((paste as HTMLTextAreaElement).value);
    if (!mnemonic) return void (error.textContent = "Those aren't 24 valid words. Check for typos or missing words.");
    if (mnemonic === words) return void (error.textContent = "That's this device's own planner.");
    const ok = await ask(
      "Switch this device to the other device's planner? Anything entered only on this device won't carry over.",
      "Link this device",
    );
    if (!ok) return;
    error.textContent = "Linking…";
    await linkDevice(mnemonic).catch((e) => (error.textContent = e instanceof Error ? e.message : String(e)));
  };

  dialog.replaceChildren(
    h("h3", {}, "Sync & devices"),
    status,
    h("h4", {}, "Add another phone"),
    h("p", { class: "muted" }, "On the other phone, open this planner, tap the sync button, and paste these words. Anyone with them can see and edit the planner, so share them privately."),
    reveal,
    h("h4", {}, "Use another device's planner"),
    ...(inIosBrowser
      ? [h("p", { class: "owner-error" }, "On iPhone, add this planner to the Home Screen first and link from there: Safari and the Home Screen app keep separate data.")]
      : []),
    paste,
    error,
    h(
      "div",
      { class: "confirm-actions" },
      h("button", { class: "btn", onClick: () => dialog.close() }, "Close"),
      h("button", { class: "btn primary link-device", onClick: link }, "Link this device"),
    ),
  );
  dialog.showModal();
}
