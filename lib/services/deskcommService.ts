/**
 * Integración server-only con DeskcommCRM (https://crm.cocktailsontap.cl):
 * - Lee interruptores desde site_settings (categoría 'whatsapp').
 * - Sincroniza contacto y lead en el embudo Pedidos vía Webhook Source.
 * - Actualiza monto CLP y mueve etapa cuando corresponde.
 * - Envía mensajes de WhatsApp por la sesión productiva (56962046212) con Idempotency-Key.
 * - Registra cada envío/omisión/fallo en reminder_logs (bitácora única de notificaciones).
 *
 * Todas las funciones automáticas son best-effort: registran errores en log y nunca
 * interrumpen el flujo principal de cotización, confirmación o administración.
 */
import { createHash } from 'node:crypto';
import { getBankTransferCopyText, SITE_URL } from '@/lib/config';
import { buildBlueExpressTrackingUrl, getQuoteBalance } from '@/lib/directSaleFulfillment';
import { normalizePhoneE164 } from '@/lib/phone';
import { createServerClient } from '@/lib/supabaseServer';
import type { Quote, QuoteItem } from '@/lib/types';
import { formatCurrency } from '@/lib/utils';
import { buildWhatsAppMessageFromQuote } from '@/lib/wizardLogic';
import { resolvePaymentMessageContext } from '@/lib/paymentMessageContext';
import {
    insertNotificationLog,
    type NotificationEventType,
    type NotificationLogSource,
} from '@/lib/services/notificationLogService';

const PEDIDOS_PIPELINE_ID = '63391d83-4e32-4485-86b4-71b4201dd8fa'; // Embudo Pedidos
const PEDIDOS_STAGE_QUOTED_ID = '4efb5192-f37f-408c-80e7-e23c0b4fa798'; // Cotización enviada
const PEDIDOS_STAGE_WON_ID = 'cf99a7c4-5f58-4a80-890e-f13d844e20b3'; // Reserva / Pedido confirmado
const PEDIDOS_STAGE_LOST_ID = '25677de2-3679-4bba-8fdc-7090f5d0877e'; // Perdido
const DEFAULT_CHANNEL_SESSION_ID = '86ee3fcc-2521-4649-ba75-01d665d1d6ea'; // 56962046212
const DEFAULT_OWNER_USER_ID = 'c123c1fb-f4b8-45cf-8445-bf16d23aa177'; // Admin / dueño (atención manual post-cotización)
const REQUEST_TIMEOUT_MS = 10_000;

type QuoteWithOptionalItems = Quote & { quote_items?: QuoteItem[] };

export type WhatsappEventType = NotificationEventType;
export type WhatsappLogSource = NotificationLogSource;

export interface WhatsappNotificationSettings {
    enabled: boolean;
    webEventQuote: boolean;
    webDirectOrder: boolean;
    eventConfirmed: boolean;
    paymentRegistered: boolean;
    directDispatched: boolean;
    syncDeskcommLeads: boolean;
}

const SETTING_KEYS = {
    enabled: 'wa_notify_enabled',
    webEventQuote: 'wa_notify_web_event_quote',
    webDirectOrder: 'wa_notify_web_direct_order',
    eventConfirmed: 'wa_notify_event_confirmed',
    paymentRegistered: 'wa_notify_payment_registered',
    directDispatched: 'wa_notify_direct_dispatched',
    syncDeskcommLeads: 'wa_sync_deskcomm_leads',
} as const;

const SETTING_DESCRIPTIONS: Record<keyof WhatsappNotificationSettings, string> = {
    enabled: 'Interruptor maestro para envíos automáticos de WhatsApp desde cocktailsontap.cl',
    webEventQuote: 'Enviar copia por WhatsApp al cotizar un evento en la web',
    webDirectOrder: 'Enviar resumen y datos bancarios por WhatsApp al pedir barriles 5L en la web',
    eventConfirmed: 'Enviar confirmación y datos bancarios por WhatsApp al confirmar una reserva de evento',
    paymentRegistered: 'Enviar comprobante por WhatsApp al registrar un pago o abono en /admin',
    directDispatched: 'Enviar aviso de despacho y seguimiento por WhatsApp al marcar pedido en reparto',
    syncDeskcommLeads: 'Registrar y avanzar leads en el embudo Pedidos de DeskcommCRM',
};

const DEFAULT_SETTINGS: WhatsappNotificationSettings = {
    enabled: true,
    webEventQuote: true,
    webDirectOrder: true,
    eventConfirmed: true,
    paymentRegistered: true,
    directDispatched: true,
    syncDeskcommLeads: true,
};

interface DeskcommConfig {
    crmUrl: string;
    apiToken: string;
    channelSessionId: string;
    webhookUrl: string | null;
}

function getDeskcommConfig(): DeskcommConfig | null {
    const crmUrl = (process.env.DESKCOMM_CRM_URL || '').trim().replace(/\/+$/, '');
    const apiToken = (process.env.DESKCOMM_CRM_API_TOKEN || '').trim();
    if (!crmUrl || !apiToken) return null;

    const channelSessionId =
        (process.env.DESKCOMM_CRM_CHANNEL_SESSION_ID || '').trim() || DEFAULT_CHANNEL_SESSION_ID;
    const webhookUrl = (process.env.DESKCOMM_CRM_WEBHOOK_URL || '').trim() || null;

    return { crmUrl, apiToken, channelSessionId, webhookUrl };
}

export function isDeskcommConfigured(): { configured: boolean; hasWebhook: boolean; crmUrl: string | null } {
    const cfg = getDeskcommConfig();
    return {
        configured: Boolean(cfg),
        hasWebhook: Boolean(cfg?.webhookUrl),
        crmUrl: cfg?.crmUrl ?? null,
    };
}

/** Lee todos los interruptores de WhatsApp desde site_settings (default true si falta alguno). */
export async function getWhatsappNotificationSettings(): Promise<WhatsappNotificationSettings> {
    try {
        const db = createServerClient();
        const { data, error } = await db
            .from('site_settings')
            .select('key, value, is_active')
            .eq('category', 'whatsapp');

        if (error || !data) return { ...DEFAULT_SETTINGS };

        const map = new Map<string, { value: string; is_active: boolean }>();
        for (const row of data as Array<{ key: string; value: string; is_active: boolean }>) {
            map.set(row.key, row);
        }

        const readBool = (key: string, fallback: boolean): boolean => {
            const row = map.get(key);
            if (!row) return fallback;
            if (!row.is_active) return false;
            return String(row.value).trim().toLowerCase() === 'true';
        };

        return {
            enabled: readBool(SETTING_KEYS.enabled, DEFAULT_SETTINGS.enabled),
            webEventQuote: readBool(SETTING_KEYS.webEventQuote, DEFAULT_SETTINGS.webEventQuote),
            webDirectOrder: readBool(SETTING_KEYS.webDirectOrder, DEFAULT_SETTINGS.webDirectOrder),
            eventConfirmed: readBool(SETTING_KEYS.eventConfirmed, DEFAULT_SETTINGS.eventConfirmed),
            paymentRegistered: readBool(SETTING_KEYS.paymentRegistered, DEFAULT_SETTINGS.paymentRegistered),
            directDispatched: readBool(SETTING_KEYS.directDispatched, DEFAULT_SETTINGS.directDispatched),
            syncDeskcommLeads: readBool(SETTING_KEYS.syncDeskcommLeads, DEFAULT_SETTINGS.syncDeskcommLeads),
        };
    } catch (err) {
        console.error('[DeskcommCRM] Error leyendo settings WhatsApp:', err);
        return { ...DEFAULT_SETTINGS };
    }
}

