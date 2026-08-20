import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Minus, Plus, ShoppingBag, ShieldCheck } from "lucide-react";
import { Modal, DemoNote } from "@/components/ui/Modal";
import { useModal } from "@/lib/modal-context";
import { Button } from "@/components/ui/Button";
import { Media } from "@/components/ui/Media";
import { SuccessState } from "./shared";
import { cn, formatCOP } from "@/lib/utils";
import { products, brand } from "@/data/site";

/* ---------------------------------------------------------------- */
/* Tienda                                                            */
/* ---------------------------------------------------------------- */
export function StoreModal() {
  const [cart, setCart] = useState({});
  const { open } = useModal();

  const add = (id, delta) =>
    setCart((c) => {
      const next = Math.max((c[id] ?? 0) + delta, 0);
      const copy = { ...c };
      if (next === 0) delete copy[id];
      else copy[id] = next;
      return copy;
    });

  const { count, total } = useMemo(() => {
    let count = 0;
    let total = 0;
    for (const [id, qty] of Object.entries(cart)) {
      const p = products.find((x) => x.id === Number(id));
      if (p) {
        count += qty;
        total += p.price * qty;
      }
    }
    return { count, total };
  }, [cart]);

  return (
    <Modal id="tienda" eyebrow="Tienda" title="Suplementos y accesorios" size="lg">
      <div className="flex flex-col gap-7">
        <p className="leading-relaxed text-steel-300">
          Retiro en el gimnasio sin costo o entrega a domicilio en {brand.city}.
        </p>

        <div className="grid gap-4 sm:grid-cols-2">
          {products.map((p) => (
            <article
              key={p.id}
              className="group flex gap-4 border border-ink-700 bg-ink-950 p-4 transition-colors duration-300 hover:border-ink-600"
            >
              <Media
                src={p.src}
                alt={p.name}
                className="h-24 w-24 shrink-0"
                imgClassName="transition-transform duration-700 group-hover:scale-105"
              />
              <div className="flex flex-1 flex-col justify-between gap-3">
                <div className="flex flex-col gap-1.5">
                  <span className="eyebrow text-[0.58rem] text-flame-500">
                    {p.category}
                  </span>
                  <h4 className="text-[0.95rem] font-600 leading-snug text-chalk">
                    {p.name}
                  </h4>
                  <span className="font-display text-[1.2rem] tracking-wide text-chalk">
                    {formatCOP(p.price)}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {cart[p.id] ? (
                    <div className="flex items-center border border-ink-600">
                      <button
                        onClick={() => add(p.id, -1)}
                        aria-label="Quitar uno"
                        className="grid h-9 w-9 place-items-center text-steel-300 transition-colors hover:text-flame-400"
                      >
                        <Minus size={13} />
                      </button>
                      <span className="w-8 text-center font-display text-[1rem] text-chalk">
                        {cart[p.id]}
                      </span>
                      <button
                        onClick={() => add(p.id, 1)}
                        aria-label="Agregar uno"
                        className="grid h-9 w-9 place-items-center text-steel-300 transition-colors hover:text-flame-400"
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => add(p.id, 1)}>
                      Agregar
                    </Button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>

        <AnimatePresence>
          {count > 0 && (
            <motion.div
              key="carrito"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-wrap items-center justify-between gap-4 border border-flame-500/50 bg-ink-850 p-5"
            >
              <div className="flex items-center gap-3">
                <ShoppingBag size={18} className="text-flame-500" />
                <span className="text-[0.9rem] text-steel-300">
                  {count} {count === 1 ? "producto" : "productos"}
                </span>
                <span className="font-display text-[1.5rem] text-chalk">
                  {formatCOP(total)}
                </span>
              </div>
              <Button size="sm" onClick={() => open("pagos")}>
                Ir a pagar
              </Button>
            </motion.div>
          )}
        </AnimatePresence>

        <DemoNote>
          Catálogo y precios de muestra. La tienda real se conecta al inventario del
          gimnasio.
        </DemoNote>
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- */
/* Pagos                                                             */
/* ---------------------------------------------------------------- */
const METHODS = [
  { id: "nequi", name: "Nequi", note: "Transferencia inmediata" },
  { id: "daviplata", name: "Daviplata", note: "Transferencia inmediata" },
  { id: "pse", name: "PSE", note: "Débito desde tu banco" },
  { id: "tarjeta", name: "Tarjeta", note: "Crédito o débito" },
];

export function PaymentModal() {
  const [method, setMethod] = useState("nequi");
  const [done, setDone] = useState(false);

  return (
    <Modal id="pagos" eyebrow="Pago seguro" title="Elige cómo pagar">
      {done ? (
        <SuccessState
          title="Pago simulado"
          body="En la versión final recibirías el comprobante por WhatsApp y correo, y tu membresía quedaría activa al instante."
          onReset={() => setDone(false)}
          resetLabel="Volver"
        />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setDone(true);
          }}
          className="flex flex-col gap-7"
        >
          <div className="grid gap-2.5 sm:grid-cols-2">
            {METHODS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMethod(m.id)}
                className={cn(
                  "flex flex-col gap-1.5 border p-5 text-left transition-colors duration-250",
                  method === m.id
                    ? "border-flame-500 bg-ink-850"
                    : "border-ink-700 hover:border-steel-400"
                )}
              >
                <span className="font-display text-[1.35rem] text-chalk">
                  {m.name}
                </span>
                <span className="text-[0.78rem] text-steel-400">{m.note}</span>
              </button>
            ))}
          </div>

          <div className="flex items-start gap-3.5 border border-ink-700 bg-ink-950 p-5">
            <ShieldCheck size={18} className="mt-0.5 shrink-0 text-flame-500" />
            <p className="text-[0.85rem] leading-relaxed text-steel-400">
              Esta es una maqueta de demostración. No pide ni procesa datos
              financieros reales. En producción el cobro lo gestiona una pasarela
              certificada y el sitio nunca almacena los datos de la tarjeta.
            </p>
          </div>

          <Button type="submit" className="w-full">
            Simular pago con {METHODS.find((m) => m.id === method)?.name}
          </Button>
        </form>
      )}
    </Modal>
  );
}
