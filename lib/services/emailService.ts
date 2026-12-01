/**
 * Servicio centralizado de envío de correos (Resend + configuración + auditoría única).
 * - Lee interruptores de correo desde site_settings (categoría `email_notifications`).
 * - Envía documentos de cotización, confirmación, pagos, despachos, reseñas y pruebas.
 * - Registra cada intento (sent / failed / skipped) en `reminder_logs` vía notificationLogService.
 */
import * as React from 'react';
import { Resend } from 'resend';
import { render } from '@react-email/components';
import { ADMIN_EMAIL, FROM_EMAIL, SITE_URL } from '@/lib/config';
import { getQuoteBalance } from '@/lib/directSaleFulfillment';
import { createServerClient } from '@/lib/supabaseServer';
import type { Quote, QuoteItem } from '@/lib/types';
import { escapeHtml } from '@/lib/utils';
import { SettingsService } from '@/lib/services/settingsService';
import {
    insertNotificationLog,
    type InsertNotificationLogInput,
    type NotificationEventType,
    type NotificationLogSource,
} from '@/lib/services/notificationLogService';

export interface EmailNotificationSettings {
    enabled: boolean;
    webEventQuote: boolean;
    webDirectOrder: boolean;
    eventConfirmed: boolean;
    paymentRegistered: boolean;
    directDispatched: boolean;
}

const EMAIL_SETTING_KEYS: Record<keyof EmailNotificationSettings, string> = {
    enabled: 'email_notify_enabled',
    webEventQuote: 'email_notify_web_event_quote',
    webDirectOrder: 'email_notify_web_direct_order',
    eventConfirmed: 'email_notify_event_confirmed',
    paymentRegistered: 'email_notify_payment_registered',
    directDispatched: 'email_notify_direct_dispatched',
};

const EMAIL_SETTING_DESCRIPTIONS: Record<keyof EmailNotificationSettings, string> = {
    enabled: 'Interruptor maestro para envíos automáticos de Correo desde cocktailsontap.cl',
    webEventQuote: 'Enviar correo al cotizar un evento',
    webDirectOrder: 'Enviar correo de confirmación al pedir barriles 5L',
    eventConfirmed: 'Enviar correo de confirmación al reservar un evento',
    paymentRegistered: 'Enviar correo comprobante al registrar un pago o abono en /admin',
    directDispatched: 'Enviar correo con seguimiento al marcar pedido en reparto',
};

const DEFAULT_EMAIL_SETTINGS: EmailNotificationSettings = {
    enabled: true,
    webEventQuote: true,
    webDirectOrder: true,
    eventConfirmed: true,
    paymentRegistered: true,
    directDispatched: true,
};

export function isResendConfigured(): boolean {
    return Boolean((process.env.RESEND_API_KEY || '').trim());
}

export async function getEmailNotificationSettings(): Promise<EmailNotificationSettings> {
    try {
        const db = createServerClient();
        const { data, error } = await db
            .from('site_settings')
            .select('key, value, is_active')
            .eq('category', 'email_notifications');

        if (error || !data) return { ...DEFAULT_EMAIL_SETTINGS };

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
            enabled: readBool(EMAIL_SETTING_KEYS.enabled, DEFAULT_EMAIL_SETTINGS.enabled),
            webEventQuote: readBool(EMAIL_SETTING_KEYS.webEventQuote, DEFAULT_EMAIL_SETTINGS.webEventQuote),
            webDirectOrder: readBool(EMAIL_SETTING_KEYS.webDirectOrder, DEFAULT_EMAIL_SETTINGS.webDirectOrder),
            eventConfirmed: readBool(EMAIL_SETTING_KEYS.eventConfirmed, DEFAULT_EMAIL_SETTINGS.eventConfirmed),
            paymentRegistered: readBool(
                EMAIL_SETTING_KEYS.paymentRegistered,
                DEFAULT_EMAIL_SETTINGS.paymentRegistered
            ),
            directDispatched: readBool(
                EMAIL_SETTING_KEYS.directDispatched,
                DEFAULT_EMAIL_SETTINGS.directDispatched
            ),
        };
    } catch (err) {
        console.error('[emailService] Error leyendo settings de correo:', err);
        return { ...DEFAULT_EMAIL_SETTINGS };
    }
}

