'use server';

import { z } from 'zod';
import { createServerClient } from '@/lib/supabaseServer';
import { revalidatePath, updateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { SITE_URL } from '@/lib/config';
import { GoogleSyncService } from '@/lib/services/googleSyncService';
import { validateSession } from '@/lib/adminAuth';
import type { Quote, QuoteItem } from '@/lib/types';
import { QuoteStatusSchema, UpdateQuoteAdminSchema } from '@/lib/types';
import { normalizePhoneE164 } from '@/lib/phone';
import { formatQuoteAddress } from '@/lib/geo';
import { escapeHtml } from '@/lib/utils';

async function checkAuth() {
    const isAuth = await validateSession();
    if (!isAuth) throw new Error('No autorizado. Sesión inválida.');
}

export async function sendTestReviewEmail(toEmail: string, template: string, reviewLink: string): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    if (!toEmail) return { success: false, error: 'Email de prueba es obligatorio.' };
    
    const fullName = 'Nombre del Cliente (Prueba)';
    const processedTemplate = (template || '').replace('{nombre}', fullName);
    const html = `<div style="font-family: -apple-system, sans-serif; max-width: 600px; margin: auto; padding: 32px; background: #fff; border-radius: 12px;">
        <p style="font-size: 15px; line-height: 1.7; color: #334155;"><strong>[EMAIL DE PRUEBA]</strong></p>
        <p style="font-size: 15px; line-height: 1.7; color: #334155;">${processedTemplate.replace(/\n/g, '<br/>')}</p>
        <div style="text-align: center; margin: 28px 0;">
          <a href="${reviewLink || ''}" style="background: #E2A049; color: #fff; padding: 14px 28px; border-radius: 10px; text-decoration: none; font-weight: 800; font-size: 15px;">⭐ Dejar reseña</a>
        </div>
        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
        <p style="font-size: 12px; color: #94a3b8;">Cocktails on Tap — <a href="${SITE_URL}" style="color: #E2A049;">cocktailsontap.cl</a></p>
    </div>`;

    const { sendResendEmail } = await import('@/lib/services/emailService');
    const sent = await sendResendEmail({
        to: toEmail,
        subject: '¡Gracias por elegirnos! Deja tu opinión 🌟 (Prueba)',
        html,
    });

    if (!sent.ok) return { success: false, error: sent.error };
    return { success: true };
}



export async function saveReminderTemplate(data: {
    id?: string;
    name: string;
    subject?: string;
    content: string;
    type: string;
    trigger?: string;
    auto_enabled?: boolean;
    auto_channel?: string;
    days_before?: number;
}): Promise<{ success: boolean; error?: string; template?: any }> {
    await checkAuth();
    const db = createServerClient();
    const trigger = data.trigger || 'draft_event';
    const allowed = new Set(['draft_event', 'anniversary_event', 'anniversary_direct']);
    if (!allowed.has(trigger)) return { success: false, error: 'Trigger inválido.' };

    const allowedChannels = new Set(['email', 'whatsapp', 'both']);
    const autoChannel = allowedChannels.has(String(data.auto_channel || ''))
        ? String(data.auto_channel)
        : 'email';

    const days = Math.min(365, Math.max(0, Math.trunc(Number(data.days_before ?? 7))));
    const payload: Record<string, unknown> = {
        name: data.name.trim(),
        subject: data.subject || '',
        content: data.content,
        type: data.type || 'both',
        trigger,
        auto_enabled: Boolean(data.auto_enabled),
        days_before: days,
        auto_channel: autoChannel,
    };
    if (data.id) payload.id = data.id;

    const { data: saved, error } = await db.from('reminder_templates').upsert(payload).select().single();
    if (error) return { success: false, error: error.message };
    revalidatePath('/admin/reminders');
    return { success: true, template: saved };
}

export async function deleteReminderTemplate(id: string): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();
    const { data: tpl } = await db.from('reminder_templates').select('name').eq('id', id).maybeSingle();
    // Congela el nombre en logs antes del SET NULL de la FK
    if (tpl?.name) {
        const { snapshotTemplateNameOnLogs } = await import('@/lib/services/reminderService');
        await snapshotTemplateNameOnLogs(id, tpl.name);
    }
    const { error } = await db.from('reminder_templates').delete().eq('id', id);
    if (error) return { success: false, error: error.message };
    revalidatePath('/admin/reminders');
    return { success: true };
}

