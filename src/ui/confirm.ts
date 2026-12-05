// In-page replacement for confirm()/alert(), which sandboxed viewers (e.g. the shared
// artifact link) block: there, confirm() returns false and deletes would silently do nothing.
import { h } from "./dom";

const dialog = h("dialog", { class: "confirm" });
document.body.append(dialog);

/** Resolves true on OK. With `cancelLabel` null it's a plain notice (alert). */
export function ask(message: string, okLabel = "OK", cancelLabel: string | null = "Cancel", danger = false): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (ok: boolean) => {
      dialog.onclose = null;
      dialog.close();
      resolve(ok);
    };
    dialog.replaceChildren(
      h("p", {}, message),
      h(
        "div",
        { class: "confirm-actions" },
        cancelLabel && h("button", { class: "btn", onClick: () => done(false) }, cancelLabel),
        h("button", { class: `btn primary${danger ? " danger-fill" : ""}`, onClick: () => done(true) }, okLabel),
      ),
    );
    dialog.onclose = () => resolve(false); // Escape
    dialog.showModal();
    dialog.querySelector<HTMLButtonElement>(".primary")!.focus();
  });
}

export const confirmDelete = (message: string) => ask(message, "Delete", "Cancel", true);
export const notice = (message: string) => ask(message, "OK", null).then(() => undefined);
