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
const SaveEventTypeInputSchema = z.object({
    id: z.string().uuid().optional(),
    name: z.string().min(1, 'El nombre es obligatorio').max(100),
    icon: z.string().max(50).optional().nullable(),
    display_order: z.number().int().optional().default(0),
});

// ── Event Types Management ──────────────────────────────────────────────
export async function saveEventType(data: unknown) {
    await checkAuth();
    const parsed = SaveEventTypeInputSchema.safeParse(data);
    if (!parsed.success) {
        return { success: false, error: parsed.error.issues[0]?.message || 'Datos de temática inválidos' };
    }
    const db = createServerClient();
    const { error } = await db.from('event_types').upsert(parsed.data);
    if (error) throw new Error(error.message);
    revalidatePath('/admin/settings');
    revalidatePath('/cotizar');
    updateTag('product-data');
    return { success: true };
}

export async function deleteEventType(id: string) {
    await checkAuth();
    const db = createServerClient();
    const { error } = await db.from('event_types').delete().eq('id', id);
    if (error) throw new Error(error.message);
    revalidatePath('/admin/settings');
    revalidatePath('/cotizar');
    updateTag('product-data');
    return { success: true };
}

// ── Cobertura (regiones / comunas) ───────────────────────────────────────
function revalidateCoveragePaths() {
    revalidatePath('/admin/cobertura');
    revalidatePath('/admin/settings');
    revalidatePath('/cotizar');
    revalidatePath('/eventos');
    revalidatePath('/barriles');
    updateTag('product-data');
}

export async function updateQuickRegionField(
    id: string,
    updates: {
        cost?: number | null;
        direct_sale_delivery_cost?: number | null;
        free_from?: number | null;
        event_min_portatil_liters?: number | null;
        event_min_muro_liters?: number | null;
        is_active?: boolean;
        available_for_events?: boolean;
        available_for_direct?: boolean;
        shipping_carrier?: 'own' | 'blue_express';
        blue_express_zone?: 'misma_zona' | 'centro' | 'extremo' | null;
    }
) {
    await checkAuth();
    if (
        updates.event_min_portatil_liters !== undefined &&
        updates.event_min_portatil_liters !== null &&
        (!Number.isInteger(updates.event_min_portatil_liters) ||
            updates.event_min_portatil_liters < 5 ||
            updates.event_min_portatil_liters > 500)
    ) {
        throw new Error('El mínimo regional para Dispensador Portátil debe estar entre 5L y 500L (o vacío para usar 10L).');
    }
    if (
        updates.event_min_muro_liters !== undefined &&
        updates.event_min_muro_liters !== null &&
        (!Number.isInteger(updates.event_min_muro_liters) ||
            updates.event_min_muro_liters < 20 ||
            updates.event_min_muro_liters > 1000)
    ) {
        throw new Error('El mínimo regional para Muro de Coctelería debe estar entre 20L y 1000L (o vacío para usar 60L).');
    }
    const db = createServerClient();
    const { error } = await db.from('regions').update(updates).eq('id', id);
    if (error) throw new Error(error.message);
    revalidateCoveragePaths();
    return { success: true };
}

export async function updateQuickComunaField(
    id: string,
    updates: {
        cost?: number | null;
        direct_sale_delivery_cost?: number | null;
        free_from?: number | null;
        is_active?: boolean;
        shipping_carrier?: 'own' | 'blue_express' | null;
        blue_express_zone?: 'misma_zona' | 'centro' | 'extremo' | null;
    }
) {
    await checkAuth();
    const db = createServerClient();
    const { error } = await db.from('comunas').update(updates).eq('id', id);
    if (error) throw new Error(error.message);
    revalidateCoveragePaths();
    return { success: true };
}

export async function updateComunasCarrier(
    ids: string[],
    shipping_carrier: 'own' | 'blue_express' | null,
    blue_express_zone: 'misma_zona' | 'centro' | 'extremo' | null
) {
    await checkAuth();
    if (!ids.length) return { success: true };
    const db = createServerClient();
    const { error } = await db
        .from('comunas')
        .update({ shipping_carrier, blue_express_zone })
        .in('id', ids);
    if (error) throw new Error(error.message);
    revalidateCoveragePaths();
    return { success: true };
}

export async function saveBlueExpressRates(rates: {
    misma_zona: { M: number; L: number };
    centro: { M: number; L: number };
    extremo: { M: number; L: number };
}) {
    await checkAuth();
    const { parseBlueExpressRates, BLUE_EXPRESS_RATES_SETTING_KEY } = await import('@/lib/blueExpress');
    const parsed = parseBlueExpressRates(rates);
    const db = createServerClient();
    const { error } = await db.from('site_settings').upsert(
        {
            key: BLUE_EXPRESS_RATES_SETTING_KEY,
            category: 'shipping',
            value: JSON.stringify(parsed),
            is_active: true,
            description: 'Tarifas Blue Express domicilio: M/L por zona misma_zona, centro y extremo (CLP).',
        },
        { onConflict: 'key' }
    );
    if (error) throw new Error(error.message);
    revalidateCoveragePaths();
    return { success: true };
}

export async function saveBlueExpressTransitDays(transitDays: {
    misma_zona: { minDays: number; maxDays: number };
    centro: { minDays: number; maxDays: number };
    extremo: { minDays: number; maxDays: number };
    deliveryDaysMode?: 'mon_fri' | 'mon_sat';
}) {
    await checkAuth();
    const { parseBlueExpressTransitDays, BLUE_EXPRESS_TRANSIT_SETTING_KEY } = await import('@/lib/blueExpress');
    const parsed = parseBlueExpressTransitDays(transitDays);
    const db = createServerClient();
    const { error } = await db.from('site_settings').upsert(
        {
            key: BLUE_EXPRESS_TRANSIT_SETTING_KEY,
            category: 'shipping',
            value: JSON.stringify(parsed),
            is_active: true,
            description: 'Tiempos estimados de tránsito Blue Express (en días hábiles) por zona: misma_zona, centro y extremo.',
        },
        { onConflict: 'key' }
    );
    if (error) throw new Error(error.message);
    revalidateCoveragePaths();
    return { success: true };
}

export async function saveShippingMethodsSettings(config: any) {
    await checkAuth();
    const { parseShippingMethodsConfig, SHIPPING_METHODS_SETTING_KEY } = await import('@/lib/shippingMethods');
    const parsed = parseShippingMethodsConfig(config);
    const db = createServerClient();
    const { error } = await db.from('site_settings').upsert(
        {
            key: SHIPPING_METHODS_SETTING_KEY,
            category: 'shipping',
            value: JSON.stringify(parsed),
            is_active: true,
            description: 'Configuración de métodos de envío: Transporte Propio (Desechables y Eventos), Blue Express, días hábiles, anticipación y fechas bloqueadas.',
        },
        { onConflict: 'key' }
    );
    if (error) throw new Error(error.message);
    revalidateCoveragePaths();
    return { success: true };
}

export async function bulkApplyRegionComunaRate(params: {
    regionId: string;
    target: 'direct' | 'event';
    rate: number | null;
}) {
    await checkAuth();
    const { regionId, target, rate } = params;
    if (!regionId) throw new Error('ID de región requerido');
    const db = createServerClient();
    const updateField = target === 'direct' ? 'direct_sale_delivery_cost' : 'cost';
    const { error } = await db
        .from('comunas')
        .update({ [updateField]: rate })
        .eq('region_id', regionId);
    if (error) throw new Error(error.message);
    revalidateCoveragePaths();
    return { success: true };
}