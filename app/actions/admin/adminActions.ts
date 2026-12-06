'use server';

import { z } from 'zod';

import { createServerClient } from '@/lib/supabaseServer';
import { revalidatePath, updateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { SITE_URL } from '@/lib/config';
import { GoogleSyncService } from '@/lib/services/googleSyncService';
import { validateSession } from '@/lib/adminAuth';
import type { Quote, QuoteItem } from '@/lib/types';
import { QuoteStatusSchema, UpdateQuoteAdminSchema } from '@/lib/types';
import { normalizePhoneE164 } from '@/lib/phone';
import { formatQuoteAddress } from '@/lib/geo';
import { escapeHtml } from '@/lib/utils';


const AddPaymentInputSchema = z.object({
    date: z.string().min(1, 'Fecha requerida'),
    amount: z.number().positive('El monto debe ser mayor a 0').finite(),
    note: z.string().max(250).optional().default(''),
});

const SaveEventTypeInputSchema = z.object({
    id: z.string().uuid().optional(),
    name: z.string().min(1, 'El nombre es obligatorio').max(100),
    icon: z.string().max(50).optional().nullable(),
    display_order: z.number().int().optional().default(0),
});

async function checkAuth() {
    const isAuth = await validateSession();
    if (!isAuth) throw new Error('No autorizado. Sesión inválida.');
}

// ── Update Quote Status ──────────────────────────────────────────────────────
export async function updateQuoteStatus(
    quoteId: string,
    status: string,
    options?: { skipReview?: boolean }
): Promise<{ success: boolean; error?: string; reviewSent?: boolean }> {
    await checkAuth();
    const parsed = QuoteStatusSchema.safeParse(status);
    if (!parsed.success) return { success: false, error: 'Estado inválido.' };
    status = parsed.data;
    const db = createServerClient();

    // Al cancelar: borrar eventos de Google Calendar antes/después del update (no bloquea)
    let cancelledClientId: string | null = null;
    if (status === 'cancelled') {
        const { data: qRow } = await db.from('quotes').select('client_id').eq('id', quoteId).maybeSingle();
        cancelledClientId = qRow?.client_id ?? null;
        await removeGoogleCalendarForCancelledQuotes([quoteId], db);
    }

    const { error } = await db.from('quotes').update({ status, updated_at: new Date().toISOString() }).eq('id', quoteId);
    if (error) return { success: false, error: error.message };

    if (status === 'cancelled') {
        const [{ markClientsLostIfNoActiveOrWonQuotes }, { syncCancelledQuotesToDeskcomm }] = await Promise.all([
            import('@/lib/services/clientLifecycleService'),
            import('@/lib/services/deskcommService'),
        ]);
        await Promise.allSettled([
            markClientsLostIfNoActiveOrWonQuotes([cancelledClientId], {
                reason: 'Quote cancelled in admin',
                source: 'admin',
            }),
            syncCancelledQuotesToDeskcomm([quoteId], 'Cotización cancelada manualmente en /admin'),
        ]);
        revalidatePath('/admin/clients');
    }

    // If marking as completed, check review settings for auto mode
    let reviewSent = false;
    if (status === 'completed' && !options?.skipReview) {
        reviewSent = await maybeAutoSendReview(quoteId, db);
    }

    revalidatePath('/admin/quotes');
    revalidatePath(`/admin/quotes/${quoteId}`);
    return { success: true, reviewSent };
}

// ── Delete Quote Permanent ──────────────────────────────────────────────────
export async function deleteQuotePermanent(quoteId: string): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();

    // 0. Obtener datos antes de borrar (perfil + Calendar)
    const { data: quote } = await db
        .from('quotes')
        .select('client_id, service_type, dispenser, google_event_id, google_pickup_event_id')
        .eq('id', quoteId)
        .single();

    // 0b. Quitar eventos de Calendar si existen (mismo criterio que cancelar)
    if (quote && (quote.google_event_id || quote.google_pickup_event_id)) {
        try {
            const result = await GoogleSyncService.removeCalendarEventsForQuote({
                id: quoteId,
                ...quote,
            });
            if (result.error) {
                console.error(`[deleteQuotePermanent] Calendar cleanup parcial quote ${quoteId}:`, result.error);
            }
        } catch (err) {
            console.error(`[deleteQuotePermanent] Calendar cleanup falló quote ${quoteId}:`, err);
        }
    }

    // 1. Limpieza manual de tablas relacionadas (cascada manual)
    await db.from('quote_items').delete().eq('quote_id', quoteId);
    await db.from('reminder_logs').delete().eq('quote_id', quoteId);
    
    // 2. Borrar pagos asociados si existen
    await db.from('quotes').update({ payments: [] }).eq('id', quoteId);

    // 3. Borrar la cotización
    const { error } = await db.from('quotes').delete().eq('id', quoteId);
    if (error) return { success: false, error: error.message };

    revalidatePath('/admin/quotes');
    const target = quote?.client_id ? `/admin/clients/${quote.client_id}` : '/admin/quotes';
    
    // Al usar redirect() desde el servidor, Next.js cancela el renderizado de la página actual
    // y realiza la navegación inmediatamente, evitando el flash del 404.
    redirect(target);
}

// ── Update Items, Prices & Costs ───────────────────────────────────────────
export async function updateQuoteItemsAdmin(
    quoteId: string,
    data: {
        items: {
            id?: string;
            product_id: string | null;
            product_name: string;
            size: string;
            size_value?: number | null;
            unit_id?: string | null;
            is_disposable?: boolean | null;
            quantity: number;
            variant?: string | null;
            price_at_time: number;
            offer_price_at_time: number;
        }[];
        manual_discount: number;
        shipping_cost: number;
        installation_cost: number;
        dispenser: string;
        shipping_label?: string | null;
    }
): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();

    try {
        // 1. Get current items to find which ones to delete
        const { data: existingItems } = await db.from('quote_items').select('id').eq('quote_id', quoteId);
        const existingIds = existingItems?.map(i => i.id) || [];
        const isUuid = (val: unknown) =>
            typeof val === 'string' &&
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
        const incomingIds = data.items.map(i => i.id).filter(isUuid);
        const idsToDelete = existingIds.filter(id => !incomingIds.includes(id));

        // 2. Perform DB operations with accurate volume calculation
        const { fetchAllProductData } = await import('@/lib/serverData');
        const { cocktails } = await fetchAllProductData();
        
        let totalLiters = 0;
        let subtotal = 0;

        data.items.forEach(item => {
            subtotal += item.offer_price_at_time * item.quantity;
            
            // Calculate liters using structured price metadata
            const isCustom = !item.product_id;
            const cocktail = cocktails.find(c => c.id === item.product_id);
            const priceData = cocktail?.prices[item.size];
            if (priceData && priceData.unit === 'L') {
                totalLiters += priceData.sizeValue * item.quantity;
            }
        });

        const newTotal = subtotal + Number(data.shipping_cost) + Number(data.installation_cost) - Number(data.manual_discount);

        const promises: Promise<any>[] = [];

        // Deletions
        if (idsToDelete.length > 0) {
            promises.push(db.from('quote_items').delete().in('id', idsToDelete) as any);
        }

        // Upserts (Inserts/Updates)
        data.items.forEach(item => {
            const isCustom = !item.product_id;
            const cocktail = cocktails.find(c => c.id === item.product_id);
            const priceData = cocktail?.prices[item.size];
            const parsedSizeMatch = String(item.size || '').match(/(\d+(?:\.\d+)?)/);
            const fallbackSizeVal = parsedSizeMatch ? Number(parsedSizeMatch[1]) || null : null;
            const itemData: any = {
                product_id: isCustom ? null : item.product_id,
                product_name: item.product_name,
                size: item.size || 'Servicio',
                quantity: item.quantity,
                variant: isCustom ? null : (item.variant ?? null),
                price_at_time: item.price_at_time ?? item.offer_price_at_time,
                offer_price_at_time: item.offer_price_at_time,
                quote_id: quoteId,
                size_value: isCustom ? 0 : (priceData?.sizeValue ?? item.size_value ?? fallbackSizeVal),
                unit_id: isCustom ? null : (priceData?.unitId ?? item.unit_id ?? null),
                is_disposable:
                    isCustom
                        ? false
                        : priceData?.isDisposable ??
                    item.is_disposable ??
                    /desechable/i.test(String(item.size || '')),
            };
            if (isUuid(item.id)) {
                itemData.id = item.id;
                promises.push(db.from('quote_items').upsert(itemData) as any);
            } else {
                promises.push(db.from('quote_items').insert(itemData) as any);
            }
        });

        // Update Quote Total and Costs
        promises.push(db.from('quotes').update({
            total_price: newTotal,
            total_liters: totalLiters,
            manual_discount: data.manual_discount,
            shipping_cost: data.shipping_cost,
            installation_cost: data.installation_cost,
            dispenser: data.dispenser,
            shipping_label: data.shipping_label ?? null,
            updated_at: new Date().toISOString()
        }).eq('id', quoteId) as any);

        await Promise.all(promises);

        // 3. Sync Calendar
        const { data: quote } = await db.from('quotes').select('*, quote_items(*), event_types(name)').eq('id', quoteId).single();
        if (quote && (quote.google_event_id || quote.google_pickup_event_id)) {
            await GoogleSyncService.scheduleCalendarEvents(quote, {
                updateEventId: quote.google_event_id,
                updatePickupEventId: quote.google_pickup_event_id,
                isDirectSaleOverride: quote.service_type === 'direct' || quote.dispenser === 'desechable'
            });
        }

        revalidatePath(`/admin/quotes/${quoteId}`);
        return { success: true };

    } catch (e: any) {
        console.error('Error updating items admin:', e);
        return { success: false, error: e.message };
    }
}