export async function saveEmailNotificationSettings(
    next: Partial<EmailNotificationSettings>
): Promise<{ success: boolean; settings?: EmailNotificationSettings; error?: string }> {
    try {
        const current = await getEmailNotificationSettings();
        const merged: EmailNotificationSettings = { ...current, ...next };
        const db = createServerClient();

        const rows = (Object.keys(EMAIL_SETTING_KEYS) as Array<keyof EmailNotificationSettings>).map(
            (field) => ({
                key: EMAIL_SETTING_KEYS[field],
                value: merged[field] ? 'true' : 'false',
                category: 'email_notifications',
                is_active: true,
                description: EMAIL_SETTING_DESCRIPTIONS[field],
                updated_at: new Date().toISOString(),
            })
        );

        const { error } = await db.from('site_settings').upsert(rows, { onConflict: 'key' });
        if (error) return { success: false, error: error.message };
        return { success: true, settings: merged };
    } catch (err) {
        return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
}

export async function sendResendEmail(opts: {
    to: string | string[];
    subject: string;
    html: string;
}): Promise<{ ok: boolean; error?: string }> {
    const key = (process.env.RESEND_API_KEY || '').trim();
    if (!key) return { ok: false, error: 'RESEND_API_KEY no configurada' };
    const resend = new Resend(key);
    try {
        const { error } = await resend.emails.send({
            from: FROM_EMAIL,
            to: opts.to,
            subject: opts.subject,
            html: opts.html,
        });
        if (error) return { ok: false, error: error.message };
        return { ok: true };
    } catch (e: unknown) {
        return { ok: false, error: e instanceof Error ? e.message : 'Error al enviar correo' };
    }
}

export async function sendAndLogEmail(opts: {
    to: string;
    subject: string;
    html: string;
    logMeta?: Omit<InsertNotificationLogInput, 'channel' | 'status' | 'error' | 'recipientEmail'>;
}): Promise<{ ok: boolean; error?: string }> {
    const sent = await sendResendEmail({
        to: opts.to,
        subject: opts.subject,
        html: opts.html,
    });

    if (opts.logMeta) {
        await insertNotificationLog({
            ...opts.logMeta,
            channel: 'email',
            recipientEmail: opts.to,
            messagePreview: opts.logMeta.messagePreview || opts.subject,
            status: sent.ok ? 'sent' : 'failed',
            error: sent.error || null,
        });
    }
    return sent;
}

function getQuoteFullName(quote: Pick<Quote, 'client_name' | 'client_lastname'>): string {
    return `${quote.client_name} ${quote.client_lastname || ''}`.trim() || 'Cliente';
}

function formatEventDateLongCL(ymd: string | null | undefined): string {
    if (!ymd) return '';
    return new Date(ymd + 'T12:00:00').toLocaleDateString('es-CL', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
    });
}

type QuoteDocKind = 'draft' | 'confirmation';

/**
 * Envía el correo de cotización/pedido/reserva (cliente + copia interna admin).
 * Si `source === 'auto'` respeta los interruptores de `email_notifications` para el correo al cliente.
 */
