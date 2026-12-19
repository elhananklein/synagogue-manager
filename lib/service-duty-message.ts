import { serviceDutyMessagePhrase, type ServiceDutyRoleKey } from "@/lib/service-duty-roles";
import { normalizePhone } from "@/lib/congregant-types";

export const SERVICE_DUTY_MESSAGE_TEMPLATE_MAX = 600;

export const DEFAULT_SERVICE_DUTY_MESSAGE_TEMPLATE = [
  "שלום {שם},",
  "השבת הינך {תפקיד}.",
  "במידה ואתה לא יכול — נא השב בהודעה חוזרת.",
  "תודה, הגבאים."
].join("\n");

export const SERVICE_DUTY_MESSAGE_PLACEHOLDERS = [
  { token: "{שם}", label: "שם פרטי של התורן" },
  { token: "{תפקיד}", label: "חזן קבלת שבת / שחרית / מוסף / קורא בתורה / שר אנעים זמירות" },
  { token: "{פרשה}", label: "פרשת השבת" },
  { token: "{תאריך}", label: "תאריך עברי" }
] as const;

export function resolveServiceDutyMessageTemplate(template: string | null | undefined) {
  const text = String(template ?? "").trim();
  return text || DEFAULT_SERVICE_DUTY_MESSAGE_TEMPLATE;
}

export function renderServiceDutyMessage(
  template: string | null | undefined,
  values: {
    firstName: string;
    roleKey: ServiceDutyRoleKey;
    parashaLabel?: string;
    hebrewDateLabel?: string;
  }
) {
  const replacements: Record<string, string> = {
    "{שם}": values.firstName.trim() || "תורן",
    "{תפקיד}": serviceDutyMessagePhrase(values.roleKey),
    "{פרשה}": (values.parashaLabel ?? "").trim(),
    "{תאריך}": (values.hebrewDateLabel ?? "").trim()
  };
  let text = resolveServiceDutyMessageTemplate(template);
  for (const [token, value] of Object.entries(replacements)) {
    text = text.split(token).join(value);
  }
  return text.trim();
}

export function whatsappLink(phone: string, text: string) {
  const digits = normalizePhone(phone).replace(/\D/g, "");
  if (!digits) return null;
  let intl = digits;
  if (intl.startsWith("0")) intl = `972${intl.slice(1)}`;
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
}
