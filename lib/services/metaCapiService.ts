import { createHash } from 'crypto';
import { META_PIXEL_ID } from '@/lib/config';
import { getClientIdentifiersForCapi } from '@/lib/services/clientService';
import { createServerClient } from '@/lib/supabaseServer';
import { digitsOnly } from '@/lib/phone';

/** Runtime env — acceso directo como INTEGRATION_API_KEY (lib/integrationAuth.ts). */
function metaCapiAccessToken(): string {
    return process.env.META_CAPI_ACCESS_TOKEN?.trim() ?? '';
}

function metaCapiApiVersion(): string {
    return process.env.META_CAPI_API_VERSION?.trim() || 'v22.0';
}

function metaCapiTestEventCode(): string {
    return process.env.META_CAPI_TEST_EVENT_CODE?.trim() ?? '';
}

function stripAccents(value: string): string {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function sha256Hex(normalized: string): string {
    return createHash('sha256').update(normalized).digest('hex');
}

function sha256Normalize(value: string): string {
    return sha256Hex(value.trim().toLowerCase());
}

/** Normalización Meta CAPI para fn/ln: minúsculas, sin tildes ni puntuación. */
export function normalizeMetaNameForHash(value: string): string {
    return stripAccents(value.trim().toLowerCase()).replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
}

/** Normalización Meta CAPI para ct (ciudad/comuna): minúsculas, sin tildes, espacios ni puntuación. */
export function normalizeMetaCityForHash(value: string): string {
    return stripAccents(value.trim().toLowerCase()).replace(/[^a-z0-9]/g, '');
}

function hashPhoneE164(e164: string): string {
    // Meta expects digits only with country code, no +
    const digits = digitsOnly(e164);
    return createHash('sha256').update(digits).digest('hex');
}

export type MetaCapiEventName =
    | 'Lead'
    | 'InitiateCheckout'
    | 'Contact'
    | 'Purchase'
    | 'CompleteRegistration';

/** Línea de cotización/venta para custom_data de Meta (Lead / InitiateCheckout / Purchase). */
export interface MetaQuoteLineItem {
    product_id?: string | null;
    product_name?: string | null;
    size?: string | null;
    quantity?: number | null;
    offer_price_at_time?: number | null;
    price_at_time?: number | null;
}

/**
 * buildMetaCommerceCustomData: Arma contents / content_ids / num_items para CAPI.
 * El value (monto) lo manda el caller; aquí solo el carrito.
 */
export function buildMetaCommerceCustomData(
    items: MetaQuoteLineItem[] | null | undefined
): { contents?: Array<{ id: string; quantity: number; item_price: number }>; content_ids?: string[]; num_items?: number } {
    const contents: Array<{ id: string; quantity: number; item_price: number }> = [];
    for (const item of items || []) {
        const quantity = Number(item.quantity) || 0;
        if (quantity <= 0) continue;
        const id =
            item.product_id ||
            [item.product_name, item.size].filter(Boolean).join('::') ||
            'unknown';
        const item_price = Number(item.offer_price_at_time ?? item.price_at_time) || 0;
        contents.push({ id, quantity, item_price });
    }
    if (!contents.length) return {};
    return {
        contents,
        content_ids: contents.map((c) => c.id),
        num_items: contents.reduce((sum, c) => sum + c.quantity, 0),
    };
}

export interface SendMetaCapiInput {
    eventName: MetaCapiEventName;
    eventId: string;
    clientId: string;
    eventTime?: number;
    actionSource?: 'website' | 'chat' | 'phone_call' | 'other';
    eventSourceUrl?: string;
    customData?: Record<string, unknown>;
    /** Override attribution from a specific touchpoint */
    touchpointId?: string;
    ctwaClid?: string | null;
    fbc?: string | null;
    fbp?: string | null;
    /** Comuna/ciudad para EMQ (hasheada en user_data.ct). */
    city?: string | null;
    clientIpAddress?: string | null;
    clientUserAgent?: string | null;
}

/** Read Meta browser cookies when available (Server Actions / RSC). */
export async function readMetaBrowserCookies(): Promise<{ fbc?: string; fbp?: string }> {
    try {
        const { cookies } = await import('next/headers');
        const jar = await cookies();
        return {
            fbc: jar.get('_fbc')?.value,
            fbp: jar.get('_fbp')?.value,
        };
    } catch {
        return {};
    }
}

/**
 * Send a Meta Conversions API event. No-ops (success:false) if token missing.
 * Uses all client identifiers for EMQ + clients.id as external_id.
 */
export async function sendMetaCapiEvent(
    input: SendMetaCapiInput
): Promise<{ success: boolean; error?: string; skipped?: boolean }> {
    const accessToken = metaCapiAccessToken();
    if (!accessToken) {
        return { success: false, skipped: true, error: 'META_CAPI_ACCESS_TOKEN no configurado.' };
    }

    const db = createServerClient();
    const { emails, phones } = await getClientIdentifiersForCapi(input.clientId);

    const { data: client } = await db
        .from('clients')
        .select('first_name, last_name')
        .eq('id', input.clientId)
        .maybeSingle();

    let ctwaClid = input.ctwaClid || null;
    let fbc = input.fbc || null;
    let fbp = input.fbp || null;

    if (input.touchpointId) {
        const { data: tp } = await db
            .from('client_touchpoints')
            .select('meta_ctwa_clid, meta_fbc, meta_fbp')
            .eq('id', input.touchpointId)
            .maybeSingle();
        if (tp) {
            ctwaClid = ctwaClid || tp.meta_ctwa_clid;
            fbc = fbc || tp.meta_fbc;
            fbp = fbp || tp.meta_fbp;
        }
    } else if (!ctwaClid && !fbc) {
        // Latest attribution touchpoint for this client
        const { data: tp } = await db
            .from('client_touchpoints')
            .select('meta_ctwa_clid, meta_fbc, meta_fbp')
            .eq('client_id', input.clientId)
            .or('meta_ctwa_clid.not.is.null,meta_fbc.not.is.null')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
        if (tp) {
            ctwaClid = tp.meta_ctwa_clid;
            fbc = fbc || tp.meta_fbc;
            fbp = fbp || tp.meta_fbp;
        }
    }

    const userData: Record<string, unknown> = {
        external_id: [sha256Normalize(input.clientId)],
        country: [sha256Normalize('cl')],
    };

    if (emails.length) userData.em = emails.map(sha256Normalize);
    if (phones.length) userData.ph = phones.map(hashPhoneE164);
    if (client?.first_name) {
        const fn = normalizeMetaNameForHash(client.first_name);
        if (fn) userData.fn = [sha256Hex(fn)];
    }
    if (client?.last_name) {
        const ln = normalizeMetaNameForHash(client.last_name);
        if (ln) userData.ln = [sha256Hex(ln)];
    }
    if (input.city?.trim()) {
        const ct = normalizeMetaCityForHash(input.city);
        if (ct) userData.ct = [sha256Hex(ct)];
    }
    if (fbc) userData.fbc = fbc;
    if (fbp) userData.fbp = fbp;
    if (input.clientIpAddress) userData.client_ip_address = input.clientIpAddress;
    if (input.clientUserAgent) userData.client_user_agent = input.clientUserAgent;

    // Nota: no enviar ctwa_clid en custom_data (Meta solo lo procesa en user_data.ctwa_clid
    // con action_source="business_messaging", flujo gestionado por DeskcommCRM).
    const customData: Record<string, unknown> = { ...(input.customData || {}) };

    const event: Record<string, unknown> = {
        event_name: input.eventName,
        event_time: input.eventTime ?? Math.floor(Date.now() / 1000),
        event_id: input.eventId,
        action_source: input.actionSource ?? 'chat',
        user_data: userData,
        custom_data: customData,
    };

    if (input.eventSourceUrl) event.event_source_url = input.eventSourceUrl;

    const body: Record<string, unknown> = {
        data: [event],
    };
    const testEventCode = metaCapiTestEventCode();
    if (testEventCode) {
        body.test_event_code = testEventCode;
    }

    const url = `https://graph.facebook.com/${metaCapiApiVersion()}/${META_PIXEL_ID}/events`;

    try {
        const res = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify(body),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
            console.error('Meta CAPI error:', res.status, json);
            return { success: false, error: JSON.stringify(json) };
        }
        return { success: true };
    } catch (err: any) {
        console.error('Meta CAPI fetch failed:', err);
        return { success: false, error: err?.message || 'CAPI request failed' };
    }
}

