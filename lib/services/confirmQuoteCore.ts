/**
 * Dominio: confirmar cotización de evento (o re-confirmar datos).
 * Usado por Server Action confirmQuote y por createQuoteCore(confirmNow).
 */
import { after } from 'next/server';
import { revalidatePath } from 'next/cache';
import { ConfirmQuoteSchema, type Quote, type QuoteItem } from '@/lib/types';
import { GoogleSyncService } from '@/lib/services/googleSyncService';
import { sendQuoteDocumentEmails } from '@/lib/services/emailService';
import {
    notifyEventQuoteConfirmed,
    syncConfirmedEventLeadToDeskcomm,
} from '@/lib/services/deskcommService';
import { createServerClient } from '@/lib/supabaseServer';
import { fetchAllProductData } from '@/lib/serverData';
import { resolveQuoteItemsFromCatalog } from '@/lib/catalogPricing';
import { normalizeEmail, normalizePersonName } from '@/lib/utils';
import {
    calculateSummaryData,
    EVENT_DEFAULT_NEXT_DAY_PICKUP_TIME,
    resolveRegionCode,
    resolveRegionShortName,
    validateDirectSaleDate,
    resolveDirectSaleCarrier,
} from '@/lib/wizardLogic';
import { normalizePhoneE164 } from '@/lib/phone';
import { countPortableKegs } from '@/lib/eventCapacity';
import { checkEventDateAvailability } from '@/lib/services/eventCapacityService';
import { validateShippingDate } from '@/lib/shippingMethods';
import { calculateGlasswareCost, normalizeDisposableGlasswareQty } from '@/lib/glassware';
import { MIN_DISPOSABLE_CUPS } from '@/lib/config';

export interface ConfirmQuoteResult {
    success: boolean;
    token?: string;
    error?: string;
    /** true cuando DeskcommCRM ya reporta Purchase CTWA (evita duplicar Pixel Purchase en browser). */
    purchaseReportedByCrm?: boolean;
}

export interface ConfirmQuoteCoreOptions {
    /** Si true, no envía emails (admin skipEmail); sí sincroniza Google + CRM. */
    skipEmail?: boolean;
    /** Si true, no envía aviso WhatsApp automático al cliente al confirmar. */
    skipWhatsapp?: boolean;
    /**
     * Solo cotización manual admin: permite confirmar eventos por debajo del mínimo
     * de litros (10L portátil / reglas de muro). No usar en web ni API pública.
     */
    allowAdminMinLitersOverride?: boolean;
    /** Solo flujo Admin: omite la restricción de capacidad diaria de dispensadores/muros. */
    bypassCapacityCheck?: boolean;
    clientIp?: string | null;
    clientUserAgent?: string | null;
}

function statusConfirmError(status: string): string {
    if (status === 'confirmed') return 'Ya confirmada.';
    return 'Esta cotización no puede confirmarse.';
}

