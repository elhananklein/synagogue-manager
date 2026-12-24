-- שינויים מיידיים, 23.12.2026: סגנונות התצוגה.
-- להריץ פעם אחת במסד הקיים, מיד אחרי שהקוד החדש עלה לאוויר. הרצה חוזרת לא מזיקה.
--
-- 1. מוסיף את «עתיק יומין» ואת הצבעים שלו (כחול עתיק, אדום עתיק).
-- 2. מסיר את «עץ וכסף» ואת «כחול מלכותי». מניין ששמור עם אחד מהם עובר ל«קלאסי».

begin;

alter table public.minyanim
drop constraint if exists minyanim_display_style_check;

update public.minyanim
set display_style = 'classic'
where display_style in ('woodSilver', 'royalBlue');

alter table public.minyanim
add constraint minyanim_display_style_check
check (display_style in ('classic', 'modern', 'minimal', 'veryBold', 'atikYomin'));

alter table public.minyanim
drop constraint if exists minyanim_display_palette_check;

alter table public.minyanim
add constraint minyanim_display_palette_check
check (
  display_palette is null
  or display_palette in ('inkIvory', 'azureGold', 'classicBurgundy', 'antiqueBlue', 'antiqueRed')
);

commit;
