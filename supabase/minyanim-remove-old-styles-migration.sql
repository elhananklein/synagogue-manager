-- הסרת הסגנונות «עץ וכסף» ו«כחול מלכותי». להריץ אחרי שהקוד החדש עלה לאוויר,
-- ואחרי minyanim-atik-yomin-style-migration.sql.
-- מניין שעדיין שמור עם אחד מהם עובר ל«קלאסי» (כך הקוד מציג אותו ממילא).

begin;

update public.minyanim
set display_style = 'classic'
where display_style in ('woodSilver', 'royalBlue');

alter table public.minyanim
drop constraint if exists minyanim_display_style_check;

alter table public.minyanim
add constraint minyanim_display_style_check
check (display_style in ('classic', 'modern', 'minimal', 'veryBold', 'atikYomin'));

commit;
