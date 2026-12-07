import Link from 'next/link';
import { Calculator, CheckCircle2, ArrowRight, Sparkles, Clock, GlassWater, PlayCircle } from 'lucide-react';
import { WhatsappIcon } from '@/components/shared/icons';
import FaqSection, { type FaqItem } from '@/components/sections/FaqSection';
import { SITE_URL, WHATSAPP_URL } from '@/lib/config';

export interface SeoLandingHighlight {
    title: string;
    description: string;
}

export interface SeoLandingComparisonRow {
    feature: string;
    cocktailsOnTap: string;
    traditional: string;
}

export interface SeoLandingProps {
    slug: string;
    badge: string;
    h1: string;
    intro: string;
    heroImage: string;
    heroImageAlt: string;
    whatsappMessage: string;
    highlightsTitle: string;
    highlightsSubtitle: string;
    highlights: SeoLandingHighlight[];
    comparisonTitle?: string;
    comparisonSubtitle?: string;
    comparisonRows?: SeoLandingComparisonRow[];
    formatsTitle?: string;
    formatsSubtitle?: string;
    portatilImage?: string;
    portatilImageAlt?: string;
    muroImage?: string;
    muroImageAlt?: string;
    videoSrc?: string;
    videoPoster?: string;
    videoTitle?: string;
    videoSubtitle?: string;
    videoPoints?: string[];
    faqTitle?: string;
    faqItems: FaqItem[];
    serviceName: string;
    serviceDescription: string;
}

