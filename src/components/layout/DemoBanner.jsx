import { useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import { brand } from "@/data/site";

/**
 * Aviso permanente de que el sitio es una demostración.
 *
 * El sitio simula pagos, portal de clientes y reservas que no existen.
 * Publicarlo sin aclararlo podría confundir a personas que busquen un
 * gimnasio real, así que el aviso es lo primero que se lee.
 */
export function DemoBanner() {
  const [visible, setVisible] = useState(true);
  if (!brand.demo || !visible) return null;

  return (
    <aside
      role="note"
      className="relative z-[130] flex items-start gap-3 border-b border-flame-500/30 bg-flame-500/10 px-5 py-3 md:px-10"
    >
      <AlertTriangle size={15} className="mt-0.5 shrink-0 text-flame-400" />
      <p className="flex-1 text-[0.8rem] leading-relaxed text-steel-300">
        <strong className="font-600 text-chalk">Proyecto de demostración.</strong>{" "}
        {brand.full} es un gimnasio ficticio. Los pagos, reservas y el portal de
        clientes son maquetas: no procesan datos reales ni existe el negocio.
      </p>
      <button
        onClick={() => setVisible(false)}
        aria-label="Ocultar aviso de demostración"
        className="shrink-0 text-steel-400 transition-colors hover:text-chalk"
      >
        <X size={15} />
      </button>
    </aside>
  );
}
