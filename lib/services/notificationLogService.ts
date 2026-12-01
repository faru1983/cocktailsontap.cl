/**
 * Bitácora única de notificaciones (Email + WhatsApp) sobre la tabla `reminder_logs`.
 * Concentra escritura, lectura y limpieza del historial unificado.
 */
import { createServerClient } from '@/lib/supabaseServer';

export type NotificationChannel = 'email' | 'whatsapp';
export type NotificationLogStatus = 'sent' | 'failed' | 'skipped';
export type NotificationLogSource = 'auto' | 'manual' | 'cron';

export type NotificationEventType =
    | 'web_event_quote'
    | 'web_direct_order'
    | 'event_confirmed'
    | 'payment_registered'
    | 'direct_dispatched'
    | 'review_email'
    | 'manual_email'
    | 'reminder_auto'
    | 'reminder_manual'
    | 'manual_resend'
    | 'test';

export interface NotificationLogRow {
    id: string;
    quote_id: string | null;
    template_id: string | null;
    /** Nombre congelado al enviar; sobrevive si se borra la plantilla. */
    template_name: string | null;
    channel: NotificationChannel | string;
    event_type: NotificationEventType | string | null;
    sent_at: string;
    client_id: string | null;
    recipient_email: string | null;
    recipient_phone: string | null;
    recipient_name: string | null;
    message_preview: string | null;
    status: NotificationLogStatus;
    error: string | null;
    trigger: string | null;
    target_date: string | null;
    source: NotificationLogSource;
    reminder_templates?: { name: string } | null;
    quotes?: {
        token: string | null;
        service_type: string | null;
        status: string | null;
        client_name: string | null;
        client_lastname: string | null;
        client_email: string | null;
        client_phone: string | null;
    } | null;
}

export interface InsertNotificationLogInput {
    quoteId?: string | null;
    templateId?: string | null;
    templateName?: string | null;
    channel: NotificationChannel;
    eventType?: NotificationEventType | string | null;
    clientId?: string | null;
    recipientEmail?: string | null;
    recipientPhone?: string | null;
    recipientName?: string | null;
    messagePreview?: string | null;
    status: NotificationLogStatus;
    error?: string | null;
    trigger?: string | null;
    targetDate?: string | null;
    source: NotificationLogSource;
}

function compactPreview(raw: string | null | undefined): string | null {
    if (!raw) return null;
    const clean = raw.replace(/\s+/g, ' ').trim();
    return clean ? clean.slice(0, 240) : null;
}

export async function insertNotificationLog(entry: InsertNotificationLogInput): Promise<void> {
    try {
        const db = createServerClient();
        const { error } = await db.from('reminder_logs').insert({
            quote_id: entry.quoteId ?? null,
            template_id: entry.templateId ?? null,
            template_name: entry.templateName ?? null,
            channel: entry.channel,
            event_type: entry.eventType ?? null,
            client_id: entry.clientId ?? null,
            recipient_email: entry.recipientEmail ?? null,
            recipient_phone: entry.recipientPhone ?? null,
            recipient_name: entry.recipientName ?? null,
            message_preview: compactPreview(entry.messagePreview),
            status: entry.status,
            error: entry.error ? entry.error.slice(0, 500) : null,
            trigger: entry.trigger ?? null,
            target_date: entry.targetDate ?? null,
            source: entry.source,
        });
        if (error) console.error('[notificationLogService] insertNotificationLog:', error.message);
    } catch (err) {
        console.error('[notificationLogService] insertNotificationLog exception:', err);
    }
}

export async function listNotificationLogs(limit = 200): Promise<NotificationLogRow[]> {
    try {
        const db = createServerClient();
        const { data, error } = await db
            .from('reminder_logs')
            .select(
                '*, reminder_templates(name), quotes(token, service_type, status, client_name, client_lastname, client_email, client_phone)'
            )
            .order('sent_at', { ascending: false })
            .limit(limit);
        if (error) {
            console.error('[notificationLogService] listNotificationLogs:', error.message);
            return [];
        }
        return (data || []) as NotificationLogRow[];
    } catch (err) {
        console.error('[notificationLogService] listNotificationLogs exception:', err);
        return [];
    }
}

export async function clearNotificationLogs(): Promise<{
    success: boolean;
    deleted?: number;
    error?: string;
}> {
    try {
        const db = createServerClient();
        const { error, count } = await db
            .from('reminder_logs')
            .delete({ count: 'exact' })
            .not('id', 'is', null);
        if (error) return { success: false, error: error.message };
        return { success: true, deleted: count ?? 0 };
    } catch (err) {
        return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
}