export default function SeoLandingTemplate({
    slug,
    badge,
    h1,
    intro,
    heroImage,
    heroImageAlt,
    whatsappMessage,
    highlightsTitle,
    highlightsSubtitle,
    highlights,
    comparisonTitle,
    comparisonSubtitle,
    comparisonRows,
    formatsTitle = 'Elige el formato ideal para tu evento',
    formatsSubtitle = 'Cada litro rinde 5 cócteles (vaso de 200 ml). Tú eliges las variedades y nosotros instalamos y retiramos.',
    portatilImage = '/assets/dispensador-noche.webp',
    portatilImageAlt = 'Dispensador Portátil Cocktails on Tap con vasos e insumos en evento nocturno',
    muroImage = '/assets/dispensador2.webp',
    muroImageAlt = 'Muro de Coctelería Cocktails on Tap iluminado con neón para eventos',
    videoSrc,
    videoPoster,
    videoTitle = 'Mira cómo funciona en un evento real',
    videoSubtitle = 'Conoce el montaje, la rapidez del servicio y cómo tus invitados disfrutan sin filas.',
    videoPoints = [
        'Instalación completa antes de que lleguen tus invitados',
        'Cócteles fríos, con gasificación y receta exacta en segundos',
        'Sin límite de horas: la barra queda disponible toda la fiesta',
    ],
    faqTitle = 'Preguntas Frecuentes',
    faqItems,
    serviceName,
    serviceDescription,
}: SeoLandingProps) {
    const waHref = `${WHATSAPP_URL}?text=${encodeURIComponent(whatsappMessage)}`;

    const serviceSchema = {
        '@context': 'https://schema.org',
        '@type': 'Service',
        name: serviceName,
        description: serviceDescription,
        url: `${SITE_URL}/${slug}`,
        provider: {
            '@type': 'LocalBusiness',
            name: 'Cocktails on Tap Chile',
            url: SITE_URL,
        },
        areaServed: {
            '@type': 'AdministrativeArea',
            name: 'Región Metropolitana de Santiago, Chile',
        },
    };

    return (
        <main className="min-h-screen bg-brand-bg">
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(serviceSchema) }}
            />

            {/* Hero */}
            <section className="relative bg-[#1a1a2e] text-white pt-24 pb-16 md:pt-28 md:pb-20 overflow-hidden">
                <div className="max-w-[1200px] mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
                    <div className="lg:col-span-7 text-center lg:text-left">
                        <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-primary/20 border border-primary/40 text-primary text-xs font-bold uppercase tracking-wider mb-5">
                            <Sparkles className="w-3.5 h-3.5" />
                            {badge}
                        </span>
                        <h1 className="text-[clamp(2rem,4.5vw,3.25rem)] font-extrabold leading-tight mb-5">
                            {h1}
                        </h1>
                        <p className="text-white/85 text-[1.05rem] md:text-[1.2rem] leading-relaxed mb-8 max-w-2xl mx-auto lg:mx-0">
                            {intro}
                        </p>
                        <div className="flex flex-col sm:flex-row justify-center lg:justify-start gap-4">
                            <Link
                                href="/eventos"
                                className="inline-flex items-center justify-center gap-2 bg-gradient-to-r from-primary to-primary-dark text-white font-bold text-[1.05rem] px-8 py-4 rounded-full shadow-[0_4px_15px_rgba(226,160,73,0.35)] transition-all duration-300 hover:-translate-y-0.5 hover:brightness-110"
                            >
                                <Calculator className="w-5 h-5" />
                                Cotizar Evento Online
                            </Link>
                            <a
                                href={waHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center justify-center gap-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-[1.05rem] px-7 py-4 rounded-full transition-all duration-300"
                            >
                                <WhatsappIcon className="w-5 h-5 text-primary" />
                                Consultar por WhatsApp
                            </a>
                        </div>
                    </div>

                    <div className="lg:col-span-5">
                        <div className="relative rounded-3xl overflow-hidden border border-white/15 shadow-2xl aspect-[4/5] max-w-[430px] mx-auto bg-black/30">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                                src={heroImage}
                                alt={heroImageAlt}
                                className="w-full h-full object-cover"
                            />
                        </div>
                    </div>
                </div>
            </section>

            {/* Beneficios principales */}
            <section className="py-16 bg-white">
                <div className="max-w-[1100px] mx-auto px-6">
                    <div className="text-center mb-12">
                        <h2 className="text-[clamp(1.75rem,4vw,2.5rem)] font-extrabold text-brand-text">
                            {highlightsTitle}
                        </h2>
                        <div className="w-[60px] h-1 bg-gradient-to-r from-primary to-primary-dark rounded-[2px] mx-auto mt-4" />
                        <p className="max-w-[750px] mx-auto mt-5 text-brand-text-muted text-[1.05rem]">
                            {highlightsSubtitle}
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {highlights.map((item) => (
                            <div
                                key={item.title}
                                className="bg-brand-bg border border-brand-border rounded-2xl p-6 flex flex-col gap-3"
                            >
                                <CheckCircle2 className="w-6 h-6 text-primary shrink-0" />
                                <h3 className="text-lg font-bold text-brand-text">{item.title}</h3>
                                <p className="text-sm text-brand-text-muted leading-relaxed">
                                    {item.description}
                                </p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* Tabla comparativa opcional */}
            {comparisonRows && comparisonRows.length > 0 && (
                <section className="py-16 bg-brand-bg">
                    <div className="max-w-[1000px] mx-auto px-6">
                        <div className="text-center mb-10">
                            <h2 className="text-[clamp(1.75rem,4vw,2.4rem)] font-extrabold text-brand-text">
                                {comparisonTitle}
                            </h2>
                            <div className="w-[60px] h-1 bg-gradient-to-r from-primary to-primary-dark rounded-[2px] mx-auto mt-4" />
                            {comparisonSubtitle && (
                                <p className="max-w-[750px] mx-auto mt-5 text-brand-text-muted text-[1.05rem]">
                                    {comparisonSubtitle}
                                </p>
                            )}
                        </div>

                        <div className="overflow-x-auto bg-white border border-brand-border rounded-2xl shadow-sm">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="border-b border-brand-border bg-brand-bg/60">
                                        <th className="py-4 px-5 font-bold text-brand-text text-sm">Aspecto</th>
                                        <th className="py-4 px-5 font-bold text-primary-dark text-sm">Barra Móvil Cocktails on Tap</th>
                                        <th className="py-4 px-5 font-bold text-brand-text-muted text-sm">Bartender / Barman Tradicional</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {comparisonRows.map((row) => (
                                        <tr key={row.feature} className="border-b border-brand-border/60 last:border-b-0">
                                            <td className="py-4 px-5 font-semibold text-brand-text text-sm">{row.feature}</td>
                                            <td className="py-4 px-5 text-brand-text text-sm">{row.cocktailsOnTap}</td>
                                            <td className="py-4 px-5 text-brand-text-muted text-sm">{row.traditional}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </section>
            )}

            {/* Video en acción */}
            {videoSrc && (
                <section className="py-16 bg-[#1a1a2e] text-white">
                    <div className="max-w-[1050px] mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
                        <div className="lg:col-span-7 text-center lg:text-left">
                            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-primary/20 border border-primary/40 text-primary text-xs font-bold uppercase tracking-wider mb-4">
                                <PlayCircle className="w-4 h-4" />
                                Video en vivo
                            </span>
                            <h2 className="text-[clamp(1.75rem,3.8vw,2.4rem)] font-extrabold leading-tight mb-4">
                                {videoTitle}
                            </h2>
                            <p className="text-white/80 text-[1.05rem] leading-relaxed mb-6 max-w-xl mx-auto lg:mx-0">
                                {videoSubtitle}
                            </p>
                            <ul className="space-y-3 mb-8 text-left max-w-xl mx-auto lg:mx-0">
                                {videoPoints.map((point) => (
                                    <li key={point} className="flex items-start gap-3 text-white/90 text-[0.98rem]">
                                        <CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                                        <span>{point}</span>
                                    </li>
                                ))}
                            </ul>
                            <Link
                                href="/eventos"
                                className="inline-flex items-center justify-center gap-2 bg-gradient-to-r from-primary to-primary-dark text-white font-bold px-7 py-3.5 rounded-full shadow-lg hover:brightness-110 transition-all"
                            >
                                <Calculator className="w-5 h-5" />
                                Cotizar para mi fecha
                            </Link>
                        </div>

                        <div className="lg:col-span-5">
                            <div className="relative rounded-3xl overflow-hidden border border-white/15 shadow-2xl aspect-[9/16] max-w-[320px] mx-auto bg-black">
                                <video
                                    src={videoSrc}
                                    poster={videoPoster}
                                    controls
                                    playsInline
                                    preload="metadata"
                                    className="w-full h-full object-cover"
                                />
                            </div>
                        </div>
                    </div>
                </section>
            )}

            {/* Formatos disponibles */}
            <section className="py-16 bg-white">
                <div className="max-w-[1050px] mx-auto px-6">
                    <div className="text-center mb-12">
                        <h2 className="text-[clamp(1.75rem,4vw,2.4rem)] font-extrabold text-brand-text">
                            {formatsTitle}
                        </h2>
                        <div className="w-[60px] h-1 bg-gradient-to-r from-primary to-primary-dark rounded-[2px] mx-auto mt-4" />
                        <p className="max-w-[750px] mx-auto mt-5 text-brand-text-muted text-[1.05rem]">
                            {formatsSubtitle}
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                        <div className="bg-brand-bg border border-brand-border rounded-3xl overflow-hidden flex flex-col justify-between">
                            <div className="aspect-square w-full overflow-hidden bg-black/10">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    src={portatilImage}
                                    alt={portatilImageAlt}
                                    loading="lazy"
                                    className="w-full h-full object-cover object-center"
                                />
                            </div>
                            <div className="p-8 flex-1 flex flex-col justify-between gap-6">
                                <div>
                                    <div className="inline-flex items-center gap-2 text-primary font-bold text-sm uppercase tracking-wider mb-3">
                                        <Clock className="w-4 h-4" />
                                        Instalación $0 · Sin electricidad
                                    </div>
                                    <h3 className="text-2xl font-extrabold text-brand-text mb-3">
                                        Dispensador Portátil
                                    </h3>
                                    <p className="text-brand-text-muted text-[0.98rem] leading-relaxed mb-4">
                                        Ideal para cumpleaños, celebraciones en casa, parcelas y eventos de 20 a 149 invitados. Funciona con barriles de acero inoxidable de <strong>5L (~25 cócteles)</strong> y <strong>10L (~50 cócteles)</strong>. Pedido mínimo desde 10 litros.
                                    </p>
                                </div>
                                <Link
                                    href="/eventos"
                                    className="inline-flex items-center gap-2 font-bold text-primary hover:text-primary-dark transition-colors"
                                >
                                    Cotizar Dispensador Portátil <ArrowRight className="w-4 h-4" />
                                </Link>
                            </div>
                        </div>

                        <div className="bg-brand-bg border border-brand-border rounded-3xl overflow-hidden flex flex-col justify-between">
                            <div className="aspect-square w-full overflow-hidden bg-black/10">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    src={muroImage}
                                    alt={muroImageAlt}
                                    loading="lazy"
                                    className="w-full h-full object-cover object-top"
                                />
                            </div>
                            <div className="p-8 flex-1 flex flex-col justify-between gap-6">
                                <div>
                                    <div className="inline-flex items-center gap-2 text-primary font-bold text-sm uppercase tracking-wider mb-3">
                                        <GlassWater className="w-4 h-4" />
                                        Versión Blanca o Roja · Eventos 150+
                                    </div>
                                    <h3 className="text-2xl font-extrabold text-brand-text mb-3">
                                        Muro de Coctelería
                                    </h3>
                                    <p className="text-brand-text-muted text-[0.98rem] leading-relaxed mb-4">
                                        Estructura modular decorativa con luz LED y neón, pensada para matrimonios y eventos corporativos de gran escala. Funciona con formatos de <strong>20L (~100 cócteles)</strong> y <strong>30L (~150 cócteles)</strong> desde 60 litros totales (instalación $50.000 CLP).
                                    </p>
                                </div>
                                <Link
                                    href="/eventos"
                                    className="inline-flex items-center gap-2 font-bold text-primary hover:text-primary-dark transition-colors"
                                >
                                    Cotizar Muro de Coctelería <ArrowRight className="w-4 h-4" />
                                </Link>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Preguntas frecuentes */}
            <FaqSection title={faqTitle} items={faqItems} bgClassName="bg-brand-bg" />

            {/* CTA Final */}
            <section className="py-16 bg-[#0d1117] text-white text-center">
                <div className="max-w-[750px] mx-auto px-6">
                    <h2 className="text-[clamp(1.75rem,4vw,2.4rem)] font-extrabold mb-4">
                        Calcula tu barra móvil en menos de 1 minuto
                    </h2>
                    <p className="text-white/75 text-[1.05rem] mb-8">
                        Ingresa tus invitados, comuna y fecha para ver variedades disponibles, valores reales y reservar online 24/7. ¿Necesitas menos de 10 litros? Revisa nuestros{' '}
                        <Link href="/barriles" className="text-primary underline hover:text-primary-dark">
                            barriles desechables de 5L
                        </Link>
                        .
                    </p>
                    <div className="flex flex-col sm:flex-row justify-center gap-4">
                        <Link
                            href="/eventos"
                            className="inline-flex items-center justify-center gap-2 bg-gradient-to-r from-primary to-primary-dark text-white font-bold px-8 py-4 rounded-full shadow-lg hover:brightness-110 transition-all"
                        >
                            <Calculator className="w-5 h-5" />
                            Ir al Cotizador de Eventos
                        </Link>
                        <Link
                            href="/#nuestros-cocteles"
                            className="inline-flex items-center justify-center gap-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold px-8 py-4 rounded-full transition-all"
                        >
                            Ver Carta de Cócteles
                        </Link>
                    </div>
                </div>
            </section>
        </main>
    );
}
