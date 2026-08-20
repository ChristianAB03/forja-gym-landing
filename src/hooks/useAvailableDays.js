import { schedule } from "@/data/site";

/** Próximos días con atención, derivados del horario real del gimnasio. */
export function useAvailableDays(count = 8) {
  const days = [];
  const cursor = new Date();

  while (days.length < count) {
    const dow = cursor.getDay();
    const entry = schedule.find((s) => s.day === dow);
    if (entry?.blocks.length) {
      days.push({
        key: cursor.toISOString().slice(0, 10),
        dow,
        label: entry.label.slice(0, 3),
        date: cursor.getDate(),
        month: cursor.toLocaleDateString("es-CO", { month: "short" }),
        blocks: entry.blocks,
      });
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}
