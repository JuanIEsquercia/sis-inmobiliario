import Link from "next/link";
import { Hero } from "@/components/Hero";
import { PropertyCard } from "@/components/PropertyCard";
import { ServiciosSection } from "@/components/ServiciosSection";
import { CalculadoraAlquilerSection } from "@/components/CalculadoraAlquilerSection";
import { FAQSection } from "@/components/FAQSection";
import { PartnerLogosCarousel } from "@/components/PartnerLogosCarousel";
import { ContactForm } from "@/components/ContactForm";
import { getFeaturedListings, getFilterOptions } from "@/lib/listings";
import { getActivePartnerLogos } from "@/lib/site";

export default async function HomePage() {
  const [featured, filterOptions, partnerLogos] = await Promise.all([
    getFeaturedListings(),
    getFilterOptions(),
    getActivePartnerLogos(),
  ]);

  return (
    <div>
      <Hero cities={filterOptions.cities} propertyTypes={filterOptions.propertyTypes} />

      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-16 flex flex-col gap-12 sm:gap-16">
        <section>
          <div className="mb-5 flex items-end justify-between gap-4">
            <div>
              <span className="block text-[11px] font-bold uppercase tracking-widest text-accent">Destacadas</span>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">Publicadas recientemente</h2>
            </div>
            <Link
              href="/propiedades"
              className="shrink-0 rounded-xl border border-border/70 bg-surface px-3.5 py-2 text-xs font-semibold text-accent hover:border-accent/40 transition-colors"
            >
              Ver todas →
            </Link>
          </div>
          {featured.length === 0 ? (
            <p className="text-sm text-muted">Todavía no hay propiedades sincronizadas.</p>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {featured.map((listing) => (
                <PropertyCard key={listing.id} listing={listing} />
              ))}
            </div>
          )}
        </section>

        <ServiciosSection />

        <CalculadoraAlquilerSection />

        <FAQSection />

        <section>
          <div className="mb-6 text-center">
            <h2 className="text-lg font-semibold text-foreground">¿No encontrás lo que buscás?</h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted">
              Contanos qué necesitás y te avisamos apenas tengamos algo para vos.
            </p>
          </div>
          <div className="mx-auto max-w-2xl">
            <ContactForm />
          </div>
        </section>

        <PartnerLogosCarousel logos={partnerLogos} />
      </div>
    </div>
  );
}
