import { DAILY_LEARNING_CATALOG } from "@/lib/daily-learning-catalog";
import type { HebcalLeyningItem } from "@/lib/haftarah";
import { toHebrewDailyLearningDetail } from "@/lib/hebcal-learning-detail-hebrew";
import { publicFastKind, resolveLiturgicalTiles, resolvePublicFastName } from "@/lib/liturgical-additions";
import { FAST_CATALOG_KEY } from "@/lib/parasha-prayer-catalog";
import { applyOccasionDisplayLabel, erevOccasionTitle, isChagOnDate, isErevShabbatonDate, occasionGreeting, resolveChanukahInfo, weekdayParashaDisplayLabel, weeklyOccasionIso } from "@/lib/sacred-occasion";
import { birkatHashanimLabel, type HaftarahMinhag } from "@/lib/haftarah-minhag";
import { DEFAULT_SCHEDULE_ZMANIM_KEYS, resolveScheduleZmanimKeys, zmanLabelForKey } from "@/lib/zmanim-catalog";
import type { SynagogueZmanimLocation } from "@/lib/display-config";

type HebcalConverterResponse = {
  gy: number;
  gm: number;
  gd: number;
  hy: number;
  hm: string;
  hd: number;
  hebrew: string;
  events?: string[];
};

type HebcalShabbatResponse = {
  items?: Array<{
    title: string;
    hebrew?: string;
    category: string;
    date: string;
  }>;
};

type HebcalZmanimResponse = {
  times?: Record<string, string>;
};

export type DailyLearningLine = {
  id: string;
  /** כותרת בעברית לתצוגה */
  title: string;
  /** מקטע היום לתצוגה — בעברית (מומר ממקור Hebcal/Sefaria). */
  detail: string;
};

export type DisplaySnapshot = {
  hebrewDate: string;
  gregorianDate: string;
  /** פרשת השבת הקרובה, או שם החג כשאין קריאה שבועית */
  parasha: string;
  /** ברכה לאריח במסך הראשי המצומצם: שבת שלום / חג שמח / שנה טובה וכו' */
  occasionGreeting: string | null;
  /** חנוכה (או ערב חנוכה) — שורה ליד הפרשה + סינון מסך חנוכה */
  chanukahText: string | null;
  /** כותרת למסך חנוכה («נר שלישי» / «ערב חנוכה») */
  chanukahScreenTitle: string | null;
  /** כמה נרות להדלקת היום/הלילה בחנוכייה (1–8) */
  chanukahLitCandles: number | null;
  /** היום הוא יום טוב */
  occasionIsChag: boolean;
  candleLighting: string | null;
  havdalah: string | null;
  dafYomi: string;
  /** שורות לימוד יומי מעמוד הלימוד של Hebcal (אותו מקור כמו דף יומי במסך הראשי). */
  dailyLearning: DailyLearningLine[];
  zmanim: Array<{ label: string; time: string }>;
  zmanimSourceTimes: Record<string, string>;
  /** ISO של חצות היום — להסתרת זמני הראשי בשישי אחרי חצות. */
  chatzotIso: string | null;
  /** יום הלכתי של התצוגה (מתגלגל בצאת הכוכבים). */
  liturgicalIso: string;
  /** צאת הכוכבים ליום האזרחי של הזמנים — לרענון כשהיום העברי מתקדם (לא חצות). */
  halachicDayRollIso: string | null;
  rainText: string;
  /** ברכת השנים: אשכנז «ותן ברכה» / ספרד «ברכנו» או «ברך עלינו» */
  blessingText: string;
  omerText: string | null;
  /** מלל מקוצר לאריחי התצוגה, למשל «שלושה עשר יום לעומר». */
  omerShortText: string | null;
  liturgicalTiles: string[];
  /** צום ציבורי — שעות תחילה וסיום (לא יום כיפור). */
  fastName: string | null;
  fastStart: string | null;
  fastEnd: string | null;
  /** תוספת תפילה: "יעלה ויבוא" (ר"ח / חוה"מ) או שם הרגל (פסח / שבועות / סוכות). */
  amidahAdditionText: string | null;
  /** שבת מברכין + שם החודש (כשהיום הוא שבת מברכין לפי Hebcal). */
  shabbatMevarchimText: string | null;
  sourceEvents: string[];
  /** מפתח לקטלוג תפילות: פרשה או חול המועד פסח/סוכות */
  parashaCatalogKey: string;
  /** הפטרת שבת הקרובה — ממולא ב־build-display-view לפי מנהג המניין */
  haftarah?: { name: string | null; source: string; mincha?: string | null } | null;
};

