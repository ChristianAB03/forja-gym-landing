import { Marquee } from "@/components/ui/Marquee";

/** Cinta de ritmo entre secciones. Recoge el tono de las publicaciones del gym. */
export function Band() {
  return (
    <section
      aria-hidden="true"
      className="overflow-hidden border-b border-ink-800 bg-ink-900 py-7"
    >
      <Marquee
        items={["Disciplina", "Fuerza", "Constancia", "Resultados", "Comunidad"]}
        className="mask-fade-x"
        outlined
      />
    </section>
  );
}
