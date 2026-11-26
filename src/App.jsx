import { MotionConfig } from "framer-motion";
import { Navbar } from "@/components/layout/Navbar";
import { DemoBanner } from "@/components/layout/DemoBanner";
import { Footer } from "@/components/layout/Footer";

import { Hero } from "@/components/sections/Hero";
import { Schedule } from "@/components/sections/Schedule";
import { MembershipLookup } from "@/components/sections/MembershipLookup";

export default function App() {
  return (
    /* reducedMotion="user" respeta la preferencia del sistema: el CSS por sí
       solo no alcanza a las animaciones de framer-motion. */
    <MotionConfig reducedMotion="user">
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
        <Schedule />
        <MembershipLookup />
      </main>

      <Footer />
    </MotionConfig>
  );
}
