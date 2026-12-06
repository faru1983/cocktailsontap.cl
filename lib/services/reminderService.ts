/**
 * Recordatorios: plantillas, audiencias (draft / aniversario), omitidos (email/teléfono),
 * auto-cancelación opcional de drafts vencidos, envío Email/WhatsApp y cron diario.
 */
import { createServerClient } from '@/lib/supabaseServer';
import { PROJECT_TIMEZONE, SITE_URL, WHATSAPP_LABEL, WHATSAPP_URL } from '@/lib/config';
import { formatCurrency, VERCEL_REMINDERS_CRON_UTC_HOUR, escapeHtml } from '@/lib/utils';
import { normalizePhoneE164 } from '@/lib/phone';
import { SettingsService } from '@/lib/services/settingsService';
import { applyReminderBoldMarkup } from '@/lib/reminderMarkup';
import {
    sendReminderWhatsappViaDeskcomm,
    sendWhatsappMessageViaDeskcomm,
} from '@/lib/services/deskcommService';
import { sendAndLogEmail } from '@/lib/services/emailService';
import {
    clearNotificationLogs,
    insertNotificationLog,
    listNotificationLogs,
    type NotificationLogRow,
    type NotificationLogSource,
} from '@/lib/services/notificationLogService';

export type ReminderTrigger = 'draft_event' | 'anniversary_event' | 'anniversary_direct';
export type ReminderAutoChannel = 'email' | 'whatsapp' | 'both';
export type ReminderLogRow = NotificationLogRow;

export interface ReminderTemplate {
    id: string;
    name: string;
    subject: string | null;
    content: string;
    type: string;
    trigger: ReminderTrigger;
    auto_enabled: boolean;
    days_before: number;
    auto_channel: string;
}

export interface ReminderSuppression {
    id: string;
    email: string | null;
    phone: string | null;
    note: string | null;
    created_at: string;
}

export interface ReminderCronSettings {
    enabled: boolean;
    hour: number;
    lastRunAt: string;
    lastRunSummary: string;
    minDraftAgeDays: number;
    autoCancelExpiredEnabled: boolean;
    autoCancelAfterDays: number;
}

export interface ReminderCandidate {
    quoteId: string;
    clientId: string | null;
    email: string | null;
    phone: string | null;
    name: string;
    firstName: string;
    lastName: string;
    eventDate: string;
    totalPrice: number;
    token: string | null;
    targetDate: string;
    template: ReminderTemplate;
}

export interface ReminderJobSummary {
    ran: boolean;
    reason?: string;
    sent: number;
    failed: number;
    skipped: number;
    processed: number;
    cancelledExpired: number;
    at: string;
}

type QuoteRow = {
    id: string;
    client_id: string | null;
    client_name: string;
    client_lastname: string | null;
    client_email: string | null;
    client_phone: string | null;
    event_date: string;
    total_price: number;
    token: string;
    status: string;
    service_type: string | null;
    dispenser: string | null;
};

/** Días hacia atrás para recuperar un cron que no-op o falló (Hobby = 1 disparo/día). */
const CRON_CATCHUP_DAYS = 1;

/** Default de antigüedad mínima (en días) de una cotización draft antes de enviar recordatorios automáticos. */
export const DEFAULT_MIN_DRAFT_AGE_DAYS = 2;

/** Normaliza email para omitidos / dedup. */
export function normalizeReminderEmail(email: string | null | undefined): string {
    return (email || '').trim().toLowerCase();
}

/** Normaliza teléfono E.164 para omitidos / envíos. */
export function normalizeReminderPhone(phone: string | null | undefined): string {
    return normalizePhoneE164(phone || '') || '';
}

/** Fecha calendario YYYY-MM-DD en America/Santiago. */
export function todayYmdInSantiago(now = new Date()): string {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: PROJECT_TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
    return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Hora 0–23 en America/Santiago. */
export function hourInSantiago(now = new Date()): number {
    const hour = new Intl.DateTimeFormat('en-GB', {
        timeZone: PROJECT_TIMEZONE,
        hour: '2-digit',
        hourCycle: 'h23',
    })
        .formatToParts(now)
        .find((p) => p.type === 'hour')?.value;
    return Number(hour ?? 0);
}

/**
 * Hobby: 1 cron/día. El UTC vive en VERCEL_REMINDERS_CRON_UTC_HOUR (vercel.json).
 * No exigir igualdad con reminders_cron_hour: el DST Chile (9 vs 10) no debe no-op el disparo.
 */
export function isVercelDailyCronSlot(now = new Date()): boolean {
    return now.getUTCHours() === VERCEL_REMINDERS_CRON_UTC_HOUR;
}

/** Suma/resta días a una fecha YYYY-MM-DD (calendario, sin TZ). */
export function shiftYmd(ymd: string, days: number): string {
    const [y, m, d] = ymd.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() + days);
    return dt.toISOString().slice(0, 10);
}

/** Fecha larga en español para emails/WhatsApp. */
function formatEventDateLong(ymd: string): string {
    return new Date(ymd + 'T12:00:00').toLocaleDateString('es-CL', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
    });
}

