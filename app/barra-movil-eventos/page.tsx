import type { Metadata } from 'next';
import SeoLandingTemplate from '@/components/landing/SeoLandingTemplate';
import { BARRA_MOVIL_FAQS } from '@/lib/seoFaqs';

export const metadata: Metadata = {
    title: 'Bar Móvil y Barra Móvil para Eventos en Santiago',
    description: 'Servicio de bar móvil y barra móvil autoservicio para eventos en Santiago. Cócteles listos para servir con hielo, vasos, garnish e instalación incluida.',
    alternates: {
        canonical: '/barra-movil-eventos',
    },
};

export default function BarraMovilEventosPage() {
    return (
        <SeoLandingTemplate
            slug="barra-movil-eventos"
            badge="Bar Móvil Autoservicio · Santiago"
            h1="Bar Móvil y Barra Móvil para Eventos en Santiago"
            intro="Llevamos una barra libre autoservicio completa a tu matrimonio, cumpleaños o evento corporativo. Sin filas, sin límite de horas y con cócteles preparados frescos a pedido para servir en segundos."
            heroImage="/assets/dispensador-noche.webp"
            heroImageAlt="Bar móvil autoservicio para eventos en Santiago"
            portatilImage="/assets/dispensador1.webp"
            portatilImageAlt="Dispensador Portátil sirviendo Mojito fresco en evento"
            muroImage="/assets/muro-rojo-evento.webp"
            muroImageAlt="Muro de Coctelería Cocktails on Tap en evento nocturno"
            videoSrc="/assets/video-como-funciona.mp4"
            videoPoster="/assets/dispensador-noche.webp"
            videoTitle="Así funciona nuestra barra móvil en un evento real"
            videoSubtitle="En menos de 1 minuto te mostramos cómo queda instalada la estación y cómo cada invitado sirve su cóctel en segundos."
            whatsappMessage="Hola, quiero cotizar el servicio de barra móvil para mi evento"
            serviceName="Bar Móvil Autoservicio para Eventos"
            serviceDescription="Barra móvil autoservicio con dispensadores portátiles y Muro de Coctelería, hielo, vasos, decoraciones deshidratadas, instalación y retiro en Santiago."
            highlightsTitle="¿Qué incluye nuestra barra móvil para eventos?"
            highlightsSubtitle="Dejamos toda la estación instalada horas antes de tu fiesta y volvemos a retirar al finalizar, sin costos ocultos."
            highlights={[
                {
                    title: 'Cócteles frescos a pedido',
                    description: 'Preparamos cada variedad con limón y naranja recién exprimidos, menta fresca y destilados reconocidos, listos para servir a la temperatura ideal.',
                },
                {
                    title: 'Hielo y garnish deshidratado',
                    description: 'Incluimos hielo suficiente para todo tu evento y decoraciones deshidratadas (naranja, limón o menta) para cada copa o vaso.',
                },
                {
                    title: 'Préstamo de vasos y copas incluido',
                    description: 'Incluye préstamo gratuito de vasos reutilizables de 450 ml y copas de 480 ml para Spritz. Si prefieres sin devolución, puedes sumar vasos PET desechables de 360 ml ($200 c/u).',
                },
                {
                    title: 'Instalación y retiro coordinado',
                    description: 'Instalamos antes de que lleguen tus invitados y retiramos el mismo día o al día siguiente entre 12:00 y 14:00 hrs.',
                },
                {
                    title: 'Cero filas y sin límite de horario',
                    description: 'Cada invitado se sirve en segundos cuando quiere. No dependes de turnos de personal ni de recargos por horas extra.',
                },
                {
                    title: 'Cotización online en segundos',
                    description: 'Calcula litros sugeridos según invitados, revisa valores reales por variedad y confirma tu fecha online 24/7.',
                },
            ]}
            faqTitle="Preguntas frecuentes sobre nuestro bar móvil"
            faqItems={BARRA_MOVIL_FAQS}
        />
    );
}