export async function sendQuoteDocumentEmails(params: {
    quote: Quote & { quote_items?: QuoteItem[] };
    kind: QuoteDocKind;
    source: NotificationLogSource;
    skipClientEmail?: boolean;
    skipAdminEmail?: boolean;
    eventTypeOverride?: NotificationEventType;
}): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
    const { quote, kind, source } = params;
    const isDirectSale = quote.service_type === 'direct' || quote.dispenser === 'desechable';
    const useConfirmationTemplate = isDirectSale || kind === 'confirmation';
    const fullName = getQuoteFullName(quote);
    const eventDate = formatEventDateLongCL(quote.event_date);
    const displayDate = quote.delivery_estimate_label || eventDate;
    const emailVars = { full_name: fullName, event_date: displayDate || eventDate };

    const eventType: NotificationEventType =
        params.eventTypeOverride ||
        (isDirectSale
            ? 'web_direct_order'
            : kind === 'confirmation'
              ? 'event_confirmed'
              : 'web_event_quote');

    const EmailComponent = useConfirmationTemplate
        ? (await import('@/components/emails/ConfirmationEmail')).default
        : (await import('@/components/emails/QuoteEmail')).default;

    let clientSubjectKey: string;
    let adminSubjectKey: string;
    let defaultClientSubject: string;
    let defaultAdminSubject: string;

    if (isDirectSale) {
        clientSubjectKey = 'email_direct_sale_subject';
        adminSubjectKey = 'email_direct_sale_admin_subject';
        defaultClientSubject = `✅ Tu pedido ha sido confirmado – ${displayDate || eventDate}`;
        defaultAdminSubject = `[Pedido Confirmado] ${fullName} – ${eventDate}`;
    } else if (kind === 'confirmation') {
        clientSubjectKey = 'email_quote_confirmed_subject';
        adminSubjectKey = 'email_quote_confirmed_admin_subject';
        defaultClientSubject = `✅ Reserva confirmada – ${eventDate}`;
        defaultAdminSubject = `[Nueva Reserva] ${fullName} – ${eventDate}`;
    } else {
        clientSubjectKey = 'email_quote_draft_subject';
        adminSubjectKey = 'email_quote_draft_admin_subject';
        defaultClientSubject = `🍸 Tu cotización – ${eventDate}`;
        defaultAdminSubject = `[Nueva Cotización] ${fullName} – ${eventDate}`;
    }

    const [clientHtml, adminHtml, clientSubject, adminSubject] = await Promise.all([
        render(React.createElement(EmailComponent, { quote: quote as never, isAdmin: false })),
        render(React.createElement(EmailComponent, { quote: quote as never, isAdmin: true })),
        SettingsService.getResolvedValue(clientSubjectKey, emailVars, defaultClientSubject),
        SettingsService.getResolvedValue(adminSubjectKey, emailVars, defaultAdminSubject),
    ]);

    const adminTask = params.skipAdminEmail
        ? Promise.resolve({ ok: true })
        : sendResendEmail({
              to: ADMIN_EMAIL,
              subject: adminSubject,
              html: adminHtml,
          });

    const clientEmail = quote.client_email?.trim() || '';
    if (params.skipClientEmail || !clientEmail) {
        await adminTask;
        return { ok: true, skipped: true };
    }

    if (source === 'auto') {
        const settings = await getEmailNotificationSettings();
        const flagEnabled = isDirectSale
            ? settings.webDirectOrder
            : kind === 'confirmation'
              ? settings.eventConfirmed
              : settings.webEventQuote;

        if (!settings.enabled || !flagEnabled) {
            await Promise.all([
                adminTask,
                insertNotificationLog({
                    quoteId: quote.id,
                    clientId: quote.client_id,
                    channel: 'email',
                    eventType,
                    recipientEmail: clientEmail,
                    recipientName: fullName,
                    messagePreview: clientSubject,
                    status: 'skipped',
                    error: 'Desactivado en configuración de Correo',
                    targetDate: quote.event_date,
                    source: 'auto',
                }),
            ]);
            return { ok: true, skipped: true };
        }
    }

    const [clientRes] = await Promise.all([
        sendAndLogEmail({
            to: clientEmail,
            subject: clientSubject,
            html: clientHtml,
            logMeta: {
                quoteId: quote.id,
                clientId: quote.client_id,
                eventType,
                recipientName: fullName,
                messagePreview: clientSubject,
                targetDate: quote.event_date,
                source,
            },
        }),
        adminTask,
    ]);

    return clientRes;
}

export type ResendQuoteEmailMode = 'auto' | 'quote' | 'confirmed' | 'payment' | 'dispatch';

