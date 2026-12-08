import { createHash } from "crypto";
import { readFile } from "fs/promises";
import path from "path";

export type PendingUpdateItem = {
  id: string;
  text: string;
};

export type PendingSystemUpdate = {
  title: string;
  summary: string;
  body: string;
  actionItems: string;
  items: PendingUpdateItem[];
  sourceHash: string;
  hasContent: boolean;
};

type PendingFile = {
  title?: string;
  summary?: string;
  body?: string;
  actionItems?: string;
  items?: Array<{ id?: string; text?: string } | string>;
};

function pendingPath() {
  return path.join(process.cwd(), "content", "system-updates", "pending.json");
}

function normalizeItems(raw: PendingFile["items"]): PendingUpdateItem[] {
  if (!Array.isArray(raw)) return [];
  const out: PendingUpdateItem[] = [];
  for (const entry of raw) {
    if (typeof entry === "string") {
      const text = entry.trim();
      if (text) out.push({ id: createHash("sha1").update(text).digest("hex").slice(0, 10), text });
      continue;
    }
    const text = String(entry?.text ?? "").trim();
    if (!text) continue;
    const id = String(entry?.id ?? "").trim() || createHash("sha1").update(text).digest("hex").slice(0, 10);
    out.push({ id, text });
  }
  return out;
}

function bodyFromItems(items: PendingUpdateItem[], fallbackBody: string) {
  if (items.length) return items.map((item) => `• ${item.text}`).join("\n");
  return fallbackBody.trim();
}

export function hashPendingContent(input: {
  title: string;
  summary: string;
  body: string;
  actionItems: string;
}) {
  const canonical = [input.title, input.summary, input.body, input.actionItems].join("\n---\n");
  return createHash("sha256").update(canonical).digest("hex");
}

/** קורא את טיוטת העדכון שנצברה בריפו (content/system-updates/pending.json) */
export async function readPendingSystemUpdate(): Promise<PendingSystemUpdate> {
  const empty: PendingSystemUpdate = {
    title: "",
    summary: "",
    body: "",
    actionItems: "",
    items: [],
    sourceHash: "",
    hasContent: false
  };

  try {
    const raw = await readFile(pendingPath(), "utf8");
    const parsed = JSON.parse(raw) as PendingFile;
    const items = normalizeItems(parsed.items);
    const title = String(parsed.title ?? "").trim();
    const summary = String(parsed.summary ?? "").trim();
    const actionItems = String(parsed.actionItems ?? "").trim();
    const body = bodyFromItems(items, String(parsed.body ?? ""));
    const sourceHash = hashPendingContent({ title, summary, body, actionItems });
    const hasContent = Boolean(title && (body || items.length));
    return { title, summary, body, actionItems, items, sourceHash, hasContent };
  } catch {
    return empty;
  }
}