function displayName(q: Pick<QuoteRow, 'client_name' | 'client_lastname'>): string {
    return [q.client_name, q.client_lastname].filter(Boolean).join(' ').trim() || 'Cliente';
}

function firstNameOnly(q: Pick<QuoteRow, 'client_name'>): string {
    return (q.client_name || '').trim() || 'Cliente';
}

function lastNameOnly(q: Pick<QuoteRow, 'client_lastname'>): string {
    return (q.client_lastname || '').trim();
}

function isEventQuote(q: Pick<QuoteRow, 'service_type' | 'dispenser'>): boolean {
    if (q.service_type === 'event') return true;
    if (q.service_type === 'direct') return false;
    return q.dispenser === 'portatil' || q.dispenser === 'muro';
}

function isDirectQuote(q: Pick<QuoteRow, 'service_type' | 'dispenser'>): boolean {
    if (q.service_type === 'direct') return true;
    if (q.service_type === 'event') return false;
    return q.dispenser === 'desechable';
}

function isLeapYear(year: number): boolean {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Próximo aniversario (≥ 1 año después de la reserva) cuyo día de envío
 * (aniversario - daysBefore) cae en `todayYmd` o hasta CRON_CATCHUP_DAYS antes.
 */
export function anniversaryTargetIfDue(
    lastEventYmd: string,
    daysBefore: number,
    todayYmd: string
): string | null {
    const [y0, m0, d0] = lastEventYmd.split('-').map(Number);
    const todayYear = Number(todayYmd.slice(0, 4));
    const earliestSend = shiftYmd(todayYmd, -CRON_CATCHUP_DAYS);

    for (let year = Math.max(todayYear - 1, y0 + 1); year <= todayYear + 1; year++) {
        if (year <= y0) continue;
        const day = m0 === 2 && d0 === 29 && !isLeapYear(year) ? 28 : d0;
        const anniversary = `${year}-${String(m0).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const sendOn = shiftYmd(anniversary, -daysBefore);
        if (sendOn <= todayYmd && sendOn >= earliestSend) return anniversary;
    }
    return null;
}

/**
 * Fecha de aniversario (mismo mes/día) en un año dado, ≥ 1 año después de la reserva.
 */
export function anniversaryYmdInYear(lastEventYmd: string, year: number): string | null {
    const [y0, m0, d0] = lastEventYmd.split('-').map(Number);
    if (!y0 || !m0 || !d0 || year <= y0) return null;
    const day = m0 === 2 && d0 === 29 && !isLeapYear(year) ? 28 : d0;
    return `${year}-${String(m0).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export type AnniversaryPendingRow = {
    id: string;
    client_id: string | null;
    client_name: string;
    client_lastname: string | null;
    client_email: string | null;
    client_phone: string | null;
    event_date: string;
    anniversary_date: string;
    anniversary_kind: 'event' | 'direct';
    total_price: number;
    token: string | null;
    comuna_name: string | null;
    comuna_other: string | null;
    status: string;
    service_type: string | null;
    dispenser: string | null;
    reminder_logs: Array<{
        sent_at: string;
        template_id: string | null;
        template_name?: string | null;
        channel: string;
        status: string;
    }> | null;
};

/**
 * Última reserva confirmada/completada por cliente cuyo aniversario
 * cae en el mes actual o el próximo (calendario America/Santiago).
 */
export async function listAnniversaryPendings(): Promise<AnniversaryPendingRow[]> {
    const db = createServerClient();
    const today = todayYmdInSantiago();
    const ty = Number(today.slice(0, 4));
    const tm = Number(today.slice(5, 7));
    const nextMonth = tm === 12 ? 1 : tm + 1;
    const nextYear = tm === 12 ? ty + 1 : ty;

    const { data, error } = await db
        .from('quotes')
        .select(
            'id, client_id, client_name, client_lastname, client_email, client_phone, event_date, total_price, token, comuna_name, comuna_other, status, service_type, dispenser, reminder_logs(sent_at, template_id, template_name, channel, status)'
        )
        .in('status', ['confirmed', 'completed'])
        .not('event_date', 'is', null)
        .order('event_date', { ascending: false });

    if (error) {
        console.error('[reminderService] listAnniversaryPendings:', error.message);
        return [];
    }

    type Raw = AnniversaryPendingRow & {
        service_type: string | null;
        dispenser: string | null;
    };

    const latestByKey = new Map<string, Raw>();
    for (const raw of (data || []) as Raw[]) {
        const kind: 'event' | 'direct' | null = isEventQuote(raw)
            ? 'event'
            : isDirectQuote(raw)
              ? 'direct'
              : null;
        if (!kind) continue;
        const email = normalizeReminderEmail(raw.client_email);
        const key = `${kind}:` + (raw.client_id || (email ? `email:${email}` : `quote:${raw.id}`));
        if (latestByKey.has(key)) continue;
        latestByKey.set(key, { ...raw, anniversary_date: '', anniversary_kind: kind });
    }

    const out: AnniversaryPendingRow[] = [];
    for (const q of latestByKey.values()) {
        for (const year of [ty, nextYear]) {
            const ann = anniversaryYmdInYear(q.event_date, year);
            if (!ann) continue;
            const am = Number(ann.slice(5, 7));
            const ay = Number(ann.slice(0, 4));
            const inThis = ay === ty && am === tm;
            const inNext = ay === nextYear && am === nextMonth;
            if (!inThis && !inNext) continue;
            out.push({
                ...q,
                anniversary_date: ann,
                total_price: Number(q.total_price) || 0,
                reminder_logs: q.reminder_logs || null,
            });
            break;
        }
    }

    out.sort((a, b) => a.anniversary_date.localeCompare(b.anniversary_date));
    return out;
}

export async function getReminderCronSettings(): Promise<ReminderCronSettings> {
    const rows = await SettingsService.getByCategory('reminders');
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    const hour = Number(map.reminders_cron_hour ?? 9);
    const minDraftAgeRaw = Number(map.reminders_min_draft_age_days ?? DEFAULT_MIN_DRAFT_AGE_DAYS);
    const autoCancelAfterRaw = Number(map.reminders_auto_cancel_after_days ?? 1);

    return {
        enabled: String(map.reminders_cron_enabled ?? 'false') === 'true',
        hour: Number.isFinite(hour) ? Math.min(23, Math.max(0, Math.trunc(hour))) : 9,
        lastRunAt: map.reminders_last_run_at || '',
        lastRunSummary: map.reminders_last_run_summary || '',
        minDraftAgeDays: Number.isFinite(minDraftAgeRaw)
            ? Math.min(30, Math.max(0, Math.trunc(minDraftAgeRaw)))
            : DEFAULT_MIN_DRAFT_AGE_DAYS,
        autoCancelExpiredEnabled:
            String(map.reminders_auto_cancel_expired_enabled ?? 'false') === 'true',
        autoCancelAfterDays: Number.isFinite(autoCancelAfterRaw)
            ? Math.min(90, Math.max(1, Math.trunc(autoCancelAfterRaw)))
            : 1,
    };
}

async function setReminderSetting(key: string, value: string, description?: string) {
    const db = createServerClient();
    const { error } = await db.from('site_settings').upsert(
        {
            key,
            value,
            category: 'reminders',
            is_active: true,
            ...(description ? { description } : {}),
            updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
    );
    if (error) console.error(`[reminderService] setSetting ${key}:`, error.message);
}

export async function saveReminderAutomationSettings(patch: {
    enabled?: boolean;
    minDraftAgeDays?: number;
    autoCancelExpiredEnabled?: boolean;
    autoCancelAfterDays?: number;
}): Promise<{ success: boolean; settings?: ReminderCronSettings; error?: string }> {
    try {
        const tasks: Promise<void>[] = [];
        if (typeof patch.enabled === 'boolean') {
            tasks.push(
                setReminderSetting(
                    'reminders_cron_enabled',
                    patch.enabled ? 'true' : 'false',
                    'Activa el envío automático diario de recordatorios'
                )
            );
        }
        if (patch.minDraftAgeDays !== undefined) {
            const clamped = Math.min(30, Math.max(0, Math.trunc(Number(patch.minDraftAgeDays) || 0)));
            tasks.push(
                setReminderSetting(
                    'reminders_min_draft_age_days',
                    String(clamped),
                    'Días mínimos de antigüedad de un borrador antes de enviar recordatorios automáticos'
                )
            );
        }
        if (typeof patch.autoCancelExpiredEnabled === 'boolean') {
            tasks.push(
                setReminderSetting(
                    'reminders_auto_cancel_expired_enabled',
                    patch.autoCancelExpiredEnabled ? 'true' : 'false',
                    'Cancelar automáticamente cotizaciones draft cuya fecha de evento ya venció'
                )
            );
        }
        if (patch.autoCancelAfterDays !== undefined) {
            const clamped = Math.min(90, Math.max(1, Math.trunc(Number(patch.autoCancelAfterDays) || 1)));
            tasks.push(
                setReminderSetting(
                    'reminders_auto_cancel_after_days',
                    String(clamped),
                    'Días tras la fecha del evento antes de pasar un draft vencido a cancelada'
                )
            );
        }
        await Promise.all(tasks);
        const settings = await getReminderCronSettings();
        return { success: true, settings };
    } catch (err) {
        return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
}

export async function listSuppressions(): Promise<ReminderSuppression[]> {
    const db = createServerClient();
    const { data, error } = await db
        .from('reminder_suppressions')
        .select('*')
        .order('created_at', { ascending: false });
    if (error) {
        console.error('[reminderService] listSuppressions:', error.message);
        return [];
    }
    return (data || []) as ReminderSuppression[];
}

export async function getSuppressionSets(): Promise<{
    emails: Set<string>;
    phones: Set<string>;
}> {
    const rows = await listSuppressions();
    const emails = new Set<string>();
    const phones = new Set<string>();
    for (const r of rows) {
        const em = normalizeReminderEmail(r.email);
        if (em) emails.add(em);
        const ph = normalizeReminderPhone(r.phone);
        if (ph) phones.add(ph);
    }
    return { emails, phones };
}

async function alreadySent(opts: {
    templateId: string;
    targetDate: string;
    trigger: ReminderTrigger;
    channel: 'email' | 'whatsapp';
    quoteId?: string | null;
    clientId?: string | null;
}): Promise<boolean> {
    const db = createServerClient();
    let q = db
        .from('reminder_logs')
        .select('id')
        .eq('template_id', opts.templateId)
        .eq('target_date', opts.targetDate)
        .eq('channel', opts.channel)
        .eq('status', 'sent')
        .limit(1);

    if (opts.trigger === 'draft_event') {
        if (!opts.quoteId) return false;
        q = q.eq('quote_id', opts.quoteId);
    } else if (opts.clientId) {
        q = q.eq('client_id', opts.clientId);
    } else if (opts.quoteId) {
        q = q.eq('quote_id', opts.quoteId);
    } else {
        return false;
    }

    const { data } = await q;
    return (data?.length || 0) > 0;
}

function buildEmailHtml(contentHtml: string, banner?: string): string {
    return `<div style="font-family: -apple-system, sans-serif; max-width: 600px; margin: auto; padding: 32px; background: #fff; border-radius: 12px; color: #1e293b;">
            ${banner ? `<p style="font-size: 13px; color: #94a3b8; margin-bottom: 18px;"><strong>${escapeHtml(banner)}</strong></p>` : ''}
            <div style="font-size: 16px; line-height: 1.6; white-space: pre-wrap;">${contentHtml}</div>
            <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
            <p style="font-size: 12px; color: #94a3b8; text-align: center;">Cocktails on Tap — <a href="${SITE_URL}" style="color: #E2A049;">cocktailsontap.cl</a></p>
        </div>`;
}

/** Renderiza variables {nombre} {apellido} {fecha} {total} {link} {whatsapp} → HTML email. */
export function renderReminderEmailHtml(
    template: { content: string },
    vars: {
        nombre: string;
        apellido?: string;
        fecha: string;
        total: string;
        link: string;
        linkHref: string;
    },
    banner?: string
): string {
    const safeNombre = escapeHtml(vars.nombre);
    const safeApellido = escapeHtml(vars.apellido || '');
    const safeFecha = escapeHtml(vars.fecha);
    const safeTotal = escapeHtml(vars.total);
    const safeLink = escapeHtml(vars.link);
    const safeHref = escapeHtml(vars.linkHref);
    const withBold = applyReminderBoldMarkup(escapeHtml(template.content), 'email');
    const content = withBold
        .replace(/\\n/g, '\n')
        .replace(/{nombre}/g, `<strong>${safeNombre}</strong>`)
        .replace(/{apellido}/g, safeApellido ? `<strong>${safeApellido}</strong>` : '')
        .replace(/{fecha}/g, `<strong>${safeFecha}</strong>`)
        .replace(/{total}/g, `<strong>${safeTotal}</strong>`)
        .replace(
            /{link}/g,
            `<a href="${safeHref}" style="color: #E2A049; font-weight: 700;">${safeLink}</a>`
        )
        .replace(
            /{whatsapp}/g,
            `<a href="${WHATSAPP_URL}" style="color: #E2A049; font-weight: 700;">${WHATSAPP_LABEL}</a>`
        );
    return buildEmailHtml(content, banner);
}

export function renderReminderSubject(
    subject: string | null | undefined,
    vars: { nombre: string; apellido?: string; fecha: string }
): string {
    return (subject || 'Recordatorio Cocktails on Tap')
        .replace(/{fecha}/g, vars.fecha)
        .replace(/{nombre}/g, vars.nombre)
        .replace(/{apellido}/g, vars.apellido || '');
}

/** Renderiza variables {nombre} {apellido} {fecha} {total} {link} {whatsapp} → texto WhatsApp. */
export function renderReminderWhatsappText(
    template: { content: string },
    vars: {
        nombre: string;
        apellido?: string;
        fecha: string;
        total: string;
        link: string;
    }
): string {
    const withBold = applyReminderBoldMarkup(template.content, 'whatsapp');
    return withBold
        .replace(/\\n/g, '\n')
        .replace(/{nombre}/g, vars.nombre)
        .replace(/{apellido}/g, vars.apellido || '')
        .replace(/{fecha}/g, vars.fecha)
        .replace(/{total}/g, vars.total)
        .replace(/{link}/g, vars.link)
        .replace(/{whatsapp}/g, WHATSAPP_LABEL)
        .trim();
}

function normalizeAutoChannel(raw: string | null | undefined): ReminderAutoChannel {
    if (raw === 'whatsapp' || raw === 'both') return raw;
    return 'email';
}

function isSuppressedContact(
    email: string | null | undefined,
    phone: string | null | undefined,
    suppressed: { emails: Set<string>; phones: Set<string> }
): boolean {
    const normEmail = normalizeReminderEmail(email);
    const normPhone = normalizeReminderPhone(phone);
    if (normEmail && suppressed.emails.has(normEmail)) return true;
    if (normPhone && suppressed.phones.has(normPhone)) return true;
    return false;
}

async function dispatchReminderForQuote(opts: {
    quoteId: string;
    clientId: string | null;
    email: string | null;
    phone: string | null;
    name: string;
    firstName: string;
    lastName: string;
    eventDate: string;
    totalPrice: number;
    token: string | null;
    targetDate: string;
    template: ReminderTemplate;
    channelMode: ReminderAutoChannel;
    source: 'manual' | 'cron';
    dedup: boolean;
    suppressed: { emails: Set<string>; phones: Set<string> };
}): Promise<{ sentCount: number; failedCount: number; skippedCount: number; errors: string[] }> {
    const { template, channelMode, source, suppressed } = opts;
    const wantsEmail = channelMode === 'email' || channelMode === 'both';
    const wantsWa = channelMode === 'whatsapp' || channelMode === 'both';
    const eventType = source === 'cron' ? 'reminder_auto' : 'reminder_manual';
    const normEmail = normalizeReminderEmail(opts.email) || null;
    const normPhone = normalizeReminderPhone(opts.phone) || null;

    if (isSuppressedContact(normEmail, normPhone, suppressed)) {
        await insertNotificationLog({
            quoteId: opts.quoteId,
            templateId: template.id,
            templateName: template.name,
            channel: wantsEmail ? 'email' : 'whatsapp',
            eventType,
            clientId: opts.clientId,
            recipientEmail: normEmail,
            recipientPhone: normPhone,
            recipientName: opts.name,
            status: 'skipped',
            error: 'Cliente en lista de omitidos',
            trigger: template.trigger,
            targetDate: opts.targetDate,
            source,
        });
        return { sentCount: 0, failedCount: 0, skippedCount: 1, errors: ['Cliente omitido'] };
    }

    const fecha = opts.eventDate ? formatEventDateLong(opts.eventDate) : 'por confirmar';
    const linkHref = opts.token ? `${SITE_URL}/cotizar/${opts.token}` : `${SITE_URL}/cotizar`;
    const totalStr = formatCurrency(Number(opts.totalPrice) || 0);

    let sentCount = 0;
    let failedCount = 0;
    let skippedCount = 0;
    const errors: string[] = [];

    if (wantsEmail) {
        const dup = opts.dedup
            ? await alreadySent({
                  templateId: template.id,
                  targetDate: opts.targetDate,
                  trigger: template.trigger,
                  channel: 'email',
                  quoteId: opts.quoteId,
                  clientId: opts.clientId,
              })
            : false;

        if (!dup) {
            if (!normEmail) {
                await insertNotificationLog({
                    quoteId: opts.quoteId,
                    templateId: template.id,
                    templateName: template.name,
                    channel: 'email',
                    eventType,
                    clientId: opts.clientId,
                    recipientPhone: normPhone,
                    recipientName: opts.name,
                    status: 'skipped',
                    error: 'Sin email',
                    trigger: template.trigger,
                    targetDate: opts.targetDate,
                    source,
                });
                skippedCount += 1;
                errors.push('Sin email');
            } else {
                const html = renderReminderEmailHtml(template, {
                    nombre: opts.firstName,
                    apellido: opts.lastName,
                    fecha,
                    total: totalStr,
                    link: linkHref,
                    linkHref,
                });
                const subject = renderReminderSubject(template.subject, {
                    nombre: opts.firstName,
                    apellido: opts.lastName,
                    fecha,
                });
                const previewText = renderReminderWhatsappText(template, {
                    nombre: opts.firstName,
                    apellido: opts.lastName,
                    fecha,
                    total: totalStr,
                    link: linkHref,
                });
                const sent = await sendAndLogEmail({
                    to: normEmail,
                    subject,
                    html,
                    logMeta: {
                        quoteId: opts.quoteId,
                        templateId: template.id,
                        templateName: template.name,
                        eventType,
                        clientId: opts.clientId,
                        recipientPhone: normPhone,
                        recipientName: opts.name,
                        messagePreview: `${subject} — ${previewText}`,
                        trigger: template.trigger,
                        targetDate: opts.targetDate,
                        source,
                    },
                });
                if (sent.ok) sentCount += 1;
                else {
                    failedCount += 1;
                    if (sent.error) errors.push(`Email: ${sent.error}`);
                }
            }
        }
    }

    if (wantsWa) {
        const dup = opts.dedup
            ? await alreadySent({
                  templateId: template.id,
                  targetDate: opts.targetDate,
                  trigger: template.trigger,
                  channel: 'whatsapp',
                  quoteId: opts.quoteId,
                  clientId: opts.clientId,
              })
            : false;

        if (!dup) {
            if (!normPhone) {
                await insertNotificationLog({
                    quoteId: opts.quoteId,
                    templateId: template.id,
                    templateName: template.name,
                    channel: 'whatsapp',
                    eventType,
                    clientId: opts.clientId,
                    recipientEmail: normEmail,
                    recipientName: opts.name,
                    status: 'skipped',
                    error: 'Sin teléfono',
                    trigger: template.trigger,
                    targetDate: opts.targetDate,
                    source,
                });
                skippedCount += 1;
                errors.push('Sin teléfono');
            } else {
                const body = renderReminderWhatsappText(template, {
                    nombre: opts.firstName,
                    apellido: opts.lastName,
                    fecha,
                    total: totalStr,
                    link: linkHref,
                });
                const seed =
                    source === 'cron'
                        ? `reminder-cron:${template.id}:${opts.quoteId}:${opts.targetDate}`
                        : `reminder-manual:${template.id}:${opts.quoteId}:${Date.now()}`;

                const sentWa = await sendReminderWhatsappViaDeskcomm({
                    quoteId: opts.quoteId,
                    clientId: opts.clientId,
                    templateId: template.id,
                    templateName: template.name,
                    trigger: template.trigger,
                    targetDate: opts.targetDate,
                    recipientEmail: normEmail,
                    phone: normPhone,
                    name: opts.name,
                    body,
                    idempotencySeed: seed,
                    source,
                });

                if (sentWa.ok) sentCount += 1;
                else if (sentWa.skipped) skippedCount += 1;
                else {
                    failedCount += 1;
                    if (sentWa.error) errors.push(`WhatsApp: ${sentWa.error}`);
                }
            }
        }
    }

    return { sentCount, failedCount, skippedCount, errors };
}

/** Envío manual por lote (Pendientes). Soporta email, whatsapp o both. Respeta omitidos. */
export async function sendManualBatchReminders(
    quoteIds: string[],
    templateId: string,
    channelOverride?: ReminderAutoChannel
): Promise<{
    success: boolean;
    results?: Array<{ quoteId: string; success: boolean; error?: string }>;
    error?: string;
}> {
    const db = createServerClient();
    const { data: template } = await db
        .from('reminder_templates')
        .select('*')
        .eq('id', templateId)
        .single();
    if (!template) return { success: false, error: 'Plantilla no encontrada.' };

    const { data: quotes } = await db.from('quotes').select('*').in('id', quoteIds);
    if (!quotes?.length) return { success: false, error: 'No se encontraron las cotizaciones.' };

    const effectiveChannel: ReminderAutoChannel =
        channelOverride || normalizeAutoChannel(template.auto_channel);
    const suppressed = await getSuppressionSets();
    const today = todayYmdInSantiago();
    const results: Array<{ quoteId: string; success: boolean; error?: string }> = [];

    for (const quote of quotes as QuoteRow[]) {
        const res = await dispatchReminderForQuote({
            quoteId: quote.id,
            clientId: quote.client_id,
            email: quote.client_email,
            phone: quote.client_phone,
            name: displayName(quote),
            firstName: firstNameOnly(quote),
            lastName: lastNameOnly(quote),
            eventDate: quote.event_date,
            totalPrice: Number(quote.total_price) || 0,
            token: quote.token,
            targetDate: quote.event_date || today,
            template: template as ReminderTemplate,
            channelMode: effectiveChannel,
            source: 'manual',
            dedup: false,
            suppressed,
        });
        results.push({
            quoteId: quote.id,
            success: res.sentCount > 0,
            error: res.errors.join(' · ') || undefined,
        });
    }

    return { success: true, results };
}

export async function sendTestReminderEmailService(
    toEmail: string,
    template: { subject: string; content: string }
): Promise<{ success: boolean; error?: string }> {
    const cleanEmail = normalizeReminderEmail(toEmail);
    if (!cleanEmail || !cleanEmail.includes('@')) {
        return { success: false, error: 'Email de prueba inválido.' };
    }
    const eventDateStr = formatEventDateLong(todayYmdInSantiago());
    const totalStr = formatCurrency(150000);
    const testLink = `${SITE_URL}/cotizar/test-token`;
    const testName = 'Cliente';
    const testLastName = 'de Prueba';

    const html = renderReminderEmailHtml(
        template,
        {
            nombre: testName,
            apellido: testLastName,
            fecha: eventDateStr,
            total: totalStr,
            link: testLink,
            linkHref: testLink,
        },
        '[EMAIL DE PRUEBA]'
    );
    const subject = `[PRUEBA] ${renderReminderSubject(template.subject, { nombre: testName, apellido: testLastName, fecha: eventDateStr })}`;
    const preview = renderReminderWhatsappText(template, {
        nombre: testName,
        apellido: testLastName,
        fecha: eventDateStr,
        total: totalStr,
        link: testLink,
    });

    const sent = await sendAndLogEmail({
        to: cleanEmail,
        subject,
        html,
        logMeta: {
            eventType: 'test',
            recipientName: `${testName} ${testLastName}`,
            messagePreview: `${subject} — ${preview}`,
            source: 'manual',
        },
    });
    if (!sent.ok) return { success: false, error: sent.error };
    return { success: true };
}

export async function sendTestReminderWhatsappService(
    toPhone: string,
    template: { content: string }
): Promise<{ success: boolean; error?: string }> {
    const cleanPhone = normalizeReminderPhone(toPhone);
    if (!cleanPhone) {
        return { success: false, error: 'Ingresa un número de teléfono válido.' };
    }
    const eventDateStr = formatEventDateLong(todayYmdInSantiago());
    const totalStr = formatCurrency(150000);
    const testLink = `${SITE_URL}/cotizar/test-token`;
    const testName = 'Cliente';
    const testLastName = 'de Prueba';

    const body = renderReminderWhatsappText(template, {
        nombre: testName,
        apellido: testLastName,
        fecha: eventDateStr,
        total: totalStr,
        link: testLink,
    });

    const res = await sendWhatsappMessageViaDeskcomm({
        phone: cleanPhone,
        name: 'Prueba Plantilla Admin',
        body,
        idempotencySeed: `test-tpl-wa:${cleanPhone}:${Date.now()}`,
        logMeta: {
            eventType: 'test',
            source: 'manual',
        },
    });
    if (!res.ok) return { success: false, error: res.error };
    return { success: true };
}

async function loadAutoTemplates(): Promise<ReminderTemplate[]> {
    const db = createServerClient();
    const { data, error } = await db
        .from('reminder_templates')
        .select('*')
        .eq('auto_enabled', true);
    if (error) {
        console.error('[reminderService] loadAutoTemplates:', error.message);
        return [];
    }
    return (data || []) as ReminderTemplate[];
}

async function resolveDraftCandidates(
    template: ReminderTemplate,
    today: string,
    minDraftAgeDays: number,
    now: Date
): Promise<ReminderCandidate[]> {
    const latestEventDate = shiftYmd(today, template.days_before);
    const earliestEventDate = shiftYmd(today, template.days_before - CRON_CATCHUP_DAYS);
    const db = createServerClient();
    let query = db
        .from('quotes')
        .select(
            'id, client_id, client_name, client_lastname, client_email, client_phone, event_date, total_price, token, status, service_type, dispenser, created_at'
        )
        .eq('status', 'draft')
        .gte('event_date', earliestEventDate)
        .lte('event_date', latestEventDate);

    if (minDraftAgeDays > 0) {
        const maxCreatedAtIso = new Date(
            now.getTime() - minDraftAgeDays * 24 * 60 * 60 * 1000
        ).toISOString();
        query = query.lte('created_at', maxCreatedAtIso);
    }

    const { data, error } = await query;
    if (error) {
        console.error('[reminderService] draft audience:', error.message);
        return [];
    }

    return ((data || []) as QuoteRow[]).map((q) => ({
        quoteId: q.id,
        clientId: q.client_id,
        email: normalizeReminderEmail(q.client_email) || null,
        phone: normalizeReminderPhone(q.client_phone) || null,
        name: displayName(q),
        firstName: firstNameOnly(q),
        lastName: lastNameOnly(q),
        eventDate: q.event_date,
        totalPrice: Number(q.total_price) || 0,
        token: q.token,
        targetDate: q.event_date,
        template,
    }));
}

async function resolveAnniversaryCandidates(
    template: ReminderTemplate,
    today: string,
    kind: 'event' | 'direct'
): Promise<ReminderCandidate[]> {
    const db = createServerClient();
    const { data, error } = await db
        .from('quotes')
        .select(
            'id, client_id, client_name, client_lastname, client_email, client_phone, event_date, total_price, token, status, service_type, dispenser'
        )
        .in('status', ['confirmed', 'completed'])
        .not('event_date', 'is', null)
        .order('event_date', { ascending: false });
    if (error) {
        console.error('[reminderService] anniversary audience:', error.message);
        return [];
    }

    const latestByKey = new Map<string, QuoteRow>();
    for (const q of (data || []) as QuoteRow[]) {
        const match = kind === 'event' ? isEventQuote(q) : isDirectQuote(q);
        if (!match) continue;
        const email = normalizeReminderEmail(q.client_email);
        const phone = normalizeReminderPhone(q.client_phone);
        if (!q.client_id && !email && !phone) continue;
        const key = q.client_id || (email ? `email:${email}` : `phone:${phone}`);
        if (!latestByKey.has(key)) latestByKey.set(key, q);
    }

    const out: ReminderCandidate[] = [];
    for (const q of latestByKey.values()) {
        const target = anniversaryTargetIfDue(q.event_date, template.days_before, today);
        if (!target) continue;
        out.push({
            quoteId: q.id,
            clientId: q.client_id,
            email: normalizeReminderEmail(q.client_email) || null,
            phone: normalizeReminderPhone(q.client_phone) || null,
            name: displayName(q),
            firstName: firstNameOnly(q),
            lastName: lastNameOnly(q),
            eventDate: q.event_date,
            totalPrice: Number(q.total_price) || 0,
            token: q.token,
            targetDate: target,
            template,
        });
    }
    return out;
}

/**
 * Cancela automáticamente cotizaciones `draft` cuya fecha de evento venció
 * hace al menos `afterDays` días (mínimo 1 día, nunca en la fecha misma del evento).
 */
async function autoCancelExpiredDrafts(todayYmd: string, afterDays: number): Promise<number> {
    const days = Math.max(1, Math.trunc(afterDays));
    const cutoffDate = shiftYmd(todayYmd, -days);
    const db = createServerClient();

    const { data, error } = await db
        .from('quotes')
        .update({
            status: 'cancelled',
            updated_at: new Date().toISOString(),
        })
        .eq('status', 'draft')
        .not('event_date', 'is', null)
        .lte('event_date', cutoffDate)
        .select('id, client_id');

    if (error) {
        console.error('[reminderService] autoCancelExpiredDrafts:', error.message);
        return 0;
    }

    if (data && data.length > 0) {
        const cancelledIds = data.map((q) => q.id);
        const clientIds = data.map((q) => q.client_id);
        const [{ markClientsLostIfNoActiveOrWonQuotes }, { syncCancelledQuotesToDeskcomm }] = await Promise.all([
            import('@/lib/services/clientLifecycleService'),
            import('@/lib/services/deskcommService'),
        ]);
        await Promise.allSettled([
            markClientsLostIfNoActiveOrWonQuotes(clientIds, {
                reason: 'Expired draft quote auto-cancelled',
                source: 'cron',
            }),
            syncCancelledQuotesToDeskcomm(cancelledIds, 'Cotización vencida auto-cancelada en cocktailsontap.cl'),
        ]);
    }

    return data?.length || 0;
}

async function processCandidate(
    c: ReminderCandidate,
    suppressed: { emails: Set<string>; phones: Set<string> },
    source: Extract<NotificationLogSource, 'cron' | 'manual'>
): Promise<'sent' | 'failed' | 'skipped'> {
    const channelMode = normalizeAutoChannel(c.template.auto_channel);
    const res = await dispatchReminderForQuote({
        quoteId: c.quoteId,
        clientId: c.clientId,
        email: c.email,
        phone: c.phone,
        name: c.name,
        firstName: c.firstName,
        lastName: c.lastName,
        eventDate: c.eventDate,
        totalPrice: c.totalPrice,
        token: c.token,
        targetDate: c.targetDate,
        template: c.template,
        channelMode,
        source,
        dedup: true,
        suppressed,
    });
    if (res.sentCount > 0) return 'sent';
    if (res.failedCount > 0) return 'failed';
    return 'skipped';
}

/**
 * Job diario de recordatorios automáticos (Email, WhatsApp o Ambos).
 * También ejecuta auto-cancelación de drafts vencidos si está habilitada.
 */
export async function runReminderJob(opts: {
    respectSchedule?: boolean;
    now?: Date;
} = {}): Promise<ReminderJobSummary> {
    const now = opts.now ?? new Date();
    const at = now.toISOString();
    const settings = await getReminderCronSettings();
    const respect = opts.respectSchedule !== false;

    if (respect) {
        if (!settings.enabled) {
            const summary: ReminderJobSummary = {
                ran: false,
                reason: 'Cron deshabilitado',
                sent: 0,
                failed: 0,
                skipped: 0,
                processed: 0,
                cancelledExpired: 0,
                at,
            };
            await persistJobSummary(summary);
            return summary;
        }
        const hour = hourInSantiago(now);
        if (hour !== settings.hour && !isVercelDailyCronSlot(now)) {
            const summary: ReminderJobSummary = {
                ran: false,
                reason: `Hora Santiago ${hour} ≠ configurada ${settings.hour}. El disparo diario de Vercel (~13:00 UTC) sí corre aunque Chile esté en 9 o 10 por DST.`,
                sent: 0,
                failed: 0,
                skipped: 0,
                processed: 0,
                cancelledExpired: 0,
                at,
            };
            await persistJobSummary(summary);
            return summary;
        }
    }

    const today = todayYmdInSantiago(now);
    const cancelledExpired = settings.autoCancelExpiredEnabled
        ? await autoCancelExpiredDrafts(today, settings.autoCancelAfterDays)
        : 0;

    const templates = await loadAutoTemplates();
    const suppressed = await getSuppressionSets();

    let sent = 0;
    let failed = 0;
    let skipped = 0;
    let processed = 0;

    for (const tpl of templates) {
        let candidates: ReminderCandidate[] = [];
        if (tpl.trigger === 'draft_event') {
            candidates = await resolveDraftCandidates(tpl, today, settings.minDraftAgeDays, now);
        } else if (tpl.trigger === 'anniversary_event') {
            candidates = await resolveAnniversaryCandidates(tpl, today, 'event');
        } else if (tpl.trigger === 'anniversary_direct') {
            candidates = await resolveAnniversaryCandidates(tpl, today, 'direct');
        }

        for (const c of candidates) {
            processed += 1;
            const result = await processCandidate(c, suppressed, 'cron');
            if (result === 'sent') sent += 1;
            else if (result === 'failed') failed += 1;
            else skipped += 1;
        }
    }

    const summary: ReminderJobSummary = {
        ran: true,
        sent,
        failed,
        skipped,
        processed,
        cancelledExpired,
        at,
    };
    await persistJobSummary(summary);
    return summary;
}

/** Guarda último intento (incluido no-op) para que Automatización no quede en “Nunca”. */
async function persistJobSummary(summary: ReminderJobSummary): Promise<void> {
    await setReminderSetting('reminders_last_run_at', summary.at);
    await setReminderSetting('reminders_last_run_summary', JSON.stringify(summary));
}

export async function listRecentReminderLogs(limit = 200): Promise<ReminderLogRow[]> {
    return listNotificationLogs(limit);
}

export async function clearReminderLogs(): Promise<{
    success: boolean;
    deleted?: number;
    error?: string;
}> {
    return clearNotificationLogs();
}

/**
 * Antes de borrar una plantilla, congela su nombre en los logs
 * para que el historial no quede sin etiqueta (FK hace SET NULL).
 */
export async function snapshotTemplateNameOnLogs(
    templateId: string,
    templateName: string
): Promise<void> {
    const db = createServerClient();
    const { error } = await db
        .from('reminder_logs')
        .update({ template_name: templateName })
        .eq('template_id', templateId);
    if (error) console.error('[reminderService] snapshotTemplateNameOnLogs:', error.message);
}