// ── Manage Payments ────────────────────────────────────────────────────────
export async function addQuotePayment(
    quoteId: string,
    payment: { date: string; amount: number; note: string },
    options?: { skipNotifications?: boolean }
): Promise<{ success: boolean; error?: string; emailWarning?: string; whatsappWarning?: string }> {
    await checkAuth();
    const db = createServerClient();
    const { data: quote, error: fetchErr } = await db
        .from('quotes')
        .select('payments, google_event_id, google_pickup_event_id, service_type, dispenser, total_price, token, client_email, client_name, client_lastname, event_date, status')
        .eq('id', quoteId)
        .single();
    if (fetchErr || !quote) return { success: false, error: 'Cotización no encontrada.' };

    const parsedPayment = AddPaymentInputSchema.safeParse(payment);
    if (!parsedPayment.success) {
        return { success: false, error: parsedPayment.error.issues[0]?.message || 'Datos de pago inválidos.' };
    }
    const cleanPayment = parsedPayment.data;
    const currentPayments = Array.isArray(quote.payments) ? quote.payments : [];
    const newPayments = [...currentPayments, cleanPayment];

    const { error } = await db.from('quotes').update({ payments: newPayments }).eq('id', quoteId);
    if (error) return { success: false, error: error.message };

    const isDirect = quote.service_type === 'direct' || quote.dispenser === 'desechable';
    let emailWarning: string | undefined;

    // 1. Sincronización de Calendar
    if (isDirect) {
        const { syncDirectSaleCalendarAfterPayment } = await import(
            '@/lib/services/directSaleEmailService'
        );
        await syncDirectSaleCalendarAfterPayment(quoteId, db);
    } else if (quote.google_event_id || quote.google_pickup_event_id) {
        try {
            const { data: fullQuote } = await db.from('quotes').select('*, quote_items(*), event_types(name)').eq('id', quoteId).single();
            if (fullQuote) {
                await GoogleSyncService.scheduleCalendarEvents(fullQuote, {
                    updateEventId: quote.google_event_id,
                    updatePickupEventId: quote.google_pickup_event_id,
                });
            }
        } catch (e) {
            console.error('Error syncing calendar after payment', e);
        }
    }

    // 2. Envío de Email y WhatsApp de confirmación de pago (Eventos y Venta Directa)
    const skipNotifications = Boolean(options?.skipNotifications);
    let whatsappWarning: string | undefined;

    if (!skipNotifications) {
        const { getQuoteBalance } = await import('@/lib/directSaleFulfillment');
        const { sendPaymentRegisteredEmail } = await import('@/lib/services/paymentEmailService');

        const balanceAfter = getQuoteBalance({
            payments: newPayments,
            total_price: quote.total_price,
        });

        const { data: fullForEmail } = await db.from('quotes').select('*').eq('id', quoteId).single();
        if (fullForEmail?.client_email) {
            const emailRes = await sendPaymentRegisteredEmail(
                fullForEmail as Quote,
                payment.amount,
                balanceAfter,
                newPayments.length
            );
            if (!emailRes.ok) {
                emailWarning = emailRes.error || 'No se pudo enviar el email de pago';
                console.error('Payment registered email failed:', emailWarning);
            }
        } else {
            emailWarning = 'Sin email de cliente';
        }

        if (fullForEmail) {
            try {
                const { notifyQuotePaymentRegistered } = await import('@/lib/services/deskcommService');
                const waRes = await notifyQuotePaymentRegistered(
                    fullForEmail as Quote,
                    payment.amount,
                    balanceAfter,
                    newPayments.length
                );
                if (!waRes.ok && waRes.error) {
                    whatsappWarning = waRes.error;
                    console.warn('Payment registered WhatsApp warning:', waRes.error);
                }
            } catch (waErr) {
                whatsappWarning = waErr instanceof Error ? waErr.message : 'Error enviando WhatsApp';
                console.error('Payment registered WhatsApp failed:', waErr);
            }
        }
    }

    revalidatePath(`/admin/quotes/${quoteId}`);
    revalidatePath('/admin/reminders');
    return { success: true, emailWarning, whatsappWarning };
}

export type MarkInDeliveryInput =
    | { mode: 'own' }
    | { mode: 'carrier'; carrierPreset: 'blue_express'; trackingNumber: string }
    | {
          mode: 'carrier';
          carrierPreset: 'custom';
          carrierName: string;
          trackingUrl: string;
          trackingNumber: string;
      };

/**
 * markDirectSaleInDelivery: Marca venta directa en reparto y envía email al cliente.
 */
export async function markDirectSaleInDelivery(
    quoteId: string,
    input: MarkInDeliveryInput
): Promise<{ success: boolean; error?: string; emailWarning?: string; whatsappWarning?: string }> {
    await checkAuth();
    const db = createServerClient();

    const { data: quote, error: fetchErr } = await db
        .from('quotes')
        .select('*')
        .eq('id', quoteId)
        .single();

    if (fetchErr || !quote) return { success: false, error: 'Cotización no encontrada.' };

    const isDirect = quote.service_type === 'direct' || quote.dispenser === 'desechable';
    if (!isDirect) return { success: false, error: 'Solo aplica a venta directa.' };

    if (quote.status !== 'confirmed') {
        return { success: false, error: 'Solo puedes marcar en reparto desde estado Confirmada.' };
    }

    const { getQuoteBalance } = await import('@/lib/directSaleFulfillment');
    const balance = getQuoteBalance(quote as Quote);
    if (balance > 0) {
        return { success: false, error: 'El pedido tiene saldo pendiente. Registra el pago antes del despacho.' };
    }

    const { BLUE_EXPRESS_CARRIER, buildBlueExpressTrackingUrl } = await import('@/lib/directSaleFulfillment');

    let dispatch_mode: 'own' | 'carrier';
    let dispatch_carrier_name: string | null = null;
    let dispatch_tracking_url: string | null = null;
    let dispatch_tracking_number: string | null = null;

    if (input.mode === 'own') {
        dispatch_mode = 'own';
    } else {
        dispatch_mode = 'carrier';
        const trackingNumber = String(input.trackingNumber || '').trim();
        if (!trackingNumber) {
            return { success: false, error: 'Ingresa el número de seguimiento.' };
        }
        dispatch_tracking_number = trackingNumber;

        if (input.carrierPreset === 'blue_express') {
            dispatch_carrier_name = BLUE_EXPRESS_CARRIER.name;
            dispatch_tracking_url = buildBlueExpressTrackingUrl(trackingNumber);
        } else {
            const name = String(input.carrierName || '').trim();
            const url = String(input.trackingUrl || '').trim();
            if (!name || !url) {
                return { success: false, error: 'Nombre de empresa y URL de seguimiento son obligatorios.' };
            }
            try {
                const parsedUrl = new URL(url);
                if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
                    return { success: false, error: 'La URL de seguimiento debe comenzar con http:// o https://' };
                }
            } catch {
                return { success: false, error: 'URL de seguimiento inválida.' };
            }
            dispatch_carrier_name = name;
            dispatch_tracking_url = url;
        }
    }

    const { error: updateErr } = await db
        .from('quotes')
        .update({
            status: 'in_delivery',
            dispatch_mode,
            dispatch_carrier_name,
            dispatch_tracking_url,
            dispatch_tracking_number,
            dispatched_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
        })
        .eq('id', quoteId);

    if (updateErr) return { success: false, error: updateErr.message };

    let emailWarning: string | undefined;
    const { data: updated } = await db.from('quotes').select('*').eq('id', quoteId).single();
    if (updated?.client_email) {
        const { sendDirectSaleDispatchEmail } = await import('@/lib/services/directSaleEmailService');
        const emailRes = await sendDirectSaleDispatchEmail(updated as Quote);
        if (!emailRes.ok) {
            emailWarning = emailRes.error || 'No se pudo enviar el email de despacho';
            console.error('Dispatch email failed:', emailWarning);
        }
    }

    let whatsappWarning: string | undefined;
    if (updated) {
        try {
            const { notifyDirectSaleDispatched } = await import('@/lib/services/deskcommService');
            const waRes = await notifyDirectSaleDispatched(updated as Quote);
            if (!waRes.ok && waRes.error) {
                whatsappWarning = waRes.error;
                console.warn('Dispatch WhatsApp warning:', waRes.error);
            }
        } catch (waErr) {
            whatsappWarning = waErr instanceof Error ? waErr.message : 'Error enviando WhatsApp';
            console.error('Dispatch WhatsApp failed:', waErr);
        }
    }

    revalidatePath('/admin/quotes');
    revalidatePath(`/admin/quotes/${quoteId}`);
    revalidatePath('/admin/reminders');
    return { success: true, emailWarning, whatsappWarning };
}

