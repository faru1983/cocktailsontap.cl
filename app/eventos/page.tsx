import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import CotizarGateway from '@/components/wizard/CotizarGateway';
import { fetchAllProductData } from '@/lib/serverData';
import FloatingWhatsapp from '@/components/shared/FloatingWhatsapp';
import FaqSection from '@/components/sections/FaqSection';
import { BARRA_MOVIL_FAQS } from '@/lib/seoFaqs';

export const metadata: Metadata = {
    title: 'Cotizar Bar Móvil y Barra Móvil para Eventos',
    description: 'Cotiza en segundos tu barra móvil autoservicio para matrimonios, cumpleaños y eventos en Santiago. Elige variedades, invitados y fecha online.',
    alternates: {
        canonical: '/eventos',
    },
};

export default async function EventosPage() {
    const { cocktails, eventTypes, comunas, regions, categories } = await fetchAllProductData();

    return (
        <main data-page="eventos" className="min-h-screen bg-brand-bg relative flex flex-col pt-8 md:pt-12">
            <h1 className="sr-only">Cotizar Bar Móvil y Barra Móvil Autoservicio para Eventos en Santiago - Cocktails on Tap Chile</h1>
            <div className="flex-1">
                <Suspense fallback={<div className="flex items-center justify-center min-h-[400px]"><div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div></div>}>
                    <CotizarGateway
                        cocktails={cocktails}
                        eventTypes={eventTypes}
                        comunas={comunas}
                        regions={regions}
                        categories={categories}
                        initialServiceType="event"
                    />
                </Suspense>
            </div>

            <section className="py-12 bg-white border-t border-brand-border">
                <div className="max-w-[900px] mx-auto px-6 text-brand-text-muted text-sm md:text-base leading-relaxed space-y-4">
                    <h2 className="text-xl md:text-2xl font-extrabold text-brand-text">
                        Barra móvil autoservicio para eventos en Santiago
                    </h2>
                    <p>
                        En Cocktails on Tap ofrecemos una alternativa ágil al servicio tradicional de bartender o barman para eventos. Instalamos tu estación lista para servir con hielo suficiente, decoraciones deshidratadas, vasos y accesorios de bar, y volvemos a retirar al terminar.
                    </p>
                    <p>
                        ¿Organizas una boda o un evento corporativo? Conoce nuestras guías dedicadas para{' '}
                        <Link href="/barra-movil-eventos" className="text-primary font-semibold hover:underline">bar móvil para eventos</Link>,{' '}
                        <Link href="/bartender-para-eventos" className="text-primary font-semibold hover:underline">alternativa a bartender</Link>,{' '}
                        <Link href="/eventos-matrimonios" className="text-primary font-semibold hover:underline">matrimonios</Link> y{' '}
                        <Link href="/eventos-empresas" className="text-primary font-semibold hover:underline">eventos de empresa</Link>.
                    </p>
                </div>
            </section>

            <FaqSection
                title="Dudas frecuentes al cotizar tu evento"
                subtitle=""
                items={BARRA_MOVIL_FAQS}
                bgClassName="bg-brand-bg"
            />

            <FloatingWhatsapp message="Hola, estoy cotizando un evento y tengo las siguientes dudas:" />
        </main>
    );
}

