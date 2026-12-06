import { createServerClient } from '@/lib/supabaseServer';
import {
    sendMetaCapiEvent,
    readMetaBrowserCookies,
    buildMetaCommerceCustomData,
    type MetaCapiEventName,
    type MetaQuoteLineItem,
} from '@/lib/services/metaCapiService';
import { SITE_URL } from '@/lib/config';
import {
    metaLineParams,
    META_SERVICE_EVENTOS,
} from '@/lib/fpixel';

export type ClientLifecycleStage = 'engaged' | 'customer' | 'lost';
export type ClientIntent = 'event' | 'direct' | 'unknown';

/** Monotonic order for automatic advances. `lost` is manual or auto-on-cancel. */
const STAGE_RANK: Record<ClientLifecycleStage, number> = {
    engaged: 1,
    customer: 2,
    lost: -1,
};

export const LIFECYCLE_STAGES: ClientLifecycleStage[] = [
    'engaged',
    'customer',
    'lost',
];

export const STAGE_LABELS: Record<ClientLifecycleStage, string> = {
    engaged: 'Interesado',
    customer: 'Cliente',
    lost: 'Perdido',
};

export function normalizeLifecycleStage(
    value: string | null | undefined
): ClientLifecycleStage {
    if (value === 'customer') return 'customer';
    if (value === 'lost') return 'lost';
    return 'engaged';
}

export interface AdvanceStageOpts {
    reason: string;
    source?: string;
    quoteId?: string | null;
    touchpointId?: string | null;
    intent?: ClientIntent | null;
    /** Force set even when rank would not advance (admin / lost). */
    force?: boolean;
    /**
     * CRM lifecycle CAPI (engaged→Contact): only when `true`.
     * `curious` solo CRM/touchpoint — no CAPI (señal de baja calidad en Meta).
     * Quote commerce CAPI (quoted→Lead / customer→Purchase with token): default on
     * when `quoteToken` is set; pass `false` to skip.
     */
    fireCapi?: boolean;
    /** Quote token → event_id `lead_{token}` / `purchase_{token}` (dedupe con Pixel). */
    quoteToken?: string | null;
    /** Monto CLP de la cotización/venta (value de Lead / Purchase). */
    value?: number | null;
    contentName?: string | null;
    /** Ítems del carrito → custom_data.contents / content_ids / num_items. */
    contents?: MetaQuoteLineItem[] | null;
    /** Comuna para EMQ (user_data.ct). */
    city?: string | null;
    ctwaClid?: string | null;
    fbc?: string | null;
    fbp?: string | null;
    /** Señales Meta Contact (Interesado WA con datos mínimos del flujo). */
    engagedGuests?: number | null;
    engagedComuna?: string | null;
    clientIpAddress?: string | null;
    clientUserAgent?: string | null;
}

export interface AdvanceStageResult {
    changed: boolean;
    fromStage: ClientLifecycleStage | null;
    toStage: ClientLifecycleStage;
    eventId: string | null;
    metaEventSent: string | null;
}

function isLifecycleStage(value: string | null | undefined): value is ClientLifecycleStage {
    return !!value && (LIFECYCLE_STAGES as string[]).includes(value);
}

function resolveActionSource(
    source?: string
): 'website' | 'chat' | 'phone_call' | 'other' {
    if (source === 'whatsapp') return 'chat';
    if (source === 'admin') return 'phone_call';
    if (source === 'web') return 'website';
    return 'other';
}

/**
 * Advance (or force-set) client lifecycle stage. Automatic path is monotonic:
 * engaged (Interesado) < customer (Cliente). `lost` via force or when all
 * quotes are cancelled without prior confirmed/paid purchases. From `lost`,
 * a new quote/sale reopens to `engaged` or `customer`.
 *
 * **Única puerta de salida CAPI** del CRM Web:
 * - engaged + quoteToken → Lead `lead_{token}` (+ value + ítems)
 * - customer + quoteToken → Purchase `purchase_{token}` (+ value + ítems)
 * - lost → solo etapa CRM (sin CAPI)
 * Incluye web, whatsapp y admin (admin = canal manual real / teléfono).
 */