export async function deleteQuotePayment(quoteId: string, index: number): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();
    const { data: quote, error: fetchErr } = await db.from('quotes').select('payments, google_event_id, google_pickup_event_id').eq('id', quoteId).single();
    if (fetchErr || !quote) return { success: false, error: 'Cotización no encontrada.' };

    const currentPayments = Array.isArray(quote.payments) ? [...quote.payments] : [];
    currentPayments.splice(index, 1);

    const { error } = await db.from('quotes').update({ payments: currentPayments }).eq('id', quoteId);
    if (error) return { success: false, error: error.message };

    // Sync Calendar
    if (quote.google_event_id || quote.google_pickup_event_id) {
        try {
            const { data: fullQuote } = await db.from('quotes').select('*, quote_items(*)').eq('id', quoteId).single();
            if (fullQuote) {
                await GoogleSyncService.scheduleCalendarEvents(fullQuote, {
                    updateEventId: quote.google_event_id,
                    updatePickupEventId: quote.google_pickup_event_id,
                });
            }
        } catch (e) { console.error('Error syncing calendar after del-payment', e); }
    }

    revalidatePath(`/admin/quotes/${quoteId}`);
    return { success: true };
}

// ── Update Quote (Master Editor) ──────────────────────────────────────────
export async function updateQuoteAdmin(quoteId: string, data: Record<string, unknown>): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const parsed = UpdateQuoteAdminSchema.safeParse(data);
    if (!parsed.success) {
        return { success: false, error: 'Datos de cotización inválidos.' };
    }
    const db = createServerClient();

    const clientFields: Record<string, unknown> = {};
    const quoteFields: Record<string, unknown> = { updated_at: new Date().toISOString() };

    const clientMap = ['client_name', 'client_lastname', 'client_email', 'client_phone'];

    for (const [k, v] of Object.entries(parsed.data)) {
        if (clientMap.includes(k)) {
            let value = v;
            if (k === 'client_phone' && typeof v === 'string') {
                value = normalizePhoneE164(v) || v || null;
            }
            clientFields[k] = value;
            quoteFields[k] = value;
        } else {
            quoteFields[k] = v;
        }
    }

    const { data: quote, error: fetchErr } = await db.from('quotes').select('client_id, google_event_id, google_pickup_event_id, status, service_type, comuna_name, event_date').eq('id', quoteId).single();
    if (fetchErr || !quote) return { success: false, error: 'Cotización no encontrada.' };

    // Normalizar horarios y fechas de retiro para 'Todo el día'
    if (quoteFields.pickup_date && quoteFields.event_date && quoteFields.pickup_date === quoteFields.event_date) {
        quoteFields.pickup_time = '--:--';
    } else if (quoteFields.pickup_time === '') {
        quoteFields.pickup_time = null;
    }
    if (quoteFields.pickup_date === '') {
        quoteFields.pickup_date = null;
    }

    // Update quote
    // Recalcular rango estimado de llegada si es venta directa y cambió fecha o comuna
    if (quote.service_type === 'direct' && ('event_date' in quoteFields || 'comuna_name' in quoteFields)) {
        const effectiveComuna = (quoteFields.comuna_name as string | null | undefined) ?? quote.comuna_name;
        const effectiveEventDate = (quoteFields.event_date as string | null | undefined) ?? quote.event_date;
        const { fetchAllProductData } = await import('@/lib/serverData');
        const { buildBlueExpressEstimate } = await import('@/lib/blueExpress');
        const { comunas } = await fetchAllProductData();
        const selectedComuna = comunas.find(
            (c) => c.name.toLowerCase() === (effectiveComuna || '').toLowerCase()
        );
        const isBlueExpress =
            selectedComuna?.shippingCarrier === 'blue_express' ||
            (!selectedComuna && Boolean(effectiveComuna));

        if (isBlueExpress) {
            const estimate = buildBlueExpressEstimate({
                dispatchDate: effectiveEventDate,
                comunaName: effectiveComuna,
                comunas,
            });
            quoteFields.dispatch_estimated_date = estimate.dispatchEstimatedDate;
            quoteFields.delivery_estimate_min = estimate.deliveryEstimateMin;
            quoteFields.delivery_estimate_max = estimate.deliveryEstimateMax;
            quoteFields.delivery_estimate_label = estimate.deliveryEstimateLabel;
            quoteFields.delivery_estimate_days = estimate.deliveryEstimateDays;
        } else {
            quoteFields.dispatch_estimated_date = effectiveEventDate || null;
            quoteFields.delivery_estimate_min = null;
            quoteFields.delivery_estimate_max = null;
            quoteFields.delivery_estimate_label = null;
            quoteFields.delivery_estimate_days = null;
        }
    }

    // Update quote
    const { error } = await db.from('quotes').update(quoteFields).eq('id', quoteId);
    if (error) return { success: false, error: error.message };

    // Update client (identifiers + primary mirror) and Google Contact
    if (quote.client_id && Object.keys(clientFields).length > 0) {
        try {
            const { syncClientFromContact } = await import('@/lib/services/clientService');
            await syncClientFromContact(
                quote.client_id,
                {
                    firstName: String(clientFields.client_name ?? ''),
                    lastName: (clientFields.client_lastname as string | null | undefined) ?? undefined,
                    email: (clientFields.client_email as string | null | undefined) ?? undefined,
                    phone: (clientFields.client_phone as string | null | undefined) ?? undefined,
                },
                'admin'
            );
        } catch (e: any) {
            console.error('Error syncing client identifiers in updateQuoteAdmin:', e);
        }

        const { data: updatedClient } = await db.from('clients')
            .select('id, first_name, last_name, email, phone, google_contact_id')
            .eq('id', quote.client_id)
            .single();

        if (updatedClient) {
            try {
                const { syncGoogleContact } = await import('@/lib/googleSync');
                await syncGoogleContact({
                    resourceName: updatedClient.google_contact_id || undefined,
                    firstName: updatedClient.first_name,
                    lastName: updatedClient.last_name || '',
                    email: updatedClient.email || '',
                    phone: updatedClient.phone || '',
                });
            } catch (e: any) {
                console.error('Error syncing Google Contact in updateQuoteAdmin:', e);
                const stamp = new Date().toISOString().slice(0, 19).replace('T', ' ');
                const note = `[${stamp}] Google Contact: ${e.message || 'Error desconocido'}`;
                const { data: q } = await db.from('quotes').select('comments').eq('id', quoteId).single();
                await db.from('quotes').update({
                    comments: q?.comments ? `${q.comments}\n${note}` : note,
                }).eq('id', quoteId);
            }
        }
    }

    // Sync Google Calendar: eventos confirmados; venta directa solo si ya hay evento (tras pago).
    const { data: fullQuotePreview } = await db
        .from('quotes')
        .select('service_type, dispenser')
        .eq('id', quoteId)
        .single();
    const isDirectPreview =
        fullQuotePreview?.service_type === 'direct' || fullQuotePreview?.dispenser === 'desechable';
    const shouldSyncCalendar =
        quote.google_event_id ||
        quote.google_pickup_event_id ||
        (!isDirectPreview && quote.status === 'confirmed');

    if (shouldSyncCalendar) {
        try {
            const { data: fullQuote } = await db.from('quotes').select('*, quote_items(*), event_types(name)').eq('id', quoteId).single();
            if (fullQuote) {
                const { GoogleSyncService } = await import('@/lib/services/googleSyncService');
                const result = await GoogleSyncService.scheduleCalendarEvents(fullQuote, {
                    updateEventId: quote.google_event_id || undefined,
                    updatePickupEventId: quote.google_pickup_event_id || undefined,
                });
                
                // Save new IDs if they were just created
                const dbUpdates: any = {};
                if (result.eventId && result.eventId !== quote.google_event_id) {
                    dbUpdates.google_event_id = result.eventId;
                }
                if (result.pickupEventId && result.pickupEventId !== quote.google_pickup_event_id) {
                    dbUpdates.google_pickup_event_id = result.pickupEventId;
                }
                
                if (Object.keys(dbUpdates).length > 0) {
                    await db.from('quotes').update(dbUpdates).eq('id', quoteId);
                }
            }
        } catch (e: any) {
            console.error('Admin: Error syncing calendar after update', e);
            const stamp = new Date().toISOString().slice(0, 19).replace('T', ' ');
            const note = `[${stamp}] Calendar al actualizar: ${e.message || 'Error desconocido'}`;
            const { data: q } = await db.from('quotes').select('comments').eq('id', quoteId).single();
            await db.from('quotes').update({
                comments: q?.comments ? `${q.comments}\n${note}` : note,
            }).eq('id', quoteId);
        }
    }

    revalidatePath('/admin/quotes');
    revalidatePath(`/admin/quotes/${quoteId}`);
    return { success: true };
}

