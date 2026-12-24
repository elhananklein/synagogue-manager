/**
 * בונה את supabase/full-migration.sql — קובץ אחד שמקים מסד נתונים חדש וריק.
 * הסדר נלקח מ-list-staging-migrations.mjs. לא לערוך את הקובץ הגדול ידנית.
 * שימוש: npm run sql:full
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ORDER, SKIP } from "./list-staging-migrations.mjs";

const OUTPUT = "full-migration.sql";
const supabaseDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "supabase");

/** נתוני הדוגמה בסוף schema.sql לא שייכים למסד אמיתי. */
const SAMPLE_DATA_MARKER = "-- Helpful initial seed data";

const known = new Set([...ORDER, ...SKIP, OUTPUT]);
const unlisted = readdirSync(supabaseDir).filter((name) => name.endsWith(".sql") && !known.has(name));
if (unlisted.length) {
  throw new Error(`קבצים שלא רשומים ב-ORDER: ${unlisted.join(", ")}`);
}

const parts = ORDER.map((name, index) => {
  let sql = readFileSync(path.join(supabaseDir, name), "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  if (name === "schema.sql") {
    if (!sql.includes(SAMPLE_DATA_MARKER)) throw new Error("לא נמצא סימון נתוני הדוגמה ב-schema.sql");
    sql = sql.slice(0, sql.indexOf(SAMPLE_DATA_MARKER));
  }
  // הקובץ כולו רץ בטרנזקציה אחת, אז מסירים begin/commit פנימיים (לא את אלה שבתוך פונקציות)
  sql = sql.replace(/^(begin|commit);[ \t]*$/gim, "").trim();
  if (!sql) throw new Error(`הקובץ ריק: ${name}`);
  return `-- ===== ${index + 1}/${ORDER.length} · ${name} =====\n\n${sql}\n`;
});

const header = `-- הקמת מסד נתונים מלא — כל המיגרציות בקובץ אחד.
-- נוצר אוטומטית על ידי: npm run sql:full. לא לערוך ידנית.
--
-- רק למסד Supabase חדש וריק: מדביקים ב-SQL Editor ומריצים פעם אחת.
-- במסד שכבר יש בו טבלאות הקובץ עוצר מיד ולא משנה כלום.
-- הקובץ יוצר מבנה בלבד. הנתונים (בתי כנסת, מתפללים, הלכות, משתמשים, תמונות) מועברים בנפרד.

begin;

do $guard$
begin
  if to_regclass('public.synagogues') is not null then
    raise exception 'המסד הזה כבר מוקם. full-migration.sql מיועד למסד חדש וריק בלבד.';
  end if;
end
$guard$;
`;

writeFileSync(path.join(supabaseDir, OUTPUT), `${header}\n${parts.join("\n")}\ncommit;\n`);
console.log(`נבנה supabase/${OUTPUT} מתוך ${ORDER.length} קבצים`);
