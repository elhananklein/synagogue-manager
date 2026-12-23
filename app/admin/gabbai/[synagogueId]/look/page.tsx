"use client";

import { use } from "react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { GabbaiLoadingPanel } from "@/components/admin/gabbai-loading";
import { GabbaiMinyanSwitch } from "@/components/admin/gabbai-minyan-switch";
import { GabbaiSaveBar } from "@/components/admin/gabbai-save-bar";
import { GabbaiSection } from "@/components/admin/gabbai-section";
import {
  DISPLAY_FONTS,
  resolveDisplayFont
} from "@/lib/display-font";
import {
  DISPLAY_PALETTES,
  DISPLAY_STYLE_LABELS,
  DISPLAY_STYLES,
  palettesForStyle,
  resolveDisplayPalette,
  styleUsesPalettes,
  type DisplayPalette,
  type DisplayStyle
} from "@/lib/display-theme";
import { ZMANIM_CATALOG } from "@/lib/zmanim-catalog";
import {
  DAILY_LEARNING_CATALOG,
  DEFAULT_DAILY_LEARNING_KEYS
} from "@/lib/daily-learning-catalog";
import type { ScreenKey, ScreenSetting } from "@/lib/gabbai-types";
import { mapGabbaiSaveError, saveGabbaiSection, useGabbaiWorkspace, type GabbaiMinyan } from "@/lib/gabbai-workspace";
import { gabbaiWallPreviewHref } from "@/lib/handheld";

const SCREEN_OPTIONS: Array<{ key: ScreenKey; label: string }> = [
  { key: "main", label: "מסך ראשי" },
  { key: "mainInfo", label: "מידע מרכזי (מוגדל)" },
  { key: "clock", label: "שעון" },
  { key: "netz", label: "לוח הנץ — ספירה לאחור" },
  { key: "omer", label: "ספירת העומר" },
  { key: "chanukah", label: "חנוכה — נרות" },
  { key: "fast", label: "צום" },
  { key: "halacha", label: "הלכה יומית" },
  { key: "dailyLearning", label: "לימוד יומי" },
  { key: "lessons", label: "שיעורים — קרובים" },
  { key: "prayerTimes", label: "זמני תפילות" },
  { key: "fullSchedule", label: "לוח זמנים מלא" },
  { key: "shabbat", label: "שבת וחגים" },
  { key: "bulletin", label: "לוח מודעות" },
  { key: "memorial", label: "הנצחות (אוטומטי על הקיר)" },
  { key: "serviceDuties", label: "תורנויות שבת" },
  { key: "allMinyanPrayers", label: "תפילות בכל האולמות (מבואה)" }
];

function screenOptionsFor(minyan: GabbaiMinyan | undefined): Array<{ key: ScreenKey; label: string }> {
  if (minyan?.isHub) return SCREEN_OPTIONS;
  return SCREEN_OPTIONS.filter((opt) => opt.key !== "allMinyanPrayers");
}

function renumberScreens(screens: ScreenSetting[]): ScreenSetting[] {
  return screens.map((screen, index) => ({ ...screen, sortOrder: index + 1 }));
}

/** מסכים חדשים מוצגים בראש הרשימה (החדש ביותר למעלה), אבל נשמרים בסוף הסבב לפי סדר ההוספה */
function screensForSave(screens: ScreenSetting[]): ScreenSetting[] {
  const saved = screens.filter((s) => !s.unsaved);
  const added = screens.filter((s) => s.unsaved).reverse();
  return renumberScreens([...saved, ...added]);
}

function moveScreen(screens: ScreenSetting[], index: number, direction: -1 | 1): ScreenSetting[] {
  const next = index + direction;
  if (next < 0 || next >= screens.length) return screens;
  const copy = [...screens];
  const [row] = copy.splice(index, 1);
  copy.splice(next, 0, row);
  return renumberScreens(copy);
}

function ZmanimCheckboxes({ keys, onChange }: { keys: string[]; onChange: (keys: string[]) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {ZMANIM_CATALOG.map((zman) => (
        <label
          key={zman.key}
          className="inline-flex min-h-11 items-center gap-2 rounded-md border border-border px-3 py-2 text-sm"
        >
          <input
            type="checkbox"
            checked={keys.includes(zman.key)}
            onChange={(e) =>
              onChange(e.target.checked ? [...keys, zman.key] : keys.filter((k) => k !== zman.key))
            }
          />
          {zman.label}
        </label>
      ))}
    </div>
  );
}