export type ClientQuoteAddress = {
    address: string;
    comuna: string;
    otherComuna: string;
    lastUsed: string;
};

/** Direcciones únicas del historial de cotizaciones de un cliente (admin). */
export async function getClientAddressesFromQuotes(
    clientId: string
): Promise<{ success: boolean; addresses?: ClientQuoteAddress[]; error?: string }> {
    await checkAuth();
    if (!clientId) return { success: false, error: 'clientId requerido' };

    const db = createServerClient();
    const { data, error } = await db
        .from('quotes')
        .select('client_address, comuna_name, comuna_other, created_at')
        .eq('client_id', clientId)
        .not('client_address', 'is', null)
        .order('created_at', { ascending: false });

    if (error) return { success: false, error: error.message };

    const seen = new Map<string, ClientQuoteAddress>();
    for (const row of data ?? []) {
        const address = (row.client_address || '').trim();
        if (address.length < 5) continue;

        const comuna = (row.comuna_name || '').trim();
        const otherComuna = (row.comuna_other || '').trim();
        const key = `${address.toLowerCase()}|${comuna.toLowerCase()}|${otherComuna.toLowerCase()}`;
        if (seen.has(key)) continue;

        seen.set(key, {
            address,
            comuna,
            otherComuna,
            lastUsed: row.created_at,
        });
    }

    return { success: true, addresses: Array.from(seen.values()) };
}

// ── Update Client Admin ──────────────────────────────────────────────────
export async function updateClientAdmin(clientId: string, data: { first_name: string; last_name?: string; email: string; phone?: string }): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();

    const normalizedPhone = data.phone ? (normalizePhoneE164(data.phone) || data.phone) : (data.phone || '');

    try {
        const { syncClientFromContact } = await import('@/lib/services/clientService');
        await syncClientFromContact(
            clientId,
            {
                firstName: data.first_name,
                lastName: data.last_name,
                email: data.email,
                phone: normalizedPhone || null,
            },
            'admin',
            { promoteAsPrimary: true }
        );
    } catch (e: any) {
        return { success: false, error: e?.message || 'No se pudo actualizar el cliente.' };
    }

    // Proactive Sync: Update client info in ALL quotes with this client_id
    await db.from('quotes').update({
        client_name: data.first_name,
        client_lastname: data.last_name || '',
        client_email: data.email,
        client_phone: normalizedPhone || '',
        updated_at: new Date().toISOString()
    }).eq('client_id', clientId);

    // Sync Google Contact
    try {
        const { syncGoogleContact } = await import('@/lib/googleSync');
        const { data: fullClient } = await db.from('clients')
            .select('id, first_name, last_name, email, phone, google_contact_id')
            .eq('id', clientId)
            .single();

        if (fullClient) {
            await syncGoogleContact({
                resourceName: fullClient.google_contact_id || undefined,
                firstName: fullClient.first_name,
                lastName: fullClient.last_name || '',
                email: fullClient.email || undefined,
                phone: fullClient.phone || '',
            });
        }
    } catch (e) {
        console.error('Error syncing Google contact after client edit:', e);
    }

    revalidatePath('/admin/clients');
    revalidatePath(`/admin/clients/${clientId}`);
    revalidatePath('/admin/quotes'); 
    
    return { success: true };
}

// ── Delete Client Permanent ──────────────────────────────────────────────
export async function deleteClientPermanent(clientId: string): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();

    try {
        // Confirmamos que el cliente todavía existe antes de iniciar una eliminación irreversible.
        const { data: client, error: clientError } = await db
            .from('clients')
            .select('id')
            .eq('id', clientId)
            .single();

        if (clientError || !client) {
            return { success: false, error: 'Cliente no encontrado.' };
        }

        // Obtenemos todas sus cotizaciones para limpiar primero las tablas que dependen de ellas.
        const { data: quotes, error: quotesError } = await db
            .from('quotes')
            .select('id')
            .eq('client_id', clientId);

        if (quotesError) throw quotesError;
        const quoteIds = (quotes || []).map((quote) => quote.id);

        // Los eventos de etapa apuntan al cliente, cotizaciones y touchpoints; deben salir primero.
        const { error: stageEventsError } = await db
            .from('client_stage_events')
            .delete()
            .eq('client_id', clientId);
        if (stageEventsError) throw stageEventsError;

        if (quoteIds.length > 0) {
            // Borramos los hijos de cada cotización antes de eliminar la cotización principal.
            const quoteDependencies = await Promise.all([
                db.from('quote_items').delete().in('quote_id', quoteIds),
                db.from('reminder_logs').delete().in('quote_id', quoteIds),
            ]);
            const dependencyError = quoteDependencies.find((result) => result.error)?.error;
            if (dependencyError) throw dependencyError;

            const { error: deleteQuotesError } = await db
                .from('quotes')
                .delete()
                .in('id', quoteIds);
            if (deleteQuotesError) throw deleteQuotesError;
        }

        // Quitamos las relaciones restantes del CRM para no dejar datos personales huérfanos.
        const clientDependencies = await Promise.all([
            db.from('client_identifiers').delete().eq('client_id', clientId),
            db.from('client_touchpoints').delete().eq('client_id', clientId),
            db.from('client_merge_logs').delete().or(`from_client_id.eq.${clientId},into_client_id.eq.${clientId}`),
            db.from('clients').update({ merged_into_id: null }).eq('merged_into_id', clientId),
        ]);
        const clientDependencyError = clientDependencies.find((result) => result.error)?.error;
        if (clientDependencyError) throw clientDependencyError;

        const { error: deleteClientError } = await db
            .from('clients')
            .delete()
            .eq('id', clientId);
        if (deleteClientError) throw deleteClientError;

        revalidatePath('/admin/clients');
        revalidatePath('/admin/quotes');
        return { success: true };
    } catch (error: unknown) {
        console.error('Error deleting client permanently:', error);
        return {
            success: false,
            error: error instanceof Error
                ? error.message
                : 'No se pudo eliminar el cliente y sus cotizaciones.',
        };
    }
}

export async function setClientPrimaryIdentifierAdmin(
    clientId: string,
    identifierId: string
): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const { setPrimaryIdentifier } = await import('@/lib/services/clientService');
    const res = await setPrimaryIdentifier(clientId, identifierId);
    if (!res.success) return res;
    revalidatePath(`/admin/clients/${clientId}`);
    revalidatePath('/admin/clients');
    return { success: true };
}

export async function addClientIdentifierAdmin(
    clientId: string,
    type: 'email' | 'phone',
    value: string
): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const { addClientIdentifier } = await import('@/lib/services/clientService');
    const { normalizePhoneE164, isValidPhoneE164 } = await import('@/lib/phone');

    const trimmed = value.trim();
    if (!trimmed) return { success: false, error: 'Ingresa un valor.' };

    let normalized = trimmed;
    if (type === 'email') {
        normalized = trimmed.toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
            return { success: false, error: 'Email inválido.' };
        }
    } else {
        const e164 = normalizePhoneE164(trimmed);
        if (!e164 || !isValidPhoneE164(e164)) {
            return { success: false, error: 'Celular inválido.' };
        }
        normalized = e164;
    }

    const res = await addClientIdentifier(clientId, type, normalized, 'admin');
    if (!res.success) return res;

    revalidatePath(`/admin/clients/${clientId}`);
    revalidatePath('/admin/clients');
    return { success: true };
}

export async function deleteClientIdentifierAdmin(
    clientId: string,
    identifierId: string
): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const { removeClientIdentifier } = await import('@/lib/services/clientService');
    const res = await removeClientIdentifier(clientId, identifierId);
    if (!res.success) return res;

    revalidatePath(`/admin/clients/${clientId}`);
    revalidatePath('/admin/clients');
    return { success: true };
}

export async function updateClientCrmAdmin(
    clientId: string,
    data: {
        lifecycle_stage?: string;
        notes?: string | null;
        tags?: string[];
        intent?: string | null;
    }
): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();
    const lifecycle = await import('@/lib/services/clientLifecycleService');

    try {
        if (data.lifecycle_stage) {
            if (!(lifecycle.LIFECYCLE_STAGES as string[]).includes(data.lifecycle_stage)) {
                return { success: false, error: 'Etapa inválida.' };
            }
            await lifecycle.advanceClientStage(
                clientId,
                data.lifecycle_stage as import('@/lib/services/clientLifecycleService').ClientLifecycleStage,
                {
                    reason: 'Manual admin stage change',
                    source: 'admin',
                    force: true,
                    intent: (data.intent ?? undefined) as
                        | import('@/lib/services/clientLifecycleService').ClientIntent
                        | undefined,
                }
            );
        }

        const patch: Record<string, unknown> = {
            updated_at: new Date().toISOString(),
            last_activity_at: new Date().toISOString(),
        };
        if (data.notes !== undefined) patch.notes = data.notes;
        if (data.tags !== undefined) patch.tags = data.tags;
        if (data.intent !== undefined && !data.lifecycle_stage) {
            patch.intent = data.intent;
        }

        if (data.notes !== undefined || data.tags !== undefined || (data.intent !== undefined && !data.lifecycle_stage)) {
            const { error } = await db.from('clients').update(patch).eq('id', clientId);
            if (error) return { success: false, error: error.message };
        }

        revalidatePath(`/admin/clients/${clientId}`);
        revalidatePath('/admin/clients');
        return { success: true };
    } catch (e: any) {
        return { success: false, error: e?.message || 'No se pudo actualizar el CRM.' };
    }
}