export async function saveWhatsappNotificationSettings(
    next: Partial<WhatsappNotificationSettings>
): Promise<{ success: boolean; settings?: WhatsappNotificationSettings; error?: string }> {
    try {
        const current = await getWhatsappNotificationSettings();
        const merged: WhatsappNotificationSettings = { ...current, ...next };
        const db = createServerClient();

        const rows = (Object.keys(SETTING_KEYS) as Array<keyof WhatsappNotificationSettings>).map((field) => ({
            key: SETTING_KEYS[field],
            value: merged[field] ? 'true' : 'false',
            category: 'whatsapp',
            is_active: true,
            description: SETTING_DESCRIPTIONS[field],
            updated_at: new Date().toISOString(),
        }));

        const { error } = await db.from('site_settings').upsert(rows, { onConflict: 'key' });
        if (error) return { success: false, error: error.message };
        return { success: true, settings: merged };
    } catch (err) {
        return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
}

async function logWhatsappNotification(entry: {
    quoteId?: string | null;
    clientId?: string | null;
    templateId?: string | null;
    templateName?: string | null;
    trigger?: string | null;
    targetDate?: string | null;
    recipientEmail?: string | null;
    eventType: WhatsappEventType;
    recipientPhone?: string | null;
    recipientName?: string | null;
    messagePreview?: string | null;
    status: 'sent' | 'failed' | 'skipped';
    error?: string | null;
    source: WhatsappLogSource;
}): Promise<void> {
    await insertNotificationLog({
        quoteId: entry.quoteId ?? null,
        clientId: entry.clientId ?? null,
        templateId: entry.templateId ?? null,
        templateName: entry.templateName ?? null,
        trigger: entry.trigger ?? null,
        targetDate: entry.targetDate ?? null,
        channel: 'whatsapp',
        eventType: entry.eventType,
        recipientEmail: entry.recipientEmail ?? null,
        recipientPhone: entry.recipientPhone ?? null,
        recipientName: entry.recipientName ?? null,
        messagePreview: entry.messagePreview ?? null,
        status: entry.status,
        error: entry.error ?? null,
        source: entry.source,
    });
}

/** Genera un UUID v4 determinístico a partir de una semilla para Idempotency-Key. */
export function deterministicUuid(seed: string): string {
    const bytes = createHash('sha256').update(seed).digest().subarray(0, 16);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = bytes.toString('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

async function fetchJsonWithTimeout(
    url: string,
    init: RequestInit
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null; rawText: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
        const res = await fetch(url, { ...init, signal: controller.signal });
        const rawText = await res.text();
        let data: Record<string, unknown> | null = null;
        try {
            data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null;
        } catch {
            data = null;
        }
        return { ok: res.ok, status: res.status, data, rawText };
    } finally {
        clearTimeout(timer);
    }
}

function unwrapData(payload: Record<string, unknown> | null): Record<string, unknown> | null {
    if (!payload) return null;
    if (payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)) {
        return payload.data as Record<string, unknown>;
    }
    return payload;
}

function extractReadableError(
    status: number,
    data: Record<string, unknown> | null,
    rawText: string
): string {
    const errObj = data?.error;
    if (errObj && typeof errObj === 'object' && 'message' in errObj) {
        const msg = String((errObj as { message?: unknown }).message || '').trim();
        if (msg) return `HTTP ${status}: ${msg}`;
    }
    if (typeof data?.message === 'string' && data.message.trim()) {
        return `HTTP ${status}: ${data.message.trim()}`;
    }
    return `HTTP ${status}: ${rawText.slice(0, 180) || 'Error desconocido'}`;
}

function getClientFullName(quote: Quote): string {
    return [quote.client_name, quote.client_lastname].filter(Boolean).join(' ').trim() || 'Cliente Web';
}

function buildRealContactName(firstName?: string | null, lastName?: string | null): string | null {
    const full = [firstName, lastName]
        .map((v) => (v || '').trim())
        .filter(Boolean)
        .join(' ');
    if (!full) return null;
    const normalized = full.toLowerCase();
    if (normalized === 'cliente' || normalized === 'cliente web' || normalized === 'sin nombre') {
        return null;
    }
    return full.slice(0, 200);
}

function buildRealCity(comuna?: string | null): string | null {
    const clean = (comuna || '').trim();
    if (!clean || clean.toLowerCase() === 'otra') return null;
    return clean.slice(0, 120);
}

/**
 * Actualiza nombre, correo y ciudad del contacto en DeskcommCRM antes de disparar
 * transiciones de etapa con Meta CAPI (QualifiedLead / Purchase). Best-effort.
 */
async function enrichDeskcommContact(
    config: DeskcommConfig,
    contactId: string,
    fields: {
        name?: string | null;
        email?: string | null;
        city?: string | null;
    }
): Promise<void> {
    const cleanName = fields.name?.trim() || null;
    const cleanEmail = fields.email?.trim() || null;
    const cleanCity = fields.city?.trim() || null;
    if (!cleanName && !cleanEmail && !cleanCity) return;

    await callDeskcommMcpTool(config, 'crm_update_contact', {
        contact_id: contactId,
        ...(cleanName ? { name: cleanName } : {}),
        ...(cleanEmail ? { email: cleanEmail } : {}),
        ...(cleanCity ? { city: cleanCity } : {}),
    });
}

function getClientFirstName(quote: Quote): string {
    const first = (quote.client_name || '').trim().split(/\s+/)[0];
    return first || 'hola';
}

function getQuoteTitle(quote: Quote): string {
    const isDirect = quote.service_type === 'direct' || quote.dispenser === 'desechable';
    const fullName = getClientFullName(quote);
    if (isDirect) return `Barriles 5L · ${fullName}`;
    const datePart = quote.event_date ? ` (${quote.event_date})` : '';
    return `Evento · ${fullName}${datePart}`;
}

function getQuoteUrl(token: string): string {
    return `${SITE_URL}/cotizar/${token}`;
}

function buildBankTransferWhatsappBlock(amount: number): string {
    return [
        '*DATOS PARA TRANSFERENCIA:*',
        `Monto a transferir (100%): *${formatCurrency(amount)}*`,
        getBankTransferCopyText(),
        '',
        'Cuando realices la transferencia, envíanos el comprobante por este mismo chat o al correo para validar tu fecha.',
    ].join('\n');
}

function buildQuoteCreatedMessage(quote: QuoteWithOptionalItems): string {
    const isDirect = quote.service_type === 'direct' || quote.dispenser === 'desechable';
    const firstName = getClientFirstName(quote);
    const items = quote.quote_items || [];
    const summaryText = buildWhatsAppMessageFromQuote({ ...quote, quote_items: items });

    const intro = isDirect
        ? `¡Hola ${firstName}! 👋\nRecibimos tu pedido de barriles en *Cocktails on Tap*. Aquí tienes el resumen y los datos para transferir:`
        : `¡Hola ${firstName}! 👋\nAquí tienes una copia de tu cotización en *Cocktails on Tap*:`;

    const parts = [intro, '', summaryText.trim()];
    if (isDirect) {
        parts.push('', buildBankTransferWhatsappBlock(quote.total_price || 0));
    }
    return parts.join('\n');
}

function buildEventConfirmedMessages(quote: QuoteWithOptionalItems): [string, string] {
    const firstName = getClientFirstName(quote);
    const items = quote.quote_items || [];
    const summaryText = buildWhatsAppMessageFromQuote({ ...quote, quote_items: items });

    const summaryBody = [
        `¡Hola ${firstName}! ✅\nTu reserva en *Cocktails on Tap* quedó confirmada. Para asegurar tu fecha, te enviamos los datos de transferencia en el siguiente mensaje; una vez realizado el pago, envíanos el comprobante por este mismo chat o al correo.`,
        '',
        summaryText.trim(),
    ].join('\n');

    const bankTransferBody = [
        '*DATOS PARA TRANSFERENCIA:*',
        `Monto a transferir (100%): *${formatCurrency(quote.total_price || 0)}*`,
        getBankTransferCopyText(),
    ].join('\n');

    return [summaryBody, bankTransferBody];
}

async function sendEventConfirmedBubbles(params: {
    quote: QuoteWithOptionalItems;
    idempotencyPrefix: string;
    logMeta: {
        quoteId?: string | null;
        clientId?: string | null;
        targetDate?: string | null;
        recipientEmail?: string | null;
        eventType: WhatsappEventType;
        source: WhatsappLogSource;
    };
}): Promise<{ ok: boolean; error?: string }> {
    const phone = params.quote.client_phone;
    if (!phone) return { ok: false, error: 'Sin teléfono de cliente' };

    const fullName = getClientFullName(params.quote);
    const [summaryBody, bankTransferBody] = buildEventConfirmedMessages(params.quote);

    const firstRes = await sendWhatsappMessageViaDeskcomm({
        phone,
        name: fullName,
        body: summaryBody,
        idempotencySeed: `${params.idempotencyPrefix}:1`,
        handoffToHuman: false,
    });

    if (!firstRes.ok) {
        await logWhatsappNotification({
            ...params.logMeta,
            recipientPhone: phone,
            recipientName: fullName,
            messagePreview: summaryBody,
            status: 'failed',
            error: firstRes.error || 'Error enviando confirmación',
        });
        return firstRes;
    }

    // Pausa breve para asegurar el orden de entrega en WhatsApp (resumen primero, datos bancarios después)
    await new Promise((resolve) => setTimeout(resolve, 400));

    return sendWhatsappMessageViaDeskcomm({
        phone,
        name: fullName,
        body: bankTransferBody,
        idempotencySeed: `${params.idempotencyPrefix}:2`,
        logMeta: params.logMeta,
    });
}

function buildPaymentRegisteredMessage(
    quote: Quote,
    paymentAmount: number,
    balanceAfter: number,
    paymentCount?: number
): string {
    return resolvePaymentMessageContext(quote, paymentAmount, balanceAfter, {
        paymentCount,
    }).whatsappBody;
}

function buildDirectDispatchedMessage(quote: Quote): string {
    const firstName = getClientFirstName(quote);
    const trackingUrl =
        quote.dispatch_tracking_url ||
        (quote.dispatch_tracking_number
            ? buildBlueExpressTrackingUrl(quote.dispatch_tracking_number)
            : null);

    const lines = [
        `¡Hola ${firstName}! 📦`,
        quote.dispatch_mode === 'own'
            ? 'Tu pedido de *Cocktails on Tap* ya salió a reparto con nuestro equipo.'
            : `Tu pedido de *Cocktails on Tap* fue despachado vía *${quote.dispatch_carrier_name || 'envío'}*.`,
    ];

    if (quote.dispatch_tracking_number) {
        lines.push(`🔢 Código de seguimiento: *${quote.dispatch_tracking_number}*`);
    }
    if (trackingUrl) {
        lines.push(`🔎 Seguir envío:\n${trackingUrl}`);
    }

    lines.push('', `*Detalle de tu pedido:*\n${getQuoteUrl(quote.token)}`);
    return lines.join('\n');
}

async function moveLeadStageViaMcp(
    config: DeskcommConfig,
    leadId: string,
    toStageId: string,
    reason: string
): Promise<void> {
    const res = await fetchJsonWithTimeout(`${config.crmUrl}/api/mcp`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json, text/event-stream',
            Authorization: `Bearer ${config.apiToken}`,
        },
        body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'tools/call',
            params: {
                name: 'crm_move_lead_stage',
                arguments: {
                    lead_id: leadId,
                    to_stage_id: toStageId,
                    reason,
                },
            },
        }),
    });
    if (!res.ok) {
        console.warn('[DeskcommCRM] crm_move_lead_stage no OK:', res.status, res.rawText.slice(0, 300));
    }
}

