import { cache } from 'react';
import { createServerClient } from '@/lib/supabaseServer';
import type { Quote, QuoteItem } from '@/lib/types';

export type PublicQuoteWithItems = Quote & { quote_items: QuoteItem[] };

const PUBLIC_QUOTE_SELECT = `
    id, token, status, service_type, dispenser, glassware_type, glassware_quantity, glassware_cost, source,
    client_name, client_lastname, client_email, client_phone, client_address,
    region_name, comuna_name, comuna_other,
    event_date, start_time, pickup_date, pickup_time,
    guests, drinks_per_person, event_type_id, event_type_other,
    total_normal_price, total_offer_price, shipping_cost, installation_cost, manual_discount, total_price, total_liters,
    shipping_label, comments, payments, created_at, updated_at,
    dispatch_estimated_date, delivery_estimate_min, delivery_estimate_max, delivery_estimate_label, delivery_estimate_days,
    dispatch_mode, dispatch_carrier_name, dispatch_tracking_number,
    quote_items (
        id, quote_id, product_id, product_name, size, size_value, unit_id, is_disposable, quantity, variant, price_at_time, offer_price_at_time
    )
`;

/**
 * Carga una cotización pública por token deduplicando la consulta dentro del mismo render
 * entre `generateMetadata` y el Page component mediante `React.cache`.
 */
export const getPublicQuoteByToken = cache(async (token: string): Promise<PublicQuoteWithItems | null> => {
    const db = createServerClient();
    const { data, error } = await db
        .from('quotes')
        .select(PUBLIC_QUOTE_SELECT)
        .eq('token', token)
        .single();

    if (error || !data) {
        return null;
    }

    return data as PublicQuoteWithItems;
});