/**
 * Reenvío manual de correo desde /admin/reminders (Últimos envíos) o /admin/quotes/[id].
 * Ignora interruptores automáticos por ser acción humana explícita.
 */
export async function resendQuoteEmail(
    quote: Quote & { quote_items?: QuoteItem[] },
    mode: ResendQuoteEmailMode = 'auto'
): Promise<{ ok: boolean; sentKind?: string; error?: string }> {
    const email = quote.client_email?.trim();
    if (!email) {
        return { ok: false, error: 'El cliente no tiene correo electrónico registrado.' };
    }

    const isDirect = quote.service_type === 'direct' || quote.dispenser === 'desechable';
    const payments = Array.isArray(quote.payments) ? quote.payments : [];
    const lastPayment = payments.length > 0 ? payments[payments.length - 1] : null;
    const balance = getQuoteBalance(quote);

    let effectiveMode: Exclude<ResendQuoteEmailMode, 'auto'>;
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

    if (effectiveMode === 'dispatch') {
        const { sendDirectSaleDispatchEmail } = await import('@/lib/services/directSaleEmailService');
        const res = await sendDirectSaleDispatchEmail(quote, { ignoreToggle: true, source: 'manual', eventType: 'manual_resend' });
        return { ...res, sentKind: 'aviso de despacho' };
    }

    if (effectiveMode === 'payment') {
        if (!lastPayment) {
            return { ok: false, error: 'Esta cotización aún no tiene pagos registrados para reenviar.' };
        }
        const { sendPaymentRegisteredEmail } = await import('@/lib/services/paymentEmailService');
        const res = await sendPaymentRegisteredEmail(
            quote,
            Number(lastPayment.amount) || 0,
            balance,
            payments.length,
            { ignoreToggle: true, source: 'manual', eventType: 'manual_resend' }
        );
        return { ...res, sentKind: 'comprobante de pago' };
    }

    const docKind: QuoteDocKind =
        effectiveMode === 'confirmed' && !isDirect ? 'confirmation' : 'draft';
    const res = await sendQuoteDocumentEmails({
        quote,
        kind: docKind,
        source: 'manual',
        skipAdminEmail: true,
        eventTypeOverride: 'manual_resend',
    });

    const sentKind =
        isDirect
            ? 'resumen de pedido'
            : docKind === 'confirmation'
              ? 'confirmación de reserva'
              : 'cotización';

    return { ok: res.ok, error: res.error, sentKind };
}

/** Envío de correo de prueba rápido desde Configuración. */
export async function sendTestEmailNotification(
    toEmail: string,
    customMessage?: string
): Promise<{ ok: boolean; error?: string }> {
    const cleanEmail = toEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
        return { ok: false, error: 'Ingresa un correo electrónico válido.' };
    }

    const bodyText =
        customMessage?.trim() ||
        'Este correo confirma que el envío de notificaciones desde tu panel /admin hacia Resend está operativo.';

    const html = `<div style="font-family: -apple-system, sans-serif; max-width: 600px; margin: auto; padding: 32px; background: #fff; border-radius: 12px; color: #1e293b;">
        <p style="font-size: 13px; color: #94a3b8; margin-bottom: 16px;"><strong>[CORREO DE PRUEBA]</strong></p>
        <p style="font-size: 15px; line-height: 1.6;">${escapeHtml(bodyText).replace(/\n/g, '<br/>')}</p>
        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
        <p style="font-size: 12px; color: #94a3b8; text-align: center;">Cocktails on Tap — <a href="${SITE_URL}" style="color: #E2A049;">cocktailsontap.cl</a></p>
    </div>`;

    return sendAndLogEmail({
        to: cleanEmail,
        subject: '[PRUEBA] Notificación Cocktails on Tap',
        html,
        logMeta: {
            eventType: 'test',
            recipientName: 'Prueba Admin',
            messagePreview: `[PRUEBA] ${bodyText}`,
            source: 'manual',
        },
    });
}