// ── Sync Client With Google ─────────────────────────────────────────────
export async function syncClientWithGoogle(clientId: string): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();
    try {
        const { data: client } = await db.from('clients')
            .select('id, first_name, last_name, email, phone, google_contact_id')
            .eq('id', clientId)
            .single();

        if (!client) return { success: false, error: 'Cliente no encontrado.' };

        // Fetch their latest quote for context (address, etc)
        const { data: latestQuote } = await db.from('quotes')
            .select('client_address, comuna_name, comuna_other, region_name, event_date, token')
            .eq('client_id', clientId)
            .order('created_at', { ascending: false })
            .limit(1)
            .single();

        const { syncGoogleContact } = await import('@/lib/googleSync');

        const fullAddress = latestQuote ? formatQuoteAddress(latestQuote) : undefined;
        const quoteUrl = latestQuote ? `${SITE_URL}/cotizar/${latestQuote.token}` : undefined;

        const clientAddress = latestQuote?.client_address?.trim() || '';
        // Rule: Only sync if address is not empty and contains at least one letter (avoiding just ZIP codes or numbers)
        const isAddressComplete = clientAddress.length > 0 && /[a-zA-Z]/.test(clientAddress);

        const googleId = await syncGoogleContact({
            resourceName: client.google_contact_id || undefined,
            firstName: client.first_name,
            lastName: client.last_name || '',
            email: client.email,
            phone: client.phone || '',
            address: isAddressComplete ? fullAddress : undefined,
            eventDate: latestQuote?.event_date,
            quoteUrl: quoteUrl,
            confirmed: false
        });

        if (googleId && googleId !== client.google_contact_id) {
            await db.from('clients').update({ google_contact_id: googleId }).eq('id', clientId);
        }

        revalidatePath(`/admin/clients/${clientId}`);
        return { success: true };
    } catch (e: any) {
        console.error('Error in syncClientWithGoogle:', e);
        return { success: false, error: e.message };
    }
}

// ── Send Direct Email ────────────────────────────────────────────────────
export async function sendDirectEmail(quoteId: string, formData: FormData): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const subject = (formData.get('subject') as string || '').trim();
    const body = (formData.get('body') as string || '').trim();

    if (!subject || !body) return { success: false, error: 'Asunto y mensaje son obligatorios.' };

    const db = createServerClient();
    const { data: quote } = await db
        .from('quotes')
        .select('id, client_id, client_email, client_name, client_lastname, event_date')
        .eq('id', quoteId)
        .single();
    if (!quote?.client_email) return { success: false, error: 'El cliente no tiene email registrado.' };

    const fullName = `${quote.client_name} ${quote.client_lastname || ''}`.trim();
    const html = `<div style="font-family: -apple-system, sans-serif; max-width: 600px; margin: auto; padding: 32px; background: #fff; border-radius: 12px;">
        <p style="font-size: 15px; line-height: 1.7; color: #334155;">${escapeHtml(body).replace(/\n/g, '<br/>')}</p>
        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
        <p style="font-size: 12px; color: #94a3b8;">Cocktails on Tap — <a href="${SITE_URL}" style="color: #E2A049;">cocktailsontap.cl</a></p>
    </div>`;

    const { sendAndLogEmail } = await import('@/lib/services/emailService');
    const sent = await sendAndLogEmail({
        to: quote.client_email,
        subject,
        html,
        logMeta: {
            quoteId: quote.id,
            clientId: quote.client_id,
            eventType: 'manual_email',
            recipientName: fullName,
            messagePreview: `${subject} — ${body}`,
            targetDate: quote.event_date,
            source: 'manual',
        },
    });

    if (!sent.ok) return { success: false, error: sent.error };
    revalidatePath('/admin/reminders');
    return { success: true };
}

// ── Send Review Email ────────────────────────────────────────────────────
export async function sendReviewEmail(quoteId: string): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();
    const [quoteRes, templateRes, linkRes] = await Promise.all([
        db.from('quotes').select('id, client_id, client_email, client_name, client_lastname, event_date, review_email_sent').eq('id', quoteId).single(),
        db.from('admin_settings').select('value').eq('key', 'review_template').single(),
        db.from('admin_settings').select('value').eq('key', 'review_link').single(),
    ]);

    if (!quoteRes.data?.client_email) return { success: false, error: 'Sin email de cliente.' };
    if (quoteRes.data.review_email_sent) return { success: false, error: 'El email de review ya fue enviado.' };

    const reviewLink = linkRes.data?.value || '';
    const fullName = `${quoteRes.data.client_name} ${quoteRes.data.client_lastname || ''}`.trim();
    const safeFullName = escapeHtml(fullName);
    const safeReviewLink = escapeHtml(reviewLink);
    const template = escapeHtml(templateRes.data?.value || '').replace(/{nombre}/g, safeFullName);
    const html = `<div style="font-family: -apple-system, sans-serif; max-width: 600px; margin: auto; padding: 32px; background: #fff; border-radius: 12px;">
        <p style="font-size: 15px; line-height: 1.7; color: #334155;">${template.replace(/\n/g, '<br/>')}</p>
        <div style="text-align: center; margin: 28px 0;">
          <a href="${safeReviewLink}" style="background: #E2A049; color: #fff; padding: 14px 28px; border-radius: 10px; text-decoration: none; font-weight: 800; font-size: 15px;">⭐ Dejar reseña</a>
        </div>
        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
        <p style="font-size: 12px; color: #94a3b8;">Cocktails on Tap — <a href="${SITE_URL}" style="color: #E2A049;">cocktailsontap.cl</a></p>
    </div>`;

    const subject = '¡Gracias por elegirnos! Deja tu opinión 🌟';
    const { sendAndLogEmail } = await import('@/lib/services/emailService');
    const sent = await sendAndLogEmail({
        to: quoteRes.data.client_email,
        subject,
        html,
        logMeta: {
            quoteId: quoteRes.data.id,
            clientId: quoteRes.data.client_id,
            eventType: 'review_email',
            recipientName: fullName,
            messagePreview: `${subject} — ${templateRes.data?.value || ''}`,
            targetDate: quoteRes.data.event_date,
            source: 'manual',
        },
    });

    if (!sent.ok) return { success: false, error: sent.error };

    await db.from('quotes').update({ review_email_sent: true }).eq('id', quoteId);
    revalidatePath('/admin/quotes');
    revalidatePath(`/admin/quotes/${quoteId}`);
    revalidatePath('/admin/reminders');
    return { success: true };
}

// ── Send Test Review Email ───────────────────────────────────────────────
export async function sendTestReviewEmail(toEmail: string, template: string, reviewLink: string): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    if (!toEmail) return { success: false, error: 'Email de prueba es obligatorio.' };
    
    const fullName = 'Nombre del Cliente (Prueba)';
    const processedTemplate = (template || '').replace('{nombre}', fullName);
    const html = `<div style="font-family: -apple-system, sans-serif; max-width: 600px; margin: auto; padding: 32px; background: #fff; border-radius: 12px;">
        <p style="font-size: 15px; line-height: 1.7; color: #334155;"><strong>[EMAIL DE PRUEBA]</strong></p>
        <p style="font-size: 15px; line-height: 1.7; color: #334155;">${processedTemplate.replace(/\n/g, '<br/>')}</p>
        <div style="text-align: center; margin: 28px 0;">
          <a href="${reviewLink || ''}" style="background: #E2A049; color: #fff; padding: 14px 28px; border-radius: 10px; text-decoration: none; font-weight: 800; font-size: 15px;">⭐ Dejar reseña</a>
        </div>
        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
        <p style="font-size: 12px; color: #94a3b8;">Cocktails on Tap — <a href="${SITE_URL}" style="color: #E2A049;">cocktailsontap.cl</a></p>
    </div>`;

    const { sendResendEmail } = await import('@/lib/services/emailService');
    const sent = await sendResendEmail({
        to: toEmail,
        subject: '¡Gracias por elegirnos! Deja tu opinión 🌟 (Prueba)',
        html,
    });

    if (!sent.ok) return { success: false, error: sent.error };
    return { success: true };
}


