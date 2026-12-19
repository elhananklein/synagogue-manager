import { cn } from "@/lib/utils";
import type { ServiceDutyDisplayItem } from "@/lib/service-duty-roles";

export type { ServiceDutyDisplayItem };

export function ServiceDutiesBoard({
  title,
  items,
  className
}: {
  title?: string | null;
  items: ServiceDutyDisplayItem[];
  className?: string;
}) {
  return (
    <div className={cn("service-duties-board", className)} dir="rtl">
      <p className="service-duties-board-title">{title?.trim() || "תורנויות השבת"}</p>
      <ul className="service-duties-board-list">
        {items.map((item) => (
          <li key={item.roleKey} className="service-duties-board-row">
            <span className="service-duties-board-role">{item.label}</span>
            <span className="service-duties-board-name">{item.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
