import type { Metadata } from 'next';
import SeoLandingTemplate from '@/components/landing/SeoLandingTemplate';
import { BARTENDER_FAQS } from '@/lib/seoFaqs';

export const metadata: Metadata = {
    title: 'Alternativa a Bartender y Barman para Eventos en Santiago',
    description: '¿Buscas bartender o barman para tu evento en Santiago? Conoce la barra móvil autoservicio: sin filas, sin límite de horas y con hielo, vasos y montaje incluidos.',
    alternates: {
        canonical: '/bartender-para-eventos',
    },
};

export default function BartenderParaEventosPage() {
    return (
        <SeoLandingTemplate
            slug="bartender-para-eventos"
            badge="Alternativa a Bartender y Barman"
            h1="¿Buscas Bartender o Barman para tu Evento? Conoce la Barra Autoservicio"
            intro="Resuelve la coctelería de tu fiesta sin depender de horas contratadas ni largas filas frente a la barra. Instalamos un bar móvil autoservicio con cócteles listos para servir en segundos."
            heroImage="/assets/dispensador-doble.webp"
            heroImageAlt="Estación doble de barra móvil autoservicio con 4 canillas para eventos"
            portatilImage="/assets/dispensador-noche.webp"
            portatilImageAlt="Dispensador Portátil equipado con vasos, hielera y garnish"
            muroImage="/assets/muro-rojo-evento.webp"
            muroImageAlt="Muro de Coctelería Cocktails on Tap como alternativa a bartender"
            videoSrc="/assets/video-matrimonio-dispensador.mp4"
            videoPoster="/assets/dispensador-doble.webp"
            videoTitle="Mira una estación instalada en evento real"
            videoSubtitle="Así montamos el Dispensador Portátil con vasos, hielera y garnish listo para servir en segundos, sin depender de un barman."
            whatsappMessage="Hola, estoy cotizando barra para un evento y quiero comparar la opción autoservicio"
            serviceName="Barra Móvil Autoservicio — Alternativa a Bartender para Eventos"
            serviceDescription="Alternativa moderna al servicio de bartender o barman a domicilio en Santiago: barra autoservicio sin filas, sin límite de horario y con insumos completos."
            highlightsTitle="Ventajas frente a un barman tradicional a domicilio"
            highlightsSubtitle="No tienes que comprar licores, frutas ni hielo por separado, ni preocuparte por cuánto demora cada trago."
            highlights={[
                {
                    title: 'Servicio en 5 segundos, sin filas',
                    description: 'En los momentos peak de la fiesta tus invitados tiran la canilla y tienen su cóctel listo al instante, sin esperar turnos.',
                },
                {
                    title: 'Sin límite de horas ni horas extra',
                    description: 'No pagas por bloques de 4 o 5 horas ni recargos de madrugada. La barra queda instalada durante toda tu celebración.',
                },
                {
                    title: 'Sin compras previas de insumos',
                    description: 'A diferencia del barman por hora que pide lista de compras, nosotros llevamos cócteles preparados, hielo, vasos y garnish.',
                },
                {
                    title: 'Receta exacta en cada vaso',
                    description: 'Cada cóctel mantiene exactamente la misma proporción, sabor y gasificación desde el primer trago hasta el último.',
                },
                {
                    title: 'Instalación $0 en Dispensador Portátil',
                    description: 'Para eventos de 20 a 149 invitados, el Dispensador Portátil no requiere electricidad ni tiene costo de instalación.',
                },
                {
                    title: 'Opciones con y sin alcohol',
                    description: 'Combina clásicos como Aperol Spritz, Mojitos o Pisco Sour con Mojitos Sin Alcohol 0.0% para todos tus invitados.',
                },
            ]}
            comparisonTitle="Bartender Tradicional vs. Barra Móvil Autoservicio"
            comparisonSubtitle="Compara qué resuelve mejor la dinámica y el presupuesto de tu celebración."
            comparisonRows={[
                {
                    feature: 'Velocidad de atención',
                    cocktailsOnTap: 'Instantáneo (autoservicio en segundos, sin filas)',
                    traditional: '1 a 3 minutos por cóctel; filas en horas peak',
                },
                {
                    feature: 'Duración del servicio',
                    cocktailsOnTap: 'Sin límite de tiempo (retiro mismo día o día siguiente)',
                    traditional: 'Bloques fijos de 4 a 6 horas + pago por hora extra',
                },
                {
                    feature: 'Compra de licores e insumos',
                    cocktailsOnTap: 'Todo resuelto: cócteles, hielo, vasos y garnish',
                    traditional: 'Muchas veces debes comprar licores, hielo y frutas aparte',
                },
                {
                    feature: 'Consistencia del cóctel',
                    cocktailsOnTap: 'Receta estandarizada y fresca en cada vaso',
                    traditional: 'Depende del ritmo y carga de trabajo del barman',
                },
                {
                    feature: 'Instalación Dispensador Portátil',
                    cocktailsOnTap: '$0 CLP y sin necesidad de electricidad',
                    traditional: 'Requiere espacio de barra y montaje de equipo',
                },
            ]}
            faqTitle="Dudas sobre bartender vs. barra autoservicio"
            faqItems={BARTENDER_FAQS}
        />
    );
}