// ── Save Admin Settings ──────────────────────────────────────────────────
export async function saveAdminSettings(formData: FormData): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();
    const reviewMode = formData.get('review_mode') as string;
    const reviewTemplate = formData.get('review_template') as string;
    const reviewLink = formData.get('review_link') as string;

    await Promise.all([
        db.from('admin_settings').upsert({ key: 'review_mode', value: reviewMode }),
        db.from('admin_settings').upsert({ key: 'review_template', value: reviewTemplate }),
        db.from('admin_settings').upsert({ key: 'review_link', value: reviewLink }),
    ]);
    revalidatePath('/admin/settings');
    return { success: true };
}

// ── Reminder Templates CRUD ──────────────────────────────────────────
export async function saveReminderTemplate(data: {
    id?: string;
    name: string;
    subject?: string;
    content: string;
    type: string;
    trigger?: string;
    auto_enabled?: boolean;
    auto_channel?: string;
    days_before?: number;
}): Promise<{ success: boolean; error?: string; template?: any }> {
    await checkAuth();
    const db = createServerClient();
    const trigger = data.trigger || 'draft_event';
    const allowed = new Set(['draft_event', 'anniversary_event', 'anniversary_direct']);
    if (!allowed.has(trigger)) return { success: false, error: 'Trigger inválido.' };

    const allowedChannels = new Set(['email', 'whatsapp', 'both']);
    const autoChannel = allowedChannels.has(String(data.auto_channel || ''))
        ? String(data.auto_channel)
        : 'email';

    const days = Math.min(365, Math.max(0, Math.trunc(Number(data.days_before ?? 7))));
    const payload: Record<string, unknown> = {
        name: data.name.trim(),
        subject: data.subject || '',
        content: data.content,
        type: data.type || 'both',
        trigger,
        auto_enabled: Boolean(data.auto_enabled),
        days_before: days,
        auto_channel: autoChannel,
    };
    if (data.id) payload.id = data.id;

    const { data: saved, error } = await db.from('reminder_templates').upsert(payload).select().single();
    if (error) return { success: false, error: error.message };
    revalidatePath('/admin/reminders');
    return { success: true, template: saved };
}

export async function deleteReminderTemplate(id: string): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();
    const { data: tpl } = await db.from('reminder_templates').select('name').eq('id', id).maybeSingle();
    // Congela el nombre en logs antes del SET NULL de la FK
    if (tpl?.name) {
        const { snapshotTemplateNameOnLogs } = await import('@/lib/services/reminderService');
        await snapshotTemplateNameOnLogs(id, tpl.name);
    }
    const { error } = await db.from('reminder_templates').delete().eq('id', id);
    if (error) return { success: false, error: error.message };
    revalidatePath('/admin/reminders');
    return { success: true };
}

// ── Batch Send Email/WhatsApp Reminders ──────────────────────────────────
export async function sendBatchReminders(
    quoteIds: string[],
    templateId: string,
    channel?: 'email' | 'whatsapp' | 'both'
): Promise<{ success: boolean; results?: any; error?: string }> {
    await checkAuth();
    const { sendManualBatchReminders } = await import('@/lib/services/reminderService');
    const res = await sendManualBatchReminders(quoteIds, templateId, channel);
    revalidatePath('/admin/reminders');
    return res;
}

// ── Send Test Reminder (Email / WhatsApp) ────────────────────────────────
export async function sendTestReminderEmail(
    toEmail: string,
    template: { subject: string; content: string }
): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const { sendTestReminderEmailService } = await import('@/lib/services/reminderService');
    const res = await sendTestReminderEmailService(toEmail, template);
    revalidatePath('/admin/reminders');
    return res;
}

export async function sendTestReminderWhatsapp(
    toPhone: string,
    template: { content: string }
): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const { sendTestReminderWhatsappService } = await import('@/lib/services/reminderService');
    const res = await sendTestReminderWhatsappService(toPhone, template);
    revalidatePath('/admin/reminders');
    return res;
}

export async function clearReminderLogsAction(): Promise<{
    success: boolean;
    deleted?: number;
    error?: string;
}> {
    await checkAuth();
    const { clearReminderLogs } = await import('@/lib/services/reminderService');
    const res = await clearReminderLogs();
    if (res.success) revalidatePath('/admin/reminders');
    return res;
}

// ── Reminder suppressions (email + phone) ────────────────────────────────
export async function addReminderSuppression(
    input: { email?: string; phone?: string; note?: string } | string,
    legacyNote?: string
): Promise<{ success: boolean; error?: string; suppression?: any }> {
    await checkAuth();
    const { normalizeReminderEmail, normalizeReminderPhone } = await import(
        '@/lib/services/reminderService'
    );

    const rawEmail = typeof input === 'string' ? input : input.email;
    const rawPhone = typeof input === 'string' ? '' : input.phone;
    const rawNote = typeof input === 'string' ? legacyNote : input.note;

    const normalizedEmail = normalizeReminderEmail(rawEmail);
    const normalizedPhone = normalizeReminderPhone(rawPhone);

    if (rawEmail && rawEmail.trim() && (!normalizedEmail || !normalizedEmail.includes('@'))) {
        return { success: false, error: 'Email inválido.' };
    }
    if (rawPhone && rawPhone.trim() && !normalizedPhone) {
        return { success: false, error: 'Teléfono inválido (usa formato +56 9 ...).' };
    }
    if (!normalizedEmail && !normalizedPhone) {
        return { success: false, error: 'Ingresa un email o un teléfono para omitir.' };
    }

    const db = createServerClient();
    const { data, error } = await db
        .from('reminder_suppressions')
        .insert({
            email: normalizedEmail || null,
            phone: normalizedPhone || null,
            note: rawNote?.trim() || null,
        })
        .select()
        .single();
    if (error) {
        if (error.code === '23505') {
            return { success: false, error: 'Ese email o teléfono ya está en omitidos.' };
        }
        return { success: false, error: error.message };
    }
    revalidatePath('/admin/reminders');
    return { success: true, suppression: data };
}

export async function deleteReminderSuppression(id: string): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();
    const { error } = await db.from('reminder_suppressions').delete().eq('id', id);
    if (error) return { success: false, error: error.message };
    revalidatePath('/admin/reminders');
    return { success: true };
}

// ── Reminder automation settings + run now ───────────────────────────────
export async function updateReminderCronSettings(data: {
    enabled?: boolean;
    minDraftAgeDays?: number;
    autoCancelExpiredEnabled?: boolean;
    autoCancelAfterDays?: number;
}): Promise<{
    success: boolean;
    settings?: import('@/lib/services/reminderService').ReminderCronSettings;
    error?: string;
}> {
    await checkAuth();
    const { saveReminderAutomationSettings } = await import('@/lib/services/reminderService');
    const res = await saveReminderAutomationSettings(data);
    if (res.success) revalidatePath('/admin/reminders');
    return res;
}

export async function runRemindersNow(): Promise<{
    success: boolean;
    summary?: any;
    error?: string;
}> {
    await checkAuth();
    const { runReminderJob } = await import('@/lib/services/reminderService');
    try {
        const summary = await runReminderJob({ respectSchedule: false });
        revalidatePath('/admin/reminders');
        return { success: true, summary };
    } catch (e: any) {
        return { success: false, error: e?.message || 'Error al ejecutar' };
    }
}

// ── Event Types Management ──────────────────────────────────────────────
export async function saveEventType(data: unknown) {
    await checkAuth();
    const parsed = SaveEventTypeInputSchema.safeParse(data);
    if (!parsed.success) {
        return { success: false, error: parsed.error.issues[0]?.message || 'Datos de temática inválidos' };
    }
    const db = createServerClient();
    const { error } = await db.from('event_types').upsert(parsed.data);
    if (error) throw new Error(error.message);
    revalidatePath('/admin/settings');
    revalidatePath('/cotizar');
    updateTag('product-data');
    return { success: true };
}

export async function deleteEventType(id: string) {
    await checkAuth();
    const db = createServerClient();
    const { error } = await db.from('event_types').delete().eq('id', id);
    if (error) throw new Error(error.message);
    revalidatePath('/admin/settings');
    revalidatePath('/cotizar');
    updateTag('product-data');
    return { success: true };
}

// ── Cobertura (regiones / comunas) ───────────────────────────────────────
function revalidateCoveragePaths() {
    revalidatePath('/admin/settings');
    revalidatePath('/cotizar');
    revalidatePath('/eventos');
    revalidatePath('/barriles');
    updateTag('product-data');
}

