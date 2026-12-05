export const ACTORS = [
  { key: "bride", label: "Bride" },
  { key: "groom", label: "Groom" },
  { key: "family", label: "Family & Bridal Party" },
  { key: "friends", label: "Friends" },
  { key: "vendors", label: "Vendors & Venue" },
  { key: "florist", label: "Florist" },
] as const;
export type ActorCategory = (typeof ACTORS)[number]["key"];

export type ActionItemPhase = "day_of" | "prep";
export type ActionItemStatus = "open" | "resolved";
export type ResolutionType = "text" | "table";
export interface ResolutionTable {
  columns: string[];
  rows: string[][];
}

// Shape of src/seed/seed-data.json (written by scripts/generate-seed.ts).
export interface SeedData {
  categories: { label: string; color: string }[];
  sections: { key: string; name: string; sortOrder: number }[];
  timeBlocks: { key: string; sectionKey: string; label: string; startMinutes: number; sortOrder: number }[];
  events: {
    key: string;
    startTimeBlockKey: string;
    endTimeBlockKey: string;
    actor: ActorCategory;
    category: string | null;
    description: string;
    isFiller: boolean;
  }[];
  actionItems: { key: string; eventKey: string; text: string; sortOrder: number }[];
}
