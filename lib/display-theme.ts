/** סגנון = פריסה ומבנה. פלטה = צבעים בלבד, בלי לשנות את הקיימים. */

export const DISPLAY_STYLES = [
  "classic",
  "modern",
  "minimal",
  "veryBold",
  "atikYomin"
] as const;

export type DisplayStyle = (typeof DISPLAY_STYLES)[number];

export const DISPLAY_PALETTES = [
  { id: "inkIvory", label: "דיו ושנהב" },
  { id: "azureGold", label: "כחול וזהב" },
  { id: "classicBurgundy", label: "בורדו קלאסי" },
  { id: "antiqueBlue", label: "כחול עתיק" },
  { id: "antiqueRed", label: "אדום עתיק" }
] as const;

export type DisplayPalette = (typeof DISPLAY_PALETTES)[number]["id"];

export const DEFAULT_DISPLAY_PALETTE: DisplayPalette = "inkIvory";

const VERY_BOLD_PALETTE_IDS: DisplayPalette[] = ["inkIvory", "azureGold", "classicBurgundy"];
const ATIK_YOMIN_PALETTE_IDS: DisplayPalette[] = ["antiqueBlue", "antiqueRed"];

export const DISPLAY_STYLE_LABELS: Record<DisplayStyle, string> = {
  classic: "קלאסי",
  modern: "מודרני",
  minimal: "מינימלי",
  veryBold: "קוביות גדולות וכתב בולט",
  atikYomin: "עתיק יומין (עמודים ווילון)"
};

export function isDisplayStyle(value: string | null | undefined): value is DisplayStyle {
  return DISPLAY_STYLES.includes(value as DisplayStyle);
}

export function isDisplayPalette(value: string | null | undefined): value is DisplayPalette {
  return DISPLAY_PALETTES.some((item) => item.id === value);
}

/** אילו סגנונות קוראים פלטה. בהמשך אפשר להדליק גם לאחרים בלי לשנות פריסה. */
export function styleUsesPalettes(style: DisplayStyle): boolean {
  return style === "veryBold" || style === "atikYomin";
}

export function palettesForStyle(style: DisplayStyle): Array<(typeof DISPLAY_PALETTES)[number]> {
  const ids =
    style === "veryBold" ? VERY_BOLD_PALETTE_IDS : style === "atikYomin" ? ATIK_YOMIN_PALETTE_IDS : [];
  return DISPLAY_PALETTES.filter((item) => ids.includes(item.id));
}

export function defaultPaletteForStyle(style: DisplayStyle): DisplayPalette {
  if (style === "atikYomin") return "antiqueBlue";
  return DEFAULT_DISPLAY_PALETTE;
}

export function resolveDisplayPalette(style: DisplayStyle, raw?: string | null): DisplayPalette {
  if (!styleUsesPalettes(style)) return DEFAULT_DISPLAY_PALETTE;
  const allowed = palettesForStyle(style);
  return allowed.some((item) => item.id === raw) ? (raw as DisplayPalette) : defaultPaletteForStyle(style);
}

export function normalizeDisplayStyle(raw?: string | null): DisplayStyle {
  return isDisplayStyle(raw) ? raw : "classic";
}
