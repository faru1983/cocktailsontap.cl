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

export type ClientQuoteAddress = {
    address: string;
    comuna: string;
    otherComuna: string;
    lastUsed: string;
};

/** Direcciones únicas del historial de cotizaciones de un cliente (admin). */
export async function getClientAddressesFromQuotes(
    clientId: string
): Promise<{ success: boolean; addresses?: ClientQuoteAddress[]; error?: string }> {
    await checkAuth();
    if (!clientId) return { success: false, error: 'clientId requerido' };

    const db = createServerClient();
    const { data, error } = await db
        .from('quotes')
        .select('client_address, comuna_name, comuna_other, created_at')
        .eq('client_id', clientId)
        .not('client_address', 'is', null)
        .order('created_at', { ascending: false });

    if (error) return { success: false, error: error.message };

    const seen = new Map<string, ClientQuoteAddress>();
    for (const row of data ?? []) {
        const address = (row.client_address || '').trim();
        if (address.length < 5) continue;

        const comuna = (row.comuna_name || '').trim();
        const otherComuna = (row.comuna_other || '').trim();
        const key = `${address.toLowerCase()}|${comuna.toLowerCase()}|${otherComuna.toLowerCase()}`;
        if (seen.has(key)) continue;

        seen.set(key, {
            address,
            comuna,
            otherComuna,
            lastUsed: row.created_at,
        });
    }

    return { success: true, addresses: Array.from(seen.values()) };
}

// ── Update Client Admin ──────────────────────────────────────────────────
export async function updateClientAdmin(clientId: string, data: { first_name: string; last_name?: string; email: string; phone?: string }): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();

    const normalizedPhone = data.phone ? (normalizePhoneE164(data.phone) || data.phone) : (data.phone || '');

    try {
        const { syncClientFromContact } = await import('@/lib/services/clientService');
        await syncClientFromContact(
            clientId,
            {
                firstName: data.first_name,
                lastName: data.last_name,
                email: data.email,
                phone: normalizedPhone || null,
            },
            'admin',
            { promoteAsPrimary: true }
        );
    } catch (e: any) {
        return { success: false, error: e?.message || 'No se pudo actualizar el cliente.' };
    }

    // Proactive Sync: Update client info in ALL quotes with this client_id
    await db.from('quotes').update({
        client_name: data.first_name,
        client_lastname: data.last_name || '',
        client_email: data.email,
        client_phone: normalizedPhone || '',
        updated_at: new Date().toISOString()
    }).eq('client_id', clientId);

    // Sync Google Contact
    try {
        const { syncGoogleContact } = await import('@/lib/googleSync');
        const { data: fullClient } = await db.from('clients')
            .select('id, first_name, last_name, email, phone, google_contact_id')
            .eq('id', clientId)
            .single();

        if (fullClient) {
            await syncGoogleContact({
                resourceName: fullClient.google_contact_id || undefined,
                firstName: fullClient.first_name,
                lastName: fullClient.last_name || '',
                email: fullClient.email || undefined,
                phone: fullClient.phone || '',
            });
        }
    } catch (e) {
        console.error('Error syncing Google contact after client edit:', e);
    }

    revalidatePath('/admin/clients');
    revalidatePath(`/admin/clients/${clientId}`);
    revalidatePath('/admin/quotes'); 
    
    return { success: true };
}

