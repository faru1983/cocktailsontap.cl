import type { Metadata } from 'next';
import SeoLandingTemplate from '@/components/landing/SeoLandingTemplate';
import { EMPRESAS_FAQS } from '@/lib/seoFaqs';

export const metadata: Metadata = {
    title: 'Barra Móvil para Eventos Corporativos y Empresas en Santiago',
    description: 'Bar móvil de tragos y Muro de Coctelería para eventos de empresa, lanzamientos y celebraciones corporativas en Santiago. Cócteles con y sin alcohol, cotización formal al instante.',
    alternates: {
        canonical: '/eventos-empresas',
    },
};

export default function EventosEmpresasPage() {
    return (
        <SeoLandingTemplate
            slug="eventos-empresas"
            badge="Eventos Corporativos y Empresas"
            h1="Barra Móvil para Eventos Corporativos y Empresas"
            intro="Soluciona la barra de tragos y cócteles (con y sin alcohol) de fiestas de fin de año, lanzamientos, aniversarios y after office corporativos con un servicio puntual, cotización formal instantánea y alta capacidad de atención."
            heroImage="/assets/muro-rojo.webp"
            heroImageAlt="Muro de Coctelería versión roja y naranjo para eventos corporativos"
            portatilImage="/assets/dispensador-doble.webp"
            portatilImageAlt="Estación doble de Dispensadores Portátiles para eventos de empresa"
            muroImage="/assets/muro-rojo-evento.webp"
            muroImageAlt="Muro de Coctelería Cocktails on Tap instalado en fiesta corporativa"
            videoSrc="/assets/video-carlos-explicacion.mp4"
            videoPoster="/assets/muro-rojo.webp"
            videoTitle="Conoce el montaje y la experiencia en vivo"
            videoSubtitle="Te mostramos en terreno cómo se ve nuestra barra instalada con copas, vasos y servicio continuo para equipos y eventos corporativos."
            whatsappMessage="Hola, necesito cotizar barra móvil para un evento de empresa"
            serviceName="Barra Móvil para Eventos Corporativos y Empresas"
            serviceDescription="Servicio de bar móvil autoservicio y Muro de Coctelería de alta convocatoria para eventos corporativos en la Región Metropolitana de Santiago."
            highlightsTitle="Por qué las empresas eligen Cocktails on Tap"
            highlightsSubtitle="Agilidad administrativa para cotizar y capacidad real para atender eventos de mediana y gran escala."
            highlights={[
                {
                    title: 'Cotización formal inmediata',
                    description: 'Genera en segundos un enlace con el detalle completo de litros, variedades, traslado e instalación para compartir con tu equipo o jefatura.',
                },
                {
                    title: 'Muro Versión Roja / Naranjo',
                    description: 'Estructura modular llamativa con iluminación LED y neón ideal para fiestas corporativas, activaciones y eventos de marca.',
                },
                {
                    title: 'Alta capacidad en barriles 20L y 30L',
                    description: 'Formatos pensados para eventos de 150+ asistentes, combinables con múltiples dispensadores portátiles según la convocatoria.',
                },
                {
                    title: 'Cero tiempos muertos en el evento',
                    description: 'El formato autoservicio evita aglomeraciones en los breaks o al inicio del after office, permitiendo que todo el equipo comparta.',
                },
                {
                    title: 'Carta inclusiva con mocktails',
                    description: 'Ofrece cócteles clásicos junto a Mojitos Sin Alcohol 0.0% para asegurar opciones atractivas para todos los colaboradores.',
                },
                {
                    title: 'Instalación y retiro puntual',
                    description: 'Coordinamos horarios exactos de montaje antes del evento y retiro al finalizar o al día siguiente.',
                },
            ]}
            faqTitle="Preguntas frecuentes para eventos de empresa"
            faqItems={EMPRESAS_FAQS}
        />
    );
}
