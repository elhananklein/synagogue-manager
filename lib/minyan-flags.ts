/** שם פנימי/ריק למניין ברירת־מחדל לפני שהגבאי נתן שם. */
export const UNNAMED_MINYAN_PLACEHOLDER = "";

export function isUnnamedMinyanName(name: string | null | undefined) {
  return !String(name ?? "").trim();
}

export function displayMinyanName(
  name: string | null | undefined,
  opts?: { isUnnamed?: boolean; synagogueName?: string | null; fallback?: string }
) {
  if (opts?.isUnnamed || isUnnamedMinyanName(name)) {
    return opts?.synagogueName?.trim() || opts?.fallback || "בית הכנסת";
  }
  return String(name).trim();
}

export type MinyanFlagFields = {
  isUnnamed?: boolean;
  isHub?: boolean;
};
