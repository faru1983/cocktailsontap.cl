import { SITE_URL, WHATSAPP_LABEL } from '@/lib/config';
import { applyReminderBoldMarkup } from '@/lib/reminderMarkup';
import { formatCurrency } from '@/lib/utils';

export type ReminderTrigger = 'draft_event' | 'anniversary_event' | 'anniversary_direct';
export type ReminderAutoChannel = 'email' | 'whatsapp' | 'both';
export type ReminderTabId = 'list' | 'logs' | 'templates' | 'config' | 'suppress';

export const TAB_IDS: readonly ReminderTabId[] = ['list', 'logs', 'templates', 'config', 'suppress'];
export const DEFAULT_TAB: ReminderTabId = 'list';

export function normalizeReminderTab(raw: string | undefined): ReminderTabId {
    if (raw === 'monitor') return 'logs';
    if (raw === 'automation') return 'config';
    if (TAB_IDS.includes(raw as ReminderTabId)) return raw as ReminderTabId;
    return DEFAULT_TAB;
}

export const CHANNEL_LABELS: Record<ReminderAutoChannel, string> = {
    email: 'Email',
    whatsapp: 'WhatsApp',
    both: 'Email + WhatsApp',
};

export const TRIGGER_LABELS: Record<ReminderTrigger, string> = {
    draft_event: 'Draft (evento próximo)',
    anniversary_event: 'Aniversario eventos',
    anniversary_direct: 'Aniversario barriles',
};

export const EVENT_TYPE_BADGES: Record<string, { label: string; color: string }> = {
    web_event_quote: { label: 'Cotización Web', color: 'bg-amber-500/15 text-amber-300' },
    web_direct_order: { label: 'Pedido Barriles 5L', color: 'bg-sky-500/15 text-sky-300' },
    event_confirmed: { label: 'Reserva Confirmada', color: 'bg-emerald-500/15 text-emerald-300' },
    payment_registered: { label: 'Pago Registrado', color: 'bg-green-500/15 text-green-300' },
    direct_dispatched: { label: 'Despacho / Tracking', color: 'bg-indigo-500/15 text-indigo-300' },
    review_email: { label: 'Solicitud Reseña', color: 'bg-yellow-500/15 text-yellow-300' },
    manual_email: { label: 'Correo Manual', color: 'bg-blue-500/15 text-blue-300' },
    reminder_auto: { label: 'Recordatorio Auto', color: 'bg-purple-500/15 text-purple-300' },
    reminder_manual: { label: 'Recordatorio Manual', color: 'bg-fuchsia-500/15 text-fuchsia-300' },
    manual_resend: { label: 'Reenvío Manual', color: 'bg-cyan-500/15 text-cyan-300' },
    test: { label: 'Prueba', color: 'bg-slate-500/20 text-slate-300' },
};

export interface TemplateItem {
    id: string;
    name: string;
    subject?: string | null;
    content: string;
    type: string;
    trigger?: ReminderTrigger;
    auto_enabled?: boolean;
    auto_channel?: string;
    days_before?: number;
}

export interface QuoteLogSummary {
    sent_at: string;
    template_id: string | null;
    template_name?: string | null;
    channel: string;
    status: string;
}

export interface PendingQuoteRow {
    id: string;
    client_id: string | null;
    client_name: string;
    client_lastname: string | null;
    client_email: string | null;
    client_phone: string | null;
    event_date: string;
    anniversary_date?: string;
    anniversary_kind?: 'event' | 'direct';
    total_price: number;
    token: string | null;
    comuna_name: string | null;
    comuna_other: string | null;
    created_at?: string;
    reminder_logs?: QuoteLogSummary[] | null;
}

export function shiftYmd(ymd: string, days: number): string {
    const [y, m, d] = ymd.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() + days);
    return dt.toISOString().slice(0, 10);
}

export function isWithinDraftGuardWindow(
    createdAt: string | undefined,
    minDraftAgeDays: number,
    nowMs = Date.now()
): boolean {
    if (!createdAt || minDraftAgeDays <= 0) return false;
    const createdMs = new Date(createdAt).getTime();
    if (!Number.isFinite(createdMs)) return false;
    return nowMs - createdMs < minDraftAgeDays * 24 * 60 * 60 * 1000;
}

export function getLatestSentReminder(
    logs: QuoteLogSummary[] | null | undefined,
    templates: TemplateItem[]
): { sentAt: string; channels: Array<'email' | 'whatsapp'>; templateName: string } | null {
    if (!logs || logs.length === 0) return null;
    const sentLogs = logs
        .filter((l) => l.status === 'sent')
        .sort((a, b) => new Date(b.sent_at).getTime() - new Date(a.sent_at).getTime());
    const latest = sentLogs[0];
    if (!latest) return null;

    const latestMs = new Date(latest.sent_at).getTime();
    const tplName =
        latest.template_name ||
        templates.find((t) => t.id === latest.template_id)?.name ||
        'Notificación';

    // Agrupa envíos cercanos (mismo ciclo Email + WhatsApp, ventana 6 horas)
    const channelsSet = new Set<'email' | 'whatsapp'>();
    for (const l of sentLogs) {
        const diffMs = Math.abs(latestMs - new Date(l.sent_at).getTime());
        if (diffMs <= 6 * 60 * 60 * 1000) {
            if (l.channel === 'email' || l.channel === 'whatsapp') {
                channelsSet.add(l.channel);
            }
        }
    }
    const channels: Array<'email' | 'whatsapp'> = [];
    if (channelsSet.has('email')) channels.push('email');
    if (channelsSet.has('whatsapp')) channels.push('whatsapp');

    return {
        sentAt: latest.sent_at,
        channels,
        templateName: tplName,
    };
}

export function buildWhatsappReminderText(
    quote: Pick<PendingQuoteRow, 'client_name' | 'client_lastname' | 'event_date' | 'total_price' | 'token'>,
    template: Pick<TemplateItem, 'content'>
): string {
    const firstName = (quote.client_name || '').trim() || 'Cliente';
    const lastName = (quote.client_lastname || '').trim();
    const eventDateStr = quote.event_date
        ? new Date(quote.event_date + 'T12:00:00').toLocaleDateString('es-CL', {
              day: '2-digit',
              month: 'long',
              year: 'numeric',
          })
        : 'por confirmar';
    const totalStr = formatCurrency(Number(quote.total_price) || 0);
    const link = quote.token ? `${SITE_URL}/cotizar/${quote.token}` : `${SITE_URL}/cotizar`;

    return applyReminderBoldMarkup(template.content, 'whatsapp')
        .replace(/\\n/g, '\n')
        .replace(/{nombre}/g, firstName)
        .replace(/{apellido}/g, lastName)
        .replace(/{fecha}/g, eventDateStr)
        .replace(/{total}/g, totalStr)
        .replace(/{link}/g, link)
        .replace(/{whatsapp}/g, WHATSAPP_LABEL)
        .trim();
}
