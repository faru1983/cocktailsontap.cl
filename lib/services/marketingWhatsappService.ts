/**
 * Servicio server-side para Campañas WhatsApp por goteo seguro,
 * Configuración de Seguridad anti-bloqueo y Plantillas de Marketing.
 */

import { PROJECT_TIMEZONE } from '@/lib/config';
import { normalizePhoneE164 } from '@/lib/phone';
import { createServerClient } from '@/lib/supabaseServer';
import { sendWhatsappMessageViaDeskcomm } from '@/lib/services/deskcommService';
import {
    isMailrelayConfigured,
    listSentCampaignUniqueClickEmails,
    listSentCampaignUniqueImpressionEmails,
} from '@/lib/services/mailrelayService';
import type { MarketingSegmentKey } from '@/lib/services/marketingAudienceService';

export interface MarketingWaSafetyConfig {
    dailyCampaignLimit: number;
    globalDailyReserveForPipe: number;
    messagesPerBatch: number;
    windowStartHour: number;
    windowEndHour: number;
    allowSundays: boolean;
    allowLostAudience: boolean;
    handoffToHumanOnSend: boolean;
}

export const DEFAULT_WA_SAFETY_CONFIG: MarketingWaSafetyConfig = {
    dailyCampaignLimit: 30,
    globalDailyReserveForPipe: 60,
    messagesPerBatch: 2,
    windowStartHour: 11,
    windowEndHour: 19,
    allowSundays: false,
    allowLostAudience: false,
    handoffToHumanOnSend: true,
};

export const DESKCOMM_GLOBAL_DAILY_CAP = 250;
const SAFETY_SETTINGS_KEY = 'marketing_wa_safety_config';
const SAFETY_SETTINGS_CATEGORY = 'marketing';

export type MarketingTemplateChannel = 'email' | 'whatsapp' | 'both';

export interface MarketingTemplate {
    id: string;
    name: string;
    channel: MarketingTemplateChannel;
    subject: string | null;
    preview_text: string | null;
    email_title: string | null;
    email_subtitle: string | null;
    email_body: string | null;
    email_hero_url: string | null;
    email_cta_label: string | null;
    email_cta_url: string | null;
    include_whatsapp_button: boolean;
    wa_body: string | null;
    wa_media_url: string | null;
    created_at: string;
    updated_at: string;
}

export type WaCampaignStatus = 'running' | 'paused' | 'completed' | 'cancelled';

export interface MarketingWaCampaign {
    id: string;
    name: string;
    segment_keys: MarketingSegmentKey[];
    message_template: string;
    wa_media_url: string | null;
    status: WaCampaignStatus;
    total_count: number;
    sent_count: number;
    failed_count: number;
    skipped_count: number;
    daily_limit_snapshot: number;
    created_at: string;
    started_at: string | null;
    finished_at: string | null;
}

export interface WaRecipient {
    clientId: string;
    phone: string;
    email: string | null;
    firstName: string;
    fullName: string;
}

export interface WaCampaignExclusionsInput {
    emailCampaignId?: number | null;
    excludeEmailClicks?: boolean;
    excludeEmailOpens?: boolean;
    excludeQuotedOrBoughtSince?: string | null;
    manualExcludeText?: string | null;
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
}

