import { resolveProductVariant } from '@/lib/catalogPricing';
import { createServerClient } from '@/lib/supabaseServer';
import type { WizardState, CocktailForWizard, Comuna, Quote, QuoteItem } from '@/lib/types';
import type { QuoteSource } from '@/lib/quoteSource';
import { calculateSummaryData } from '@/lib/wizardLogic';
import { resolveRegionShortName } from '@/lib/wizardLogic';
import { normalizePhoneE164 } from '@/lib/phone';
import { normalizeEmail, normalizePersonName } from '@/lib/utils';
import { resolveOrCreateClient, type ClientTouchSource } from '@/lib/services/clientService';

interface CreateQuoteResult {
    success: boolean;
    token?: string;
    error?: string;
    clientId?: string;
    quote?: Quote;
    quoteItems?: QuoteItem[];
}

/**
 * Service to handle all database transactions related to Quotes.
 * Separates DB logic from Next.js Server Actions.
 */
export const QuoteService = {
    /**
     * Resolve/create person via clientService (phone-first + multi-identifiers).
     */
    async upsertClient(state: WizardState, source: QuoteSource = 'web'): Promise<string | null> {
        const emailTrimmed = normalizeEmail(state.contact.email);
        const phone = normalizePhoneE164(state.contact.phone || '') || '';

        if (!emailTrimmed && !phone) return null;

        try {
            const result = await resolveOrCreateClient({
                firstName: normalizePersonName(state.contact.firstName),
                lastName: normalizePersonName(state.contact.lastName) || undefined,
                email: emailTrimmed || null,
                phone: phone || null,
                source: source as ClientTouchSource,
                channel: source === 'whatsapp' ? 'whatsapp' : source === 'admin' ? 'admin' : 'web',
            });
            return result.clientId;
        } catch (err) {
            console.error('Error in upsertClient:', err);
            return null;
        }
    },

    /**
     * Updates the google_contact_id for a given client.
     */
    async updateClientGoogleId(clientId: string, googleContactId: string): Promise<void> {
        const db = createServerClient();
        await db.from('clients').update({ google_contact_id: googleContactId }).eq('id', clientId);
    },

    /**
     * Creates a new quote and locks in the prices.
     */
    async createDraftQuote(
        state: WizardState,
        cocktails: CocktailForWizard[],
        comunas: Comuna[],
        clientId: string | null,
        overrides?: { shippingCost?: number; installationCost?: number; glasswareCost?: number; manualDiscount?: number; shippingLabel?: string | null },
        source: QuoteSource = 'web',
        isAdmin = false
    ): Promise<CreateQuoteResult> {
        const db = createServerClient();
        const effectiveOverrides = isAdmin ? overrides : undefined;
        const data = calculateSummaryData(state, cocktails, comunas);

        const finalShipping =
            effectiveOverrides?.shippingCost !== undefined
                ? effectiveOverrides.shippingCost
                : data.shippingCost;
        const finalInstallation =
            effectiveOverrides?.installationCost !== undefined
                ? effectiveOverrides.installationCost
                : data.installationCost;
        const finalGlasswareCost =
            effectiveOverrides?.glasswareCost !== undefined
                ? effectiveOverrides.glasswareCost
                : data.glasswareCost;
        const finalDiscount =
            effectiveOverrides?.manualDiscount !== undefined ? effectiveOverrides.manualDiscount : 0;
        
        const finalTotalPrice = Math.max(0, data.totalOfferPrice + finalShipping + finalInstallation + finalGlasswareCost - finalDiscount);

        const emailTrimmed = normalizeEmail(state.contact.email);

        // Resolver event_type_id contra la tabla event_types para no violar la FK con textos libres
        const normalizeText = (v: string) =>
            v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

        let resolvedEventTypeId: string | null = null;
        let resolvedEventTypeOther: string | null = state.eventData.otherType?.trim() || null;
        const rawEventType = (state.eventData.type || '').trim();
        if (rawEventType) {
            const { data: eventTypes } = await db.from('event_types').select('id, name');
            const needle = normalizeText(rawEventType);
            const matched = (eventTypes ?? []).find(
                (et) => normalizeText(et.id) === needle || normalizeText(et.name) === needle
            );
            if (matched && normalizeText(matched.id) !== 'otro') {
                resolvedEventTypeId = matched.id;
                resolvedEventTypeOther = null;
            } else {
                resolvedEventTypeId = null;
                resolvedEventTypeOther =
                    resolvedEventTypeOther || (needle === 'otro' ? null : rawEventType);
            }
        }

        // Insert quote
        const { data: quote, error: quoteError } = await db
            .from('quotes')
            .insert({
                status: state.serviceType === 'direct' ? 'confirmed' : 'draft',
                client_id: clientId,
                client_name: normalizePersonName(state.contact.firstName),
                client_lastname: normalizePersonName(state.contact.lastName) || null,
                client_email: emailTrimmed || null,
                client_phone: normalizePhoneE164(state.contact.phone) || null,
                client_address: state.contact.address.trim() || null,
                comments: state.contact.comments?.trim() || null,

                event_type_id: resolvedEventTypeId,
                event_type_other: resolvedEventTypeOther,
                event_date: state.eventData.date,
                start_time: state.eventData.startTime || null,
                pickup_date: state.eventData.pickupDate || null,
                pickup_time: state.eventData.pickupTime || null,

                region_name: resolveRegionShortName(state.contact.region, comunas),
                comuna_name: state.contact.comuna || null,
                comuna_other: state.contact.otherComuna || null,

                guests: state.consumption.guests,
                drinks_per_person: state.consumption.drinksPerPerson,
                dispenser: state.dispenser,
                glassware_type: state.serviceType === 'direct' ? null : (state.eventData.glasswareType || null),
                glassware_quantity: state.serviceType === 'direct' ? 0 : data.glasswareQuantity,
                glassware_cost: state.serviceType === 'direct' ? 0 : finalGlasswareCost,

                total_normal_price: data.totalNormalPrice,
                total_offer_price: data.totalOfferPrice,
                shipping_cost: finalShipping,
                installation_cost: finalInstallation,
                manual_discount: finalDiscount,
                total_price: finalTotalPrice,
                total_liters: data.totalLiters,
                service_type: state.serviceType || 'event',
                source,
                shipping_label: effectiveOverrides?.shippingLabel ?? null,
                dispatch_estimated_date: state.deliveryEstimate?.dispatchEstimatedDate || (state.serviceType === 'direct' ? state.eventData.date : null),
                delivery_estimate_min: state.deliveryEstimate?.deliveryEstimateMin || null,
                delivery_estimate_max: state.deliveryEstimate?.deliveryEstimateMax || null,
                delivery_estimate_label: state.deliveryEstimate?.deliveryEstimateLabel || null,
                delivery_estimate_days: state.deliveryEstimate?.deliveryEstimateDays || null,
            })
            .select('*')
            .single();

        if (quoteError || !quote) {
            console.error('Error during quote insert:', quoteError);
            return { success: false, error: 'No se pudo guardar la cotización.' };
        }

        // Insert quote items
        const cocktailsById = new Map(cocktails.map((c) => [c.id, c]));
        const itemsToInsert = state.selections.map((sel) => {
            const cocktail = cocktailsById.get(sel.id);
            const isCustom = !cocktail;
            const priceData = cocktail?.prices[sel.size] ?? { price: 0, offerPrice: 0, sizeValue: 0, unitId: null, isDisposable: false };
            return {
                quote_id: quote.id,
                product_id: isCustom ? null : sel.id,
                product_name: isCustom ? (sel.customName || 'Item Personalizado') : (cocktail?.name ?? 'Producto desconocido'),
                size: sel.size || 'Servicio',
                size_value: isCustom ? 0 : priceData.sizeValue,
                unit_id: isCustom ? null : priceData.unitId,
                is_disposable: isCustom ? false : priceData.isDisposable,
                quantity: sel.quantity,
                variant: isCustom || !cocktail ? null : resolveProductVariant(sel.variant, cocktail),
                price_at_time: isCustom ? (sel.customPrice || 0) : priceData.price,
                offer_price_at_time:
                    isAdmin && sel.customPrice !== undefined
                        ? sel.customPrice
                        : isCustom
                          ? (sel.customPrice || 0)
                          : priceData.offerPrice,
            };
        });

        let insertedItems: QuoteItem[] = [];
        if (itemsToInsert.length > 0) {
            const { data: items, error: itemsError } = await db
                .from('quote_items')
                .insert(itemsToInsert)
                .select('*');

            if (itemsError) {
                console.error('Error inserting quote items:', itemsError);
                await db.from('quotes').delete().eq('id', quote.id);
                return { success: false, error: 'No se pudieron guardar los productos de la cotización.' };
            }
            if (items) {
                insertedItems = items;
            }
        }

        if (itemsToInsert.length > 0 && insertedItems.length === 0) {
            await db.from('quotes').delete().eq('id', quote.id);
            return { success: false, error: 'No se pudieron guardar los productos de la cotización.' };
        }

        return { 
            success: true, 
             token: quote.token,
             clientId: clientId || undefined,
             quote: quote,
             quoteItems: insertedItems
        };
    },

    /**
     * Confirms a quote and updates its status.
     */
    async confirmQuote(token: string): Promise<{ success: boolean; quote?: Quote & { quote_items: QuoteItem[] }; error?: string }> {
         const db = createServerClient();
         
         const { data: quote, error: fetchError } = await db
            .from('quotes')
            .select('*, quote_items(*)')
            .eq('token', token)
            .single();

        if (fetchError || !quote) {
            return { success: false, error: 'Cotización no encontrada.' };
        }
        
        if (quote.status === 'confirmed') {
            return { success: false, error: 'Esta cotización ya fue confirmada anteriormente.' };
        }

        const { error: updateError } = await db
            .from('quotes')
            .update({ status: 'confirmed', updated_at: new Date().toISOString() })
            .eq('id', quote.id);

        if (updateError) {
             console.error('Error updating quote status:', updateError);
             return { success: false, error: 'No se pudo confirmar la cotización.' };
        }

        return { success: true, quote };
    }
};