function designSummary(minyan: GabbaiMinyan) {
  const parts = [
    DISPLAY_STYLE_LABELS[minyan.displayStyle],
    DISPLAY_FONTS.find((item) => item.id === minyan.displayFont)?.label
  ];
  if (styleUsesPalettes(minyan.displayStyle)) {
    parts.push(DISPLAY_PALETTES.find((item) => item.id === minyan.displayPalette)?.label);
  }
  return parts.filter(Boolean).join(" · ");
}

function screensSummary(screens: ScreenSetting[]) {
  const shown = screens.filter((s) => s.enabled && s.screenKey).length;
  const unsaved = screens.some((s) => s.unsaved);
  return `${shown} מסכים מוצגים מתוך ${screens.length}${unsaved ? " · יש מסך חדש שלא נשמר" : ""}`;
}

function mainSummary(minyan: GabbaiMinyan) {
  const parts: string[] = [];
  if (minyan.scheduleShowPrayers !== false) parts.push("תפילות");
  if (minyan.scheduleTimesListMode !== "prayers_only") {
    parts.push(`${minyan.scheduleZmanimKeys.length} זמני היום`);
  }
  if (minyan.scheduleShowLessons) parts.push("שיעורים");
  if (!parts.length) return "ריק — לא סומן כלום";
  return parts.join(" · ");
}

function fullScheduleSummary(minyan: GabbaiMinyan) {
  const keys = minyan.fullScheduleZmanimKeys;
  const parts: string[] = [];
  if (minyan.fullScheduleShowPrayers) parts.push("תפילות");
  if (minyan.fullScheduleShowLessons) parts.push("שיעורים");
  if (keys == null) parts.push("זמנים כמו במסך הראשי");
  else if (keys.length) parts.push(`${keys.length} זמני היום`);
  if (!parts.length) return "ריק — לא סומן כלום";
  return parts.join(" · ");
}