export type DisplaySnapshotOptions = {
  /** כשמושך צילום ליום אחר (למשל מחר) בלי צורך בלימוד יומי — חוסך בקשת רשת */
  omitDailyLearning?: boolean;
  /**
   * לנעילת התאריך האזרחי — בלי גלגול הלכתי אחרי צאת הכוכבים.
   * לשימוש בשליפות עזר (שישי/שבת של הלוח, מחר, וכו') כדי לא לאבד כניסה/יציאה.
   */
  lockCivilIso?: boolean;
  /** מיקום ומנהג לחישוב זמנים; ריק => ירושלים (תאימות לאחור) */
  location?: SynagogueZmanimLocation;
  /** נוסח המניין — מניע הפטרה וברכת השנים */
  haftarahMinhag?: HaftarahMinhag;
};

/** בונה מקטע geo לכתובות Hebcal — נקודה מדויקת אם יש קואורדינטות, אחרת ירושלים. */
function buildHebcalGeoQuery(location?: SynagogueZmanimLocation): string {
  if (location && location.latitude != null && location.longitude != null) {
    const tzid = encodeURIComponent(location.timezone?.trim() || "Asia/Jerusalem");
    const base = `geo=pos&latitude=${location.latitude}&longitude=${location.longitude}&tzid=${tzid}`;
    return location.elevation != null
      ? `${base}&elev=${Math.round(location.elevation)}&ue=on`
      : base;
  }
  return "geo=city&city=IL-Jerusalem";
}

const HEBREW_MONTHS_WINTER = new Set(["Kislev", "Tevet", "Sh'vat", "Adar", "Adar I", "Adar II"]);
const DAF_YOMI_MASECHTOT_HEBREW: Record<string, string> = {
  Berakhot: "ברכות",
  Shabbat: "שבת",
  Eruvin: "עירובין",
  Pesachim: "פסחים",
  Shekalim: "שקלים",
  Yoma: "יומא",
  Sukkah: "סוכה",
  Beitzah: "ביצה",
  RoshHashanah: "ראש השנה",
  Taanit: "תענית",
  Megillah: "מגילה",
  MoedKatan: "מועד קטן",
  Chagigah: "חגיגה",
  Yevamot: "יבמות",
  Ketubot: "כתובות",
  Nedarim: "נדרים",
  Nazir: "נזיר",
  Sotah: "סוטה",
  Gittin: "גיטין",
  Kiddushin: "קידושין",
  BavaKamma: "בבא קמא",
  BavaMetzia: "בבא מציעא",
  BavaBatra: "בבא בתרא",
  Sanhedrin: "סנהדרין",
  Makkot: "מכות",
  Shevuot: "שבועות",
  AvodahZarah: "עבודה זרה",
  Horayot: "הוריות",
  Zevachim: "זבחים",
  Menachot: "מנחות",
  Chullin: "חולין",
  Bekhorot: "בכורות",
  Arakhin: "ערכין",
  Temurah: "תמורה",
  Keritot: "כריתות",
  Meilah: "מעילה",
  Kinnim: "קינים",
  Tamid: "תמיד",
  Middot: "מידות",
  Niddah: "נידה"
};

export function formatHmTime(iso: string) {
  const date = new Date(iso);
  return new Intl.DateTimeFormat("he-IL", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jerusalem"
  }).format(date);
}

/**
 * בונה שורות זמנים לתצוגה מתוך זמני המקור של Hebcal, לפי מפתחות נבחרים.
 * הסדר נקבע ע"י קטלוג הזמנים; מפתחות ללא ערך מסוננים החוצה.
 */
export function buildZmanimRows(
  sourceTimes: Record<string, string>,
  keys: string[] | null | undefined
): Array<{ label: string; time: string }> {
  return resolveScheduleZmanimKeys(keys)
    .map((key) => {
      const value = sourceTimes[key];
      if (!value) return null;
      return { label: zmanLabelForKey(key), time: formatHmTime(value) };
    })
    .filter((row): row is { label: string; time: string } => Boolean(row));
}

/** שאלת גשמים («ותן טל ומטר» / «ברך עלינו») — בארץ ישראל מז׳ חשוון עד פסח. */
function isRainRequestSeason(hm: string, hd: number) {
  if (hm === "Cheshvan") return hd >= 7;
  if (hm === "Nisan") return hd < 15;
  return HEBREW_MONTHS_WINTER.has(hm);
}

/** הזכרת גשמים («משיב הרוח») — משמיני עצרת עד פסח. */
function isRainMentionSeason(hm: string, hd: number) {
  if (hm === "Tishrei") return hd >= 22;
  if (hm === "Cheshvan") return true;
  return isRainRequestSeason(hm, hd);
}

