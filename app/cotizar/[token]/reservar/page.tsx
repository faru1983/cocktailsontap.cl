import { notFound, redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getPublicQuoteByToken } from '@/lib/services/publicQuoteLoader';
import { fetchAllProductData } from '@/lib/serverData';
import EventReservationFlow from '@/components/quote/EventReservationFlow';

interface Props {
    params: Promise<{ token: string }>;
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { token } = await params;
    const data = await getPublicQuoteByToken(token);
    if (!data) return { title: 'Reserva no encontrada' };
    const fullName = `${data.client_name}${data.client_lastname ? ' ' + data.client_lastname : ''}`;
    return {
        title: `Reservar fecha · ${fullName} – Cocktails on Tap`,
        description: 'Completa los datos de tu evento paso a paso para confirmar tu reserva en Cocktails on Tap.',
        robots: { index: false, follow: false },
    };
}

export default async function EventReservePage({ params, searchParams }: Props) {
    const { token } = await params;
    const { from } = await searchParams;
    const fromWizard = from === 'wizard';

    const [quote, { cocktails, comunas, regions, eventTypes }] = await Promise.all([
        getPublicQuoteByToken(token),
        fetchAllProductData(),
    ]);

    if (!quote) {
        notFound();
    }

    if (quote.service_type === 'direct' || quote.status !== 'draft') {
        redirect(`/cotizar/${token}`);
    }

    return (
        <main className="min-h-screen bg-brand-bg py-5 sm:py-10 px-3 sm:px-4 pb-28 w-full overflow-x-hidden">
            <div className="w-full max-w-3xl mx-auto">
                <EventReservationFlow
                    quote={quote}
                    comunas={comunas}
                    regions={regions}
                    availableCocktails={cocktails}
                    eventTypes={eventTypes}
                    fromWizard={fromWizard}
                />
            </div>
        </main>
    );
}
