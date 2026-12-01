/**
 * Emails Resend para fulfillment venta directa (pago registrado, en reparto).
 */
import * as React from 'react';
import { render } from '@react-email/components';
import type { Quote } from '@/lib/types';
import DispatchEmail from '@/components/emails/DispatchEmail';
import { sendPaymentRegisteredEmail } from './paymentEmailService';
import { getEmailNotificationSettings, sendAndLogEmail } from '@/lib/services/emailService';
import {
    insertNotificationLog,
    type NotificationEventType,
    type NotificationLogSource,
} from '@/lib/services/notificationLogService';

export const sendDirectSalePaymentRegisteredEmail = sendPaymentRegisteredEmail;

export async function sendDirectSaleDispatchEmail(
    quote: Quote,
    opts?: {
        ignoreToggle?: boolean;
        source?: NotificationLogSource;
        eventType?: NotificationEventType;
    }
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
    const email = quote.client_email?.trim();
    if (!email) return { ok: false, error: 'Sin email de cliente' };

    const fullName = `${quote.client_name} ${quote.client_lastname || ''}`.trim() || 'Cliente';
    const subject =
        quote.dispatch_mode === 'own'
            ? '📦 Tu pedido está en reparto'
            : `📦 Tu pedido fue despachado – ${quote.dispatch_carrier_name || 'envío'}`;
    const source: NotificationLogSource = opts?.source ?? 'auto';
    const eventType: NotificationEventType = opts?.eventType ?? 'direct_dispatched';

    if (!opts?.ignoreToggle) {
        const settings = await getEmailNotificationSettings();
        if (!settings.enabled || !settings.directDispatched) {
            await insertNotificationLog({
                quoteId: quote.id,
                clientId: quote.client_id,
                channel: 'email',
                eventType,
                recipientEmail: email,
                recipientName: fullName,
                messagePreview: subject,
                status: 'skipped',
                error: 'Desactivado en configuración de Correo',
                targetDate: quote.event_date,
                source,
            });
            return { ok: true, skipped: true };
        }
    }

    const html = await render(React.createElement(DispatchEmail, { quote }));
    return sendAndLogEmail({
        to: email,
        subject,
        html,
        logMeta: {
            quoteId: quote.id,
            clientId: quote.client_id,
            eventType,
            recipientName: fullName,
            messagePreview: subject,
            targetDate: quote.event_date,
            source,
        },
    });
}

/**
 * syncDirectSaleCalendarAfterPayment: Crea o actualiza evento Calendar desechables.
 */
export async function syncDirectSaleCalendarAfterPayment(
    quoteId: string,
    db: ReturnType<typeof import('@/lib/supabaseServer').createServerClient>
): Promise<void> {
    const { data: quote } = await db.from('quotes').select('*, quote_items(*)').eq('id', quoteId).single();
    if (!quote) return;

    const { GoogleSyncService } = await import('@/lib/services/googleSyncService');
    const isDirect = quote.service_type === 'direct' || quote.dispenser === 'desechable';
    if (!isDirect) return;

    try {
        const calResult = await GoogleSyncService.scheduleCalendarEvents(quote, {
            updateEventId: quote.google_event_id || undefined,
            updatePickupEventId: quote.google_pickup_event_id || undefined,
            isDirectSaleOverride: true,
        });

        const patch: Record<string, string | null> = {};
        if (calResult.eventId) patch.google_event_id = calResult.eventId;
        if (calResult.pickupEventId) patch.google_pickup_event_id = calResult.pickupEventId;

        if (Object.keys(patch).length > 0) {
            await db.from('quotes').update(patch).eq('id', quoteId);
        }
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unknown error';
        console.error('syncDirectSaleCalendarAfterPayment:', err);
        const stamp = new Date().toISOString().slice(0, 19).replace('T', ' ');
        const note = `[${stamp}] Calendar tras pago: ${msg}`;
        const existing = typeof quote.comments === 'string' ? quote.comments : '';
        await db.from('quotes').update({
            comments: existing ? `${existing}\n${note}` : note,
        }).eq('id', quoteId);
    }
}