export async function confirmQuoteCore(
    formData: unknown,
    options: ConfirmQuoteCoreOptions = {}
): Promise<ConfirmQuoteResult> {
    const token =
        typeof formData === 'object' && formData !== null && 'token' in formData
            ? String((formData as Record<string, unknown>).token)
            : '';
    console.log('[ConfirmQuote] Iniciando confirmación para:', token);

    const db = createServerClient();
    let quoteToSync: (Quote & { quote_items: QuoteItem[] }) | null = null;
    let isDirectSale = false;
    let leadAlreadySyncedToDeskcomm = false;
    let purchaseReportedByCrm = false;

    try {
        const validation = ConfirmQuoteSchema.safeParse(formData);
        if (!validation.success) return { success: false, error: 'Datos inválidos.' };
        const data = validation.data;

        const [quoteRes, catalogRes] = await Promise.all([
            db.from('quotes').select('*, quote_items(*)').eq('token', data.token).single(),
            fetchAllProductData(),
        ]);

        if (quoteRes.error || !quoteRes.data) return { success: false, error: 'Reserva no encontrada.' };
        const quote = quoteRes.data;

        if (quote.status !== 'draft') {
            return { success: false, error: statusConfirmError(quote.status) };
        }

        isDirectSale = quote.service_type === 'direct' || quote.dispenser === 'desechable';

        const catalogLines = data.items
            .filter((i) => Boolean(i.product_id))
            .map((i) => ({ product_id: i.product_id!, size: i.size, quantity: i.quantity, variant: i.variant ?? null }));
        const customLines = data.items.filter((i) => !i.product_id);

        const existingItems = ((quote as any).quote_items as QuoteItem[]) || [];
        const existingCustomItems = existingItems.filter((i) => !i.product_id);

        const resolved = resolveQuoteItemsFromCatalog(catalogLines, catalogRes.cocktails);
        if (resolved.error) return { success: false, error: resolved.error };

        const resolvedCatalogItems = resolved.items.map((item) => ({
            ...item,
            quote_id: quote.id,
        })) as QuoteItem[];

        // Preservar ítems personalizados ya fijados por el admin en la cotización
        const resolvedCustomItems: QuoteItem[] = [];
        for (const customLine of customLines) {
            const matched = existingCustomItems.find(
                (ex) => ex.size === customLine.size || ex.product_name === customLine.size
            ) || existingCustomItems[resolvedCustomItems.length];

            if (!matched) {
                return { success: false, error: 'Producto no válido en la cotización.' };
            }

            const { id: _ignoredId, ...matchedData } = matched;

            resolvedCustomItems.push({
                ...matchedData,
                quote_id: quote.id,
                quantity: customLine.quantity,
                price_at_time: matched.price_at_time,
                offer_price_at_time: matched.offer_price_at_time,
            } as QuoteItem);
        }

        const resolvedItems = [...resolvedCatalogItems, ...resolvedCustomItems];

        const resolvedGlasswareType = isDirectSale
            ? null
            : (data.glassware_type ?? quote.glassware_type ?? null);

        if (
            !isDirectSale &&
            resolvedGlasswareType === 'disposable_pet' &&
            data.glassware_quantity !== undefined &&
            data.glassware_quantity !== null &&
            data.glassware_quantity < MIN_DISPOSABLE_CUPS
        ) {
            return {
                success: false,
                error: `La cantidad mínima de vasos desechables es ${MIN_DISPOSABLE_CUPS} unidades.`,
            };
        }

        const resolvedGlasswareQuantity =
            isDirectSale || resolvedGlasswareType !== 'disposable_pet'
                ? 0
                : normalizeDisposableGlasswareQty(
                      data.glassware_quantity !== undefined
                          ? data.glassware_quantity
                          : quote.glassware_quantity,
                      data.guests
                  );
        const resolvedGlasswareCost = isDirectSale
            ? 0
            : calculateGlasswareCost(resolvedGlasswareType, resolvedGlasswareQuantity);

        const summary = calculateSummaryData(
            {
                ...quote,
                selections: resolvedItems.map((i) => ({
                    id: i.product_id || 'manual',
                    size: i.size,
                    quantity: i.quantity,
                    customPrice: i.offer_price_at_time,
                    customName: i.product_name,
                })),
                serviceType: isDirectSale ? 'direct' : 'event',
                consumption: {
                    guests: data.guests,
                    drinksPerPerson: quote.drinks_per_person ?? 0,
                },
                contact: {
                    ...quote,
                    lastName: data.client_lastname,
                    phone: data.client_phone,
                    address: data.client_address,
                    region: resolveRegionCode(
                        data.region_name || quote.region_name || '',
                        catalogRes.comunas
                    ),
                    comuna: data.comuna_name,
                },
                dispenser: data.dispenser,
                eventData: {
                    date: data.event_date,
                    startTime: data.start_time,
                    pickupDate: data.pickup_date,
                    pickupTime: data.pickup_time,
                    glasswareType: resolvedGlasswareType || '',
                    glasswareQuantity: resolvedGlasswareQuantity,
                },
            } as unknown as Parameters<typeof calculateSummaryData>[0],
            catalogRes.cocktails,
            catalogRes.comunas
        );

        if (!isDirectSale && !options.allowAdminMinLitersOverride) {
            const minRequiredLiters =
                data.dispenser === 'muro' ? summary.minMuroLiters : summary.minPortatilLiters;
            if (summary.totalLiters < minRequiredLiters) {
                return {
                    success: false,
                    error: `La reserva no cumple con el mínimo de litros requerido para el dispensador seleccionado (${minRequiredLiters}L).`,
                };
            }
            if (data.dispenser === 'muro' && !summary.canHaveMuro) {
                return {
                    success: false,
                    error: `El Muro de Coctelería requiere al menos ${summary.minMuroLiters}L y solo barriles de 20L o 30L.`,
                };
            }
            if (data.dispenser === 'portatil' && !summary.canHavePortatil) {
                return {
                    success: false,
                    error: `El Dispensador Portátil requiere al menos ${summary.minPortatilLiters}L y solo barriles de 5L o 10L.`,
                };
            }
        }

        if (!isDirectSale && !options?.bypassCapacityCheck) {
            if (quote.source !== 'admin') {
                const eventConfig = catalogRes.comunas[0]?.shippingMethodsConfig?.own_events;
                const eventDateErr = validateShippingDate(data.event_date, eventConfig, 2);
                if (eventDateErr) {
                    return { success: false, error: eventDateErr };
                }
            }
            const portableKegs = countPortableKegs(resolvedItems);
            const availability = await checkEventDateAvailability({
                date: data.event_date,
                dispenser: data.dispenser,
                portableKegCount: portableKegs,
                excludeQuoteId: quote.id,
            });
            if (!availability.available) {
                return {
                    success: false,
                    error: availability.reason || 'Sin disponibilidad para la fecha seleccionada.',
                };
            }
        }

        if (isDirectSale) {
            const regionCode = resolveRegionCode(data.region_name || quote.region_name || '', catalogRes.comunas);
            const carrier = resolveDirectSaleCarrier(data.comuna_name, regionCode, catalogRes.comunas);
            const directConfig = carrier === 'blue_express'
                ? catalogRes.comunas[0]?.shippingMethodsConfig?.blue_express
                : catalogRes.comunas[0]?.shippingMethodsConfig?.own_direct;
            const dateErr = validateDirectSaleDate(data.event_date, directConfig);
            if (dateErr) return { success: false, error: dateErr };
        }

        const total = Math.max(
            0,
            summary.totalOfferPrice +
                summary.shippingCost +
                summary.installationCost +
                resolvedGlasswareCost -
                (quote.manual_discount || 0)
        );

        const normalizedPhone = normalizePhoneE164(data.client_phone) || data.client_phone;
        const resolvedClientName = data.client_name?.trim()
            ? normalizePersonName(data.client_name)
            : normalizePersonName(quote.client_name) || quote.client_name;
        const resolvedClientLastname = data.client_lastname !== undefined
            ? normalizePersonName(data.client_lastname) || null
            : quote.client_lastname;
        const resolvedClientEmail =
            data.client_email !== undefined
                ? normalizeEmail(data.client_email) || null
                : quote.client_email;
        const resolvedRegionName =
            resolveRegionShortName(data.region_name || quote.region_name, catalogRes.comunas) ??
            quote.region_name ??
            null;

        const updatePayload = {
            status: 'confirmed' as const,
            client_name: resolvedClientName,
            client_lastname: resolvedClientLastname,
            client_email: resolvedClientEmail,
            client_phone: normalizedPhone,
            client_address: data.client_address,
            comuna_name: data.comuna_name,
            comuna_other: data.comuna_other,
            region_name: resolvedRegionName,
            guests: data.guests,
            event_type_id: data.event_type_id,
            event_type_other: data.event_type_other,
            event_date: data.event_date,
            start_time: data.start_time,
            pickup_date: data.pickup_date,
            pickup_time:
                data.pickup_date === data.event_date
                    ? null
                    : data.pickup_time || EVENT_DEFAULT_NEXT_DAY_PICKUP_TIME,
            comments: data.comments,
            dispenser: data.dispenser,
            glassware_type: resolvedGlasswareType,
            glassware_quantity: resolvedGlasswareQuantity,
            glassware_cost: resolvedGlasswareCost,
            total_price: total,
            total_liters: summary.totalLiters,
            total_normal_price: summary.totalNormalPrice,
            total_offer_price: summary.totalOfferPrice,
            shipping_cost: summary.shippingCost,
            installation_cost: summary.installationCost,
            updated_at: new Date().toISOString(),
        };

        const updateResult = await db
            .from('quotes')
            .update(updatePayload)
            .eq('token', data.token)
            .eq('status', 'draft')
            .select('id');

        if (updateResult.error) throw new Error(updateResult.error.message);
        if (!updateResult.data?.length) {
            return {
                success: false,
                error: 'Esta cotización ya fue confirmada o no puede confirmarse.',
            };
        }

        const deleteResult = await db.from('quote_items').delete().eq('quote_id', quote.id);
        if (deleteResult.error) {
            await db
                .from('quotes')
                .update({ status: 'draft', updated_at: new Date().toISOString() })
                .eq('id', quote.id);
            throw new Error(deleteResult.error.message);
        }

        const insertPayload = resolvedItems.map((item: any) => ({
            quote_id: quote.id,
            product_id: item.product_id || null,
            product_name: item.product_name || 'Producto',
            size: item.size || 'Servicio',
            size_value: typeof item.size_value === 'number' ? item.size_value : null,
            unit_id: item.unit_id || null,
            is_disposable: Boolean(item.is_disposable),
            quantity: item.quantity,
            variant: item.variant || null,
            price_at_time: item.price_at_time,
            offer_price_at_time: item.offer_price_at_time,
        }));

        const insertResult = await db.from('quote_items').insert(insertPayload);

        if (insertResult.error) {
            const auditNote = `[${new Date().toISOString()}] Error al guardar ítems en confirmación: ${insertResult.error.message}`;
            const prevComments = quote.comments?.trim() || '';
            await db
                .from('quotes')
                .update({
                    status: 'draft',
                    comments: prevComments ? `${auditNote}\n${prevComments}` : auditNote,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', quote.id);
            return {
                success: false,
                error: 'Ocurrió un error al confirmar los productos de la reserva.',
            };
        }

        if (quote.client_id) {
            try {
                const { syncClientFromContact } = await import('@/lib/services/clientService');
                await syncClientFromContact(
                    quote.client_id,
                    {
                        firstName: resolvedClientName,
                        lastName: resolvedClientLastname,
                        email: resolvedClientEmail,
                        phone: normalizedPhone,
                    },
                    quote.source === 'admin' || quote.source === 'whatsapp' ? quote.source : 'web'
                );
            } catch (syncErr) {
                console.error('[ConfirmQuote] client sync error:', syncErr);
            }

            try {
                const { advanceClientStage } = await import('@/lib/services/clientLifecycleService');
                const { readMetaBrowserCookies } = await import('@/lib/services/metaCapiService');
                const quoteSource =
                    quote.source === 'admin' || quote.source === 'whatsapp' ? quote.source : 'web';
                const cookies = quoteSource === 'web' ? await readMetaBrowserCookies() : {};
                const effectiveFbc = data.fbc || cookies.fbc || null;
                const effectiveFbp = data.fbp || cookies.fbp || null;

                if (effectiveFbc || effectiveFbp) {
                    try {
                        const { recordTouchpoint } = await import('@/lib/services/clientService');
                        await recordTouchpoint({
                            clientId: quote.client_id,
                            channel: quoteSource,
                            type: 'quote_confirmed',
                            meta_fbc: effectiveFbc,
                            meta_fbp: effectiveFbp,
                            payload: { quoteId: quote.id, token: data.token, isDirectSale },
                        });
                    } catch (tpErr) {
                        console.error('Error guardando touchpoint Meta al confirmar:', tpErr);
                    }
                }

                // Para TODA reserva de evento (whatsapp, web o admin), sincronizar primero a DeskcommCRM
                // (actualiza monto final + contacto y mueve a won): si el contacto proviene de Meta Ads CTWA,
                // DeskcommCRM envía el único Purchase oficial (business_messaging + ctwa_clid), evitando duplicar
                // desde Web CAPI o Browser Pixel.
                let skipWebPurchaseCapi = false;
                if (!isDirectSale) {
                    const syncRes = await syncConfirmedEventLeadToDeskcomm({
                        ...quote,
                        ...data,
                        client_name: resolvedClientName,
                        client_lastname: resolvedClientLastname,
                        client_email: resolvedClientEmail,
                        client_phone: normalizedPhone,
                        region_name: resolvedRegionName,
                        status: 'confirmed',
                        total_price: total,
                    } as Quote);
                    leadAlreadySyncedToDeskcomm = syncRes.synced;
                    skipWebPurchaseCapi = syncRes.handledByDeskcommMetaCapi;
                    purchaseReportedByCrm = syncRes.handledByDeskcommMetaCapi;
                }

                const quoteCity =
                    data.comuna_name && data.comuna_name !== 'Otra'
                        ? data.comuna_name
                        : data.comuna_other || null;
                await advanceClientStage(quote.client_id, 'customer', {
                    reason: isDirectSale ? 'Direct sale confirmed' : 'Event quote confirmed',
                    source: quoteSource,
                    quoteId: quote.id,
                    quoteToken: data.token,
                    fireCapi: skipWebPurchaseCapi ? false : true,
                    value: total,
                    contentName: isDirectSale ? 'Pedido Barriles' : 'Reserva Eventos Confirmada',
                    intent: isDirectSale ? 'direct' : 'event',
                    contents: resolvedItems,
                    city: quoteCity,
                    fbc: effectiveFbc,
                    fbp: effectiveFbp,
                    clientIpAddress: options?.clientIp || null,
                    clientUserAgent: options?.clientUserAgent || null,
                });
            } catch (stageErr) {
                console.error('[ConfirmQuote] CRM stage advance error:', stageErr);
            }
        }

        quoteToSync = {
            ...quote,
            ...data,
            client_name: resolvedClientName,
            client_email: resolvedClientEmail,
            client_phone: normalizedPhone,
            region_name: resolvedRegionName,
            status: 'confirmed',
            glassware_type: resolvedGlasswareType,
            glassware_quantity: resolvedGlasswareQuantity,
            glassware_cost: resolvedGlasswareCost,
            quote_items: resolvedItems,
            total_price: total,
            total_liters: summary.totalLiters,
            total_normal_price: summary.totalNormalPrice,
            total_offer_price: summary.totalOfferPrice,
            shipping_cost: summary.shippingCost,
            installation_cost: summary.installationCost,
        };
    } catch (err) {
        console.error('[ConfirmQuote] Error en Fase DB:', err);
        return { success: false, error: 'Ocurrió un error al confirmar la reserva.' };
    }

    const skipEmail = Boolean(options.skipEmail);
    const skipWhatsapp = Boolean(options.skipWhatsapp);

    after(async () => {
        console.log('[ConfirmQuote] Ejecutando tareas post-respuesta...');
        if (!quoteToSync) return;
        try {
            try {
                await GoogleSyncService.updateContactConfirmedStatus(quoteToSync);
                const cal = await GoogleSyncService.scheduleCalendarEvents(quoteToSync, {
                    isDirectSaleOverride: isDirectSale,
                });
                if (cal?.eventId || cal?.pickupEventId) {
                    const supabase = createServerClient();
                    await supabase
                        .from('quotes')
                        .update({
                            google_event_id: cal.eventId,
                            google_pickup_event_id: cal.pickupEventId,
                        })
                        .eq('id', quoteToSync.id);
                }
            } catch (e) {
                console.error('[ConfirmQuote] Error Google:', e);
            }

            if (!skipEmail) {
                try {
                    await sendQuoteDocumentEmails({
                        quote: quoteToSync,
                        kind: 'confirmation',
                        source: quoteToSync.source === 'admin' ? 'manual' : 'auto',
                    });
                } catch (e) {
                    console.error('[ConfirmQuote] Error Emails:', e);
                }
            }

            revalidatePath(`/cotizar/${quoteToSync.token}`);
            revalidatePath(`/cotizar/${quoteToSync.token}/reservar`);

            if (!skipWhatsapp) {
                try {
                    await notifyEventQuoteConfirmed(quoteToSync, {
                        skipLeadSync: leadAlreadySyncedToDeskcomm,
                    });
                } catch (waErr) {
                    console.error('[ConfirmQuote] Error DeskcommCRM/WhatsApp:', waErr);
                }
            }
        } catch (e) {
            console.error('[ConfirmQuote] Error general en after():', e);
        }
    });

    return { success: true, token, purchaseReportedByCrm };
}
