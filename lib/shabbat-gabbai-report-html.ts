import type { ShabbatGabbaiReport, ReportQueueEntry } from "@/lib/shabbat-gabbai-report";

const INK = "#1f1a17";
const MUTED = "#6b635c";
const LINE = "#e4d9cf";
const WINE = "#7f1d1d";
const WINE_SOFT = "#f7efef";
const WARN = "#b91c1c";
const PAPER = "#fffcf8";

function esc(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function timesLine(times: { candles: string | null; sunset: string | null; havdalah: string | null }) {
  const parts: string[] = [];
  if (times.candles) parts.push(`הדלקת נרות ${esc(times.candles)}`);
  if (times.sunset) parts.push(`שקיעה ${esc(times.sunset)}`);
  if (times.havdalah) parts.push(`צאת שבת ${esc(times.havdalah)}`);
  return parts.length ? parts.join(" · ") : "";
}

function queueTable(entries: ReportQueueEntry[], opts?: { showDetail?: boolean; compact?: boolean }) {
  if (!entries.length) {
    return `<p style="margin:0;color:${MUTED};font-size:12px">אין מועמדים מסומנים</p>`;
  }
  const rows = entries
    .map((e, i) => {
      const detail = opts?.showDetail && e.detail ? ` <span style="color:${MUTED}">· ${esc(e.detail)}</span>` : "";
      const last = e.lastLabel && e.lastLabel !== "—" ? esc(e.lastLabel) + detail : "—";
      return `<tr>
        <td class="q-num">${i + 1}</td>
        <td class="q-name">${esc(e.name)}${e.timesLastYear ? ` <span class="q-count">(${e.timesLastYear})</span>` : ""}</td>
        <td class="q-last">${last}</td>
        <td class="q-since">${esc(e.sinceLabel)}</td>
      </tr>`;
    })
    .join("");
  return `<table class="q-table${opts?.compact ? " q-table--compact" : ""}">
    <thead><tr><th>#</th><th>שם</th><th>לאחרונה</th><th>מאז</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

export function renderShabbatGabbaiReportHtml(report: ShabbatGabbaiReport): string {
  const upcomingHtml = report.upcoming
    .map((week) => {
      const chiyuvRows = week.chiyuvim.length
        ? week.chiyuvim
            .map(
              (row) => `<tr>
            <td>${esc(row.name)}</td>
            <td>${esc(row.kindLabel)}</td>
            <td>${esc(row.whenLabel)}</td>
            <td>${
              row.assignedLabel
                ? `<span class="ok">${esc(row.assignedLabel)}</span>`
                : `<span class="warn">לא שובץ</span>`
            }</td>
          </tr>`
            )
            .join("")
        : `<tr><td colspan="4" style="color:${MUTED}">אין חיובים לשבת זו</td></tr>`;

      const dutyBits = week.duties.length
        ? `<div class="duty-chips">${week.duties
            .map((d) => `<span><strong>${esc(d.label)}:</strong> ${esc(d.name)}</span>`)
            .join("")}</div>`
        : "";

      return `<section class="week-card">
        <div class="week-head">
          <h2>${esc(week.title)}</h2>
          <p class="week-meta">${esc(week.hebrewDate)}${timesLine(week.times) ? ` · ${timesLine(week.times)}` : ""}</p>
        </div>
        <table class="chiyuv-table">
          <thead><tr><th>שם</th><th>חיוב</th><th>מתי</th><th>שובץ</th></tr></thead>
          <tbody>${chiyuvRows}</tbody>
        </table>
        ${dutyBits}
      </section>`;
    })
    .join("\n");

  const aliyahCols = report.aliyahQueues
    .map((q) => {
      const limited = q.tribe === "yisrael" ? q.entries.slice(0, 30) : q.entries.slice(0, 12);
      return `<div class="queue-col">
        <h3>${esc(q.label)}</h3>
        ${queueTable(limited, { compact: true })}
      </div>`;
    })
    .join("");

  // ישראלים ארוכים — פיצול לשתי עמודות כמו בדוגמה
  const yisrael = report.aliyahQueues.find((q) => q.tribe === "yisrael");
  const kohenLevi = report.aliyahQueues.filter((q) => q.tribe !== "yisrael");
  const yisraelMid = Math.ceil((yisrael?.entries.length ?? 0) / 2);
  const yisraelHtml = yisrael
    ? `<div class="queue-col"><h3>ישראלים</h3>${queueTable(yisrael.entries.slice(0, yisraelMid), { compact: true })}</div>
       <div class="queue-col"><h3 class="sr-only">ישראלים (המשך)</h3>${queueTable(yisrael.entries.slice(yisraelMid, 40), { compact: true })}</div>`
    : "";

  const aliyahGrid = `<div class="queue-grid">
    ${kohenLevi.map((q) => `<div class="queue-col"><h3>${esc(q.label)}</h3>${queueTable(q.entries.slice(0, 12), { compact: true })}</div>`).join("")}
    ${yisraelHtml}
  </div>`;

  void aliyahCols;

  const pastHtml = report.past.length
    ? `<section class="past-section">
        <h2 class="section-title">סיכום ${report.past.length} השבתות האחרונות</h2>
        <div class="past-grid">
          ${report.past
            .map(
              (p) => `<article class="past-card">
              <header>
                <h3>${esc(p.title)}</h3>
                <p>${esc(p.hebrewDate)}</p>
              </header>
              <div class="past-block">
                <h4>חזנים</h4>
                <ul>${p.hazanim.map((h) => `<li><span>${esc(h.label)}</span><strong>${esc(h.name)}</strong></li>`).join("")}</ul>
              </div>
              <div class="past-block">
                <h4>עולים</h4>
                <ul>${
                  p.olim.length
                    ? p.olim.map((o) => `<li><span>${esc(o.label)}</span><strong>${esc(o.name)}</strong></li>`).join("")
                    : `<li style="color:${MUTED}">לא נרשמו עליות</li>`
                }</ul>
              </div>
            </article>`
            )
            .join("")}
        </div>
      </section>`
    : "";

  const recentLine = report.animRecent.length
    ? `<p class="recent-line"><strong>10 האחרונים (אנעים):</strong> ${report.animRecent
        .map((r) => `${esc(r.name)} (${esc(r.hebrewDate || r.serviceDate)})`)
        .join(" · ")}</p>`
    : "";

  return `<!doctype html>
<html lang="he" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>דוח לשבתות הקרובות — ${esc(report.synagogueName)}</title>
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 1rem 1.15rem 2rem;
      font-family: "Segoe UI", "Heebo", Arial, sans-serif;
      color: ${INK};
      background: ${PAPER};
      line-height: 1.35;
    }
    .toolbar { margin-bottom: 0.85rem; }
    .toolbar button {
      border: 0;
      background: ${WINE};
      color: #fff;
      border-radius: 999px;
      padding: 0.45rem 1rem;
      font-weight: 700;
      cursor: pointer;
    }
    .hero {
      background: linear-gradient(135deg, ${WINE}, #5c1212);
      color: #fff;
      border-radius: 0.85rem;
      padding: 0.95rem 1.15rem;
      margin-bottom: 1.1rem;
      box-shadow: 0 10px 28px rgba(127,29,29,0.18);
    }
    .hero h1 { margin: 0; font-size: 1.35rem; font-weight: 800; }
    .hero p { margin: 0.35rem 0 0; opacity: 0.9; font-size: 0.92rem; }
    .week-card {
      border: 1px solid ${LINE};
      border-radius: 0.75rem;
      padding: 0.85rem 0.95rem 1rem;
      margin: 0 0 1rem;
      background: #fff;
      page-break-inside: avoid;
    }
    .week-head h2 { margin: 0; color: ${WINE}; font-size: 1.15rem; }
    .week-meta { margin: 0.25rem 0 0.7rem; color: ${MUTED}; font-size: 0.88rem; }
    table { width: 100%; border-collapse: collapse; }
    .chiyuv-table th, .chiyuv-table td, .q-table th, .q-table td {
      text-align: right;
      padding: 0.28rem 0.35rem;
      border-bottom: 1px solid ${LINE};
      font-size: 0.86rem;
      vertical-align: top;
    }
    .chiyuv-table thead th, .q-table thead th {
      color: ${WINE};
      border-bottom: 2px solid ${WINE};
      font-size: 0.8rem;
    }
    .warn { color: ${WARN}; font-weight: 700; }
    .ok { color: #166534; font-weight: 700; }
    .duty-chips {
      display: flex; flex-wrap: wrap; gap: 0.45rem 0.9rem;
      margin-top: 0.7rem; font-size: 0.84rem; color: ${MUTED};
    }
    .section-title {
      margin: 1.35rem 0 0.65rem;
      color: ${WINE};
      font-size: 1.12rem;
      border-bottom: 2px solid ${WINE};
      padding-bottom: 0.25rem;
    }
    .queue-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 0.75rem;
      margin-bottom: 0.85rem;
    }
    .queue-col {
      border: 1px solid ${LINE};
      border-radius: 0.65rem;
      padding: 0.55rem 0.55rem 0.7rem;
      background: #fff;
      min-width: 0;
    }
    .queue-col h3 {
      margin: 0 0 0.4rem;
      font-size: 0.95rem;
      color: ${WINE};
      background: ${WINE_SOFT};
      border-radius: 0.4rem;
      padding: 0.25rem 0.45rem;
    }
    .q-table--compact td, .q-table--compact th { font-size: 0.78rem; padding: 0.18rem 0.25rem; }
    .q-num { width: 1.4rem; color: ${MUTED}; }
    .q-count { color: ${MUTED}; font-size: 0.85em; }
    .q-since { white-space: nowrap; color: ${MUTED}; }
    .side-queues {
      display: grid;
      grid-template-columns: 1.2fr 0.8fr;
      gap: 0.85rem;
      margin: 0.85rem 0 1rem;
    }
    .panel {
      border: 1px solid ${LINE};
      border-radius: 0.75rem;
      background: #fff;
      padding: 0.7rem 0.8rem 0.9rem;
      page-break-inside: avoid;
    }
    .panel h2 {
      margin: 0 0 0.5rem;
      font-size: 1rem;
      color: ${WINE};
    }
    .recent-line {
      margin: 0.4rem 0 1rem;
      font-size: 0.82rem;
      color: ${MUTED};
      line-height: 1.5;
    }
    .past-section { margin-top: 1.25rem; page-break-before: always; }
    .past-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 0.65rem;
    }
    .past-card {
      border: 1px solid ${LINE};
      border-radius: 0.7rem;
      background: #fff;
      padding: 0.55rem 0.6rem 0.75rem;
      min-width: 0;
    }
    .past-card header h3 { margin: 0; color: ${WINE}; font-size: 0.98rem; }
    .past-card header p { margin: 0.15rem 0 0.45rem; color: ${MUTED}; font-size: 0.78rem; }
    .past-block h4 {
      margin: 0.45rem 0 0.25rem;
      font-size: 0.78rem;
      color: ${WINE};
      border-bottom: 1px solid ${LINE};
      padding-bottom: 0.15rem;
    }
    .past-block ul { list-style: none; margin: 0; padding: 0; }
    .past-block li {
      display: flex; justify-content: space-between; gap: 0.35rem;
      font-size: 0.74rem; padding: 0.12rem 0; border-bottom: 1px dotted ${LINE};
    }
    .past-block li span { color: ${MUTED}; flex: 0 1 auto; }
    .past-block li strong { font-weight: 700; text-align: left; }
    .sr-only {
      position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
      overflow: hidden; clip: rect(0,0,0,0); border: 0;
    }
    @media print {
      body { padding: 0.4rem; background: #fff; }
      .toolbar { display: none; }
      .hero { box-shadow: none; }
      .past-section { page-break-before: always; }
      .week-card, .panel, .past-card, .queue-col { break-inside: avoid; }
    }
    @media (max-width: 960px) {
      .queue-grid, .past-grid { grid-template-columns: 1fr 1fr; }
      .side-queues { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <div class="toolbar"><button type="button" onclick="window.print()">הדפסה / PDF</button></div>
  <header class="hero">
    <h1>בית הכנסת «${esc(report.synagogueName)}»${report.minyanName ? ` · ${esc(report.minyanName)}` : ""} — דוח לשבתות הקרובות</h1>
    <p>הופק ${esc(report.producedHebrew)} · ${esc(report.producedAtIso)}</p>
  </header>

  ${upcomingHtml}

  <h2 class="section-title">התור לעלייה לתורה בשבת</h2>
  ${aliyahGrid}

  <div class="side-queues">
    <section class="panel">
      <h2>התור לחזנות בשבת</h2>
      ${queueTable(report.chazanQueue.slice(0, 20), { showDetail: true })}
    </section>
    <section class="panel">
      <h2>התור לאנעים זמירות</h2>
      ${queueTable(report.animQueue.slice(0, 12))}
    </section>
  </div>
  ${recentLine}
  ${pastHtml}
</body>
</html>`;
}