export function normalizeSafetyConfig(raw: Partial<MarketingWaSafetyConfig>): MarketingWaSafetyConfig {
    const startHour = clampInt(raw.windowStartHour, 8, 20, DEFAULT_WA_SAFETY_CONFIG.windowStartHour);
    const endHour = clampInt(
        raw.windowEndHour,
        Math.min(22, startHour + 1),
        22,
        DEFAULT_WA_SAFETY_CONFIG.windowEndHour
    );

    return {
        dailyCampaignLimit: clampInt(
            raw.dailyCampaignLimit,
            5,
            120,
            DEFAULT_WA_SAFETY_CONFIG.dailyCampaignLimit
        ),
        globalDailyReserveForPipe: clampInt(
            raw.globalDailyReserveForPipe,
            20,
            200,
            DEFAULT_WA_SAFETY_CONFIG.globalDailyReserveForPipe
        ),
        messagesPerBatch: clampInt(
            raw.messagesPerBatch,
            1,
            5,
            DEFAULT_WA_SAFETY_CONFIG.messagesPerBatch
        ),
        windowStartHour: startHour,
        windowEndHour: endHour,
        allowSundays:
            typeof raw.allowSundays === 'boolean'
                ? raw.allowSundays
                : DEFAULT_WA_SAFETY_CONFIG.allowSundays,
        allowLostAudience:
            typeof raw.allowLostAudience === 'boolean'
                ? raw.allowLostAudience
                : DEFAULT_WA_SAFETY_CONFIG.allowLostAudience,
        handoffToHumanOnSend:
            typeof raw.handoffToHumanOnSend === 'boolean'
                ? raw.handoffToHumanOnSend
                : DEFAULT_WA_SAFETY_CONFIG.handoffToHumanOnSend,
    };
}

export async function getMarketingWaSafetyConfig(): Promise<MarketingWaSafetyConfig> {
    const db = createServerClient();
    const { data, error } = await db
        .from('site_settings')
        .select('value')
        .eq('key', SAFETY_SETTINGS_KEY)
        .maybeSingle();

    if (error || !data?.value) return DEFAULT_WA_SAFETY_CONFIG;
    try {
        return normalizeSafetyConfig(JSON.parse(data.value));
    } catch {
        return DEFAULT_WA_SAFETY_CONFIG;
    }
}

export async function saveMarketingWaSafetyConfig(
    input: Partial<MarketingWaSafetyConfig>
): Promise<MarketingWaSafetyConfig> {
    const normalized = normalizeSafetyConfig(input);
    const db = createServerClient();
    const { error } = await db.from('site_settings').upsert(
        {
            key: SAFETY_SETTINGS_KEY,
            category: SAFETY_SETTINGS_CATEGORY,
            value: JSON.stringify(normalized),
            is_active: true,
            description: 'Reglas de seguridad anti-bloqueo para campañas WhatsApp',
        },
        { onConflict: 'key' }
    );
    if (error) {
        throw new Error(`Error guardando configuración de seguridad: ${error.message}`);
    }
    return normalized;
}

// -----------------------------------------------------------------------------
// Plantillas de Marketing (Email / WhatsApp / Ambos)
// -----------------------------------------------------------------------------

export async function listMarketingTemplates(): Promise<MarketingTemplate[]> {
    const db = createServerClient();
    const { data, error } = await db
        .from('marketing_templates')
        .select('*')
        .order('updated_at', { ascending: false });

    if (error) {
        console.error('Error listando marketing_templates:', error);
        return [];
    }
    return (data || []) as MarketingTemplate[];
}

export async function saveMarketingTemplate(input: {
    id?: string | null;
    name: string;
    channel: MarketingTemplateChannel;
    subject?: string | null;
    preview_text?: string | null;
    email_title?: string | null;
    email_subtitle?: string | null;
    email_body?: string | null;
    email_hero_url?: string | null;
    email_cta_label?: string | null;
    email_cta_url?: string | null;
    include_whatsapp_button?: boolean;
    wa_body?: string | null;
    wa_media_url?: string | null;
}): Promise<MarketingTemplate> {
    const db = createServerClient();
    const payload = {
        name: input.name.trim(),
        channel: input.channel,
        subject: input.subject?.trim() || null,
        preview_text: input.preview_text?.trim() || null,
        email_title: input.email_title?.trim() || null,
        email_subtitle: input.email_subtitle?.trim() || null,
        email_body: input.email_body?.trim() || null,
        email_hero_url: input.email_hero_url?.trim() || null,
        email_cta_label: input.email_cta_label?.trim() || null,
        email_cta_url: input.email_cta_url?.trim() || null,
        include_whatsapp_button: input.include_whatsapp_button ?? true,
        wa_body: input.wa_body?.trim() || null,
        wa_media_url: input.wa_media_url?.trim() || null,
        updated_at: new Date().toISOString(),
    };

    if (input.id) {
        const { data, error } = await db
            .from('marketing_templates')
            .update(payload)
            .eq('id', input.id)
            .select('*')
            .single();
        if (error) throw new Error(`Error actualizando plantilla: ${error.message}`);
        return data as MarketingTemplate;
    }

    const { data, error } = await db
        .from('marketing_templates')
        .insert(payload)
        .select('*')
        .single();
    if (error) throw new Error(`Error creando plantilla: ${error.message}`);
    return data as MarketingTemplate;
}

