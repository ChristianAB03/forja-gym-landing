import { lazy, Suspense, useEffect } from "react";
import { MotionConfig } from "framer-motion";
import { ModalProvider } from "@/components/ui/Modal";
import { useModal } from "@/lib/modal-context";
import { Navbar } from "@/components/layout/Navbar";
import { DemoBanner } from "@/components/layout/DemoBanner";
import { Footer } from "@/components/layout/Footer";
import { WhatsAppDock } from "@/components/layout/WhatsAppDock";

import { Hero } from "@/components/sections/Hero";
import { Stats } from "@/components/sections/Stats";
import { Band } from "@/components/sections/Band";
import { WhyUs } from "@/components/sections/WhyUs";
import { Facilities } from "@/components/sections/Facilities";
import { Transformations } from "@/components/sections/Transformations";
import { Schedule } from "@/components/sections/Schedule";
import { Plans } from "@/components/sections/Plans";
import { Classes } from "@/components/sections/Classes";
import { Coaches } from "@/components/sections/Coaches";
import { DeferUntilInteraction } from "@/components/ui/DeferUntilInteraction";
import { Tools } from "@/components/sections/Tools";
import { InstagramFeed } from "@/components/sections/InstagramFeed";
import { Faq } from "@/components/sections/Faq";
import { FinalCta } from "@/components/sections/FinalCta";

const loadFeatureModals = () => import("@/components/features/FeatureModals");
const FeatureModals = lazy(loadFeatureModals);

// Los testimonios arrastran Swiper: se cargan al acercarse a la sección.
const Testimonials = lazy(() =>
  import("@/components/sections/Testimonials").then((m) => ({
    default: m.Testimonials,
  }))
);

/** Monta las pantallas funcionales solo tras la primera interacción. */
function DeferredModals() {
  const { hasOpened } = useModal();

  // Precarga el chunk cuando el navegador está libre, para que el primer
  // clic abra al instante y no espere a la descarga.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 1800));
    const id = idle(() => loadFeatureModals());
    return () => window.cancelIdleCallback?.(id);
  }, []);

  if (!hasOpened) return null;
  return (
    <Suspense fallback={null}>
      <FeatureModals />
    </Suspense>
  );
}

export default function App() {
  return (
    /* reducedMotion="user" respeta la preferencia del sistema: el CSS por sí
       solo no alcanza a las animaciones de framer-motion. */
    <MotionConfig reducedMotion="user">
      <ModalProvider>
        <a
          href="#contenido"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:bg-flame-500 focus:px-5 focus:py-3 focus:text-[0.8rem] focus:font-700 focus:uppercase focus:tracking-[0.14em] focus:text-ink-950"
        >
          Saltar al contenido
        </a>

        <DemoBanner />
        <Navbar />

        <main id="contenido">
          <Hero />
          <Stats />
          <Band />
          <WhyUs />
          <Facilities />
          <Transformations />
          <Schedule />
          <Plans />
          <Classes />
          <Coaches />
          <DeferUntilInteraction minHeight="46rem">
            <Testimonials />
          </DeferUntilInteraction>
          <Tools />
          <InstagramFeed />
          <Faq />
          <FinalCta />
        </main>

        <Footer />
        <WhatsAppDock />

        <DeferredModals />
      </ModalProvider>
    </MotionConfig>
  );
}