export async function updateQuickRegionField(
    id: string,
    updates: {
        cost?: number | null;
        direct_sale_delivery_cost?: number | null;
        free_from?: number | null;
        event_min_portatil_liters?: number | null;
        event_min_muro_liters?: number | null;
        is_active?: boolean;
        available_for_events?: boolean;
        available_for_direct?: boolean;
        shipping_carrier?: 'own' | 'blue_express';
        blue_express_zone?: 'misma_zona' | 'centro' | 'extremo' | null;
    }
) {
    await checkAuth();
    if (
        updates.event_min_portatil_liters !== undefined &&
        updates.event_min_portatil_liters !== null &&
        (!Number.isInteger(updates.event_min_portatil_liters) ||
            updates.event_min_portatil_liters < 5 ||
            updates.event_min_portatil_liters > 500)
    ) {
        throw new Error('El mínimo regional para Dispensador Portátil debe estar entre 5L y 500L (o vacío para usar 10L).');
    }
    if (
        updates.event_min_muro_liters !== undefined &&
        updates.event_min_muro_liters !== null &&
        (!Number.isInteger(updates.event_min_muro_liters) ||
            updates.event_min_muro_liters < 20 ||
            updates.event_min_muro_liters > 1000)
    ) {
        throw new Error('El mínimo regional para Muro de Coctelería debe estar entre 20L y 1000L (o vacío para usar 60L).');
    }
    const db = createServerClient();
    const { error } = await db.from('regions').update(updates).eq('id', id);
    if (error) throw new Error(error.message);
    revalidateCoveragePaths();
    return { success: true };
}

export async function updateQuickComunaField(
    id: string,
    updates: {
        cost?: number | null;
        direct_sale_delivery_cost?: number | null;
        free_from?: number | null;
        is_active?: boolean;
        shipping_carrier?: 'own' | 'blue_express' | null;
        blue_express_zone?: 'misma_zona' | 'centro' | 'extremo' | null;
    }
) {
    await checkAuth();
    const db = createServerClient();
    const { error } = await db.from('comunas').update(updates).eq('id', id);
    if (error) throw new Error(error.message);
    revalidateCoveragePaths();
    return { success: true };
}

export async function updateComunasCarrier(
    ids: string[],
    shipping_carrier: 'own' | 'blue_express' | null,
    blue_express_zone: 'misma_zona' | 'centro' | 'extremo' | null
) {
    await checkAuth();
    if (!ids.length) return { success: true };
    const db = createServerClient();
    const { error } = await db
        .from('comunas')
        .update({ shipping_carrier, blue_express_zone })
        .in('id', ids);
    if (error) throw new Error(error.message);
    revalidateCoveragePaths();
    return { success: true };
}

export async function saveBlueExpressRates(rates: {
    misma_zona: { M: number; L: number };
    centro: { M: number; L: number };
    extremo: { M: number; L: number };
}) {
    await checkAuth();
    const { parseBlueExpressRates, BLUE_EXPRESS_RATES_SETTING_KEY } = await import('@/lib/blueExpress');
    const parsed = parseBlueExpressRates(rates);
    const db = createServerClient();
    const { error } = await db.from('site_settings').upsert(
        {
            key: BLUE_EXPRESS_RATES_SETTING_KEY,
            category: 'shipping',
            value: JSON.stringify(parsed),
            is_active: true,
            description: 'Tarifas Blue Express domicilio: M/L por zona misma_zona, centro y extremo (CLP).',
        },
        { onConflict: 'key' }
    );
    if (error) throw new Error(error.message);
    revalidateCoveragePaths();
    return { success: true };
}

export async function saveBlueExpressTransitDays(transitDays: {
    misma_zona: { minDays: number; maxDays: number };
    centro: { minDays: number; maxDays: number };
    extremo: { minDays: number; maxDays: number };
    deliveryDaysMode?: 'mon_fri' | 'mon_sat';
}) {
    await checkAuth();
    const { parseBlueExpressTransitDays, BLUE_EXPRESS_TRANSIT_SETTING_KEY } = await import('@/lib/blueExpress');
    const parsed = parseBlueExpressTransitDays(transitDays);
    const db = createServerClient();
    const { error } = await db.from('site_settings').upsert(
        {
            key: BLUE_EXPRESS_TRANSIT_SETTING_KEY,
            category: 'shipping',
            value: JSON.stringify(parsed),
            is_active: true,
            description: 'Tiempos estimados de tránsito Blue Express (en días hábiles) por zona: misma_zona, centro y extremo.',
        },
        { onConflict: 'key' }
    );
    if (error) throw new Error(error.message);
    revalidateCoveragePaths();
    return { success: true };
}

export async function saveShippingMethodsSettings(config: any) {
    await checkAuth();
    const { parseShippingMethodsConfig, SHIPPING_METHODS_SETTING_KEY } = await import('@/lib/shippingMethods');
    const parsed = parseShippingMethodsConfig(config);
    const db = createServerClient();
    const { error } = await db.from('site_settings').upsert(
        {
            key: SHIPPING_METHODS_SETTING_KEY,
            category: 'shipping',
            value: JSON.stringify(parsed),
            is_active: true,
            description: 'Configuración de métodos de envío: Transporte Propio (Desechables y Eventos), Blue Express, días hábiles, anticipación y fechas bloqueadas.',
        },
        { onConflict: 'key' }
    );
    if (error) throw new Error(error.message);
    revalidateCoveragePaths();
    return { success: true };
}

export async function bulkApplyRegionComunaRate(params: {
    regionId: string;
    target: 'direct' | 'event';
    rate: number | null;
}) {
    await checkAuth();
    const { regionId, target, rate } = params;
    if (!regionId) throw new Error('ID de región requerido');
    const db = createServerClient();
    const updateField = target === 'direct' ? 'direct_sale_delivery_cost' : 'cost';
    const { error } = await db
        .from('comunas')
        .update({ [updateField]: rate })
        .eq('region_id', regionId);
    if (error) throw new Error(error.message);
    revalidateCoveragePaths();
    return { success: true };
}

// ── Bulk Actions ────────────────────────────────────────────────────────
export async function bulkUpdateQuoteStatus(ids: string[], status: string) {
    await checkAuth();
    if (!ids.length) return { success: false, error: 'No hay IDs seleccionados' };

    const parsed = QuoteStatusSchema.safeParse(status);
    if (!parsed.success) return { success: false, error: 'Estado inválido.' };
    status = parsed.data;

    const db = createServerClient();

    // Cancelar masivo: borrar reserva/retiro o venta directa de Google Calendar
    let cancelledClientIds: Array<string | null> = [];
    if (status === 'cancelled') {
        const { data: qRows } = await db.from('quotes').select('client_id').in('id', ids);
        cancelledClientIds = (qRows || []).map((r) => r.client_id);
        await removeGoogleCalendarForCancelledQuotes(ids, db);
    }

    const { error } = await db.from('quotes')
        .update({ status, updated_at: new Date().toISOString() })
        .in('id', ids);
        
    if (error) throw new Error(error.message);

    if (status === 'cancelled') {
        const [{ markClientsLostIfNoActiveOrWonQuotes }, { syncCancelledQuotesToDeskcomm }] = await Promise.all([
            import('@/lib/services/clientLifecycleService'),
            import('@/lib/services/deskcommService'),
        ]);
        await Promise.allSettled([
            markClientsLostIfNoActiveOrWonQuotes(cancelledClientIds, {
                reason: 'Quotes bulk cancelled in admin',
                source: 'admin',
            }),
            syncCancelledQuotesToDeskcomm(ids, 'Cotización cancelada masivamente en /admin'),
        ]);
        revalidatePath('/admin/clients');
    }

    // Same auto-review path as single updateQuoteStatus
    if (status === 'completed') {
        await Promise.allSettled(ids.map((id) => maybeAutoSendReview(id, db)));
    }

    revalidatePath('/admin/quotes');
    return { success: true };
}

/**
 * removeGoogleCalendarForCancelledQuotes: Borra eventos de Calendar al cancelar
 * (listado masivo o detalle). Limpia google_event_id / google_pickup_event_id
 * solo cuando el borrado en Google tuvo éxito (o el evento ya no existía).
 * Fallos de Google no bloquean el cambio de estado en DB.
 */
async function removeGoogleCalendarForCancelledQuotes(
    ids: string[],
    db: ReturnType<typeof createServerClient>
): Promise<void> {
    const { data: quotes, error } = await db
        .from('quotes')
        .select('id, service_type, dispenser, google_event_id, google_pickup_event_id, comments')
        .in('id', ids);

    if (error) {
        console.error('[removeGoogleCalendarForCancelledQuotes] fetch:', error.message);
        return;
    }
    if (!quotes?.length) return;

    await Promise.allSettled(
        quotes.map(async (quote) => {
            if (!quote.google_event_id && !quote.google_pickup_event_id) return;

            try {
                const result = await GoogleSyncService.removeCalendarEventsForQuote(quote);
                const patch: Record<string, unknown> = {
                    updated_at: new Date().toISOString(),
                };
                if (result.clearedEventId) patch.google_event_id = null;
                if (result.clearedPickupEventId) patch.google_pickup_event_id = null;

                if (result.error) {
                    const stamp = new Date().toISOString().slice(0, 19).replace('T', ' ');
                    const note = `[${stamp}] Calendar al cancelar: ${result.error}`;
                    patch.comments = quote.comments ? `${quote.comments}\n${note}` : note;
                }

                if (Object.keys(patch).length > 1) {
                    await db.from('quotes').update(patch).eq('id', quote.id);
                }
            } catch (err: any) {
                console.error(
                    `[removeGoogleCalendarForCancelledQuotes] quote ${quote.id}:`,
                    err
                );
                const stamp = new Date().toISOString().slice(0, 19).replace('T', ' ');
                const note = `[${stamp}] Calendar al cancelar falló: ${err?.message || err}`;
                await db
                    .from('quotes')
                    .update({
                        comments: quote.comments ? `${quote.comments}\n${note}` : note,
                        updated_at: new Date().toISOString(),
                    })
                    .eq('id', quote.id);
            }
        })
    );
}