export async function deleteMarketingTemplate(id: string): Promise<void> {
    const db = createServerClient();
    const { error } = await db.from('marketing_templates').delete().eq('id', id);
    if (error) throw new Error(`Error eliminando plantilla: ${error.message}`);
}

// -----------------------------------------------------------------------------
// Audiencias WhatsApp desde Supabase
// -----------------------------------------------------------------------------

export async function computeWhatsappSegments(): Promise<{
    segments: Record<MarketingSegmentKey, WaRecipient[]>;
    suppressedPhonesCount: number;
}> {
    const db = createServerClient();
    const [clientsRes, quotesRes, suppressionsRes] = await Promise.all([
        db
            .from('clients')
            .select('id, first_name, last_name, email, phone, lifecycle_stage')
            .is('merged_into_id', null)
            .not('phone', 'is', null),
        db
            .from('quotes')
            .select('client_id, service_type, status')
            .not('client_id', 'is', null),
        db.from('reminder_suppressions').select('phone').not('phone', 'is', null),
    ]);

    if (clientsRes.error) {
        throw new Error(`Error leyendo teléfonos de clientes: ${clientsRes.error.message}`);
    }
    if (quotesRes.error) {
        throw new Error(`Error leyendo cotizaciones: ${quotesRes.error.message}`);
    }

    const suppressedPhones = new Set<string>();
    for (const row of suppressionsRes.data || []) {
        const ph = normalizePhoneE164(row.phone);
        if (ph) suppressedPhones.add(ph);
    }

    const clientQuoteFlags = new Map<string, { boughtEvent: boolean; boughtDirect: boolean }>();
    for (const q of quotesRes.data || []) {
        if (!q.client_id) continue;
        const curr = clientQuoteFlags.get(q.client_id) || {
            boughtEvent: false,
            boughtDirect: false,
        };
        if (q.service_type === 'event' && (q.status === 'confirmed' || q.status === 'completed')) {
            curr.boughtEvent = true;
        }
        if (
            q.service_type === 'direct' &&
            (q.status === 'confirmed' || q.status === 'in_delivery' || q.status === 'completed')
        ) {
            curr.boughtDirect = true;
        }
        clientQuoteFlags.set(q.client_id, curr);
    }

    const byKey: Record<MarketingSegmentKey, Map<string, WaRecipient>> = {
        all_customers: new Map(),
        event_customers: new Map(),
        direct_customers: new Map(),
        engaged: new Map(),
        lost: new Map(),
    };

    for (const c of clientsRes.data || []) {
        const phone = normalizePhoneE164(c.phone);
        if (!phone || suppressedPhones.has(phone)) continue;

        const firstName = (c.first_name || '').trim() || 'hola';
        const fullName = [c.first_name, c.last_name].filter(Boolean).join(' ').trim() || firstName;
        const rec: WaRecipient = {
            clientId: c.id,
            phone,
            email: c.email ? c.email.trim().toLowerCase() : null,
            firstName,
            fullName,
        };

        if (c.lifecycle_stage === 'customer') {
            byKey.all_customers.set(phone, rec);
            const flags = clientQuoteFlags.get(c.id);
            if (flags?.boughtEvent) byKey.event_customers.set(phone, rec);
            if (flags?.boughtDirect) byKey.direct_customers.set(phone, rec);
        } else if (c.lifecycle_stage === 'engaged') {
            byKey.engaged.set(phone, rec);
        } else if (c.lifecycle_stage === 'lost') {
            byKey.lost.set(phone, rec);
        }
    }

    return {
        segments: {
            all_customers: Array.from(byKey.all_customers.values()),
            event_customers: Array.from(byKey.event_customers.values()),
            direct_customers: Array.from(byKey.direct_customers.values()),
            engaged: Array.from(byKey.engaged.values()),
            lost: Array.from(byKey.lost.values()),
        },
        suppressedPhonesCount: suppressedPhones.size,
    };
}

