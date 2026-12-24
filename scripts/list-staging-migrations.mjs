/**
 * מדפיס את סדר קבצי המיגרציה ל־Staging (כמו docs/supabase-migration-order.md).
 * שימוש: node scripts/list-staging-migrations.mjs
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const supabaseDir = path.join(root, "supabase");

/** סדר להרצה בסביבה חדשה. קבצים שלא קיימים — מדלגים עם אזהרה. */
export const ORDER = [
  "schema.sql",
  "policies.sql",
  "daily-halacha-drop-date-column.sql",
  "multi-tenant.sql",
  "synagogue-halacha-settings-migration.sql",
  "auth-admins-migration.sql",
  "synagogue-location-migration.sql",
  "synagogue-logo-migration.sql",
  "synagogue-logos-storage.sql",
  "minyanim-display-style-woodsilver-migration.sql",
  "minyanim-royalblue-and-footer-migration.sql",
  "minyanim-verybold-palette-migration.sql",
  "minyanim-verybold-palette-burgundy-migration.sql",
  "minyanim-display-font-migration.sql",
  "minyanim-haftarah-minhag-migration.sql",
  "minyanim-daily-learning-keys-migration.sql",
  "minyan-schedule-times-list-migration.sql",
  "minyan-schedule-zmanim-keys-migration.sql",
  "minyan-donation-url-migration.sql",
  "main-schedule-show-migration.sql",
  "full-schedule-zmanim-keys-migration.sql",
  "full-schedule-show-prayers-migration.sql",
  "minyan-prayers-migration.sql",
  "minyan-prayers-round-mode-migration.sql",
  "minyan-prayers-parasha-migration.sql",
  "minyan-prayers-selichot-migration.sql",
  "minyan-prayers-lock-to-sunday-migration.sql",
  "minyan-parasha-prayer-times-migration.sql",
  "clock-and-omer-screens-migration.sql",
  "daily-learning-screen-migration.sql",
  "prayer-times-screen-migration.sql",
  "shabbat-screen-migration.sql",
  "bulletin-board-migration.sql",
  "bulletin-board-schedule-migration.sql",
  "full-schedule-screen-migration.sql",
  "main-info-screen-migration.sql",
  "netz-screen-migration.sql",
  "fast-screen-migration.sql",
  "lessons-screen-migration.sql",
  "chanukah-screen-migration.sql",
  "memorial-board-migration.sql",
  "memorial-epithet-migration.sql",
  "shabbat-agenda-migration.sql",
  "shabbat-agenda-minyan-migration.sql",
  "shabbat-agenda-occasion-day-migration.sql",
  "synagogue-lessons-migration.sql",
  "lessons-show-price-migration.sql",
  "congregants-migration.sql",
  "congregants-family-yahrzeit-migration.sql",
  "congregant-yahrzeits-migration.sql",
  "congregants-guest-migration.sql",
  "congregants-registration-status-migration.sql",
  "aliyot-migration.sql",
  "aliyah-plan-migration.sql",
  "aliyah-messages-migration.sql",
  "service-duties-migration.sql",
  "gabbai-query-indexes-migration.sql",
  "hub-minyan-migration.sql",
  "family-parents-migration.sql",
  "push-notifications-migration.sql",
  "system-announcements-migration.sql",
  "system-announcements-source-hash-migration.sql",
  "2026-12-23-display-styles-migration.sql",
  "2026-12-24-rls-migration.sql"
];

export const SKIP = new Set([
  "daily-halacha-kitzur-migration.sql",
  "truncate-daily-halacha.sql",
  "truncate-daily-halacha-delete.sql",
  "minyan-prayers-fix-motsash-typo.sql"
]);

function printOrder() {
  let n = 0;
  for (const name of ORDER) {
    const full = path.join(supabaseDir, name);
    n += 1;
    if (!existsSync(full)) {
      console.log(`${String(n).padStart(2, "0")}. MISSING  ${name}`);
      continue;
    }
    console.log(`${String(n).padStart(2, "0")}. ${name}`);
  }

  console.log("\nדלגו בסביבה חדשה:");
  for (const name of SKIP) console.log(`  - ${name}`);
  console.log("\nאחרי הכל: docs/staging-seed.sql");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) printOrder();
