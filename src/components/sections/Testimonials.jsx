import { Swiper, SwiperSlide } from "swiper/react";
import { Autoplay, Pagination, Keyboard } from "swiper/modules";
import { Quote } from "lucide-react";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Reveal } from "@/components/ui/Reveal";
import { testimonials } from "@/data/site";

import "swiper/css";
import "swiper/css/pagination";

export function Testimonials() {
  return (
    <section id="testimonios" className="relative py-24 md:py-36">
      <div className="shell flex flex-col gap-14">
        <SectionHeader
          index="08"
          eyebrow="Testimonios"
          title="Lo que dicen quienes ya entrenan"
        />

        <Reveal from="fade">
          <Swiper
            modules={[Autoplay, Pagination, Keyboard]}
            spaceBetween={20}
            slidesPerView={1}
            keyboard
            autoplay={{ delay: 5200, disableOnInteraction: false }}
            pagination={{ clickable: true }}
            breakpoints={{
              768: { slidesPerView: 2 },
              1180: { slidesPerView: 3 },
            }}
            className="!pb-14"
          >
            {testimonials.map((t) => (
              <SwiperSlide key={t.id} className="!h-auto">
                <figure className="flex h-full flex-col gap-6 border border-ink-800 bg-ink-900 p-8">
                  <Quote size={22} className="shrink-0 text-flame-500" />

                  <blockquote className="flex-1 text-[1.02rem] leading-relaxed text-steel-300">
                    {t.quote}
                  </blockquote>

                  <figcaption className="flex items-end justify-between gap-4 border-t border-ink-800 pt-5">
                    <div className="flex flex-col gap-1">
                      <span className="text-[0.9rem] font-600 text-chalk">
                        {t.name}
                      </span>
                      <span className="text-[0.78rem] text-steel-500">
                        {t.detail}
                      </span>
                    </div>
                    <span className="font-display text-[1.35rem] leading-none text-flame-500">
                      {t.result}
                    </span>
                  </figcaption>
                </figure>
              </SwiperSlide>
            ))}
          </Swiper>
        </Reveal>

        <p className="text-[0.8rem] text-steel-500">
          Testimonios ficticios, escritos para la demostración. No son reseñas de
          personas reales.
        </p>
      </div>
    </section>
  );
}