/**
 * Asigna la conversación al dueño humano en DeskcommCRM (idempotente).
 * Garantiza que, una vez emitida una cotización o enviado un recordatorio desde la web,
 * el agente IA quede en silencio y cualquier respuesta del cliente sea atendida manualmente
 * (salvo que el dueño reactive manualmente la IA en el Inbox).
 */
async function assignConversationToOwnerViaMcp(
    config: DeskcommConfig,
    conversationId: string
): Promise<void> {
    const ownerUserId = (process.env.DESKCOMM_CRM_OWNER_USER_ID || '').trim() || DEFAULT_OWNER_USER_ID;
    if (!ownerUserId) return;

    try {
        const res = await fetchJsonWithTimeout(`${config.crmUrl}/api/mcp`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json, text/event-stream',
                Authorization: `Bearer ${config.apiToken}`,
            },
            body: JSON.stringify({
                jsonrpc: '2.0',
                id: 1,
                method: 'tools/call',
                params: {
                    name: 'crm_assign_conversation',
                    arguments: {
                        conversation_id: conversationId,
                        to_user_id: ownerUserId,
                        reason: 'transfer',
                    },
                },
            }),
        });
        if (!res.ok) {
            console.warn('[DeskcommCRM] crm_assign_conversation no OK:', res.status, res.rawText.slice(0, 300));
        }
    } catch (err) {
        console.warn('[DeskcommCRM] Error asignando conversación al dueño:', err instanceof Error ? err.message : err);
    }
}

function extractValidMetaCtwaClid(metadata: unknown): string | null {
    if (!metadata || typeof metadata !== 'object') return null;
    const m = metadata as Record<string, unknown>;
    const platform = typeof m.ad_platform === 'string' ? m.ad_platform.trim().toLowerCase() : '';
    const directClid = typeof m.ad_source_id === 'string' ? m.ad_source_id.trim() : '';
    if (directClid && (!platform || platform === 'meta_ads')) {
        return directClid;
    }
    if (m.ad_raw && typeof m.ad_raw === 'object') {
        const raw = m.ad_raw as Record<string, unknown>;
        const rawClid =
            (typeof raw.ctwaClid === 'string' && raw.ctwaClid.trim()) ||
            (typeof raw.ctwa_clid === 'string' && raw.ctwa_clid.trim()) ||
            '';
        if (rawClid && (!platform || platform === 'meta_ads')) {
            return rawClid;
        }
    }
    return null;
}

/**
 * Verifica si el contacto en DeskcommCRM posee atribución Meta CTWA válida (`ctwa_clid`).
 * DeskcommCRM decide el disparo de `Purchase` leyendo `contacts.source_metadata` (no `lead.source`).
 */