// ── Delete Client Permanent ──────────────────────────────────────────────
export async function deleteClientPermanent(clientId: string): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();

    try {
        // Confirmamos que el cliente todavía existe antes de iniciar una eliminación irreversible.
        const { data: client, error: clientError } = await db
            .from('clients')
            .select('id')
            .eq('id', clientId)
            .single();

        if (clientError || !client) {
            return { success: false, error: 'Cliente no encontrado.' };
        }

        // Obtenemos todas sus cotizaciones para limpiar primero las tablas que dependen de ellas.
        const { data: quotes, error: quotesError } = await db
            .from('quotes')
            .select('id')
            .eq('client_id', clientId);

        if (quotesError) throw quotesError;
        const quoteIds = (quotes || []).map((quote) => quote.id);

        // Los eventos de etapa apuntan al cliente, cotizaciones y touchpoints; deben salir primero.
        const { error: stageEventsError } = await db
            .from('client_stage_events')
            .delete()
            .eq('client_id', clientId);
        if (stageEventsError) throw stageEventsError;

        if (quoteIds.length > 0) {
            // Borramos los hijos de cada cotización antes de eliminar la cotización principal.
            const quoteDependencies = await Promise.all([
                db.from('quote_items').delete().in('quote_id', quoteIds),
                db.from('reminder_logs').delete().in('quote_id', quoteIds),
            ]);
            const dependencyError = quoteDependencies.find((result) => result.error)?.error;
            if (dependencyError) throw dependencyError;

            const { error: deleteQuotesError } = await db
                .from('quotes')
                .delete()
                .in('id', quoteIds);
            if (deleteQuotesError) throw deleteQuotesError;
        }

        // Quitamos las relaciones restantes del CRM para no dejar datos personales huérfanos.
        const clientDependencies = await Promise.all([
            db.from('client_identifiers').delete().eq('client_id', clientId),
            db.from('client_touchpoints').delete().eq('client_id', clientId),
            db.from('client_merge_logs').delete().or(`from_client_id.eq.${clientId},into_client_id.eq.${clientId}`),
            db.from('clients').update({ merged_into_id: null }).eq('merged_into_id', clientId),
        ]);
        const clientDependencyError = clientDependencies.find((result) => result.error)?.error;
        if (clientDependencyError) throw clientDependencyError;

        const { error: deleteClientError } = await db
            .from('clients')
            .delete()
            .eq('id', clientId);
        if (deleteClientError) throw deleteClientError;

        revalidatePath('/admin/clients');
        revalidatePath('/admin/quotes');
        return { success: true };
    } catch (error: unknown) {
        console.error('Error deleting client permanently:', error);
        return {
            success: false,
            error: error instanceof Error
                ? error.message
                : 'No se pudo eliminar el cliente y sus cotizaciones.',
        };
    }
}

export async function setClientPrimaryIdentifierAdmin(
    clientId: string,
    identifierId: string
): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const { setPrimaryIdentifier } = await import('@/lib/services/clientService');
    const res = await setPrimaryIdentifier(clientId, identifierId);
    if (!res.success) return res;
    revalidatePath(`/admin/clients/${clientId}`);
    revalidatePath('/admin/clients');
    return { success: true };
}

export async function addClientIdentifierAdmin(
    clientId: string,
    type: 'email' | 'phone',
    value: string
): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const { addClientIdentifier } = await import('@/lib/services/clientService');
    const { normalizePhoneE164, isValidPhoneE164 } = await import('@/lib/phone');

    const trimmed = value.trim();
    if (!trimmed) return { success: false, error: 'Ingresa un valor.' };

    let normalized = trimmed;
    if (type === 'email') {
        normalized = trimmed.toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
            return { success: false, error: 'Email inválido.' };
        }
    } else {
        const e164 = normalizePhoneE164(trimmed);
        if (!e164 || !isValidPhoneE164(e164)) {
            return { success: false, error: 'Celular inválido.' };
        }
        normalized = e164;
    }

    const res = await addClientIdentifier(clientId, type, normalized, 'admin');
    if (!res.success) return res;

    revalidatePath(`/admin/clients/${clientId}`);
    revalidatePath('/admin/clients');
    return { success: true };
}

export async function deleteClientIdentifierAdmin(
    clientId: string,
    identifierId: string
): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const { removeClientIdentifier } = await import('@/lib/services/clientService');
    const res = await removeClientIdentifier(clientId, identifierId);
    if (!res.success) return res;

    revalidatePath(`/admin/clients/${clientId}`);
    revalidatePath('/admin/clients');
    return { success: true };
}

