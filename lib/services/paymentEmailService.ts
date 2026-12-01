/**
 * Servicio de envío de emails para pagos registrados (Eventos y Venta Directa).
 */
import * as React from 'react';
import { render } from '@react-email/components';
import { resolvePaymentMessageContext } from '@/lib/paymentMessageContext';
import type { Quote } from '@/lib/types';
import PaymentRegisteredEmail from '@/components/emails/PaymentRegisteredEmail';
import { getEmailNotificationSettings, sendAndLogEmail } from '@/lib/services/emailService';
import {
    insertNotificationLog,
    type NotificationEventType,
    type NotificationLogSource,
} from '@/lib/services/notificationLogService';

export async function sendPaymentRegisteredEmail(
    quote: Quote,
    paymentAmount: number,
    balanceAfter: number,
    paymentCount?: number,
    opts?: {
        ignoreToggle?: boolean;
        source?: NotificationLogSource;
        eventType?: NotificationEventType;
    }
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
    const email = quote.client_email?.trim();
    if (!email) return { ok: false, error: 'Sin email de cliente' };

    const fullName = `${quote.client_name} ${quote.client_lastname || ''}`.trim() || 'Cliente';
    const ctx = resolvePaymentMessageContext(quote, paymentAmount, balanceAfter, {
        paymentCount,
    });
    const source: NotificationLogSource = opts?.source ?? 'auto';
    const eventType: NotificationEventType = opts?.eventType ?? 'payment_registered';

    if (!opts?.ignoreToggle) {
        const settings = await getEmailNotificationSettings();
        if (!settings.enabled || !settings.paymentRegistered) {
            await insertNotificationLog({
                quoteId: quote.id,
                clientId: quote.client_id,
                channel: 'email',
                eventType,
                recipientEmail: email,
                recipientName: fullName,
                messagePreview: ctx.emailSubject,
                status: 'skipped',
                error: 'Desactivado en configuración de Correo',
                targetDate: quote.event_date,
                source,
            });
            return { ok: true, skipped: true };
        }
    }

    const html = await render(
        React.createElement(PaymentRegisteredEmail, {
            quote,
            paymentAmount,
            balanceAfter,
            paymentCount,
        })
    );

    return sendAndLogEmail({
        to: email,
        subject: ctx.emailSubject,
        html,
        logMeta: {
            quoteId: quote.id,
            clientId: quote.client_id,
            eventType,
            recipientName: fullName,
            messagePreview: ctx.emailSubject,
            targetDate: quote.event_date,
            source,
        },
    });
}
