import { addAttachment, attachmentsForEvent, deleteAttachment, type Attachment } from "../store";
import { resizeImage } from "../image";
import { h } from "./dom";
import { confirmDelete, notice } from "./confirm";

// Full-size viewer, stacked above the event modal.
const lightbox = h("dialog", { class: "lightbox" });
document.body.append(lightbox);
lightbox.addEventListener("click", () => lightbox.close());

function openLightbox(a: Attachment): void {
  lightbox.replaceChildren(h("img", { src: a.dataUrl, alt: a.name }), h("div", { class: "lightbox-name" }, a.name));
  lightbox.showModal();
}

async function upload(eventId: string, files: FileList | null): Promise<void> {
  for (const file of Array.from(files ?? [])) {
    try {
      addAttachment({ eventId, name: file.name, ...(await resizeImage(file)) });
    } catch {
      await notice(`Couldn't add "${file.name}". Try a JPEG or PNG, or a smaller image.`);
    }
  }
}

export function renderAttachments(eventId: string): HTMLElement {
  const items = attachmentsForEvent(eventId);
  const input = h("input", {
    type: "file",
    accept: "image/*",
    multiple: true,
    hidden: true,
    onChange: (ev: Event) => upload(eventId, (ev.target as HTMLInputElement).files),
  });

  return h(
    "section",
    { class: "phase attachments" },
    h("h3", {}, "Attachments", h("span", { class: "muted" }, ` — ${items.length || "no"} image${items.length === 1 ? "" : "s"}`)),
    items.length > 0 &&
      h(
        "div",
        { class: "thumbs" },
        ...items.map((a) =>
          h(
            "figure",
            { class: "thumb", title: a.name },
            h("img", { src: a.dataUrl, alt: a.name, onClick: () => openLightbox(a) }),
            h("button", {
              class: "thumb-del",
              title: "Remove image",
              onClick: async () => (await confirmDelete(`Remove "${a.name}"?`)) && deleteAttachment(a.id),
            }, "×"),
          ),
        ),
      ),
    input,
    h("button", { class: "add", onClick: () => input.click() }, "+ Add images"),
  );
}
