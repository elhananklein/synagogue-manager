import { cn } from "@/lib/utils";
import type { AllMinyanPrayersBoardData } from "@/lib/all-minyan-prayers";

export function AllMinyanPrayersBoard({
  data,
  className
}: {
  data: AllMinyanPrayersBoardData;
  className?: string;
}) {
  return (
    <div className={cn("all-minyan-prayers", className)} dir="rtl">
      <p className="all-minyan-prayers-title">{data.title}</p>
      <ul className="all-minyan-prayers-list">
        {data.groups.map((group) => (
          <li
            key={group.time}
            className={cn("all-minyan-prayers-group", group.shared && "all-minyan-prayers-group--shared")}
          >
            <div className="all-minyan-prayers-time">{group.time}</div>
            <ul className="all-minyan-prayers-entries">
              {group.entries.map((entry, index) => (
                <li key={`${entry.hall}-${entry.label}-${index}`} className="all-minyan-prayers-entry">
                  <span className="all-minyan-prayers-label">{entry.label}</span>
                  <span className="all-minyan-prayers-hall">{entry.hall}</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