export async function updateClientCrmAdmin(
    clientId: string,
    data: {
        lifecycle_stage?: string;
        notes?: string | null;
        tags?: string[];
        intent?: string | null;
    }
): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();
    const lifecycle = await import('@/lib/services/clientLifecycleService');

    try {
        if (data.lifecycle_stage) {
            if (!(lifecycle.LIFECYCLE_STAGES as string[]).includes(data.lifecycle_stage)) {
                return { success: false, error: 'Etapa inválida.' };
            }
            await lifecycle.advanceClientStage(
                clientId,
                data.lifecycle_stage as import('@/lib/services/clientLifecycleService').ClientLifecycleStage,
                {
                    reason: 'Manual admin stage change',
                    source: 'admin',
                    force: true,
                    intent: (data.intent ?? undefined) as
                        | import('@/lib/services/clientLifecycleService').ClientIntent
                        | undefined,
                }
            );
        }

        const patch: Record<string, unknown> = {
            updated_at: new Date().toISOString(),
            last_activity_at: new Date().toISOString(),
        };
        if (data.notes !== undefined) patch.notes = data.notes;
        if (data.tags !== undefined) patch.tags = data.tags;
        if (data.intent !== undefined && !data.lifecycle_stage) {
            patch.intent = data.intent;
        }

        if (data.notes !== undefined || data.tags !== undefined || (data.intent !== undefined && !data.lifecycle_stage)) {
            const { error } = await db.from('clients').update(patch).eq('id', clientId);
            if (error) return { success: false, error: error.message };
        }

        revalidatePath(`/admin/clients/${clientId}`);
        revalidatePath('/admin/clients');
        return { success: true };
    } catch (e: any) {
        return { success: false, error: e?.message || 'No se pudo actualizar el CRM.' };
    }
}

// ── Sync Client With Google ─────────────────────────────────────────────
export async function syncClientWithGoogle(clientId: string): Promise<{ success: boolean; error?: string }> {
    await checkAuth();
    const db = createServerClient();
    try {
        const { data: client } = await db.from('clients')
            .select('id, first_name, last_name, email, phone, google_contact_id')
            .eq('id', clientId)
            .single();

        if (!client) return { success: false, error: 'Cliente no encontrado.' };

        // Fetch their latest quote for context (address, etc)
        const { data: latestQuote } = await db.from('quotes')
            .select('client_address, comuna_name, comuna_other, region_name, event_date, token')
            .eq('client_id', clientId)
            .order('created_at', { ascending: false })
            .limit(1)
            .single();

        const { syncGoogleContact } = await import('@/lib/googleSync');

        const fullAddress = latestQuote ? formatQuoteAddress(latestQuote) : undefined;
        const quoteUrl = latestQuote ? `${SITE_URL}/cotizar/${latestQuote.token}` : undefined;

        const clientAddress = latestQuote?.client_address?.trim() || '';
        // Rule: Only sync if address is not empty and contains at least one letter (avoiding just ZIP codes or numbers)
        const isAddressComplete = clientAddress.length > 0 && /[a-zA-Z]/.test(clientAddress);

        const googleId = await syncGoogleContact({
            resourceName: client.google_contact_id || undefined,
            firstName: client.first_name,
            lastName: client.last_name || '',
            email: client.email,
            phone: client.phone || '',
            address: isAddressComplete ? fullAddress : undefined,
            eventDate: latestQuote?.event_date,
            quoteUrl: quoteUrl,
            confirmed: false
        });

        if (googleId && googleId !== client.google_contact_id) {
            await db.from('clients').update({ google_contact_id: googleId }).eq('id', clientId);
        }

        revalidatePath(`/admin/clients/${clientId}`);
        return { success: true };
    } catch (e: any) {
        console.error('Error in syncClientWithGoogle:', e);
        return { success: false, error: e.message };
    }
}