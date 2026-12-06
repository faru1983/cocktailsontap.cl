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

export async function saveAdminSettings(formData: FormData): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();
    const reviewMode = formData.get('review_mode') as string;
    const reviewTemplate = formData.get('review_template') as string;
    const reviewLink = formData.get('review_link') as string;

    await Promise.all([
        db.from('admin_settings').upsert({ key: 'review_mode', value: reviewMode }),
        db.from('admin_settings').upsert({ key: 'review_template', value: reviewTemplate }),
        db.from('admin_settings').upsert({ key: 'review_link', value: reviewLink }),
    ]);
    revalidatePath('/admin/settings');
    return { success: true };
}


// ── Site Settings (Cerebro Central) Management ──────────────────────────────
export async function updateSiteSetting(id: string, data: { value: string; is_active: boolean }): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();
    const { error } = await db.from('site_settings').update({ 
        value: data.value, 
        is_active: data.is_active,
        updated_at: new Date().toISOString() 
    }).eq('id', id);

    if (error) return { success: false, error: error.message };
    revalidatePath('/admin/settings');
    updateTag('product-data');
    return { success: true };
}

export async function upsertEventCapacitySetting(data: {
    portableDispensers: number;
    muroDispensers: number;
}): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const portable = Math.max(0, Math.floor(Number(data.portableDispensers) || 0));
    const muro = Math.max(0, Math.floor(Number(data.muroDispensers) || 0));
    const payload = JSON.stringify({ portableDispensers: portable, muroDispensers: muro });

    const db = createServerClient();
    const { data: existing } = await db
        .from('site_settings')
        .select('id')
        .eq('key', 'event_capacity_config')
        .maybeSingle();

    const now = new Date().toISOString();
    const res = existing?.id
        ? await db
              .from('site_settings')
              .update({ value: payload, is_active: true, updated_at: now })
              .eq('id', existing.id)
        : await db.from('site_settings').insert({
              key: 'event_capacity_config',
              value: payload,
              category: 'shipping',
              is_active: true,
              description: 'Capacidad diaria máxima de Dispensadores Portátiles (2 barriles c/u) y Muros de Coctelería',
              updated_at: now,
          });

    if (res.error) return { success: false, error: res.error.message };
    revalidatePath('/admin');
    revalidatePath('/admin/settings');
    revalidatePath('/eventos');
    return { success: true };
}

// ── Centro Unificado de Notificaciones (/admin/reminders & /admin/quotes/[id]) ──

export async function saveEmailNotificationSettingsAction(
    settings: Partial<import('@/lib/services/emailService').EmailNotificationSettings>
): Promise<{
    success: boolean;
    settings?: import('@/lib/services/emailService').EmailNotificationSettings;
    error?: string;
}> {
    await checkAuth();
    const { saveEmailNotificationSettings } = await import('@/lib/services/emailService');
    const res = await saveEmailNotificationSettings(settings);
    revalidatePath('/admin/reminders');
    return res;
}

export async function sendTestEmailAction(
    email: string,
    customMessage?: string
): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const { sendTestEmailNotification } = await import('@/lib/services/emailService');
    const res = await sendTestEmailNotification(email, customMessage);
    revalidatePath('/admin/reminders');
    if (!res.ok) return { success: false, error: res.error || 'No se pudo enviar el correo de prueba.' };
    return { success: true };

}

export async function saveWhatsappNotificationSettingsAction(
    settings: Partial<import('@/lib/services/deskcommService').WhatsappNotificationSettings>
): Promise<{
    success: boolean;
    settings?: import('@/lib/services/deskcommService').WhatsappNotificationSettings;
    error?: string;
}> {
    await checkAuth();
    const { saveWhatsappNotificationSettings } = await import('@/lib/services/deskcommService');
    const res = await saveWhatsappNotificationSettings(settings);
    revalidatePath('/admin/reminders');
    return res;
}

export async function sendTestWhatsappAction(
    phone: string,
    customMessage?: string
): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const { sendTestWhatsappViaDeskcomm } = await import('@/lib/services/deskcommService');
    const res = await sendTestWhatsappViaDeskcomm(phone, customMessage);
    revalidatePath('/admin/reminders');
    if (!res.ok) return { success: false, error: res.error || 'No se pudo enviar la prueba.' };
    return { success: true };
}