// ── Site Settings (Cerebro Central) Management ──────────────────────────────
export async function updateSiteSetting(id: string, data: { value: string; is_active: boolean }): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();
    const { error } = await db.from('site_settings').update({ 
        value: data.value, 
        is_active: data.is_active,
        updated_at: new Date().toISOString() 
    }).eq('id', id);

    if (error) return { success: false, error: error.message };
    revalidatePath('/admin/settings');
    updateTag('product-data');
    return { success: true };
}

export async function upsertEventCapacitySetting(data: {
    portableDispensers: number;
    muroDispensers: number;
}): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const portable = Math.max(0, Math.floor(Number(data.portableDispensers) || 0));
    const muro = Math.max(0, Math.floor(Number(data.muroDispensers) || 0));
    const payload = JSON.stringify({ portableDispensers: portable, muroDispensers: muro });

    const db = createServerClient();
    const { data: existing } = await db
        .from('site_settings')
        .select('id')
        .eq('key', 'event_capacity_config')
        .maybeSingle();

    const now = new Date().toISOString();
    const res = existing?.id
        ? await db
              .from('site_settings')
              .update({ value: payload, is_active: true, updated_at: now })
              .eq('id', existing.id)
        : await db.from('site_settings').insert({
              key: 'event_capacity_config',
              value: payload,
              category: 'shipping',
              is_active: true,
              description: 'Capacidad diaria máxima de Dispensadores Portátiles (2 barriles c/u) y Muros de Coctelería',
              updated_at: now,
          });

    if (res.error) return { success: false, error: res.error.message };
    revalidatePath('/admin');
    revalidatePath('/admin/settings');
    revalidatePath('/eventos');
    revalidatePath('/lp/eventos');
    return { success: true };
}

// Helper: auto-send review if setting is 'auto' (skips if already sent via sendReviewEmail)
async function maybeAutoSendReview(quoteId: string, db: any): Promise<boolean> {
    try {
        const { data } = await db.from('admin_settings').select('value').eq('key', 'review_mode').single();
        if (data?.value === 'auto') {
            const res = await sendReviewEmail(quoteId);
            return Boolean(res.success);
        }
    } catch (err) {
        // Never block status updates if review email fails
        console.error(`[maybeAutoSendReview] quote ${quoteId}:`, err);
    }
    return false;
}

// ── Manual Sync & Email Triggers ───────────────────────────────────────────
export async function sendQuoteEmailAdmin(quoteId: string, emailType: 'draft' | 'confirmation'): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();
    const { data: quote, error: fetchErr } = await db.from('quotes').select('*, quote_items(*)').eq('id', quoteId).single();

    if (fetchErr || !quote) return { success: false, error: 'Cotización no encontrada.' };
    if (!quote.client_email) return { success: false, error: 'El cliente no tiene email registrado.' };

    try {
        const { sendQuoteDocumentEmails } = await import('@/lib/services/emailService');
        const res = await sendQuoteDocumentEmails({
            quote: quote as Quote & { quote_items?: QuoteItem[] },
            kind: emailType,
            source: 'manual',
            eventTypeOverride: 'manual_resend',
        });

        revalidatePath(`/admin/quotes/${quoteId}`);
        revalidatePath('/admin/reminders');
        if (!res.ok) return { success: false, error: res.error || 'Error al enviar email.' };
        return { success: true };
    } catch (e: any) {
        console.error('Error enviando email manual:', e);
        return { success: false, error: e.message };
    }
}

export async function syncQuoteToCalendarAdmin(quoteId: string): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();
    const { data: quote, error: fetchErr } = await db.from('quotes').select('*, quote_items(*), event_types(name)').eq('id', quoteId).single();
    
    if (fetchErr || !quote) return { success: false, error: 'Cotización no encontrada.' };

    try {
        const { GoogleSyncService } = await import('@/lib/services/googleSyncService');
        const calResult = await GoogleSyncService.scheduleCalendarEvents(quote as any, {
            updateEventId: quote.google_event_id || undefined,
            updatePickupEventId: quote.google_pickup_event_id || undefined,
            isDirectSaleOverride: quote.service_type === 'direct' || quote.dispenser === 'desechable'
        });

        if (calResult.eventId || calResult.pickupEventId) {
            await db.from('quotes').update({
                google_event_id: calResult.eventId,
                google_pickup_event_id: calResult.pickupEventId
            }).eq('id', quoteId);
        }

        revalidatePath(`/admin/quotes/${quoteId}`);
        return { success: true };
    } catch (e: any) {
        console.error('Error sincronizando calendario manual:', e);
        return { success: false, error: e.message };
    }
}

// ── Centro Unificado de Notificaciones (/admin/reminders & /admin/quotes/[id]) ──

export async function saveEmailNotificationSettingsAction(
    settings: Partial<import('@/lib/services/emailService').EmailNotificationSettings>
): Promise<{
    success: boolean;
    settings?: import('@/lib/services/emailService').EmailNotificationSettings;
    error?: string;
}> {
    await checkAuth();
    const { saveEmailNotificationSettings } = await import('@/lib/services/emailService');
    const res = await saveEmailNotificationSettings(settings);
    revalidatePath('/admin/reminders');
    return res;
}

export async function sendTestEmailAction(
    email: string,
    customMessage?: string
): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const { sendTestEmailNotification } = await import('@/lib/services/emailService');
    const res = await sendTestEmailNotification(email, customMessage);
    revalidatePath('/admin/reminders');
    if (!res.ok) return { success: false, error: res.error || 'No se pudo enviar el correo de prueba.' };
    return { success: true };
}

export async function resendQuoteEmailAction(
    quoteId: string,
    mode: import('@/lib/services/emailService').ResendQuoteEmailMode = 'auto'
): Promise<{ success: boolean; sentKind?: string; error?: string }> {
    await checkAuth();
    const db = createServerClient();
    const { data: quote, error: fetchErr } = await db
        .from('quotes')
        .select('*, quote_items(*)')
        .eq('id', quoteId)
        .single();
    if (fetchErr || !quote) return { success: false, error: 'Cotización no encontrada.' };

    const { resendQuoteEmail } = await import('@/lib/services/emailService');
    const res = await resendQuoteEmail(quote as Quote & { quote_items?: import('@/lib/types').QuoteItem[] }, mode);
    revalidatePath('/admin/reminders');
    revalidatePath(`/admin/quotes/${quoteId}`);
    if (!res.ok) return { success: false, error: res.error || 'Error al enviar Correo.' };
    return { success: true, sentKind: res.sentKind };
}

export async function saveWhatsappNotificationSettingsAction(
    settings: Partial<import('@/lib/services/deskcommService').WhatsappNotificationSettings>
): Promise<{
    success: boolean;
    settings?: import('@/lib/services/deskcommService').WhatsappNotificationSettings;
    error?: string;
}> {
    await checkAuth();
    const { saveWhatsappNotificationSettings } = await import('@/lib/services/deskcommService');
    const res = await saveWhatsappNotificationSettings(settings);
    revalidatePath('/admin/reminders');
    return res;
}

export async function sendTestWhatsappAction(
    phone: string,
    customMessage?: string
): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const { sendTestWhatsappViaDeskcomm } = await import('@/lib/services/deskcommService');
    const res = await sendTestWhatsappViaDeskcomm(phone, customMessage);
    revalidatePath('/admin/reminders');
    if (!res.ok) return { success: false, error: res.error || 'No se pudo enviar la prueba.' };
    return { success: true };
}

export async function resendQuoteWhatsappAction(
    quoteId: string,
    mode: import('@/lib/services/deskcommService').ResendQuoteWhatsappMode = 'auto'
): Promise<{ success: boolean; sentKind?: string; error?: string }> {
    await checkAuth();
    const db = createServerClient();
    const { data: quote, error: fetchErr } = await db
        .from('quotes')
        .select('*, quote_items(*)')
        .eq('id', quoteId)
        .single();
    if (fetchErr || !quote) return { success: false, error: 'Cotización no encontrada.' };

    const { resendQuoteWhatsapp } = await import('@/lib/services/deskcommService');
    const res = await resendQuoteWhatsapp(quote as Quote & { quote_items?: import('@/lib/types').QuoteItem[] }, mode);
    revalidatePath('/admin/reminders');
    revalidatePath(`/admin/quotes/${quoteId}`);
    if (!res.ok) return { success: false, error: res.error || 'Error al enviar WhatsApp.' };
    return { success: true, sentKind: res.sentKind };
}

