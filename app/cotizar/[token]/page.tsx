import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getPublicQuoteByToken } from '@/lib/services/publicQuoteLoader';
import { fetchAllProductData } from '@/lib/serverData';
import EventQuoteView from '@/components/quote/EventQuoteView';
import DirectQuoteView from '@/components/quote/DirectQuoteView';

interface Props {
    params: Promise<{ token: string }>;
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { token } = await params;
    const data = await getPublicQuoteByToken(token);
    if (!data) return { title: 'Cotización no encontrada' };
    const fullName = `${data.client_name}${data.client_lastname ? ' ' + data.client_lastname : ''}`;
    return {
        title: `Cotización de ${fullName} – Cocktails on Tap`,
        description: 'Revisa y confirma tu cotización de Cocktails on Tap.',
        robots: { index: false, follow: false },
    };
}

export default async function QuoteTokenPage({ params, searchParams }: Props) {
    const { token } = await params;
    const { new: isNewParam, crm_purchase: crmPurchaseParam } = await searchParams;
    const isNew = isNewParam === 'true';
    const purchaseReportedByCrm = crmPurchaseParam === '1';

    const [
        quote,
        { cocktails, comunas, regions, categories, eventTypes }
    ] = await Promise.all([
        getPublicQuoteByToken(token),
        fetchAllProductData()
    ]);

    if (!quote) {
        notFound();
    }

    const isDirectSale = quote.service_type === 'direct';

    return (
        <main className="min-h-screen bg-brand-bg py-6 sm:py-12 px-2 sm:px-4 pb-32 w-full overflow-x-hidden">
            <div className="w-full max-w-4xl mx-auto">
                {isDirectSale ? (
                    <DirectQuoteView
                        quote={quote}
                        comunas={comunas}
                        regions={regions}
                        availableCocktails={cocktails}
                        categories={categories}
                        eventTypes={eventTypes}
                        isNew={isNew}
                    />
                ) : (
                    <EventQuoteView
                        quote={quote}
                        comunas={comunas}
                        regions={regions}
                        availableCocktails={cocktails}
                        categories={categories}
                        eventTypes={eventTypes}
                        isNew={isNew}
                        purchaseReportedByCrm={purchaseReportedByCrm}
                    />
                )}
            </div>
        </main>
    );
}