export async function advanceClientStage(
    clientId: string,
    toStage: ClientLifecycleStage,
    opts: AdvanceStageOpts
): Promise<AdvanceStageResult> {
    const db = createServerClient();
    const now = new Date().toISOString();

    const { data: client, error } = await db
        .from('clients')
        .select('id, lifecycle_stage, intent, merged_into_id')
        .eq('id', clientId)
        .maybeSingle();

    if (error || !client) {
        throw new Error(error?.message || 'Cliente no encontrado para avance de etapa.');
    }

    const canonicalId = client.merged_into_id || clientId;
    let row = client;
    if (client.merged_into_id) {
        const { data: survivor } = await db
            .from('clients')
            .select('id, lifecycle_stage, intent, merged_into_id')
            .eq('id', canonicalId)
            .maybeSingle();
        if (!survivor) throw new Error('Cliente canónico no encontrado.');
        row = survivor;
    }

    const fromStage = normalizeLifecycleStage(row.lifecycle_stage);
    const force = opts.force === true;

    let shouldChange = false;
    if (force) {
        shouldChange = fromStage !== toStage || row.lifecycle_stage !== toStage;
    } else if (fromStage === 'lost') {
        // Reopen toward engaged/customer on new quote or purchase
        shouldChange = toStage !== 'lost';
    } else if (toStage === 'lost') {
        shouldChange = false; // lost requires force
    } else {
        shouldChange = STAGE_RANK[toStage] > STAGE_RANK[fromStage] || row.lifecycle_stage !== toStage && STAGE_RANK[toStage] === STAGE_RANK[fromStage];
    }

    const patch: Record<string, unknown> = {
        last_activity_at: now,
        updated_at: now,
    };

    if (opts.intent) {
        patch.intent = opts.intent;
    }

    let metaEventSent: string | null = null;
    let eventRowId: string | null = null;

    if (shouldChange) {
        patch.lifecycle_stage = toStage;
        patch.stage_changed_at = now;
    }

    await db.from('clients').update(patch).eq('id', row.id);

    const actionSource = resolveActionSource(opts.source);

    // ─── CAPI: cotización (engaged -> Lead) / venta (customer -> Purchase) ────
    // Incluye web, whatsapp y admin (teléfono / wizard manual). Se dispara aunque la
    // etapa no cambie (cliente recurrente → nuevo Lead / nueva Purchase por token).
    const fireQuoteCapi =
        !!opts.quoteToken &&
        (toStage === 'engaged' || toStage === 'customer') &&
        opts.fireCapi !== false;

    if (fireQuoteCapi && opts.quoteToken) {
        const eventName: MetaCapiEventName =
            toStage === 'engaged' ? 'Lead' : 'Purchase';
        const eventId =
            toStage === 'engaged'
                ? `lead_${opts.quoteToken}`
                : `purchase_${opts.quoteToken}`;

        // Dedupe por event_id (token único) — no reenviar el mismo Lead/Purchase
        const { count: priorQuoteCapi } = await db
            .from('client_stage_events')
            .select('id', { count: 'exact', head: true })
            .eq('client_id', row.id)
            .eq('meta_event_sent', eventId);
        const alreadySent = (priorQuoteCapi ?? 0) > 0;

        if (!alreadySent) {
            try {
                const cookies =
                    opts.source === 'web' ? await readMetaBrowserCookies() : {};
                const isPurchase = eventName === 'Purchase';
                const lineParams = metaLineParams(opts.intent, META_SERVICE_EVENTOS);
                const defaultName = isPurchase
                    ? lineParams.service === 'barriles'
                        ? 'Pedido Barriles'
                        : 'Reserva Eventos Confirmada'
                    : lineParams.service === 'barriles'
                      ? 'Cotización Barriles'
                      : 'Cotización Eventos';
                const commerce = buildMetaCommerceCustomData(opts.contents);

                const capi = await sendMetaCapiEvent({
                    eventName,
                    eventId,
                    clientId: row.id,
                    actionSource,
                    eventSourceUrl: `${SITE_URL}/cotizar/${opts.quoteToken}`,
                    touchpointId: opts.touchpointId || undefined,
                    ctwaClid: opts.ctwaClid,
                    fbc: opts.fbc ?? cookies.fbc,
                    fbp: opts.fbp ?? cookies.fbp,
                    clientIpAddress: opts.clientIpAddress,
                    clientUserAgent: opts.clientUserAgent,
                    city: opts.city ?? opts.engagedComuna,
                    customData: {
                        content_name: opts.contentName || defaultName,
                        ...lineParams,
                        currency: 'CLP',
                        value: opts.value ?? undefined,
                        order_id: opts.quoteToken,
                        content_type: 'product',
                        lifecycle_stage: toStage,
                        quote_source: opts.source || null,
                        ...commerce,
                    },
                });
                if (capi.success) metaEventSent = eventId;
            } catch (err) {
                console.error('advanceClientStage CAPI quote error:', err);
            }
        }
    }

    if (shouldChange || metaEventSent) {
        const { data: stageEvent } = await db
            .from('client_stage_events')
            .insert({
                client_id: row.id,
                from_stage: fromStage,
                to_stage: shouldChange ? toStage : fromStage,
                reason: opts.reason,
                source: opts.source || null,
                quote_id: opts.quoteId || null,
                touchpoint_id: opts.touchpointId || null,
                meta_event_sent: metaEventSent,
            })
            .select('id')
            .single();
        eventRowId = stageEvent?.id ?? null;
    }

    return {
        changed: shouldChange,
        fromStage,
        toStage: shouldChange ? toStage : fromStage,
        eventId: eventRowId,
        metaEventSent,
    };
}

