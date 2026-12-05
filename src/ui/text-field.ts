// Text inputs save after a typing pause or when the field loses focus, not per keystroke
// (each save becomes a synced change once Evolu is in). Saves are "quiet": the modal
// skips re-rendering for them, since the field already shows the typed text, and
// rebuilding the DOM mid-click would swallow the click.
const PAUSE_MS = 600;

const pending = new Map<string, () => void>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
let quiet = false;

export const isQuietSave = () => quiet;

/** Event props for an <input>/<textarea>; `key` must be unique per field. */
export function textField(key: string, save: (value: string) => void): Record<string, unknown> {
  const run = (value: string) => {
    clearTimeout(timers.get(key));
    timers.delete(key);
    pending.delete(key);
    quiet = true;
    try {
      save(value);
    } finally {
      quiet = false;
    }
  };
  return {
    onInput: (ev: Event) => {
      const value = (ev.target as HTMLInputElement).value;
      pending.set(key, () => run(value));
      clearTimeout(timers.get(key));
      timers.set(key, setTimeout(() => run(value), PAUSE_MS));
    },
    onBlur: () => pending.get(key)?.(),
  };
}

/** Save everything typed but not yet saved. Call before re-rendering or closing. */
export function flushPending(): void {
  for (const save of [...pending.values()]) save();
}

addEventListener("pagehide", flushPending);
