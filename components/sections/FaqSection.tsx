import { ChevronDown } from 'lucide-react';

export interface FaqItem {
    question: string;
    answer: string;
}

interface Props {
    title?: string;
    subtitle?: string;
    items: FaqItem[];
    id?: string;
    bgClassName?: string;
}

export default function FaqSection({
    title = 'Preguntas Frecuentes',
    subtitle = 'Resolvemos las dudas más comunes sobre nuestro servicio de barra móvil autoservicio para eventos y barriles a domicilio.',
    items,
    id = 'preguntas-frecuentes',
    bgClassName = 'bg-white',
}: Props) {
    if (items.length === 0) return null;

    const faqSchema = {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: items.map((item) => ({
            '@type': 'Question',
            name: item.question,
            acceptedAnswer: {
                '@type': 'Answer',
                text: item.answer,
            },
        })),
    };

    return (
        <section className={`py-16 ${bgClassName}`} id={id}>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
            />
            <div className="max-w-[900px] mx-auto px-6">
                <div className="text-center mb-10">
                    <h2 className="text-[clamp(1.75rem,4vw,2.5rem)] font-extrabold text-brand-text">
                        {title}
                    </h2>
                    <div className="w-[60px] h-1 bg-gradient-to-r from-primary to-primary-dark rounded-[2px] mx-auto mt-4" />
                    {subtitle && (
                        <p className="max-w-[700px] mx-auto mt-5 text-brand-text-muted text-[1.05rem]">
                            {subtitle}
                        </p>
                    )}
                </div>

                <div className="flex flex-col gap-3">
                    {items.map((item) => (
                        <details
                            key={item.question}
                            className="group bg-brand-card border border-brand-border rounded-2xl px-6 py-4 transition-colors hover:border-primary/40"
                        >
                            <summary className="flex items-center justify-between gap-4 cursor-pointer list-none font-bold text-brand-text text-[1.05rem] [&::-webkit-details-marker]:hidden">
                                <span>{item.question}</span>
                                <ChevronDown className="w-5 h-5 text-primary shrink-0 transition-transform duration-200 group-open:rotate-180" />
                            </summary>
                            <p className="mt-3 pt-3 border-t border-brand-border/60 text-brand-text-muted text-[0.98rem] leading-relaxed">
                                {item.answer}
                            </p>
                        </details>
                    ))}
                </div>
            </div>
        </section>
    );
}