export function renderWhatsappCampaignMessage(
    template: string,
    recipient: { firstName: string; fullName: string }
): string {
    return template
        .replace(/\{\{\s*nombre\s*\}\}/gi, recipient.firstName)
        .replace(/\{\{\s*primer_nombre\s*\}\}/gi, recipient.firstName)
        .replace(/\{\{\s*nombre_completo\s*\}\}/gi, recipient.fullName);
}

// -----------------------------------------------------------------------------
// Cola y Procesamiento por Goteo Seguro
// -----------------------------------------------------------------------------

export async function listWhatsappCampaigns(): Promise<MarketingWaCampaign[]> {
    const db = createServerClient();
    const { data, error } = await db
        .from('marketing_wa_campaigns')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(25);

    if (error) {
        console.error('Error listando marketing_wa_campaigns:', error);
        return [];
    }
    return (data || []) as MarketingWaCampaign[];
}

export async function resolveWhatsappRecipientsWithExclusions(
    segmentKeys: MarketingSegmentKey[],
    exclusions?: WaCampaignExclusionsInput
): Promise<{
    included: WaRecipient[];
    totalBeforeExclusions: number;
    excludedCount: number;
}> {
    const { segments } = await computeWhatsappSegments();
    const uniqueRecipients = new Map<string, WaRecipient>();
    for (const key of segmentKeys) {
        for (const r of segments[key] || []) {
            if (!uniqueRecipients.has(r.phone)) {
                uniqueRecipients.set(r.phone, r);
            }
        }
    }

    const allRecipients = Array.from(uniqueRecipients.values());
    if (!exclusions) {
        return {
            included: allRecipients,
            totalBeforeExclusions: allRecipients.length,
            excludedCount: 0,
        };
    }

    const excludedEmails = new Set<string>();
    const excludedPhones = new Set<string>();
    const excludedClientIds = new Set<string>();

    // 1. Exclusiones desde campaña Email anterior en Mailrelay
    if (exclusions.emailCampaignId && isMailrelayConfigured().configured) {
        const tasks: Promise<string[]>[] = [];
        if (exclusions.excludeEmailClicks) {
            tasks.push(listSentCampaignUniqueClickEmails(exclusions.emailCampaignId));
        }
        if (exclusions.excludeEmailOpens) {
            tasks.push(listSentCampaignUniqueImpressionEmails(exclusions.emailCampaignId));
        }
        if (tasks.length > 0) {
            const results = await Promise.all(tasks);
            for (const list of results) {
                for (const em of list) excludedEmails.add(em);
            }
        }
    }

    // 2. Exclusión de quienes cotizaron o compraron desde cierta fecha
    if (exclusions.excludeQuotedOrBoughtSince) {
        const db = createServerClient();
        const { data: recentQuotes } = await db
            .from('quotes')
            .select('client_id')
            .gte('created_at', exclusions.excludeQuotedOrBoughtSince)
            .not('client_id', 'is', null);
        for (const q of recentQuotes || []) {
            if (q.client_id) excludedClientIds.add(q.client_id);
        }
    }

    // 3. Exclusiones manuales (correos o teléfonos pegados por el usuario)
    if (exclusions.manualExcludeText?.trim()) {
        const tokens = exclusions.manualExcludeText
            .split(/[\s,;]+/)
            .map((t) => t.trim())
            .filter(Boolean);
        for (const token of tokens) {
            if (token.includes('@')) {
                excludedEmails.add(token.toLowerCase());
            } else {
                const ph = normalizePhoneE164(token);
                if (ph) excludedPhones.add(ph);
            }
        }
    }

    const included = allRecipients.filter((r) => {
        if (excludedClientIds.has(r.clientId)) return false;
        if (excludedPhones.has(r.phone)) return false;
        if (r.email && excludedEmails.has(r.email)) return false;
        return true;
    });

    return {
        included,
        totalBeforeExclusions: allRecipients.length,
        excludedCount: allRecipients.length - included.length,
    };
}