async function hasDeskcommContactMetaCtwa(
    config: DeskcommConfig,
    contactId: string | null,
    fallbackLeadMetadata?: unknown
): Promise<boolean> {
    if (contactId) {
        try {
            const res = await fetchJsonWithTimeout(`${config.crmUrl}/api/v1/contacts/${contactId}`, {
                method: 'GET',
                headers: { Authorization: `Bearer ${config.apiToken}` },
            });
            if (res.ok) {
                const contact = unwrapData(res.data);
                if (extractValidMetaCtwaClid(contact?.source_metadata)) {
                    return true;
                }
                if (contact && 'source_metadata' in contact) {
                    return false;
                }
            }
        } catch (err) {
            console.warn('[DeskcommCRM] Error consultando atribución CTWA del contacto:', err instanceof Error ? err.message : err);
        }
    }
    return Boolean(extractValidMetaCtwaClid(fallbackLeadMetadata));
}

async function syncQuoteLeadToDeskcomm(
    config: DeskcommConfig,
    quote: Quote,
    targetStage: 'quoted' | 'won'
): Promise<{ leadId: string; isMetaAdsLead: boolean } | null> {
    if (!config.webhookUrl) return null;

    const normalizedPhone = normalizePhoneE164(quote.client_phone || '');
    if (!normalizedPhone && !quote.client_email) return null;

    const isDirect = quote.service_type === 'direct' || quote.dispenser === 'desechable';
    const stageId = targetStage === 'won' ? PEDIDOS_STAGE_WON_ID : PEDIDOS_STAGE_QUOTED_ID;
    const fullName = getClientFullName(quote);
    const quoteUrl = getQuoteUrl(quote.token);

    // Nunca enviar stage="Reserva / Pedido confirmado" en el POST inicial del webhook:
    // en reenvíos del mismo external_id, DeskcommCRM movería el lead a won ANTES del PATCH
    // de value_cents y enriquecimiento de contacto (race condition en Meta CAPI Purchase).
    const webhookPayload: Record<string, unknown> = {
        external_id: quote.id,
        name: fullName,
        ...(normalizedPhone ? { phone: normalizedPhone } : {}),
        ...(quote.client_email ? { email: quote.client_email.trim() } : {}),
        stage: 'Cotización enviada',
        quote_token: quote.token,
        quote_url: quoteUrl,
        service_type: isDirect ? 'direct' : 'event',
        total_clp: String(Math.round(quote.total_price || 0)),
        ...(quote.event_date ? { event_date: quote.event_date } : {}),
        ...(quote.comuna_name ? { comuna: quote.comuna_name } : {}),
        ...(quote.guests ? { guests: String(quote.guests) } : {}),
    };

    const whRes = await fetchJsonWithTimeout(config.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(webhookPayload),
    });

    if (!whRes.ok) {
        console.error('[DeskcommCRM] Error en webhook source:', whRes.status, whRes.rawText.slice(0, 300));
        return null;
    }

    const whData = unwrapData(whRes.data);
    const leadId = typeof whData?.lead_id === 'string' ? whData.lead_id : null;
    if (!leadId) return null;

    const totalClp = Math.max(0, Math.round(quote.total_price || 0));
    const patchBody: Record<string, unknown> = {
        title: getQuoteTitle(quote),
        value_cents: totalClp * 100,
        currency: 'CLP',
        ...(quote.event_date ? { expected_close_date: quote.event_date } : {}),
    };

    const patchRes = await fetchJsonWithTimeout(`${config.crmUrl}/api/v1/leads/${leadId}`, {
        method: 'PATCH',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${config.apiToken}`,
        },
        body: JSON.stringify(patchBody),
    });
    if (!patchRes.ok) {
        console.warn('[DeskcommCRM] Error actualizando lead PATCH:', patchRes.status, patchRes.rawText.slice(0, 300));
    }

    const patchedLead = unwrapData(patchRes.data);
    const contactId =
        typeof patchedLead?.contact_id === 'string' && UUID_REGEX.test(patchedLead.contact_id)
            ? patchedLead.contact_id
            : typeof whData?.contact_id === 'string' && UUID_REGEX.test(whData.contact_id)
              ? whData.contact_id
              : null;

    if (contactId) {
        const realName = buildRealContactName(quote.client_name, quote.client_lastname);
        const realCity = buildRealCity(quote.comuna_name || quote.comuna_other);
        await enrichDeskcommContact(config, contactId, {
            name: realName,
            email: quote.client_email,
            city: realCity,
        });
    }

    const hasValidMetaCtwa = await hasDeskcommContactMetaCtwa(
        config,
        contactId,
        patchedLead?.source_metadata
    );

    if (targetStage === 'won') {
        if (isDirect && hasValidMetaCtwa) {
            // Barriles 5L ya reportó Purchase al crear el pedido en la web:
            // evitar mover a etapa is_won en DeskcommCRM para contactos CTWA y así bloquear un 2º Purchase duplicado.
            await fetchJsonWithTimeout(`${config.crmUrl}/api/v1/leads/${leadId}`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${config.apiToken}`,
                },
                body: JSON.stringify({
                    tags: ['barril_5l_pagado_web'],
                    description: `Pedido Barriles 5L pagado en cocktailsontap.cl (Purchase reportado en Web; no movido a won para evitar duplicado CAPI CTWA).`,
                }),
            });
        } else {
            await moveLeadStageViaMcp(
                config,
                leadId,
                stageId,
                isDirect ? 'Pedido confirmado / pagado en cocktailsontap.cl' : 'Reserva confirmada en cocktailsontap.cl'
            );
        }
    }

    return { leadId, isMetaAdsLead: !isDirect && hasValidMetaCtwa };
}

/**
 * Sincroniza una reserva confirmada de evento con DeskcommCRM (etapa won + monto CLP)
 * e informa si el lead posee atribución CTWA/meta_ads en DeskcommCRM (caso en que
 * DeskcommCRM reporta Purchase oficial con business_messaging + ctwa_clid).
 */
export async function syncConfirmedEventLeadToDeskcomm(
    quote: Quote
): Promise<{ synced: boolean; handledByDeskcommMetaCapi: boolean }> {
    const config = getDeskcommConfig();
    if (!config) return { synced: false, handledByDeskcommMetaCapi: false };

    const settings = await getWhatsappNotificationSettings();
    if (!settings.syncDeskcommLeads) return { synced: false, handledByDeskcommMetaCapi: false };

    try {
        const res = await syncQuoteLeadToDeskcomm(config, quote, 'won');
        if (!res) return { synced: false, handledByDeskcommMetaCapi: false };
        return {
            synced: true,
            handledByDeskcommMetaCapi: res.isMetaAdsLead,
        };
    } catch (err) {
        console.error('[DeskcommCRM] Error en syncConfirmedEventLeadToDeskcomm:', err);
        return { synced: false, handledByDeskcommMetaCapi: false };
    }
}

/**
 * Sincroniza cotizaciones canceladas en cocktailsontap.cl hacia DeskcommCRM:
 * busca el lead abierto correspondiente en el embudo Pedidos y lo mueve a Perdido,
 * evitando seguimientos automáticos sobre cotizaciones ya cerradas. Best-effort.
 */