function stripHebrewNiqqud(text: string) {
  return text.replace(/[\u0591-\u05C7]/g, "");
}

function isParashatReadingEvent(event: string) {
  const plain = stripHebrewNiqqud(event);
  return /^Parashat\s/i.test(event) || /^פרשת\s/.test(plain);
}

function isErevYomTovEvent(event: string) {
  const plain = stripHebrewNiqqud(event);
  return /^Erev\s/i.test(event) || /^ערב\s/.test(plain);
}

function isCholHamoedPesachEvent(event: string) {
  if (/^Pesach\s+(II|III|IV|V|VI)\b/i.test(event)) return true;
  const plain = stripHebrewNiqqud(event);
  if (plain.includes("חול המועד") && plain.includes("פסח")) return true;
  if (/\(CH['’]*M\)/i.test(event) && /^Pesach\b/i.test(event)) return true;
  return false;
}

function isCholHamoedSukkotEvent(event: string) {
  if (/^Sukkot\s+(II|III|IV|V|VI|VII)\b/i.test(event)) return true;
  const plain = stripHebrewNiqqud(event);
  if (plain.includes("חול המועד") && (plain.includes("סוכות") || plain.includes("סכות"))) return true;
  if (/\(CH['’]*M\)/i.test(event) && /^Sukkot\b/i.test(event)) return true;
  return false;
}

function isCholHamoedEvent(event: string) {
  if (/\(CH['’]*M\)/i.test(event)) return true;
  const plain = stripHebrewNiqqud(event);
  if (plain.includes("חול המועד")) return true;
  // ימי חול המועד של פסח/סוכות (כולל חֲמִישׁי/שִׁשִּׁי בלי סימון CH''M ב-Hebcal)
  if (/^Pesach\s+(II|III|IV|V|VI)\b/i.test(event)) return true;
  if (/^Sukkot\s+(II|III|IV|V|VI|VII)\b/i.test(event)) return true;
  return false;
}

/** מפתח לקטלוג מנחה/ערבית: חול המועד או צום אם רלוונטי, אחרת פרשת השבוע. */
export function parashaCatalogLookupKey(events: string[], weeklyParasha: string): string {
  if (events.some(isCholHamoedPesachEvent)) return "חול המועד פסח";
  if (events.some(isCholHamoedSukkotEvent)) return "חול המועד סוכות";
  if (publicFastKind(events)) return FAST_CATALOG_KEY;
  return weeklyParasha;
}

export { FAST_START_LABEL, FAST_END_LABEL } from "@/lib/liturgical-additions";

function clockFromZmanimIso(iso: string | null | undefined): string | null {
  if (!iso) return null;
  return formatHmTime(iso);
}

async function previousSunsetIso(civilIso: string, geoQuery: string): Promise<string | null> {
  const prevIso = addDaysIsoDate(civilIso, -1);
  try {
    const res = await fetch(`https://www.hebcal.com/zmanim?cfg=json&${geoQuery}&date=${prevIso}`, hebcalDisplayFetch);
    if (!res.ok) return null;
    const data = (await res.json()) as HebcalZmanimResponse;
    return data.times?.sunset ?? null;
  } catch {
    return null;
  }
}

function isRoshChodeshEvent(event: string) {
  const plain = stripHebrewNiqqud(event);
  return /Rosh Chodesh/i.test(event) || plain.includes("ראש חודש");
}

/** שמות חודשים באנגלית (Hebcal) → עברית לתצוגה. */
const HEBCAL_MONTH_HE: Record<string, string> = {
  nisan: "ניסן",
  iyar: "אייר",
  iyyar: "אייר",
  sivan: "סיוון",
  tamuz: "תמוז",
  tammuz: "תמוז",
  av: "אב",
  elul: "אלול",
  tishrei: "תשרי",
  cheshvan: "חשוון",
  kislev: "כסלו",
  tevet: "טבת",
  shvat: "שבט",
  "sh'vat": "שבט",
  shevat: "שבט",
  adar: "אדר",
  "adar i": "אדר א׳",
  "adar 1": "אדר א׳",
  "adar ii": "אדר ב׳",
  "adar 2": "אדר ב׳",
  "adar aleph": "אדר א׳",
  "adar bet": "אדר ב׳"
};

function hebrewMonthFromHebcalName(raw: string): string | null {
  const key = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (HEBCAL_MONTH_HE[key]) return HEBCAL_MONTH_HE[key];
  // ניסיון לחלץ חודש עברי שכבר מגיע מ-Hebcal בעברית
  const plain = stripHebrewNiqqud(raw).trim();
  if (/^[א-ת׳'״"\s]+$/.test(plain) && plain.length >= 2) return plain;
  return null;
}

/**
 * שבת מברכין — מהאירועים של יום השבת (לא של שישי).
 * דוגמה Hebcal: "Shabbat Mevarchim Chodesh Nisan"
 */
export function resolveShabbatMevarchimText(events: string[]): string | null {
  for (const event of events) {
    const en = event.match(/Shabbat\s+Mevarchim\s+Chodesh\s+(.+)/i);
    if (en?.[1]) {
      const monthHe = hebrewMonthFromHebcalName(en[1]);
      return monthHe ? `שבת מברכין · חודש ${monthHe}` : "שבת מברכין";
    }
    const plain = stripHebrewNiqqud(event);
    const he = plain.match(/שבת\s+מברכ(?:ים|ין)\s+חודש\s+(.+)/);
    if (he?.[1]) {
      const monthHe = hebrewMonthFromHebcalName(he[1]);
      return monthHe ? `שבת מברכין · חודש ${monthHe}` : "שבת מברכין";
    }
  }
  return null;
}

const REGEL_YOM_TOV_LABELS: Record<string, string> = {
  Pesach: "פסח",
  Shavuot: "שבועות",
  Sukkot: "סוכות"
};

function extractRegelYomTovLabel(events: string[]): string | null {
  for (const event of events) {
    const match = event.match(/^(Pesach|Shavuot|Sukkot)\s+(I|VII)\b/i);
    if (!match) continue;
    return REGEL_YOM_TOV_LABELS[match[1]] ?? null;
  }
  return null;
}

/** תוספת עמידה לתצוגה: יעלה ויבוא (ר"ח / חוה"מ) או שם הרגל בשלושת הרגלים. */
function resolveAmidahAdditionText(events: string[]): string | null {
  const relevant = events.filter((event) => !isParashatReadingEvent(event));

  if (relevant.some(isErevYomTovEvent)) return null;
  if (relevant.some(isCholHamoedEvent)) return "יעלה ויבוא";
  if (relevant.some(isRoshChodeshEvent)) return "יעלה ויבוא";

  return extractRegelYomTovLabel(relevant);
}

const HEBREW_LETTER_GEMATRIA: Record<string, number> = {
  א: 1,
  ב: 2,
  ג: 3,
  ד: 4,
  ה: 5,
  ו: 6,
  ז: 7,
  ח: 8,
  ט: 9,
  י: 10,
  ך: 20,
  כ: 20,
  ל: 30,
  ם: 40,
  מ: 40,
  ן: 50,
  נ: 50,
  ס: 60,
  ע: 70,
  ף: 80,
  פ: 80,
  ץ: 90,
  צ: 90,
  ק: 100,
  ר: 200,
  ש: 300,
  ת: 400
};

function hebrewLettersGematraSum(lettersOnly: string): number {
  let sum = 0;
  for (const ch of lettersOnly) {
    sum += HEBREW_LETTER_GEMATRIA[ch] ?? 0;
  }
  return sum;
}

/** Hebcal: English ordinals / "13. day", Hebrew "כ״ד בעומר", or Lag BaOmer. */
function extractOmerDayFromEvents(events: string[]): number | null {
  for (const raw of events) {
    if (typeof raw !== "string") continue;
    const e = stripHebrewNiqqud(raw).replace(/\u00A0/g, " ").normalize("NFC");
    if (/Lag\s*B['\u2019]?Omer/i.test(e) || /לג\s*בעומר/.test(e)) {
      return 33;
    }

    const en =
      e.match(/(\d+)\s*(?:st|nd|rd|th|\.)?\s+day\s+of\s+the\s+Omer/i) ??
      e.match(/(\d+)\s+day\s+of\s+the\s+Omer/i);
    if (en?.[1]) {
      const day = Number(en[1]);
      if (!Number.isNaN(day) && day >= 1 && day <= 49) return day;
    }

    const he = e.match(/([\u05D0-\u05EA\u05F3\u05F4״"]+)\s*בעומר/);
    if (he?.[1]) {
      const letters = he[1].replace(/[\u05F3\u05F4״"]/g, "");
      const day = hebrewLettersGematraSum(letters);
      if (day >= 1 && day <= 49) return day;
    }

    const omerIdx = e.indexOf("בעומר");
    if (omerIdx > 0) {
      const before = e.slice(0, omerIdx).trimEnd();
      const tail = before.match(/([\u05D0-\u05EA\u05F3\u05F4״"]+)$/);
      if (tail?.[1]) {
        const letters = tail[1].replace(/[\u05F3\u05F4״"]/g, "");
        const day = hebrewLettersGematraSum(letters);
        if (day >= 1 && day <= 49) return day;
      }
    }
  }
  return null;
}

const OMER_ONES = [
  "",
  "אחד",
  "שני",
  "שלושה",
  "ארבעה",
  "חמישה",
  "שישה",
  "שבעה",
  "שמונה",
  "תשעה",
  "עשרה"
] as const;

function omerCardinal(day: number): string {
  if (day >= 1 && day <= 10) return OMER_ONES[day];
  if (day === 11) return "אחד עשר";
  if (day === 12) return "שנים עשר";
  if (day >= 13 && day <= 19) return `${OMER_ONES[day - 10]} עשר`;
  const tens = Math.floor(day / 10) * 10;
  const one = day % 10;
  const tensWord = tens === 20 ? "עשרים" : tens === 30 ? "שלושים" : tens === 40 ? "ארבעים" : "";
  if (one === 0) return tensWord;
  const oneWord = one === 2 ? "שניים" : OMER_ONES[one];
  return `${oneWord} ו${tensWord}`;
}

/** מלל מקוצר לאריחים: «שלושה עשר יום לעומר». */
export function formatOmerShortLabel(day: number): string {
  if (day < 1 || day > 49) return `${day} יום לעומר`;
  if (day === 1) return "יום אחד לעומר";
  if (day <= 10) return `${omerCardinal(day)} ימים לעומר`;
  return `${omerCardinal(day)} יום לעומר`;
}

export function toIsoDateJerusalem(now = new Date()) {
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(now);
  return ymd;
}

export function addDaysIsoDate(isoDate: string, days: number) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function gregorianYmdQuery(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return `gy=${year}&gm=${month}&gd=${day}`;
}

function isoDateFromHebcalItemDate(date: string | undefined): string | null {
  if (!date || date.length < 10) return null;
  return date.slice(0, 10);
}

function daysBetweenIsoDates(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split("-").map(Number);
  const [ty, tm, td] = toIso.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

function clockFromHebcalZmanTitle(title: string | undefined): string | null {
  if (!title) return null;
  const clock = title.split(": ").slice(1).join(": ").trim();
  return clock || null;
}

/**
 * Hebcal Shabbat API מחזיר את כל השבוע — לפעמים נרות של השבת הבאה.
 * לוקחים רק כניסה/יציאה ששייכות לחלון של היום ההלכתי (ערב / שבת עצמה),
 * כדי שלא יופיעו אחרי צאת שבת זמנים של השבוע הבא.
 */
function pickCandleAndHavdalahForIso(
  items: HebcalShabbatResponse["items"],
  halachicIso: string
): { candleLighting: string | null; havdalah: string | null } {
  const list = items ?? [];
  const candles = list.filter((item) => item.category === "candles");
  const havdalot = list.filter((item) => item.category === "havdalah");

  const candleItem =
    candles.find((item) => isoDateFromHebcalItemDate(item.date) === halachicIso) ??
    candles.find((item) => {
      const candleIso = isoDateFromHebcalItemDate(item.date);
      if (!candleIso) return false;
      const delta = daysBetweenIsoDates(candleIso, halachicIso);
      return delta >= 0 && delta <= 1;
    });

  const havdalahItem =
    havdalot.find((item) => isoDateFromHebcalItemDate(item.date) === halachicIso) ??
    havdalot.find((item) => {
      const havIso = isoDateFromHebcalItemDate(item.date);
      if (!havIso) return false;
      const delta = daysBetweenIsoDates(halachicIso, havIso);
      return delta >= 0 && delta <= 1;
    });

  return {
    candleLighting: clockFromHebcalZmanTitle(candleItem?.title),
    havdalah: clockFromHebcalZmanTitle(havdalahItem?.title)
  };
}

function gregorianDateLabelForIso(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Intl.DateTimeFormat("he-IL", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC"
  })
    .format(new Date(Date.UTC(year, month - 1, day, 12, 0, 0)))
    .replace(/יום שבת/g, "שבת");
}

/** מפתח תצוגה לפרשה — זהה ללוגיקת המסך (Hebcal: hebrew או title). */
export function parashaDisplayKeyFromHebcalParashatItem(item: { hebrew?: string; title: string }) {
  return item.hebrew ?? item.title ?? "לא נמצא";
}

/** Civil (Gregorian) day to pass to Hebcal converter for Hebrew date, Omer, holidays — rolls at tzeit, not civil midnight. */
function halachicCivilIsoForConverter(civilIso: string, now: Date, tzeitIso?: string) {
  const jerusalemToday = toIsoDateJerusalem(now);
  if (civilIso !== jerusalemToday) return civilIso;
  if (!tzeitIso) return civilIso;
  const tzeitMs = new Date(tzeitIso).getTime();
  if (Number.isNaN(tzeitMs)) return civilIso;
  if (now.getTime() >= tzeitMs) return addDaysIsoDate(civilIso, 1);
  return civilIso;
}

function numberToHebrew(num: number) {
  if (num <= 0) return String(num);

  const hundreds = ["", "ק", "ר"];
  const tens = ["", "י", "כ", "ל", "מ", "נ", "ס", "ע", "פ", "צ"];
  const ones = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"];
  const chars: string[] = [];

  const h = Math.floor(num / 100);
  const rem = num % 100;
  if (h > 0) {
    if (h < hundreds.length) {
      chars.push(hundreds[h]);
    } else {
      chars.push("ק".repeat(h));
    }
  }

  // ט״ו / ט״ז — לא י״ה / י״ו (וגם לא קי״ה / קי״ו וכו׳)
  if (rem === 15) {
    chars.push("טו");
  } else if (rem === 16) {
    chars.push("טז");
  } else {
    const t = Math.floor(rem / 10);
    const o = rem % 10;
    if (t > 0) chars.push(tens[t]);
    if (o > 0) chars.push(ones[o]);
  }

  const raw = chars.join("");
  if (!raw) return String(num);
  if (raw.length === 1) return `${raw}'`;
  return `${raw.slice(0, -1)}"${raw.slice(-1)}`;
}

/** תצוגה ציבורית: לא למטמון Data Cache של Next (מניע תשובות ישנות בלי עומר / תאריך מעודכן). */
const hebcalDisplayFetch: RequestInit = {
  cache: "no-store",
  headers: { "Accept-Language": "en-US,en;q=0.9" }
};

function normalizeDafYomiHebrew(raw: string) {
  const cleaned = raw.replaceAll("/", "").trim();
  const match = cleaned.match(/^([A-Za-z' ]+?)[\s._-]+(\d+)([ab])?$/i);
  if (!match) return raw;

  const masechetKey = match[1].replaceAll(" ", "");
  const dafNumber = Number(match[2]);
  const masechetHebrew = DAF_YOMI_MASECHTOT_HEBREW[masechetKey];
  if (!masechetHebrew || Number.isNaN(dafNumber)) return raw;

  const dafHebrew = numberToHebrew(dafNumber);
  return `${masechetHebrew} ${dafHebrew}`;
}

/** סדר ובתי עמוד Hebcal learning — תואם ל־`<div class="mt-2 mb-4" id="…">` בעמוד. */
const HEBCAL_LEARNING_BLOCK_META = DAILY_LEARNING_CATALOG;

function extractHebcalLearningBlockHtml(html: string, id: string): string | null {
  const open = `<div class="mt-2 mb-4" id="${id}">`;
  const start = html.indexOf(open);
  if (start === -1) return null;
  const innerStart = start + open.length;
  const subMarker = `<div class="collapse" id="sub-${id}">`;
  const subAt = html.indexOf(subMarker, innerStart);
  if (subAt !== -1) return html.slice(innerStart, subAt);
  const commentMarker = `</div><!-- #${id} -->`;
  const commentAt = html.indexOf(commentMarker, innerStart);
  if (commentAt !== -1) return html.slice(innerStart, commentAt);
  return null;
}

function extractDailyDetailFromLearningBlock(block: string, id: string): string {
  let englishFallback = "";
  if (id === "dafyomi") {
    const m = block.match(/sefaria\.org\/([^"?]+)\?lang=bi/i);
    if (m?.[1]) {
      englishFallback = decodeURIComponent(m[1]).replaceAll("_", " ");
    }
  }
  if (!englishFallback) {
    const lead = block.match(/<div class="lead mt-1">([\s\S]*?)<\/div>/i);
    if (!lead) return "";
    const inner = lead[1].trim();
    const link = inner.match(/<a[^>]*>([^<]+)<\/a>/i);
    if (link?.[1]) englishFallback = link[1].trim().replace(/\s+/g, " ");
    else {
      const plain = inner
        .replace(/<[^>]+>/g, "")
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)[0];
      englishFallback = plain ?? "";
    }
  }
  return toHebrewDailyLearningDetail(id, block, englishFallback.trim());
}

/** מפרסר את עמוד הלימוד היומי של Hebcal (אותו מקור שממנו נמשך דף יומי במסך הראשי). */
function parseHebcalDailyLearningPage(html: string): DailyLearningLine[] {
  const out: DailyLearningLine[] = [];
  for (const { id, title } of HEBCAL_LEARNING_BLOCK_META) {
    const block = extractHebcalLearningBlockHtml(html, id);
    if (!block) continue;
    const detail = extractDailyDetailFromLearningBlock(block, id).trim();
    if (!detail) continue;
    out.push({ id, title, detail });
  }
  return out;
}

export async function getDisplaySnapshot(
  targetIsoDate?: string,
  options?: DisplaySnapshotOptions
): Promise<DisplaySnapshot> {
  const now = new Date();
  const civilIso = targetIsoDate ?? toIsoDateJerusalem(now);
  const location = options?.location;
  const geoQuery = buildHebcalGeoQuery(location);
  const candleMinutes = location?.candleLightingMinutes ?? 40;
  const havdalahQuery =
    location?.havdalahMode === "minutes" ? `m=${location.havdalahMinutes ?? 72}` : "M=on";
  const zmanimUrl = `https://www.hebcal.com/zmanim?cfg=json&${geoQuery}&date=${civilIso}`;

  const zmanimRes = await fetch(zmanimUrl, hebcalDisplayFetch);
  if (!zmanimRes.ok) {
    throw new Error("Failed to load Hebcal data");
  }
  const zmanim = (await zmanimRes.json()) as HebcalZmanimResponse;

  const rolledIso =
    options?.lockCivilIso === true
      ? civilIso
      : halachicCivilIsoForConverter(civilIso, now, zmanim.times?.tzeit85deg);
  if (rolledIso !== civilIso) {
    return getDisplaySnapshot(rolledIso, options);
  }
  const halachicIso = rolledIso;
  const shabbatUrl = `https://www.hebcal.com/shabbat?cfg=json&${geoQuery}&b=${candleMinutes}&${havdalahQuery}&${gregorianYmdQuery(halachicIso)}`;
  const [hy, hm, hd] = halachicIso.split("-").map(Number);
  const converterUrl = `https://www.hebcal.com/converter?cfg=json&g2h=1&gy=${hy}&gm=${hm}&gd=${hd}`;
  const learningUrl = `https://www.hebcal.com/learning/${civilIso}?cfg=json&${geoQuery}`;

  const [shabbatRes, converterRes, learningRes] = await Promise.all([
    fetch(shabbatUrl, hebcalDisplayFetch),
    fetch(converterUrl, hebcalDisplayFetch),
    options?.omitDailyLearning === true ? Promise.resolve(null) : fetch(learningUrl, hebcalDisplayFetch)
  ]);

  if (!shabbatRes.ok || !converterRes.ok) {
    throw new Error("Failed to load Hebcal data");
  }

  const shabbat = (await shabbatRes.json()) as HebcalShabbatResponse;

  const converter = (await converterRes.json()) as HebcalConverterResponse;

  const eventsList = converter.events;
  const events: string[] = Array.isArray(eventsList)
    ? eventsList.filter((item): item is string => typeof item === "string")
    : [];

  const parashaItem = shabbat.items?.find((item) => item.category === "parashat");
  const weeklyParasha = parashaItem ? parashaDisplayKeyFromHebcalParashatItem(parashaItem) : "";
  const todayIsChag = isChagOnDate(halachicIso);
  const viewingErev = !todayIsChag && isErevShabbatonDate(halachicIso);
  const occasionIso = todayIsChag || viewingErev ? weeklyOccasionIso(halachicIso) : halachicIso;
  const parasha = viewingErev
    ? erevOccasionTitle(halachicIso)
    : todayIsChag
      ? applyOccasionDisplayLabel(null, occasionIso)
      : weekdayParashaDisplayLabel(weeklyParasha, halachicIso);
  const { candleLighting, havdalah } = pickCandleAndHavdalahForIso(shabbat.items, halachicIso);

  const zmanimRows = buildZmanimRows(zmanim.times ?? {}, DEFAULT_SCHEDULE_ZMANIM_KEYS);
  const times = zmanim.times ?? {};
  const fastKind = publicFastKind(events);
  let fastStart: string | null = null;
  let fastEnd: string | null = null;
  if (fastKind) {
    const startIso =
      fastKind === "major" ? await previousSunsetIso(civilIso, geoQuery) : times.alotHaShachar ?? times.sunrise;
    const endIso = times.tzeit85deg ?? times.sunset;
    fastStart = clockFromZmanimIso(startIso);
    fastEnd = clockFromZmanimIso(endIso);
  }
  const liturgicalWeekday = new Date(Date.UTC(converter.gy, converter.gm - 1, converter.gd, 12, 0, 0)).getUTCDay();
  const liturgicalTiles = resolveLiturgicalTiles({
    events,
    hebrewMonth: converter.hm,
    hebrewDay: converter.hd,
    weekday: liturgicalWeekday,
    isChag: todayIsChag
  });
  const rainMention = isRainMentionSeason(converter.hm, converter.hd);
  const rainRequest = isRainRequestSeason(converter.hm, converter.hd);
  const omerDay = extractOmerDayFromEvents(events);
  const omerText = omerDay == null ? null : `היום ${omerDay} ימים לעומר`;
  const omerShortText = omerDay == null ? null : formatOmerShortLabel(omerDay);

  let dafYomi = "לא זמין";
  let dailyLearning: DailyLearningLine[] = [];
  if (learningRes?.ok) {
    try {
      const learningHtml = await learningRes.text();
      dailyLearning = parseHebcalDailyLearningPage(learningHtml);
      const dafRow = dailyLearning.find((r) => r.id === "dafyomi");
      if (dafRow?.detail) dafYomi = dafRow.detail;
      else {
        const match = learningHtml.match(/Daf Yomi[\s\S]*?sefaria\.org\/([^"?]+)\?lang=bi/i);
        if (match?.[1]) {
          dafYomi = normalizeDafYomiHebrew(decodeURIComponent(match[1]).replaceAll("_", " "));
        }
      }
    } catch {
      dailyLearning = [];
    }
  }

  const chanukah = resolveChanukahInfo(halachicIso);

  return {
    hebrewDate: stripHebrewNiqqud(converter.hebrew),
    gregorianDate: gregorianDateLabelForIso(halachicIso),
    parasha,
    occasionGreeting: occasionGreeting(halachicIso),
    chanukahText: chanukah?.label ?? null,
    chanukahScreenTitle: chanukah?.screenTitle ?? null,
    chanukahLitCandles: chanukah?.litCandles ?? null,
    occasionIsChag: todayIsChag,
    candleLighting,
    havdalah,
    dafYomi,
    dailyLearning,
    zmanim: zmanimRows,
    zmanimSourceTimes: times,
    chatzotIso: times.chatzot ?? null,
    liturgicalIso: halachicIso,
    halachicDayRollIso: times.tzeit85deg ?? null,
    fastName: resolvePublicFastName(events),
    fastStart,
    fastEnd,
    rainText: rainMention ? "משיב הרוח" : "מוריד הטל",
    blessingText:
      liturgicalWeekday === 6 || todayIsChag ? "" : birkatHashanimLabel(rainRequest, options?.haftarahMinhag),
    omerText,
    omerShortText,
    amidahAdditionText: resolveAmidahAdditionText(events),
    liturgicalTiles,
    shabbatMevarchimText: resolveShabbatMevarchimText(events),
    sourceEvents: events,
    parashaCatalogKey: todayIsChag
      ? parashaCatalogLookupKey(events, "לא נמצא")
      : parashaCatalogLookupKey(events, weeklyParasha || "לא נמצא")
  };
}

export function getTomorrowIsoDateFrom(baseIsoDate: string) {
  return addDaysIsoDate(baseIsoDate, 1);
}

type HebcalLeyningResponse = {
  items?: HebcalLeyningItem[];
};

/** קריאת שבת/חג ליום נתון — כולל הפטרה אשכנזית / ספרדית / חב״ד כשיש. */
export async function fetchHebcalLeyningForDate(isoDate: string): Promise<HebcalLeyningItem | null> {
  const url = `https://www.hebcal.com/leyning?cfg=json&date=${encodeURIComponent(isoDate)}&i=on&triennial=off`;
  try {
    const res = await fetch(url, hebcalDisplayFetch);
    if (!res.ok) return null;
    const payload = (await res.json()) as HebcalLeyningResponse;
    const items = Array.isArray(payload.items) ? payload.items : [];
    const hasHaftara = (item: HebcalLeyningItem) => Boolean(item.haftara || item.haft);
    const isMincha = (item: HebcalLeyningItem) =>
      /mincha|מנחה/i.test(`${item.name?.en ?? ""} ${item.name?.he ?? ""}`);
    return (
      items.find((item) => item.type === "shabbat" && hasHaftara(item)) ??
      items.find((item) => hasHaftara(item) && !isMincha(item)) ??
      items.find(hasHaftara) ??
      null
    );
  } catch {
    return null;
  }
}

