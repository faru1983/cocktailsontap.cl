import type { Metadata } from 'next';
import SeoLandingTemplate from '@/components/landing/SeoLandingTemplate';
import { MATRIMONIOS_FAQS } from '@/lib/seoFaqs';

export const metadata: Metadata = {
    title: 'Bar Móvil para Matrimonios en Santiago | Muro de Coctelería',
    description: 'Barra móvil elegante para matrimonios en Santiago. Muro de Coctelería blanco con flores y neón, copas Spritz en préstamo y cócteles sin filas.',
    alternates: {
        canonical: '/eventos-matrimonios',
    },
};

export default function EventosMatrimoniosPage() {
    return (
        <SeoLandingTemplate
            slug="eventos-matrimonios"
            badge="Matrimonios y Bodas · Santiago"
            h1="Bar Móvil y Muro de Coctelería para Matrimonios"
            intro="Sorprende a tus invitados con un punto focal inolvidable en tu matrimonio. Nuestro Muro de Coctelería Versión Blanca combina estética elegante, luz neón y servicio instantáneo sin filas."
            heroImage="/assets/dispensador2.webp"
            heroImageAlt="Muro de Coctelería blanco con flores y neón para matrimonios en Santiago"
            portatilImage="/assets/dispensador-doble.webp"
            portatilImageAlt="Estación doble de Dispensadores Portátiles con copas y vasos para matrimonio"
            muroImage="/assets/dispensador4.webp"
            muroImageAlt="Muro de Coctelería blanco de 3 paneles para matrimonios de gran escala"
            videoSrc="/assets/video-muro-boda.mp4"
            videoPoster="/assets/dispensador2.webp"
            videoTitle="Mira nuestro servicio en un matrimonio real"
            videoSubtitle="Estética cuidada al aire libre, cócteles fríos al instante y cero filas desde el cóctel de bienvenida hasta el baile."
            whatsappMessage="Hola, quiero cotizar la barra móvil / Muro de Coctelería para mi matrimonio"
            serviceName="Bar Móvil para Matrimonios en Santiago"
            serviceDescription="Muro de Coctelería Versión Blanca con decoración floral y neón LED, copas reutilizables para Spritz y barra móvil autoservicio para matrimonios."
            highlightsTitle="Pensado para la estética y ritmo de un matrimonio"
            highlightsSubtitle="Desde el cóctel de bienvenida hasta el baile, tus invitados disfrutan sin esperar en la barra."
            highlights={[
                {
                    title: 'Muro Versión Blanca con flores',
                    description: 'Diseño exclusivo para matrimonios con decoración floral, iluminación LED y letrero neón que luce increíble en fotos.',
                },
                {
                    title: 'Copas Spritz en préstamo',
                    description: 'Sin costo adicional puedes elegir copas rígidas de 480 ml para Aperol Spritz, Ramazzotti Spritz y Tropical Gin, más vasos de 450 ml.',
                },
                {
                    title: 'Múltiples canillas simultáneas',
                    description: 'Paneles modulares configurables con 3 o 5 canillas para servir hasta 150+ invitados con fluidez total.',
                },
                {
                    title: 'Opciones 0.0% sin alcohol',
                    description: 'Incluye Mojitos Sin Alcohol (Tradicional, Maracuyá, Frambuesa y Mango) aptos para menores, embarazadas y conductores.',
                },
                {
                    title: 'Montaje previo y retiro al día siguiente',
                    description: 'Instalamos horas antes de la ceremonia o recepción y retiramos al día siguiente entre 12:00 y 14:00 hrs.',
                },
                {
                    title: 'Cupos diarios exclusivos',
                    description: 'Operamos con capacidad real limitada por fecha. Cotiza online y asegura tu día al confirmar tu reserva 24/7.',
                },
            ]}
            faqTitle="Preguntas frecuentes para matrimonios"
            faqItems={MATRIMONIOS_FAQS}
        />
    );
}