// ── Batch Send Email/WhatsApp Reminders ──────────────────────────────────
export async function sendBatchReminders(
    quoteIds: string[],
    templateId: string,
    channel?: 'email' | 'whatsapp' | 'both'
): Promise<{ success: boolean; results?: any; error?: string }> {
    await checkAuth();
    const { sendManualBatchReminders } = await import('@/lib/services/reminderService');
    const res = await sendManualBatchReminders(quoteIds, templateId, channel);
    revalidatePath('/admin/reminders');
    return res;
}

// ── Send Test Reminder (Email / WhatsApp) ────────────────────────────────
export async function sendTestReminderEmail(
    toEmail: string,
    template: { subject: string; content: string }
): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const { sendTestReminderEmailService } = await import('@/lib/services/reminderService');
    const res = await sendTestReminderEmailService(toEmail, template);
    revalidatePath('/admin/reminders');
    return res;
}

export async function sendTestReminderWhatsapp(
    toPhone: string,
    template: { content: string }
): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const { sendTestReminderWhatsappService } = await import('@/lib/services/reminderService');
    const res = await sendTestReminderWhatsappService(toPhone, template);
    revalidatePath('/admin/reminders');
    return res;
}

export async function clearReminderLogsAction(): Promise<{
    success: boolean;
    deleted?: number;
    error?: string;
}> {
    await checkAuth();
    const { clearReminderLogs } = await import('@/lib/services/reminderService');
    const res = await clearReminderLogs();
    if (res.success) revalidatePath('/admin/reminders');
    return res;
}

// ── Reminder suppressions (email + phone) ────────────────────────────────
export async function addReminderSuppression(
    input: { email?: string; phone?: string; note?: string } | string,
    legacyNote?: string
): Promise<{ success: boolean; error?: string; suppression?: any }> {
    await checkAuth();
    const { normalizeReminderEmail, normalizeReminderPhone } = await import(
        '@/lib/services/reminderService'
    );

    const rawEmail = typeof input === 'string' ? input : input.email;
    const rawPhone = typeof input === 'string' ? '' : input.phone;
    const rawNote = typeof input === 'string' ? legacyNote : input.note;

    const normalizedEmail = normalizeReminderEmail(rawEmail);
    const normalizedPhone = normalizeReminderPhone(rawPhone);

    if (rawEmail && rawEmail.trim() && (!normalizedEmail || !normalizedEmail.includes('@'))) {
        return { success: false, error: 'Email inválido.' };
    }
    if (rawPhone && rawPhone.trim() && !normalizedPhone) {
        return { success: false, error: 'Teléfono inválido (usa formato +56 9 ...).' };
    }
    if (!normalizedEmail && !normalizedPhone) {
        return { success: false, error: 'Ingresa un email o un teléfono para omitir.' };
    }

    const db = createServerClient();
    const { data, error } = await db
        .from('reminder_suppressions')
        .insert({
            email: normalizedEmail || null,
            phone: normalizedPhone || null,
            note: rawNote?.trim() || null,
        })
        .select()
        .single();
    if (error) {
        if (error.code === '23505') {
            return { success: false, error: 'Ese email o teléfono ya está en omitidos.' };
        }
        return { success: false, error: error.message };
    }
    revalidatePath('/admin/reminders');
    return { success: true, suppression: data };
}

export async function deleteReminderSuppression(id: string): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();
    const { error } = await db.from('reminder_suppressions').delete().eq('id', id);
    if (error) return { success: false, error: error.message };
    revalidatePath('/admin/reminders');
    return { success: true };
}

// ── Reminder automation settings + run now ───────────────────────────────
export async function updateReminderCronSettings(data: {
    enabled?: boolean;
    minDraftAgeDays?: number;
    autoCancelExpiredEnabled?: boolean;
    autoCancelAfterDays?: number;
}): Promise<{
    success: boolean;
    settings?: import('@/lib/services/reminderService').ReminderCronSettings;
    error?: string;
}> {
    await checkAuth();
    const { saveReminderAutomationSettings } = await import('@/lib/services/reminderService');
    const res = await saveReminderAutomationSettings(data);
    if (res.success) revalidatePath('/admin/reminders');
    return res;
}

export async function runRemindersNow(): Promise<{
    success: boolean;
    summary?: any;
    error?: string;
}> {
    await checkAuth();
    const { runReminderJob } = await import('@/lib/services/reminderService');
    try {
        const summary = await runReminderJob({ respectSchedule: false });
        revalidatePath('/admin/reminders');
        return { success: true, summary };
    } catch (e: any) {
        return { success: false, error: e?.message || 'Error al ejecutar' };
    }
}