export async function syncCancelledQuotesToDeskcomm(
    quoteIds: string[],
    reason = 'Cotización cancelada en cocktailsontap.cl'
): Promise<void> {
    if (!quoteIds.length) return;
    const config = getDeskcommConfig();
    if (!config) return;

    const settings = await getWhatsappNotificationSettings();
    if (!settings.syncDeskcommLeads) return;

    try {
        const db = createServerClient();
        const { data: quotes } = await db
            .from('quotes')
            .select('id, token, client_phone, client_email')
            .in('id', quoteIds);

        if (!quotes?.length) return;

        const pipelineId = (process.env.DESKCOMM_CRM_PIPELINE_ID || '').trim() || PEDIDOS_PIPELINE_ID;
        const openPipelineLeads = await listOpenPipelineLeadsViaMcp(config, pipelineId);
        if (!openPipelineLeads.length) return;

        for (const quote of quotes) {
            const normalizedPhone = quote.client_phone ? normalizePhoneE164(quote.client_phone) : null;
            const cleanEmail = quote.client_email?.trim() || null;
            const query = normalizedPhone || cleanEmail;
            if (!query) continue;

            const searchRes = await callDeskcommMcpTool(config, 'crm_search_contacts', {
                query,
                limit: 5,
            });
            const contacts = Array.isArray(searchRes.parsed?.contacts)
                ? (searchRes.parsed.contacts as Record<string, unknown>[])
                : [];
            const matched = contacts.find((c) => typeof c.id === 'string' && UUID_REGEX.test(c.id));
            const contactId = typeof matched?.id === 'string' ? matched.id : null;
            if (!contactId) continue;

            const pipelineLeads = openPipelineLeads.filter((l) => l.contact_id === contactId);
            if (!pipelineLeads.length) continue;

            // Priorizar el lead que coincide con el token de la cotización, o el único abierto
            const byToken = pipelineLeads.find((l) => {
                const cf = l.custom_fields as Record<string, unknown> | undefined;
                return cf && cf.cotizacion_token === quote.token;
            });
            const targetLead = byToken ?? (pipelineLeads.length === 1 ? pipelineLeads[0] : null);
            const leadId = typeof targetLead?.id === 'string' ? targetLead.id : null;
            const stageId = typeof targetLead?.stage_id === 'string' ? targetLead.stage_id : null;

            if (!leadId || stageId === PEDIDOS_STAGE_LOST_ID || stageId === PEDIDOS_STAGE_WON_ID) {
                continue;
            }

            await moveLeadStageViaMcp(config, leadId, PEDIDOS_STAGE_LOST_ID, reason);
        }
    } catch (err) {
        console.warn('[DeskcommCRM] Error en syncCancelledQuotesToDeskcomm:', err instanceof Error ? err.message : err);
    }
}

async function callDeskcommMcpTool(
    config: DeskcommConfig,
    toolName: string,
    args: Record<string, unknown>
): Promise<{ ok: boolean; parsed: Record<string, unknown> | null }> {
    const res = await fetchJsonWithTimeout(`${config.crmUrl}/api/mcp`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json, text/event-stream',
            Authorization: `Bearer ${config.apiToken}`,
        },
        body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'tools/call',
            params: { name: toolName, arguments: args },
        }),
    });

    if (!res.ok) {
        console.warn(`[DeskcommCRM] MCP ${toolName} HTTP ${res.status}:`, res.rawText.slice(0, 240));
        return { ok: false, parsed: null };
    }

    let rpcPayload: Record<string, unknown> | null = res.data;
    if (!rpcPayload && res.rawText) {
        const dataLines = res.rawText
            .split(/\r?\n/)
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim())
            .filter(Boolean);
        for (let i = dataLines.length - 1; i >= 0; i--) {
            try {
                rpcPayload = JSON.parse(dataLines[i]) as Record<string, unknown>;
                break;
            } catch {
                // ignore non-JSON SSE lines
            }
        }
    }

    const resultObj = rpcPayload?.result as Record<string, unknown> | undefined;
    if (resultObj?.isError) {
        console.warn(`[DeskcommCRM] MCP ${toolName} isError:`, JSON.stringify(resultObj).slice(0, 240));
        return { ok: false, parsed: null };
    }
    const contentArr = Array.isArray(resultObj?.content) ? resultObj.content : [];
    const firstText = contentArr.find(
        (c): c is { type: string; text: string } =>
            Boolean(c && typeof c === 'object' && 'text' in c && typeof (c as { text?: unknown }).text === 'string')
    )?.text;

    if (firstText) {
        try {
            return { ok: true, parsed: JSON.parse(firstText) as Record<string, unknown> };
        } catch {
            return { ok: true, parsed: null };
        }
    }
    return { ok: true, parsed: (resultObj as Record<string, unknown>) ?? null };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Lista los leads abiertos de un embudo vía MCP `crm_list_leads` (paginado).
 * DeskcommCRM no expone `GET /api/v1/leads` (devuelve HTTP 405), por lo que la
 * consulta oficial para localizar leads abiertos de un contacto es vía MCP.
 */
async function listOpenPipelineLeadsViaMcp(
    config: DeskcommConfig,
    pipelineId: string,
    maxPages = 5
): Promise<Record<string, unknown>[]> {
    const collected: Record<string, unknown>[] = [];
    let cursor: string | undefined;

    for (let page = 0; page < maxPages; page++) {
        const res = await callDeskcommMcpTool(config, 'crm_list_leads', {
            pipeline_id: pipelineId,
            status: 'open',
            limit: 100,
            ...(cursor ? { cursor } : {}),
        });
        if (!res.ok || !res.parsed) break;

        const batch = Array.isArray(res.parsed.leads)
            ? (res.parsed.leads as Record<string, unknown>[])
            : [];
        if (batch.length) collected.push(...batch);

        const nextCursor =
            typeof res.parsed.next_cursor === 'string' && res.parsed.next_cursor.trim()
                ? res.parsed.next_cursor.trim()
                : typeof res.parsed.nextCursor === 'string' && res.parsed.nextCursor.trim()
                  ? res.parsed.nextCursor.trim()
                  : undefined;
        if (!nextCursor || batch.length < 100) break;
        cursor = nextCursor;
    }

    return collected;
}

/**
 * Sincroniza automáticamente una cotización de evento creada o actualizada vía MCP
 * con el lead abierto del cliente en DeskcommCRM (etapa "Cotización enviada", monto CLP,
 * campos comerciales y correo del contacto), sin sobrescribir la atribución meta_ads
 * ni silenciar al agente IA. Best-effort: nunca interrumpe el flujo MCP.
 */
