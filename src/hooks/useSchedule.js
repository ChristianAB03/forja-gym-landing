import { useEffect, useState } from "react";
import { nowInBogota, minutesToLabel } from "@/lib/utils";
import { schedule, occupancyCurve } from "@/data/site";

/**
 * Estado del gimnasio en tiempo real (hora de Colombia).
 * Alimenta la píldora "abierto ahora" y el indicador de aforo.
 */
export function useSchedule() {
  const [state, setState] = useState(() => compute());

  useEffect(() => {
    const t = setInterval(() => setState(compute()), 30000);
    return () => clearInterval(t);
  }, []);

  return state;
}

function compute() {
  const { day, minutes } = nowInBogota();
  const today = schedule.find((d) => d.day === day);
  const blocks = today?.blocks ?? [];

  const current = blocks.find(([from, to]) => minutes >= from && minutes < to);
  const upcoming = blocks.find(([from]) => minutes < from);

  let label;
  if (current) {
    label = `Cierra a las ${minutesToLabel(current[1])}`;
  } else if (upcoming) {
    label = `Abre a las ${minutesToLabel(upcoming[0])}`;
  } else {
    const nextDay = nextOpenDay(day);
    label = `Abre ${nextDay.when} a las ${minutesToLabel(nextDay.at)}`;
  }

  const slot = occupancyCurve.find((s) => minutes >= s.from && minutes < s.to);

  return {
    isOpen: Boolean(current),
    label,
    today: today?.label ?? "",
    dayIndex: day,
    minutes,
    occupancy: current && slot ? slot.level : 0,
    occupancyTag: current && slot ? slot.tag : "Cerrado",
  };
}

function nextOpenDay(fromDay) {
  for (let i = 1; i <= 7; i++) {
    const d = (fromDay + i) % 7;
    const entry = schedule.find((s) => s.day === d);
    if (entry && entry.blocks.length) {
      return {
        when: i === 1 ? "mañana" : `el ${entry.label.toLowerCase()}`,
        at: entry.blocks[0][0],
      };
    }
  }
  return { when: "pronto", at: 300 };
}