export async function enqueueWhatsappCampaign(params: {
    name: string;
    segmentKeys: MarketingSegmentKey[];
    messageTemplate: string;
    mediaUrl?: string | null;
    exclusions?: WaCampaignExclusionsInput;
}): Promise<{ campaign: MarketingWaCampaign; excludedCount: number }> {
    const safety = await getMarketingWaSafetyConfig();
    if (params.segmentKeys.includes('lost') && !safety.allowLostAudience) {
        throw new Error(
            'El envío por WhatsApp al segmento Perdidos está bloqueado en Seguridad WA. Actívalo explícitamente en Seguridad WA si deseas asumir el riesgo.'
        );
    }

    const { included: list, excludedCount } = await resolveWhatsappRecipientsWithExclusions(
        params.segmentKeys,
        params.exclusions
    );
    if (list.length === 0) {
        throw new Error(
            'No quedaron destinatarios tras aplicar los filtros y exclusiones seleccionadas.'
        );
    }

    const cleanMediaUrl = params.mediaUrl?.trim() || null;
    const db = createServerClient();
    const { data: campaign, error: campError } = await db
        .from('marketing_wa_campaigns')
        .insert({
            name: params.name.trim(),
            segment_keys: params.segmentKeys,
            message_template: params.messageTemplate.trim(),
            wa_media_url: cleanMediaUrl,
            status: 'running',
            total_count: list.length,
            daily_limit_snapshot: safety.dailyCampaignLimit,
        })
        .select('*')
        .single();

    if (campError || !campaign) {
        throw new Error(`Error creando campaña WhatsApp: ${campError?.message || 'sin datos'}`);
    }

    const rows = list.map((r) => ({
        campaign_id: campaign.id,
        client_id: r.clientId,
        phone: r.phone,
        recipient_name: r.fullName,
        rendered_message: renderWhatsappCampaignMessage(params.messageTemplate, r),
        media_url: cleanMediaUrl,
        status: 'pending',
    }));

    // Insertar en bloques de 500 por seguridad
    for (let i = 0; i < rows.length; i += 500) {
        const chunk = rows.slice(i, i + 500);
        const { error: qErr } = await db.from('marketing_wa_queue').insert(chunk);
        if (qErr) {
            throw new Error(`Error encolando destinatarios WhatsApp: ${qErr.message}`);
        }
    }

    return { campaign: campaign as MarketingWaCampaign, excludedCount };
}

export async function updateWhatsappCampaignStatus(
    campaignId: string,
    nextStatus: 'running' | 'paused' | 'cancelled'
): Promise<void> {
    const db = createServerClient();
    const updateData: Record<string, unknown> = { status: nextStatus };
    if (nextStatus === 'cancelled') {
        updateData.finished_at = new Date().toISOString();
    }
    const { error } = await db
        .from('marketing_wa_campaigns')
        .update(updateData)
        .eq('id', campaignId);
    if (error) {
        throw new Error(`Error actualizando campaña WhatsApp: ${error.message}`);
    }
}