export async function syncMcpEventQuoteToDeskcomm(params: {
    deskcommContactId?: string | null;
    phone?: string | null;
    email?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    token: string;
    totalPriceClp: number;
    eventDate?: string | null;
    comuna?: string | null;
    guests?: number | null;
    eventType?: string | null;
    dispenser?: 'portatil' | 'muro';
    itemsSummary?: string | null;
    isUpdate?: boolean;
}): Promise<{ synced: boolean; leadId?: string }> {
    const config = getDeskcommConfig();
    if (!config) return { synced: false };

    const settings = await getWhatsappNotificationSettings();
    if (!settings.syncDeskcommLeads) return { synced: false };

    try {
        let contactId =
            params.deskcommContactId && UUID_REGEX.test(params.deskcommContactId.trim())
                ? params.deskcommContactId.trim()
                : null;

        const normalizedPhone = params.phone ? normalizePhoneE164(params.phone) : null;
        const cleanEmail = params.email?.trim() || null;

        if (!contactId && (normalizedPhone || cleanEmail)) {
            const searchRes = await callDeskcommMcpTool(config, 'crm_search_contacts', {
                query: normalizedPhone || cleanEmail,
                limit: 5,
            });
            const contacts = Array.isArray(searchRes.parsed?.contacts)
                ? (searchRes.parsed.contacts as Record<string, unknown>[])
                : [];
            const matched = contacts.find((c) => typeof c.id === 'string' && UUID_REGEX.test(c.id));
            if (matched && typeof matched.id === 'string') {
                contactId = matched.id;
            }
        }

        if (!contactId) return { synced: false };

        const realName = buildRealContactName(params.firstName, params.lastName);
        const realCity = buildRealCity(params.comuna);
        await enrichDeskcommContact(config, contactId, {
            name: realName,
            email: cleanEmail,
            city: realCity,
        });

        const pipelineId = (process.env.DESKCOMM_CRM_PIPELINE_ID || '').trim() || PEDIDOS_PIPELINE_ID;
        const openPipelineLeads = await listOpenPipelineLeadsViaMcp(config, pipelineId);
        const contactOpenLeads = openPipelineLeads.filter((l) => l.contact_id === contactId);

        const existingLead =
            contactOpenLeads.find((l) => {
                const cf = l.custom_fields as Record<string, unknown> | undefined;
                return cf && cf.cotizacion_token === params.token;
            }) ??
            contactOpenLeads.find((l) => l.source === 'meta_ads') ??
            contactOpenLeads[0] ??
            null;

        const existingCustomFields =
            existingLead?.custom_fields && typeof existingLead.custom_fields === 'object' && !Array.isArray(existingLead.custom_fields)
                ? (existingLead.custom_fields as Record<string, unknown>)
                : {};

        const mergedCustomFields: Record<string, unknown> = {
            ...existingCustomFields,
            cotizacion_token: params.token,
            ...(params.comuna ? { comuna_evento: params.comuna } : {}),
            ...(params.eventDate ? { fecha_evento: params.eventDate } : {}),
            ...(params.guests ? { invitados: String(params.guests) } : {}),
            ...(params.eventType ? { celebracion: params.eventType } : {}),
            ...(params.dispenser
                ? { formato_barra: params.dispenser === 'muro' ? 'Muro de Coctelería' : 'Dispensador Portátil' }
                : {}),
            ...(params.itemsSummary ? { variedades_elegidas: params.itemsSummary } : {}),
        };

        const totalClp = Math.max(0, Math.round(params.totalPriceClp || 0));
        const dispenserTag = params.dispenser === 'muro' ? 'muro-cocteleria' : 'dispensador-portatil';
        let leadId = typeof existingLead?.id === 'string' ? existingLead.id : null;
        const currentStageId = typeof existingLead?.stage_id === 'string' ? existingLead.stage_id : null;

        if (!leadId) {
            const fullName = [params.firstName, params.lastName].filter(Boolean).join(' ').trim();
            const title =
                fullName && fullName.toLowerCase() !== 'cliente'
                    ? fullName
                    : `Evento ${params.comuna || 'RM'}`;
            const createRes = await callDeskcommMcpTool(config, 'crm_create_lead', {
                title,
                contact_id: contactId,
                pipeline_id: pipelineId,
                stage_id: PEDIDOS_STAGE_QUOTED_ID,
                value_cents: totalClp * 100,
                currency: 'CLP',
                ...(params.eventDate ? { expected_close_date: params.eventDate } : {}),
                custom_fields: mergedCustomFields,
                tags: [dispenserTag],
                source: 'whatsapp',
            });
            const createdLead = (createRes.parsed?.lead ?? createRes.parsed) as Record<string, unknown> | null;
            if (typeof createdLead?.id === 'string') {
                leadId = createdLead.id;
            }
            return { synced: Boolean(leadId), ...(leadId ? { leadId } : {}) };
        }

        await callDeskcommMcpTool(config, 'crm_update_lead', {
            lead_id: leadId,
            value_cents: totalClp * 100,
            currency: 'CLP',
            ...(params.eventDate ? { expected_close_date: params.eventDate } : {}),
            custom_fields: mergedCustomFields,
            tags_adicionar: [dispenserTag],
        });

        if (currentStageId !== PEDIDOS_STAGE_QUOTED_ID && currentStageId !== PEDIDOS_STAGE_WON_ID) {
            await moveLeadStageViaMcp(
                config,
                leadId,
                PEDIDOS_STAGE_QUOTED_ID,
                params.isUpdate ? 'Cotización actualizada vía MCP' : 'Cotización emitida vía MCP'
            );
        }

        return { synced: true, leadId };
    } catch (err) {
        console.warn('[DeskcommCRM] Error en syncMcpEventQuoteToDeskcomm:', err instanceof Error ? err.message : err);
        return { synced: false };
    }
}