export async function listClientStageEvents(clientId: string, limit = 20) {
    const db = createServerClient();
    const { data } = await db
        .from('client_stage_events')
        .select('id, from_stage, to_stage, reason, source, quote_id, touchpoint_id, meta_event_sent, created_at')
        .eq('client_id', clientId)
        .order('created_at', { ascending: false })
        .limit(limit);
    return data || [];
}

export async function touchClientActivity(clientId: string): Promise<void> {
    const db = createServerClient();
    await db
        .from('clients')
        .update({
            last_activity_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
        })
        .eq('id', clientId);
}

/**
 * Reevalúa la etapa de clientes tras cancelar cotizaciones:
 * - Si tiene alguna compra/evento confirmado/completado/en reparto, pago o despacho previo -> mantiene `customer`.
 * - Si tiene al menos un `draft` activo -> `engaged` (Interesado).
 * - Si todas sus cotizaciones están canceladas y nunca compró/pagó -> `lost` (Perdido, sin CAPI).
 */
export async function markClientsLostIfNoActiveOrWonQuotes(
    clientIds: Array<string | null | undefined>,
    opts: { reason: string; source?: string }
): Promise<void> {
    const uniqueIds = Array.from(new Set(clientIds.filter((id): id is string => Boolean(id))));
    if (!uniqueIds.length) return;

    const db = createServerClient();
    const { data: quotes, error } = await db
        .from('quotes')
        .select('client_id, status, payments, dispatched_at')
        .in('client_id', uniqueIds);

    if (error) {
        console.error('[markClientsLostIfNoActiveOrWonQuotes] fetch quotes:', error.message);
        return;
    }

    const byClient = new Map<string, Array<{ status: string; payments: unknown; dispatched_at: string | null }>>();
    for (const q of quotes || []) {
        if (!q.client_id) continue;
        const list = byClient.get(q.client_id) || [];
        list.push(q);
        byClient.set(q.client_id, list);
    }

    for (const clientId of uniqueIds) {
        const list = byClient.get(clientId) || [];
        const hasWonOrPaid = list.some(
            (q) =>
                q.status === 'confirmed' ||
                q.status === 'completed' ||
                q.status === 'in_delivery' ||
                (Array.isArray(q.payments) && q.payments.length > 0) ||
                Boolean(q.dispatched_at)
        );
        if (hasWonOrPaid) continue;

        const hasActiveDraft = list.some((q) => q.status === 'draft');
        if (hasActiveDraft) continue;

        await advanceClientStage(clientId, 'lost', {
            reason: opts.reason,
            source: opts.source || 'admin',
            force: true,
            fireCapi: false,
        });
    }
}
