-- אינדקסים לשאילתות נפוצות בממשק הגבאי (עליות / תורנויות).
-- בטוח להרצה חוזרת.

-- היסטוריית עליות לפי מניין ותאריך (גיליון / תורים)
create index if not exists idx_aliyah_sessions_minyan_date
  on public.aliyah_sessions (minyan_id, service_date desc);

-- תכנון עליות לפי מניין ותאריך
create index if not exists idx_aliyah_plans_minyan_date
  on public.aliyah_plans (minyan_id, service_date desc);

-- רישומי תורנות לפי מניין ותאריך (סיכום שבתות / דוח)
create index if not exists idx_service_duty_actuals_minyan_date
  on public.service_duty_actuals (minyan_id, service_date desc);

-- לוג הודעות תורנות
create index if not exists idx_service_duty_message_log_minyan_date
  on public.service_duty_message_log (minyan_id, service_date desc);