export async function sendWhatsappMessageViaDeskcomm(params: {
    phone: string;
    name?: string | null;
    body: string;
    mediaUrl?: string | null;
    idempotencySeed: string;
    handoffToHuman?: boolean;
    logMeta?: {
        quoteId?: string | null;
        clientId?: string | null;
        templateId?: string | null;
        templateName?: string | null;
        trigger?: string | null;
        targetDate?: string | null;
        recipientEmail?: string | null;
        eventType: WhatsappEventType;
        source: WhatsappLogSource;
    };
}): Promise<{ ok: boolean; error?: string }> {
    const config = getDeskcommConfig();
    if (!config) {
        const error = 'DeskcommCRM no configurado';
        if (params.logMeta) {
            await logWhatsappNotification({
                ...params.logMeta,
                recipientPhone: params.phone,
                recipientName: params.name,
                messagePreview: params.body,
                status: 'failed',
                error,
            });
        }
        return { ok: false, error };
    }

    const normalizedPhone = normalizePhoneE164(params.phone);
    if (!normalizedPhone) {
        const error = 'Teléfono inválido para WhatsApp';
        if (params.logMeta) {
            await logWhatsappNotification({
                ...params.logMeta,
                recipientPhone: params.phone,
                recipientName: params.name,
                messagePreview: params.body,
                status: 'failed',
                error,
            });
        }
        return { ok: false, error };
    }

    try {
        const openRes = await fetchJsonWithTimeout(
            `${config.crmUrl}/api/v1/conversations/open-with-contact`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${config.apiToken}`,
                },
                body: JSON.stringify({
                    channel_session_id: config.channelSessionId,
                    phone_number: normalizedPhone,
                    ...(params.name?.trim() ? { name: params.name.trim() } : {}),
                }),
            }
        );

        if (!openRes.ok) {
            const msg = extractReadableError(openRes.status, openRes.data, openRes.rawText);
            console.error('[DeskcommCRM] open-with-contact:', msg);
            if (params.logMeta) {
                await logWhatsappNotification({
                    ...params.logMeta,
                    recipientPhone: normalizedPhone,
                    recipientName: params.name,
                    messagePreview: params.body,
                    status: 'failed',
                    error: msg,
                });
            }
            return { ok: false, error: msg };
        }

        const openData = unwrapData(openRes.data);
        const conversationId =
            typeof openData?.conversation_id === 'string' ? openData.conversation_id : null;
        if (!conversationId) {
            const msg = 'Sin conversation_id desde DeskcommCRM';
            if (params.logMeta) {
                await logWhatsappNotification({
                    ...params.logMeta,
                    recipientPhone: normalizedPhone,
                    recipientName: params.name,
                    messagePreview: params.body,
                    status: 'failed',
                    error: msg,
                });
            }
            return { ok: false, error: msg };
        }

        const cleanMediaUrl =
            params.mediaUrl && /^https?:\/\//i.test(params.mediaUrl.trim())
                ? params.mediaUrl.trim()
                : null;
        const idempotencyKey = deterministicUuid(params.idempotencySeed);
        const msgRes = await fetchJsonWithTimeout(`${config.crmUrl}/api/v1/messages`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${config.apiToken}`,
                'Idempotency-Key': idempotencyKey,
            },
            body: JSON.stringify(
                cleanMediaUrl
                    ? {
                          conversation_id: conversationId,
                          type: 'image',
                          media_url: cleanMediaUrl,
                          body: params.body,
                      }
                    : {
                          conversation_id: conversationId,
                          type: 'text',
                          body: params.body,
                      }
            ),
        });

        if (!msgRes.ok) {
            const msg = extractReadableError(msgRes.status, msgRes.data, msgRes.rawText);
            console.error('[DeskcommCRM] messages:', msg);
            if (params.logMeta) {
                await logWhatsappNotification({
                    ...params.logMeta,
                    recipientPhone: normalizedPhone,
                    recipientName: params.name,
                    messagePreview: params.body,
                    status: 'failed',
                    error: msg,
                });
            }
            return { ok: false, error: msg };
        }

        if (params.logMeta?.eventType !== 'test' && params.handoffToHuman !== false) {
            await assignConversationToOwnerViaMcp(config, conversationId);
        }

        if (params.logMeta) {
            await logWhatsappNotification({
                ...params.logMeta,
                recipientPhone: normalizedPhone,
                recipientName: params.name,
                messagePreview: params.body,
                status: 'sent',
                error: null,
            });
        }
        return { ok: true };
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error('[DeskcommCRM] Excepción enviando WhatsApp:', msg);
        if (params.logMeta) {
            await logWhatsappNotification({
                ...params.logMeta,
                recipientPhone: normalizedPhone,
                recipientName: params.name,
                messagePreview: params.body,
                status: 'failed',
                error: msg,
            });
        }
        return { ok: false, error: msg };
    }
}

/**
 * Notifica por WhatsApp y registra Lead en DeskcommCRM al crear una cotización/pedido web.
 * Solo debe llamarse cuando source === 'web'.
 */
export async function notifyWebQuoteCreated(quote: QuoteWithOptionalItems): Promise<void> {
    const config = getDeskcommConfig();
    if (!config) return;

    const settings = await getWhatsappNotificationSettings();
    const isDirect = quote.service_type === 'direct' || quote.dispenser === 'desechable';
    const eventType: WhatsappEventType = isDirect ? 'web_direct_order' : 'web_event_quote';

    if (settings.syncDeskcommLeads) {
        try {
            await syncQuoteLeadToDeskcomm(config, quote, 'quoted');
        } catch (err) {
            console.error('[DeskcommCRM] Error sincronizando lead en creación:', err);
        }
    }

    if (!quote.client_phone) return;

    const baseLogMeta = {
        quoteId: quote.id,
        clientId: quote.client_id,
        targetDate: quote.event_date,
        recipientEmail: quote.client_email,
        eventType,
        source: 'auto' as const,
    };

    const flagEnabled = isDirect ? settings.webDirectOrder : settings.webEventQuote;
    if (!settings.enabled || !flagEnabled) {
        await logWhatsappNotification({
            ...baseLogMeta,
            recipientPhone: quote.client_phone,
            recipientName: getClientFullName(quote),
            status: 'skipped',
            error: 'Desactivado en configuración de WhatsApp',
        });
        return;
    }

    const body = buildQuoteCreatedMessage(quote);
    await sendWhatsappMessageViaDeskcomm({
        phone: quote.client_phone,
        name: getClientFullName(quote),
        body,
        idempotencySeed: `quote-created:${quote.id}`,
        logMeta: baseLogMeta,
    });
}

/**
 * Notifica por WhatsApp y mueve el Lead a "Reserva / Pedido confirmado" cuando se confirma un evento.
 */
export async function notifyEventQuoteConfirmed(
    quote: QuoteWithOptionalItems,
    opts?: { skipLeadSync?: boolean }
): Promise<void> {
    const config = getDeskcommConfig();
    if (!config) return;

    const settings = await getWhatsappNotificationSettings();

    if (settings.syncDeskcommLeads && !opts?.skipLeadSync) {
        try {
            await syncQuoteLeadToDeskcomm(config, quote, 'won');
        } catch (err) {
            console.error('[DeskcommCRM] Error sincronizando lead en confirmación:', err);
        }
    }

    if (!quote.client_phone) return;

    const baseLogMeta = {
        quoteId: quote.id,
        clientId: quote.client_id,
        targetDate: quote.event_date,
        recipientEmail: quote.client_email,
        eventType: 'event_confirmed' as const,
        source: 'auto' as const,
    };

    if (!settings.enabled || !settings.eventConfirmed) {
        await logWhatsappNotification({
            ...baseLogMeta,
            recipientPhone: quote.client_phone,
            recipientName: getClientFullName(quote),
            status: 'skipped',
            error: 'Desactivado en configuración de WhatsApp',
        });
        return;
    }

    await sendEventConfirmedBubbles({
        quote,
        idempotencyPrefix: `quote-confirmed:${quote.id}`,
        logMeta: baseLogMeta,
    });
}

/**
 * Notifica por WhatsApp al registrar un pago/abono desde /admin y avanza el lead si corresponde.
 */
export async function notifyQuotePaymentRegistered(
    quote: Quote,
    paymentAmount: number,
    balanceAfter: number,
    paymentCount: number
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
    const config = getDeskcommConfig();
    if (!config) return { ok: false, error: 'DeskcommCRM no configurado' };

    const settings = await getWhatsappNotificationSettings();
    const isDirect = quote.service_type === 'direct' || quote.dispenser === 'desechable';

    if (settings.syncDeskcommLeads && (isDirect || balanceAfter <= 0)) {
        try {
            await syncQuoteLeadToDeskcomm(config, quote, 'won');
        } catch (err) {
            console.error('[DeskcommCRM] Error moviendo lead tras pago:', err);
        }
    }

    if (!quote.client_phone) return { ok: false, error: 'Sin teléfono de cliente' };

    const baseLogMeta = {
        quoteId: quote.id,
        clientId: quote.client_id,
        targetDate: quote.event_date,
        recipientEmail: quote.client_email,
        eventType: 'payment_registered' as const,
        source: 'auto' as const,
    };

    if (!settings.enabled || !settings.paymentRegistered) {
        await logWhatsappNotification({
            ...baseLogMeta,
            recipientPhone: quote.client_phone,
            recipientName: getClientFullName(quote),
            status: 'skipped',
            error: 'Desactivado en configuración de WhatsApp',
        });
        return { ok: true, skipped: true };
    }

    const body = buildPaymentRegisteredMessage(quote, paymentAmount, balanceAfter, paymentCount);
    return sendWhatsappMessageViaDeskcomm({
        phone: quote.client_phone,
        name: getClientFullName(quote),
        body,
        idempotencySeed: `payment-registered:${quote.id}:${paymentCount}:${Math.round(paymentAmount)}`,
        logMeta: baseLogMeta,
    });
}

