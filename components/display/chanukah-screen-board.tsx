"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";

type ChanukahScreenBoardProps = {
  title: string | null | undefined;
  litCandles: number | null | undefined;
  className?: string;
  /** וריאנט מובייל — קומפקטי יותר */
  compact?: boolean;
};

/** זרועות מקושתות מהמרכז החוצה-ולמעלה (חנוכייה קלאסית). נרות חדשים מימין. */
function Chanukiah({ lit, compact }: { lit: number; compact?: boolean }) {
  const uid = useId().replace(/:/g, "");
  const brassId = `chanukah-brass-${uid}`;
  const waxId = `chanukah-wax-${uid}`;
  const flameId = `chanukah-flame-${uid}`;
  const glowId = `chanukah-glow-${uid}`;
  const litCount = Math.max(0, Math.min(8, Math.round(lit)));

  // 4 זרועות לכל צד: [x של הנר, נקודת בקרה לקשת]
  const leftArms = [
    { x: 34, cpx: 86 },
    { x: 66, cpx: 106 },
    { x: 98, cpx: 126 },
    { x: 128, cpx: 144 }
  ];
  const rightArms = [
    { x: 192, cpx: 176 },
    { x: 224, cpx: 194 },
    { x: 256, cpx: 214 },
    { x: 288, cpx: 234 }
  ];
  const arms = [...leftArms, ...rightArms];
  const cupY = 58;
  const hubY = 130;

  /** במת השמש צרה וגבוהה — לא נוגעת בנרות הפנימיים */
  const shamashCupY = 18;

  function renderCandle(x: number, cupAt: number, isLit: boolean, key: string) {
    const bodyH = 32;
    return (
      <g key={key}>
        <ellipse cx={x} cy={cupAt + 3} rx="8" ry="3.6" fill={`url(#${brassId})`} />
        <rect
          x={x - 4}
          y={cupAt - bodyH + 5}
          width="8"
          height={bodyH}
          rx="2.5"
          fill={isLit ? `url(#${waxId})` : "#cbb892"}
          opacity={isLit ? 1 : 0.75}
        />
        {isLit ? (
          <>
            <circle cx={x} cy={cupAt - bodyH - 1} r="12" fill={`url(#${glowId})`} />
            <path
              d={`M${x} ${cupAt - bodyH - 16} C${x - 5.5} ${cupAt - bodyH - 5}, ${x - 4} ${cupAt - bodyH + 2}, ${x} ${cupAt - bodyH + 5} C${x + 4} ${cupAt - bodyH + 2}, ${x + 5.5} ${cupAt - bodyH - 5}, ${x} ${cupAt - bodyH - 16} Z`}
              fill={`url(#${flameId})`}
            />
            <path
              d={`M${x} ${cupAt - bodyH - 10} C${x - 2.2} ${cupAt - bodyH - 3}, ${x - 1.8} ${cupAt - bodyH + 1}, ${x} ${cupAt - bodyH + 3} C${x + 1.8} ${cupAt - bodyH + 1}, ${x + 2.2} ${cupAt - bodyH - 3}, ${x} ${cupAt - bodyH - 10} Z`}
              fill="#fffbeb"
              opacity="0.9"
            />
          </>
        ) : (
          <rect x={x - 1.1} y={cupAt - bodyH} width="2.2" height="5" rx="1" fill="#9a8350" opacity="0.75" />
        )}
      </g>
    );
  }

  return (
    <svg
      className={cn("display-chanukiah", compact && "display-chanukiah--compact")}
      viewBox="0 -40 320 240"
      role="img"
      aria-label={`חנוכייה עם ${litCount} נרות דולקים`}
    >
      <defs>
        <linearGradient id={brassId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffe9a8" />
          <stop offset="40%" stopColor="#d4a63a" />
          <stop offset="100%" stopColor="#7a5a18" />
        </linearGradient>
        <linearGradient id={waxId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#fff8e1" />
          <stop offset="50%" stopColor="#ffe29a" />
          <stop offset="100%" stopColor="#efc65a" />
        </linearGradient>
        <linearGradient id={flameId} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="#ea580c" />
          <stop offset="45%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#fef3c7" />
        </linearGradient>
        <radialGradient id={glowId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fde68a" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* בסיס */}
      <ellipse cx="160" cy="188" rx="70" ry="8" fill="#6b4e14" opacity="0.28" />
      <path
        d="M100 170 H220 C232 170 238 176 238 182 C238 188 232 192 220 192 H100 C88 192 82 188 82 182 C82 176 88 170 100 170 Z"
        fill={`url(#${brassId})`}
      />
      <path
        d="M122 154 H198 C208 154 214 159 214 164 C214 169 208 174 198 174 H122 C112 174 106 169 106 164 C106 159 112 154 122 154 Z"
        fill={`url(#${brassId})`}
      />

      {/* עמוד מרכזי — עד מתחת לבמת השמש, בלי לחתוך את הנר */}
      <rect x="151" y={shamashCupY + 8} width="18" height={170 - (shamashCupY + 8)} rx="5" fill={`url(#${brassId})`} />
      <ellipse cx="160" cy={hubY - 4} rx="15" ry="6.5" fill={`url(#${brassId})`} />

      {/* זרועות מקושתות: מהמרכז החוצה ולמעלה */}
      {arms.map((arm, index) => (
        <path
          key={`arm-${index}`}
          d={`M160 ${hubY} Q ${arm.cpx} ${(hubY + cupY) / 2 + 8} ${arm.x} ${cupY + 6}`}
          fill="none"
          stroke={`url(#${brassId})`}
          strokeWidth="7"
          strokeLinecap="round"
        />
      ))}

      {/* צוואר + מדף צר לשמש — מעל השורה, בלי לחתוך נרות */}
      <rect x="153" y={shamashCupY + 8} width="14" height={hubY - shamashCupY - 20} rx="4" fill={`url(#${brassId})`} />
      <ellipse cx="160" cy={shamashCupY + 10} rx="14" ry="5" fill={`url(#${brassId})`} />

      {arms.map((arm, index) => {
        const fromRight = 7 - index;
        return renderCandle(arm.x, cupY, fromRight < litCount, `candle-${index}`);
      })}

      {renderCandle(160, shamashCupY, litCount > 0, "shamash")}
    </svg>
  );
}

/** תהלים ל׳ — מזמור שיר חנוכת הבית לדוד */
const MIZMOR_CHANUKAT_HABAYIT = [
  "מזמור שיר חנוכת הבית לדוד",
  "ארוממך ה׳ כי דליתני ולא שמחת אויבי לי",
  "ה׳ אלהי שועתי אליך ותרפאני",
  "ה׳ העלית מן שאול נפשי חייתני מירדי בור",
  "זמרו לה׳ חסידיו והודו לזכר קדשו",
  "כי רגע באפו חיים ברצונו בערב ילין בכי ולבקר רנה",
  "ואני אמרתי בשלוי בל אמוט לעולם",
  "ה׳ ברצונך העמדת להררי עז הסתרת פניך הייתי נבהל",
  "אליך ה׳ אקרא ואל ה׳ אתחנן",
  "מה בצע בדמי ברדתי אל שחת היודך עפר היגיד אמתך",
  "שמע ה׳ וחנני ה׳ היה עזר לי",
  "הפכת מספדי למחול לי פתחת שקי ותאזרני שמחה",
  "למען יזמרך כבוד ולא ידם ה׳ אלהי לעולם אודך"
] as const;

export function ChanukahScreenBoard({ title, litCandles, className, compact }: ChanukahScreenBoardProps) {
  const lit = typeof litCandles === "number" && Number.isFinite(litCandles) ? litCandles : 0;
  const heading = title?.trim() || "חנוכה";

  return (
    <div className={cn("display-chanukah-board", compact && "display-chanukah-board--compact", className)}>
      <p className="display-chanukah-title display-chanukah-title--top">{heading}</p>

      {/* ב־RTL העמודה הראשונה = ימין המסך (מזמור), והשנייה = שמאל (חנוכייה). */}
      <div className="display-chanukah-split">
        <aside className="display-chanukah-mizmor" aria-label="מזמור שיר חנוכת הבית לדוד">
          <div className="display-chanukah-mizmor-scroll">
            {MIZMOR_CHANUKAT_HABAYIT.map((line, index) => (
              <p key={line} className="display-chanukah-mizmor-line">
                {line}
              </p>
            ))}
          </div>
        </aside>

        <div className="display-chanukah-hero">
          <div className="display-chanukiah-wrap">
            <Chanukiah lit={lit} compact={compact} />
          </div>
        </div>
      </div>
    </div>
  );
}