export default function GabbaiLookPage({
  params
}: {
  params: Promise<{ synagogueId: string }>;
}) {
  const { synagogueId } = use(params);
  const {
    minyanim,
    setMinyanim,
    fullScheduleReady,
    fullSchedulePrayersReady,
    fullScheduleLessonsReady,
    mainScheduleContentReady,
    isLoading,
    error: loadError,
    reload
  } = useGabbaiWorkspace(synagogueId);
  const [minyanIndex, setMinyanIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const minyan = minyanim[minyanIndex] ?? minyanim[0];
  const screenOptions = screenOptionsFor(minyan);

  function update(patch: Partial<GabbaiMinyan> | ((m: GabbaiMinyan) => GabbaiMinyan)) {
    setMinyanim((prev) =>
      prev.map((m, i) => {
        if (i !== minyanIndex) return m;
        return typeof patch === "function" ? patch(m) : { ...m, ...patch };
      })
    );
    setMessage(null);
  }

  async function save() {
    if (!minyan?.id) {
      setError("שמרו קודם את המניין בהגדרות בית הכנסת.");
      return;
    }
    setSaving(true);
    setMessage(null);
    setError(null);
    if (minyan.screens.some((s) => !s.screenKey)) {
      setSaving(false);
      setError("יש לבחור סוג לכל מסך חדש (בחלק «מסכים מתחלפים»)");
      return;
    }
    const payload = await saveGabbaiSection(synagogueId, {
      section: "look",
      minyanId: minyan.id,
      displayStyle: minyan.displayStyle,
      displayPalette: minyan.displayPalette,
      displayFont: minyan.displayFont,
      scheduleTimesListMode: minyan.scheduleTimesListMode,
      scheduleZmanimKeys: minyan.scheduleZmanimKeys,
      ...(mainScheduleContentReady
        ? {
            scheduleShowPrayers: minyan.scheduleShowPrayers,
            scheduleShowLessons: minyan.scheduleShowLessons
          }
        : {}),
      ...(fullScheduleReady ? { fullScheduleZmanimKeys: minyan.fullScheduleZmanimKeys } : {}),
      ...(fullSchedulePrayersReady ? { fullScheduleShowPrayers: minyan.fullScheduleShowPrayers } : {}),
      ...(fullScheduleLessonsReady ? { fullScheduleShowLessons: minyan.fullScheduleShowLessons } : {}),
      dailyLearningKeys: minyan.dailyLearningKeys,
      footerText: minyan.footerText,
      screens: screensForSave(minyan.screens)
    });
    setSaving(false);
    if (!payload.ok) {
      setError(mapGabbaiSaveError(payload.error));
      return;
    }
    setMessage("מראה המסך נשמר");
    await reload();
  }

  if (isLoading) return <GabbaiLoadingPanel title="טוען את מראה המסך…" />;
  if (loadError) return <p className="gabbai-err">{loadError}</p>;
  if (!minyan) return <p className="gabbai-hint">אין מניין. הוסיפו מניין בהגדרות בית הכנסת.</p>;

  const mainHasZmanim = minyan.scheduleTimesListMode !== "prayers_only";

  return (
    <>
      <h1 className="gabbai-page-title">מראה המסך</h1>
      <p className="gabbai-page-desc">איך המסך נראה על הקיר. כל חלק נפתח בלחיצה על הכותרת שלו.</p>
      <GabbaiMinyanSwitch
        names={minyanim.map((m) => m.name)}
        index={Math.min(minyanIndex, minyanim.length - 1)}
        onChange={setMinyanIndex}
      />

      <div className="mb-4">
        <a
          className="inline-flex h-11 items-center rounded-md border border-border bg-background px-3 text-sm font-semibold"
          href={gabbaiWallPreviewHref(synagogueId, minyanIndex + 1)}
        >
          צפייה במסך
        </a>
      </div>

      <GabbaiSection title="עיצוב" summary={designSummary(minyan)}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            <span className="mb-1 block text-sm font-medium">סגנון</span>
            <select
              className="h-11 w-full rounded-md border border-border bg-background px-3"
              value={minyan.displayStyle}
              onChange={(e) => {
                const displayStyle = e.target.value as DisplayStyle;
                update({
                  displayStyle,
                  displayPalette: styleUsesPalettes(displayStyle)
                    ? resolveDisplayPalette(displayStyle, minyan.displayPalette)
                    : minyan.displayPalette
                });
              }}
            >
              {DISPLAY_STYLES.map((style) => (
                <option key={style} value={style}>
                  {DISPLAY_STYLE_LABELS[style]}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="mb-1 block text-sm font-medium">פונט</span>
            <select
              className="h-11 w-full rounded-md border border-border bg-background px-3"
              value={minyan.displayFont}
              onChange={(e) => update({ displayFont: resolveDisplayFont(e.target.value) })}
            >
              {DISPLAY_FONTS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          {styleUsesPalettes(minyan.displayStyle) ? (
            <label>
              <span className="mb-1 block text-sm font-medium">צבעים</span>
              <select
                className="h-11 w-full rounded-md border border-border bg-background px-3"
                value={minyan.displayPalette}
                onChange={(e) => update({ displayPalette: e.target.value as DisplayPalette })}
              >
                {palettesForStyle(minyan.displayStyle).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="sm:col-span-2">
            <span className="mb-1 block text-sm font-medium">הודעה בתחתית המסך</span>
            <input
              className="h-11 w-full rounded-md border border-border bg-background px-3"
              value={minyan.footerText}
              maxLength={120}
              placeholder="לדוגמה: ברוכים הבאים"
              onChange={(e) => update({ footerText: e.target.value })}
            />
          </label>
        </div>
      </GabbaiSection>

      <GabbaiSection title="מסכים מתחלפים" summary={screensSummary(minyan.screens)}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            מה יופיע על הקיר, ובאיזה סדר. החצים משנים סדר. מסך חנוכה מופיע רק מערב חנוכה עד נר שמיני (אחרי
            supabase/chanukah-screen-migration.sql).
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={minyan.screens.length >= screenOptions.length}
            onClick={() => {
              update((m) => ({
                ...m,
                screens: renumberScreens([
                  {
                    screenKey: "",
                    sortOrder: 0,
                    durationSeconds: 20,
                    enabled: true,
                    unsaved: true
                  },
                  ...m.screens
                ])
              }));
            }}
          >
            הוספת מסך
          </Button>
        </div>
        {(() => {
          const used = new Set(minyan.screens.map((s) => s.screenKey).filter(Boolean));
          const available = screenOptions.filter((opt) => !used.has(opt.key));
          if (!available.length || minyan.screens.length >= screenOptions.length) return null;
          return (
            <div className="mb-3 rounded-xl border border-dashed border-border bg-muted/30 p-3">
              <p className="mb-2 text-xs font-medium text-muted-foreground">הוספה מהירה של מסך שעדיין לא ברשימה:</p>
              <div className="flex flex-wrap gap-2">
                {available.map((opt) => (
                  <Button
                    key={opt.key}
                    type="button"
                    variant={opt.key === "lessons" ? "default" : "outline"}
                    size="sm"
                    onClick={() => {
                      update((m) => ({
                        ...m,
                        screens: renumberScreens([
                          {
                            screenKey: opt.key,
                            sortOrder: 0,
                            durationSeconds: opt.key === "lessons" ? 25 : 20,
                            enabled: true,
                            unsaved: true
                          },
                          ...m.screens
                        ])
                      }));
                    }}
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>
            </div>
          );
        })()}
        <div className="space-y-2">
          {minyan.screens.map((screen, screenIndex) => (
            <div
              key={`${screen.screenKey}-${screenIndex}`}
              className={cn(
                "space-y-2 rounded-xl p-3",
                screen.unsaved
                  ? "border-2 border-dashed border-primary bg-primary/5 shadow-sm"
                  : "border border-border bg-white"
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-bold">
                  {screen.unsaved
                    ? "מסך חדש — עדיין לא נשמר, ייכנס בסוף הסבב"
                    : `מסך ${minyan.screens.slice(0, screenIndex).filter((s) => !s.unsaved).length + 1}`}
                </span>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={screenIndex === 0}
                    onClick={() => update((m) => ({ ...m, screens: moveScreen(m.screens, screenIndex, -1) }))}
                  >
                    למעלה
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={screenIndex === minyan.screens.length - 1}
                    onClick={() => update((m) => ({ ...m, screens: moveScreen(m.screens, screenIndex, 1) }))}
                  >
                    למטה
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={screen.screenKey === "memorial"}
                    title={screen.screenKey === "memorial" ? "מסך הנצחות תמיד בסבב; מוצג רק כשיש הנצחות פעילות" : undefined}
                    onClick={() =>
                      update((m) => ({
                        ...m,
                        screens: renumberScreens(m.screens.filter((_, j) => j !== screenIndex))
                      }))
                    }
                  >
                    הסרה
                  </Button>
                </div>
              </div>
              {screen.screenKey === "memorial" ? (
                <p className="text-xs text-muted-foreground">
                  מסך הנצחות תמיד מופעל — מופיע על הקיר רק כשיש הנצחות מאושרות להיום.
                </p>
              ) : null}
              <div className="grid gap-2 sm:grid-cols-[minmax(0,1.4fr)_auto_5.5rem]">
                <select
                  className="h-11 w-full rounded-md border border-border bg-background px-3"
                  value={screen.screenKey}
                  disabled={screen.screenKey === "memorial"}
                  onChange={(e) => {
                    const nextKey = e.target.value as ScreenKey | "";
                    update((m) => ({
                      ...m,
                      screens: m.screens.map((s, j) => (j === screenIndex ? { ...s, screenKey: nextKey } : s))
                    }));
                  }}
                >
                  <option value="">בחרו מסך…</option>
                  {screenOptions.map((opt) => {
                    const takenByOther = minyan.screens.some((s, j) => j !== screenIndex && s.screenKey === opt.key);
                    return (
                      <option key={opt.key} value={opt.key} disabled={takenByOther}>
                        {opt.label}
                      </option>
                    );
                  })}
                </select>
                <label className="inline-flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={screen.screenKey === "memorial" ? true : screen.enabled}
                    disabled={screen.screenKey === "memorial"}
                    onChange={(e) =>
                      update((m) => ({
                        ...m,
                        screens: m.screens.map((s, j) =>
                          j === screenIndex ? { ...s, enabled: e.target.checked } : s
                        )
                      }))
                    }
                  />
                  מוצג
                </label>
                <label>
                  <span className="mb-0.5 block text-[11px] text-muted-foreground">שניות</span>
                  <input
                    type="number"
                    className="h-11 w-full rounded-md border border-border bg-background px-2"
                    value={screen.durationSeconds}
                    onChange={(e) =>
                      update((m) => ({
                        ...m,
                        screens: m.screens.map((s, j) =>
                          j === screenIndex ? { ...s, durationSeconds: Number(e.target.value) } : s
                        )
                      }))
                    }
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
      </GabbaiSection>

      <GabbaiSection title="מסך ראשי — מה מוצג" summary={mainSummary(minyan)}>
        <p className="mb-3 text-sm text-muted-foreground">
          בחרו מה יופיע ברשימת הזמנים במסך הראשי. אפשר לשלב כמה אפשרויות.
        </p>
        {mainScheduleContentReady ? (
          <div className="gabbai-choice-toggles" role="group" aria-label="מה מוצג במסך הראשי">
            <button
              type="button"
              className="gabbai-choice-toggle"
              aria-pressed={minyan.scheduleShowPrayers !== false}
              onClick={() => update({ scheduleShowPrayers: !(minyan.scheduleShowPrayers !== false) })}
            >
              תפילות
            </button>
            <button
              type="button"
              className="gabbai-choice-toggle"
              aria-pressed={mainHasZmanim}
              onClick={() =>
                update({ scheduleTimesListMode: mainHasZmanim ? "prayers_only" : "all" })
              }
            >
              זמני היום
            </button>
            <button
              type="button"
              className="gabbai-choice-toggle"
              aria-pressed={Boolean(minyan.scheduleShowLessons)}
              onClick={() => update({ scheduleShowLessons: !minyan.scheduleShowLessons })}
            >
              שיעורים
            </button>
          </div>
        ) : (
          <div className="grid gap-2">
            <select
              className="h-11 w-full max-w-md rounded-md border border-border bg-background px-3"
              value={minyan.scheduleTimesListMode}
              onChange={(e) =>
                update({ scheduleTimesListMode: e.target.value === "prayers_only" ? "prayers_only" : "all" })
              }
            >
              <option value="all">תפילות וגם זמני היום</option>
              <option value="prayers_only">רק זמני תפילות</option>
            </select>
            <p className="text-sm text-muted-foreground">
              כדי לבחור גם שיעורים (וכפתורי בחירה), הריצו ב-Supabase את הקובץ
              supabase/main-schedule-show-migration.sql
            </p>
          </div>
        )}
        {mainHasZmanim ? (
          <div className="mt-3">
            <ZmanimCheckboxes keys={minyan.scheduleZmanimKeys} onChange={(keys) => update({ scheduleZmanimKeys: keys })} />
          </div>
        ) : null}
      </GabbaiSection>

      <GabbaiSection title="לוח זמנים מלא — מה מוצג" summary={fullScheduleSummary(minyan)}>
        <p className="mb-3 text-sm text-muted-foreground">
          «לוח זמנים מלא» הוא מסך שמתחלף על הקיר ומציג רשימה של היום ושל מחר. כאן קובעים מה תהיה ברשימה.
        </p>
        <div className="grid gap-4">
          <div>
            <span className="mb-1 block text-sm font-medium">1. זמני התפילות של המניין</span>
            {fullSchedulePrayersReady ? (
              <label className="inline-flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  checked={minyan.fullScheduleShowPrayers}
                  onChange={(e) => update({ fullScheduleShowPrayers: e.target.checked })}
                />
                להציג בלוח גם את התפילות (שחרית, מנחה, ערבית…)
              </label>
            ) : (
              <span className="block text-sm text-muted-foreground">
                כדי להפעיל, הריצו ב-Supabase את הקובץ supabase/full-schedule-show-prayers-migration.sql
              </span>
            )}
            {fullScheduleLessonsReady ? (
              <label className="mt-2 inline-flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  checked={minyan.fullScheduleShowLessons}
                  onChange={(e) => update({ fullScheduleShowLessons: e.target.checked })}
                />
                להציג בלוח גם את השיעורים
              </label>
            ) : (
              <span className="mt-2 block text-sm text-muted-foreground">
                כדי להפעיל שיעורים בלוח, הריצו ב-Supabase את הקובץ supabase/synagogue-lessons-migration.sql
              </span>
            )}
          </div>
          <label className="max-w-md">
            <span className="mb-1 block text-sm font-medium">2. זמני היום (עלות השחר, זריחה, שקיעה…)</span>
            {fullScheduleReady ? (
              <select
                className="h-11 w-full rounded-md border border-border bg-background px-3"
                value={minyan.fullScheduleZmanimKeys == null ? "same" : "custom"}
                onChange={(e) =>
                  update({
                    fullScheduleZmanimKeys:
                      e.target.value === "custom"
                        ? mainHasZmanim
                          ? [...minyan.scheduleZmanimKeys]
                          : []
                        : null
                  })
                }
              >
                <option value="same">אותם זמנים שנבחרו למסך הראשי</option>
                <option value="custom">לבחור זמנים אחרים ללוח הזה</option>
              </select>
            ) : (
              <span className="block text-sm text-muted-foreground">
                כדי להפעיל, הריצו ב-Supabase את הקובץ supabase/full-schedule-zmanim-keys-migration.sql
              </span>
            )}
          </label>
        </div>
        {fullScheduleReady && minyan.fullScheduleZmanimKeys != null ? (
          <div className="mt-3">
            <ZmanimCheckboxes
              keys={minyan.fullScheduleZmanimKeys}
              onChange={(keys) => update({ fullScheduleZmanimKeys: keys })}
            />
          </div>
        ) : null}
        {!minyan.fullScheduleShowPrayers && minyan.fullScheduleZmanimKeys == null && !mainHasZmanim ? (
          <p className="mt-2 text-sm font-semibold text-[#8a2a1a]">
            התפילות כבויות, ובמסך הראשי לא נבחרו זמני היום — הלוח יהיה ריק. בחרו «לבחור זמנים אחרים ללוח הזה» וסמנו
            זמנים.
          </p>
        ) : null}
        {minyan.fullScheduleZmanimKeys != null && minyan.fullScheduleZmanimKeys.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">
            {minyan.fullScheduleShowPrayers
              ? "לא סומן אף זמן — בלוח יופיעו רק התפילות."
              : "לא סומן אף זמן, והתפילות כבויות — הלוח יהיה ריק."}
          </p>
        ) : null}
        <p className="mt-3 text-xs text-muted-foreground">
          בטלפון, במסך «לוח מלא», מופיעים זמני היום שנבחרו כאן, והתפילות מופיעות שם תמיד.
        </p>
      </GabbaiSection>

      <GabbaiSection
        title="לימוד יומי"
        summary={minyan.dailyLearningKeys.length ? `${minyan.dailyLearningKeys.length} ספרים` : "לא נבחרו ספרים"}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">אילו ספרים יופיעו במסך הלימוד היומי על הקיר ובמובייל.</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => update({ dailyLearningKeys: [...DEFAULT_DAILY_LEARNING_KEYS] })}
            >
              הכל
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => update({ dailyLearningKeys: [] })}>
              נקה
            </Button>
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {DAILY_LEARNING_CATALOG.map((book) => {
            const checked = minyan.dailyLearningKeys.includes(book.id);
            return (
              <label
                key={book.id}
                className="inline-flex min-h-11 items-center gap-2 rounded-md border border-border px-3 py-2 text-sm"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) =>
                    update({
                      dailyLearningKeys: e.target.checked
                        ? DAILY_LEARNING_CATALOG.filter(
                            (item) => item.id === book.id || minyan.dailyLearningKeys.includes(item.id)
                          ).map((item) => item.id)
                        : minyan.dailyLearningKeys.filter((k) => k !== book.id)
                    })
                  }
                />
                {book.title}
              </label>
            );
          })}
        </div>
      </GabbaiSection>

      <GabbaiSaveBar label="שמירת מראה המסך" saving={saving} message={message} error={error} onSave={() => void save()} />
    </>
  );
}