/**
 * Notifica por WhatsApp al marcar un pedido directo (Barriles 5L) en reparto desde /admin.
 */
export async function notifyDirectSaleDispatched(
    quote: Quote
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
    if (!quote.client_phone) return { ok: false, error: 'Sin teléfono de cliente' };

    const baseLogMeta = {
        quoteId: quote.id,
        clientId: quote.client_id,
        targetDate: quote.event_date,
        recipientEmail: quote.client_email,
        eventType: 'direct_dispatched' as const,
        source: 'auto' as const,
    };

    const settings = await getWhatsappNotificationSettings();
    if (!settings.enabled || !settings.directDispatched) {
        await logWhatsappNotification({
            ...baseLogMeta,
            recipientPhone: quote.client_phone,
            recipientName: getClientFullName(quote),
            status: 'skipped',
            error: 'Desactivado en configuración de WhatsApp',
        });
        return { ok: true, skipped: true };
    }

    const body = buildDirectDispatchedMessage(quote);
    return sendWhatsappMessageViaDeskcomm({
        phone: quote.client_phone,
        name: getClientFullName(quote),
        body,
        idempotencySeed: `direct-dispatched:${quote.id}:${quote.dispatch_tracking_number || 'own'}`,
        logMeta: baseLogMeta,
    });
}

/**
 * Envía un recordatorio (cron o lote manual desde /admin/reminders) por WhatsApp vía DeskcommCRM.
 * Registra una única entrada completa en `reminder_logs` (sin duplicar).
 */
export async function sendReminderWhatsappViaDeskcomm(params: {
    quoteId: string;
    clientId?: string | null;
    templateId?: string | null;
    templateName?: string | null;
    trigger?: string | null;
    targetDate?: string | null;
    recipientEmail?: string | null;
    phone: string;
    name: string;
    body: string;
    mediaUrl?: string | null;
    idempotencySeed: string;
    source: 'cron' | 'manual';
}): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
    const logFields = {
        quoteId: params.quoteId,
        clientId: params.clientId ?? null,
        templateId: params.templateId ?? null,
        templateName: params.templateName ?? null,
        trigger: params.trigger ?? null,
        targetDate: params.targetDate ?? null,
        recipientEmail: params.recipientEmail ?? null,
        eventType: (params.source === 'cron' ? 'reminder_auto' : 'reminder_manual') as WhatsappEventType,
        source: params.source,
    };

    if (params.source === 'cron') {
        const settings = await getWhatsappNotificationSettings();
        if (!settings.enabled) {
            const error = 'Notificaciones WhatsApp pausadas (interruptor maestro)';
            await logWhatsappNotification({
                ...logFields,
                recipientPhone: params.phone,
                recipientName: params.name,
                messagePreview: params.body,
                status: 'skipped',
                error,
            });
            return { ok: false, skipped: true, error };
        }
    }

    return sendWhatsappMessageViaDeskcomm({
        phone: params.phone,
        name: params.name,
        body: params.body,
        idempotencySeed: params.idempotencySeed,
        logMeta: logFields,
    });
}

/** Envío de prueba desde /admin/whatsapp. */
export async function sendTestWhatsappViaDeskcomm(
    phone: string,
    customMessage?: string,
    mediaUrl?: string | null
): Promise<{ ok: boolean; error?: string }> {
    const body =
        customMessage?.trim() ||
        '✅ *Prueba de notificación Cocktails on Tap*\nEste mensaje confirma que el envío automático desde tu panel /admin hacia WhatsApp está operativo.';

    return sendWhatsappMessageViaDeskcomm({
        phone,
        name: 'Prueba Admin',
        body,
        mediaUrl,
        idempotencySeed: `test-wa:${phone}:${Date.now()}`,
        logMeta: { quoteId: null, eventType: 'test', source: 'manual' },
    });
}

export type ResendQuoteWhatsappMode = 'auto' | 'quote' | 'confirmed' | 'payment' | 'dispatch';

/**
 * Reenvío manual explícito desde /admin/quotes/[id] o desde el historial /admin/whatsapp.
 * Ignora el bloqueo de interruptores automáticos (es acción humana explícita) y usa semilla fresca.
 */
export async function resendQuoteWhatsapp(
    quote: QuoteWithOptionalItems,
    mode: ResendQuoteWhatsappMode = 'auto'
): Promise<{ ok: boolean; sentKind?: string; error?: string }> {
    if (!quote.client_phone) {
        return { ok: false, error: 'El cliente no tiene número de teléfono registrado.' };
    }

    const isDirect = quote.service_type === 'direct' || quote.dispenser === 'desechable';
    const payments = Array.isArray(quote.payments) ? quote.payments : [];
    const lastPayment = payments.length > 0 ? payments[payments.length - 1] : null;
    const balance = getQuoteBalance(quote);

    let effectiveMode: Exclude<ResendQuoteWhatsappMode, 'auto'>;
    if (mode !== 'auto') {
        effectiveMode = mode;
    } else if (isDirect && quote.status === 'in_delivery') {
        effectiveMode = 'dispatch';
    } else if (lastPayment && balance <= 0) {
        effectiveMode = 'payment';
    } else if (!isDirect && quote.status === 'confirmed') {
        effectiveMode = 'confirmed';
    } else if (lastPayment) {
        effectiveMode = 'payment';
    } else {
        effectiveMode = 'quote';
    }

    const manualLogMeta = {
        quoteId: quote.id,
        clientId: quote.client_id,
        targetDate: quote.event_date,
        recipientEmail: quote.client_email,
        eventType: 'manual_resend' as const,
        source: 'manual' as const,
    };

    if (effectiveMode === 'confirmed' && !isDirect) {
        const res = await sendEventConfirmedBubbles({
            quote,
            idempotencyPrefix: `manual-resend:${quote.id}:${effectiveMode}:${Date.now()}`,
            logMeta: manualLogMeta,
        });
        return { ...res, sentKind: 'confirmación de reserva' };
    }

    let body = '';
    let sentKind = 'cotización';
    if (effectiveMode === 'dispatch') {
        body = buildDirectDispatchedMessage(quote);
        sentKind = 'aviso de despacho';
    } else if (effectiveMode === 'payment') {
        if (!lastPayment) {
            return { ok: false, error: 'Esta cotización aún no tiene pagos registrados para reenviar.' };
        }
        body = buildPaymentRegisteredMessage(
            quote,
            Number(lastPayment.amount) || 0,
            balance,
            payments.length
        );
        sentKind = 'comprobante de pago';
    } else {
        body = buildQuoteCreatedMessage(quote);
        sentKind = isDirect ? 'resumen de pedido' : 'cotización';
    }

    const res = await sendWhatsappMessageViaDeskcomm({
        phone: quote.client_phone,
        name: getClientFullName(quote),
        body,
        idempotencySeed: `manual-resend:${quote.id}:${effectiveMode}:${Date.now()}`,
        logMeta: manualLogMeta,
    });

    return { ...res, sentKind };
}
