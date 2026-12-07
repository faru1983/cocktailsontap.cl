import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import CotizarGateway from '@/components/wizard/CotizarGateway';
import { fetchAllProductData } from '@/lib/serverData';
import FloatingWhatsapp from '@/components/shared/FloatingWhatsapp';

export const metadata: Metadata = {
    title: 'Barriles de Cócteles 5L a Domicilio en Chile',
    description: 'Compra barriles desechables de 5 litros (25 cócteles listos para servir). Despacho en Santiago y envío a regiones por Blue Express.',
    alternates: {
        canonical: '/barriles',
    },
};

export default async function BarrilesPage() {
    const { cocktails, eventTypes, comunas, regions, categories } = await fetchAllProductData();

    return (
        <main data-page="barriles" className="min-h-screen bg-brand-bg relative flex flex-col pt-8 md:pt-12">
            <h1 className="sr-only">Barriles Desechables de Cócteles 5 Litros a Domicilio - Cocktails on Tap Chile</h1>
            <div className="flex-1">
                <Suspense fallback={<div className="flex items-center justify-center min-h-[400px]"><div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div></div>}>
                    <CotizarGateway
                        cocktails={cocktails}
                        eventTypes={eventTypes}
                        comunas={comunas}
                        regions={regions}
                        categories={categories}
                        initialServiceType="direct"
                    />
                </Suspense>
            </div>

            <section className="py-12 bg-white border-t border-brand-border">
                <div className="max-w-[900px] mx-auto px-6 text-brand-text-muted text-sm md:text-base leading-relaxed space-y-3">
                    <h2 className="text-xl md:text-2xl font-extrabold text-brand-text">
                        Barriles de cócteles 5L listos para servir en todo Chile
                    </h2>
                    <p>
                        Cada barril desechable de 5 litros rinde aproximadamente 25 cócteles (200 ml c/u) y viene con grifo integrado para servir en segundos sin devolución de equipos. Realizamos reparto propio en Santiago y envíos a regiones vía Blue Express.
                    </p>
                    <p>
                        ¿Buscas barra completa para 20 o más invitados? Revisa nuestro servicio de{' '}
                        <Link href="/eventos" className="text-primary font-semibold hover:underline">bar móvil para eventos</Link>.
                    </p>
                </div>
            </section>

            <FloatingWhatsapp message="Hola, estoy en la web comprando unos barriles desechables y tengo las siguientes dudas:" />
        </main>
    );
}