function getSantiagoClock(): { hour: number; isSunday: boolean; startOfDayIso: string } {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: PROJECT_TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        weekday: 'short',
        hourCycle: 'h23',
    }).formatToParts(now);

    const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
    const y = get('year');
    const m = get('month');
    const d = get('day');
    const hour = Number(get('hour'));
    const weekday = get('weekday').toLowerCase();

    // Calcular inicio del día en Santiago en UTC aproximado seguro (00:00 CL -> +3h/+4h UTC)
    const midnightGuess = new Date(`${y}-${m}-${d}T00:00:00-03:00`);
    return {
        hour: Number.isFinite(hour) ? hour : 12,
        isSunday: weekday.startsWith('sun'),
        startOfDayIso: midnightGuess.toISOString(),
    };
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Procesa un lote pequeño de la campaña WhatsApp activa respetando ventana horaria y topes.
 * Diseñado para terminar en <50ms si no hay campañas activas.
 */
export async function processWhatsappMarketingQueue(options?: {
    ignoreSchedule?: boolean;
}): Promise<{
    idle?: boolean;
    reason?: string;
    campaignId?: string;
    sent: number;
    failed: number;
    skipped: number;
    completed?: boolean;
}> {
    const db = createServerClient();

    // 1. Consulta mínima para salir al instante si no hay ninguna campaña running
    const { data: campaign, error: campErr } = await db
        .from('marketing_wa_campaigns')
        .select('*')
        .eq('status', 'running')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

    if (campErr || !campaign) {
        return { idle: true, sent: 0, failed: 0, skipped: 0 };
    }

    const safety = await getMarketingWaSafetyConfig();
    const clock = getSantiagoClock();

    if (!options?.ignoreSchedule) {
        if (clock.isSunday && !safety.allowSundays) {
            return {
                idle: true,
                reason: 'Domingos deshabilitados en Seguridad WA',
                campaignId: campaign.id,
                sent: 0,
                failed: 0,
                skipped: 0,
            };
        }
        if (clock.hour < safety.windowStartHour || clock.hour >= safety.windowEndHour) {
            return {
                idle: true,
                reason: `Fuera de ventana horaria (${safety.windowStartHour}:00–${safety.windowEndHour}:00 Chile)`,
                campaignId: campaign.id,
                sent: 0,
                failed: 0,
                skipped: 0,
            };
        }
    }

    // 2. Verificar topes diarios (campaña + global DeskcommCRM)
    const [campaignTodayRes, globalTodayRes, suppressionsRes] = await Promise.all([
        db
            .from('marketing_wa_queue')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'sent')
            .gte('sent_at', clock.startOfDayIso),
        db
            .from('reminder_logs')
            .select('id', { count: 'exact', head: true })
            .eq('channel', 'whatsapp')
            .eq('status', 'sent')
            .gte('sent_at', clock.startOfDayIso),
        db.from('reminder_suppressions').select('phone').not('phone', 'is', null),
    ]);

    const campaignSentToday = campaignTodayRes.count || 0;
    const globalWaSentToday = globalTodayRes.count || 0;
    const maxGlobalAllowed = Math.max(0, DESKCOMM_GLOBAL_DAILY_CAP - safety.globalDailyReserveForPipe);

    const remainingCampaignQuota = Math.max(0, safety.dailyCampaignLimit - campaignSentToday);
    const remainingGlobalQuota = Math.max(0, maxGlobalAllowed - globalWaSentToday);
    const allowedThisRun = Math.min(
        safety.messagesPerBatch,
        remainingCampaignQuota,
        remainingGlobalQuota
    );

    if (allowedThisRun <= 0) {
        return {
            idle: true,
            reason:
                remainingCampaignQuota <= 0
                    ? `Tope diario de campaña alcanzado (${safety.dailyCampaignLimit}/día)`
                    : `Reserva diaria para Pipe alcanzada (máx. ${maxGlobalAllowed}/${DESKCOMM_GLOBAL_DAILY_CAP})`,
            campaignId: campaign.id,
            sent: 0,
            failed: 0,
            skipped: 0,
        };
    }

    const suppressedSet = new Set<string>();
    for (const row of suppressionsRes.data || []) {
        const ph = normalizePhoneE164(row.phone);
        if (ph) suppressedSet.add(ph);
    }

    const { data: pendingItems, error: qErr } = await db
        .from('marketing_wa_queue')
        .select('*')
        .eq('campaign_id', campaign.id)
        .eq('status', 'pending')
        .order('created_at', { ascending: true })
        .limit(allowedThisRun);

    if (qErr || !pendingItems || pendingItems.length === 0) {
        await db
            .from('marketing_wa_campaigns')
            .update({ status: 'completed', finished_at: new Date().toISOString() })
            .eq('id', campaign.id);
        return { campaignId: campaign.id, sent: 0, failed: 0, skipped: 0, completed: true };
    }

    let sent = 0;
    let failed = 0;
    let skipped = 0;

    for (let i = 0; i < pendingItems.length; i++) {
        const item = pendingItems[i];
        if (i > 0) {
            // Pausa humana breve entre mensajes del mismo lote (2.5s - 4.5s)
            await sleep(2500 + Math.floor(Math.random() * 2000));
        }

        const normPhone = normalizePhoneE164(item.phone);
        if (!normPhone || suppressedSet.has(normPhone)) {
            await db
                .from('marketing_wa_queue')
                .update({
                    status: 'skipped',
                    error_message: 'Teléfono en lista de omitidos o inválido',
                })
                .eq('id', item.id);
            skipped++;
            continue;
        }

        const res = await sendWhatsappMessageViaDeskcomm({
            phone: normPhone,
            name: item.recipient_name,
            body: item.rendered_message,
            mediaUrl: item.media_url || campaign.wa_media_url || null,
            idempotencySeed: `mkt-wa:${campaign.id}:${item.id}`,
            handoffToHuman: safety.handoffToHumanOnSend,
            logMeta: {
                clientId: item.client_id,
                templateName: `Marketing WA: ${campaign.name}`,
                eventType: 'reminder_manual',
                source: 'cron',
            },
        });

        if (res.ok) {
            await db
                .from('marketing_wa_queue')
                .update({
                    status: 'sent',
                    sent_at: new Date().toISOString(),
                    error_message: null,
                })
                .eq('id', item.id);
            sent++;
        } else {
            await db
                .from('marketing_wa_queue')
                .update({
                    status: 'failed',
                    error_message: res.error || 'Error enviando por DeskcommCRM',
                })
                .eq('id', item.id);
            failed++;
        }
    }

    // Recalcular contadores reales de la campaña
    const [sentRes, failRes, skipRes, pendRes] = await Promise.all([
        db
            .from('marketing_wa_queue')
            .select('id', { count: 'exact', head: true })
            .eq('campaign_id', campaign.id)
            .eq('status', 'sent'),
        db
            .from('marketing_wa_queue')
            .select('id', { count: 'exact', head: true })
            .eq('campaign_id', campaign.id)
            .eq('status', 'failed'),
        db
            .from('marketing_wa_queue')
            .select('id', { count: 'exact', head: true })
            .eq('campaign_id', campaign.id)
            .eq('status', 'skipped'),
        db
            .from('marketing_wa_queue')
            .select('id', { count: 'exact', head: true })
            .eq('campaign_id', campaign.id)
            .eq('status', 'pending'),
    ]);

    const remainingPending = pendRes.count || 0;
    const isCompleted = remainingPending === 0;

    await db
        .from('marketing_wa_campaigns')
        .update({
            sent_count: sentRes.count || 0,
            failed_count: failRes.count || 0,
            skipped_count: skipRes.count || 0,
            ...(isCompleted
                ? { status: 'completed', finished_at: new Date().toISOString() }
                : {}),
        })
        .eq('id', campaign.id);

    return {
        campaignId: campaign.id,
        sent,
        failed,
        skipped,
        completed: isCompleted,
    };
}
