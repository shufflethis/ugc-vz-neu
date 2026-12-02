import Image from 'next/image';
import Link from 'next/link';
import { Calendar } from 'lucide-react';

export default function FloFounderCard() {
  const bookingHref = process.env.NEXT_PUBLIC_FLO_BOOKING_URL || '/contact?topic=flo';
  const isExternalBooking = /^https?:\/\//i.test(bookingHref);

  return (
    <section
      aria-labelledby="home-flo-title"
      className="bg-white px-5 py-16 sm:px-8 sm:py-24"
    >
      <div className="mx-auto max-w-[1200px]">
        <div className="grid items-center gap-8 rounded-[16px] border border-[#DCE2EA] bg-[#F5F7FA] p-6 shadow-[0_2px_4px_rgba(6,69,143,0.04)] sm:p-10 lg:grid-cols-12 lg:gap-12">
          {/* 4:5 Portrait von Florian Runge */}
          <div className="lg:col-span-4">
            <div className="relative mx-auto aspect-[4/5] w-full max-w-[280px] overflow-hidden rounded-[14px] border border-[#DCE2EA] bg-black shadow-card lg:mx-0">
              <Image
                src="/team/florian.webp"
                alt="Florian Runge, Brand Partnerships bei UGC VZ"
                fill
                sizes="(max-width: 1024px) 280px, 320px"
                className="object-cover object-top"
              />
            </div>
          </div>

          <div className="lg:col-span-8">
            <p className="text-sm font-medium text-[#06458F]">Direkter Ansprechpartner in Berlin</p>
            <h2 id="home-flo-title" className="sr-only">
              Persönlicher Kontakt mit Florian Runge
            </h2>
            <blockquote className="mt-3 font-display text-2xl font-semibold leading-snug tracking-[-0.015em] text-[#202124] sm:text-[28px] sm:leading-[38px]">
              „Wir haben UGC VZ gebaut, weil wir bei famefact jeden Tag sehen, wie viel Zeit Marken mit Creator-Mails verlieren. Wenn du eine erste Kampagne testen willst, sprich direkt mit mir.“
            </blockquote>

            <div className="mt-6 flex flex-col items-start justify-between gap-5 border-t border-[#DCE2EA] pt-6 sm:flex-row sm:items-center">
              <div>
                <p className="font-semibold text-[#202124]">Florian Runge</p>
                <p className="text-sm text-[#5C6470]">Brand Partnerships, UGC VZ · Berlin</p>
              </div>

              {isExternalBooking ? (
                <a
                  href={bookingHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-press inline-flex min-h-[48px] items-center gap-2 rounded-[8px] bg-[#06458F] px-6 text-sm font-semibold text-white shadow-[0_4px_14px_rgba(6,69,143,0.22)] hover:-translate-y-[1px] hover:bg-[#053673]"
                >
                  <Calendar size={16} aria-hidden="true" />
                  15 Minuten mit Flo sprechen
                </a>
              ) : (
                <Link
                  href={bookingHref}
                  className="btn-press inline-flex min-h-[48px] items-center gap-2 rounded-[8px] bg-[#06458F] px-6 text-sm font-semibold text-white shadow-[0_4px_14px_rgba(6,69,143,0.22)] hover:-translate-y-[1px] hover:bg-[#053673]"
                >
                  <Calendar size={16} aria-hidden="true" />
                  15 Minuten mit Flo sprechen
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
