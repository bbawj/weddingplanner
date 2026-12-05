import "./ui/styles.css";
import { initStore, subscribe } from "./store";
import { registerServiceWorker } from "./ui/install-hint";

const app = document.querySelector<HTMLDivElement>("#app")!;

async function main(): Promise<void> {
  app.textContent = "Loading…";
  await initStore();
  // UI modules read store data at import time (e.g. the time-block lookup), so load them after.
  const [{ mobileQuery, renderTimeline }, { renderChecklist }, { openEventModal }] = await Promise.all([
    import("./ui/timeline-view"),
    import("./ui/checklist-view"),
    import("./ui/event-modal"),
  ]);

  let view: "timeline" | "prep" = "timeline";
  const show = (v: typeof view) => {
    view = v;
    draw();
  };
  const draw = () =>
    view === "prep"
      ? renderChecklist(app, openEventModal, () => show("timeline"))
      : renderTimeline(app, openEventModal, () => show("prep"));
  subscribe(draw);
  mobileQuery.addEventListener("change", draw);
  draw();
}

registerServiceWorker();
main().catch((e) => {
  console.error(e);
  app.textContent = `Couldn't open the planner's database: ${e instanceof Error ? e.message : e}`;
});
