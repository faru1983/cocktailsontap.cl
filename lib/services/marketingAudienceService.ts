/**
 * Servicio de audiencias para /admin/marketing.
 * Sincroniza segmentos reales desde Supabase hacia 5 grupos dedicados (COT - ...)
 * en Mailrelay, respetando bajas, supresiones y protegiendo listas externas.
 */

import { createServerClient } from '@/lib/supabaseServer';
import {
    createMailrelayGroup,
    importSubscribersCsvToGroup,
    listGroupSubscribers,
    listMailrelayGroups,
    removeSubscribersFromGroup,
    type MailrelayGroup,
} from '@/lib/services/mailrelayService';

export type MarketingSegmentKey =
    | 'all_customers'
    | 'event_customers'
    | 'direct_customers'
    | 'engaged'
    | 'lost';

export interface MarketingSegmentDefinition {
    key: MarketingSegmentKey;
    groupName: string;
    description: string;
    badgeLabel: string;
    helperText: string;
}

export const MARKETING_SEGMENTS: MarketingSegmentDefinition[] = [
    {
        key: 'all_customers',
        groupName: 'COT - Clientes (Todos)',
        description: 'Todos los clientes confirmados o completados (Eventos + Barriles 5L)',
        badgeLabel: 'Clientes',
        helperText: 'Incluye a todos tus clientes actuales (Eventos y Barriles Desechables).',
    },
    {
        key: 'event_customers',
        groupName: 'COT - Clientes Eventos',
        description: 'Clientes que realizaron o confirmaron eventos con Cocktails on Tap',
        badgeLabel: 'Eventos',
        helperText: 'Clientes con al menos 1 evento confirmado o completado.',
    },
    {
        key: 'direct_customers',
        groupName: 'COT - Clientes Barriles 5L',
        description: 'Clientes que compraron barriles desechables de 5L',
        badgeLabel: 'Barriles 5L',
        helperText: 'Clientes con al menos 1 compra de barriles 5L confirmada, en reparto o completada.',
    },
    {
        key: 'engaged',
        groupName: 'COT - Interesados',
        description: 'Personas con cotización vigente en borrador sin compra previa',
        badgeLabel: 'Interesados',
        helperText: 'Coincide con la pestaña Interesados de /admin/clients.',
    },
    {
        key: 'lost',
        groupName: 'COT - Perdidos',
        description: 'Personas cuyas cotizaciones o reservas fueron canceladas sin compra',
        badgeLabel: 'Perdidos',
        helperText: 'Coincide con la pestaña Perdidos de /admin/clients (ideal para reactivación).',
    },
];

export interface SegmentContact {
    email: string;
    name: string;
    whatsappPhone: string;
}

export interface StoredGroupSyncMeta {
    mailrelayGroupId: number;
    lastSyncedAt: string | null;
    lastImportId: number | null;
    lastImportedCount: number;
    lastRemovedCount: number;
}

export type StoredMarketingGroupsConfig = Partial<Record<MarketingSegmentKey, StoredGroupSyncMeta>>;

export interface AudienceSegmentOverview extends MarketingSegmentDefinition {
    supabaseCount: number;
    mailrelayGroupId: number | null;
    mailrelayCount: number | null;
    lastSyncedAt: string | null;
    lastImportId: number | null;
    lastRemovedCount: number;
}

export interface SyncSegmentResult {
    key: MarketingSegmentKey;
    groupName: string;
    mailrelayGroupId: number;
    supabaseCount: number;
    removedFromGroupCount: number;
    importId: number | null;
    syncedAt: string;
}

const SETTINGS_KEY = 'marketing_mailrelay_groups';
const SETTINGS_CATEGORY = 'marketing';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeEmail(raw: string | null | undefined): string | null {
    if (!raw) return null;
    const trimmed = raw.trim().toLowerCase();
    if (!trimmed || !EMAIL_REGEX.test(trimmed)) return null;
    return trimmed;
}

function escapeCsvCell(value: string): string {
    const clean = value.replace(/\r?\n/g, ' ').trim();
    if (clean.includes(',') || clean.includes('"')) {
        return `"${clean.replace(/"/g, '""')}"`;
    }
    return clean;
}

function buildContactsCsv(contacts: SegmentContact[]): string {
    return contacts
        .map((c) =>
            [escapeCsvCell(c.email), escapeCsvCell(c.name), escapeCsvCell(c.whatsappPhone)].join(',')
        )
        .join('\n');
}

export async function getStoredMarketingGroupsConfig(): Promise<StoredMarketingGroupsConfig> {
    const db = createServerClient();
    const { data, error } = await db
        .from('site_settings')
        .select('value')
        .eq('key', SETTINGS_KEY)
        .maybeSingle();

    if (error || !data?.value) return {};
    try {
        return JSON.parse(data.value) as StoredMarketingGroupsConfig;
    } catch {
        return {};
    }
}

async function saveStoredMarketingGroupsConfig(
    config: StoredMarketingGroupsConfig
): Promise<void> {
    const db = createServerClient();
    const { error } = await db.from('site_settings').upsert(
        {
            key: SETTINGS_KEY,
            category: SETTINGS_CATEGORY,
            value: JSON.stringify(config),
            is_active: true,
            description: 'Mapeo y estado de sincronización de grupos COT en Mailrelay',
        },
        { onConflict: 'key' }
    );
    if (error) {
        console.error('Error guardando marketing_mailrelay_groups en site_settings:', error);
    }
}

/**
 * Calcula los 5 segmentos desde Supabase excluyendo fusionados, emails inválidos y omitidos.
 */
export async function computeSupabaseSegments(): Promise<{
    segments: Record<MarketingSegmentKey, SegmentContact[]>;
    suppressedCount: number;
    totalUniqueWithEmail: number;
}> {
    const db = createServerClient();

    const [clientsRes, quotesRes, suppressionsRes] = await Promise.all([
        db
            .from('clients')
            .select('id, first_name, last_name, email, phone, lifecycle_stage')
            .is('merged_into_id', null)
            .not('email', 'is', null),
        db
            .from('quotes')
            .select('client_id, service_type, status')
            .not('client_id', 'is', null),
        db
            .from('reminder_suppressions')
            .select('email')
            .not('email', 'is', null),
    ]);

    if (clientsRes.error) {
        throw new Error(`Error leyendo clientes de Supabase: ${clientsRes.error.message}`);
    }
    if (quotesRes.error) {
        throw new Error(`Error leyendo cotizaciones de Supabase: ${quotesRes.error.message}`);
    }

    const suppressedEmails = new Set<string>();
    for (const row of suppressionsRes.data || []) {
        const em = normalizeEmail(row.email);
        if (em) suppressedEmails.add(em);
    }

    const clientQuoteFlags = new Map<
        string,
        { boughtEvent: boolean; boughtDirect: boolean }
    >();
    for (const q of quotesRes.data || []) {
        if (!q.client_id) continue;
        const current = clientQuoteFlags.get(q.client_id) || {
            boughtEvent: false,
            boughtDirect: false,
        };
        if (q.service_type === 'event' && (q.status === 'confirmed' || q.status === 'completed')) {
            current.boughtEvent = true;
        }
        if (
            q.service_type === 'direct' &&
            (q.status === 'confirmed' || q.status === 'in_delivery' || q.status === 'completed')
        ) {
            current.boughtDirect = true;
        }
        clientQuoteFlags.set(q.client_id, current);
    }

    const segmentsByKey: Record<MarketingSegmentKey, Map<string, SegmentContact>> = {
        all_customers: new Map(),
        event_customers: new Map(),
        direct_customers: new Map(),
        engaged: new Map(),
        lost: new Map(),
    };

    const uniqueEmails = new Set<string>();

    for (const c of clientsRes.data || []) {
        const email = normalizeEmail(c.email);
        if (!email || suppressedEmails.has(email)) continue;

        uniqueEmails.add(email);
        const fullName = [c.first_name, c.last_name].filter(Boolean).join(' ').trim();
        const contact: SegmentContact = {
            email,
            name: fullName || email.split('@')[0],
            whatsappPhone: (c.phone || '').trim(),
        };

        const stage = c.lifecycle_stage;
        if (stage === 'customer') {
            segmentsByKey.all_customers.set(email, contact);
            const flags = clientQuoteFlags.get(c.id);
            if (flags?.boughtEvent) {
                segmentsByKey.event_customers.set(email, contact);
            }
            if (flags?.boughtDirect) {
                segmentsByKey.direct_customers.set(email, contact);
            }
        } else if (stage === 'engaged') {
            segmentsByKey.engaged.set(email, contact);
        } else if (stage === 'lost') {
            segmentsByKey.lost.set(email, contact);
        }
    }

    return {
        segments: {
            all_customers: Array.from(segmentsByKey.all_customers.values()),
            event_customers: Array.from(segmentsByKey.event_customers.values()),
            direct_customers: Array.from(segmentsByKey.direct_customers.values()),
            engaged: Array.from(segmentsByKey.engaged.values()),
            lost: Array.from(segmentsByKey.lost.values()),
        },
        suppressedCount: suppressedEmails.size,
        totalUniqueWithEmail: uniqueEmails.size,
    };
}

/**
 * Resuelve los 5 grupos COT en Mailrelay (sin crearlos si no existen aún).
 */
export function splitManagedAndProtectedGroups(
    allGroups: MailrelayGroup[],
    storedConfig: StoredMarketingGroupsConfig
): {
    managedByKey: Partial<Record<MarketingSegmentKey, MailrelayGroup>>;
    protectedGroups: MailrelayGroup[];
} {
    const byId = new Map<number, MailrelayGroup>();
    const byName = new Map<string, MailrelayGroup>();
    for (const g of allGroups) {
        byId.set(g.id, g);
        byName.set(g.name.trim().toLowerCase(), g);
    }

    const managedIds = new Set<number>();
    const managedByKey: Partial<Record<MarketingSegmentKey, MailrelayGroup>> = {};

    for (const def of MARKETING_SEGMENTS) {
        const storedId = storedConfig[def.key]?.mailrelayGroupId;
        const found =
            (storedId ? byId.get(storedId) : undefined) ||
            byName.get(def.groupName.trim().toLowerCase());

        if (found) {
            managedByKey[def.key] = found;
            managedIds.add(found.id);
        }
    }

    const protectedGroups = allGroups.filter((g) => !managedIds.has(g.id));
    return { managedByKey, protectedGroups };
}

/**
 * Construye el resumen de audiencias cruzando Supabase + Mailrelay.
 */
export async function buildAudienceOverview(allGroups?: MailrelayGroup[]): Promise<{
    segments: AudienceSegmentOverview[];
    protectedGroups: MailrelayGroup[];
    suppressedCount: number;
    totalUniqueWithEmail: number;
}> {
    const [{ segments, suppressedCount, totalUniqueWithEmail }, storedConfig, groups] =
        await Promise.all([
            computeSupabaseSegments(),
            getStoredMarketingGroupsConfig(),
            allGroups ? Promise.resolve(allGroups) : listMailrelayGroups().catch(() => []),
        ]);

    const { managedByKey, protectedGroups } = splitManagedAndProtectedGroups(groups, storedConfig);

    const overview: AudienceSegmentOverview[] = MARKETING_SEGMENTS.map((def) => {
        const mrGroup = managedByKey[def.key];
        const meta = storedConfig[def.key];
        return {
            ...def,
            supabaseCount: segments[def.key].length,
            mailrelayGroupId: mrGroup?.id ?? meta?.mailrelayGroupId ?? null,
            mailrelayCount: mrGroup ? mrGroup.subscribers_count : null,
            lastSyncedAt: meta?.lastSyncedAt ?? null,
            lastImportId: meta?.lastImportId ?? null,
            lastRemovedCount: meta?.lastRemovedCount ?? 0,
        };
    });

    return {
        segments: overview,
        protectedGroups,
        suppressedCount,
        totalUniqueWithEmail,
    };
}

/**
 * Garantiza que exista el grupo COT en Mailrelay y sincroniza sus contactos.
 * - Quita únicamente de este grupo a quienes ya no corresponden en Supabase
 *   (preservando cualquier otro grupo histórico en Mailrelay).
 * - Sube todos los contactos vigentes mediante POST /imports (rápido, sin timeouts,
 *   respetando bajas/rebotes previos).
 */
export async function syncMarketingSegments(
    keysToSync?: MarketingSegmentKey[]
): Promise<SyncSegmentResult[]> {
    const targetKeys =
        keysToSync && keysToSync.length > 0
            ? keysToSync
            : MARKETING_SEGMENTS.map((s) => s.key);

    const [{ segments }, storedConfig, allGroups] = await Promise.all([
        computeSupabaseSegments(),
        getStoredMarketingGroupsConfig(),
        listMailrelayGroups(),
    ]);

    const { managedByKey } = splitManagedAndProtectedGroups(allGroups, storedConfig);
    const updatedConfig: StoredMarketingGroupsConfig = { ...storedConfig };
    const results: SyncSegmentResult[] = [];

    for (const key of targetKeys) {
        const def = MARKETING_SEGMENTS.find((s) => s.key === key);
        if (!def) continue;

        let mrGroup = managedByKey[key];
        if (!mrGroup) {
            mrGroup = await createMailrelayGroup(def.groupName, def.description);
        }

        const desiredContacts = segments[key];
        const desiredEmails = new Set(desiredContacts.map((c) => c.email));

        // Limpiar del grupo solo a quienes cambiaron de etapa (no toca otros grupos en Mailrelay)
        const existingSubscribers = await listGroupSubscribers(mrGroup.id);
        const idsToRemove = existingSubscribers
            .filter((sub) => {
                const em = normalizeEmail(sub.email);
                return !em || !desiredEmails.has(em);
            })
            .map((sub) => sub.id);

        if (idsToRemove.length > 0) {
            await removeSubscribersFromGroup(mrGroup.id, idsToRemove);
        }

        let importId: number | null = null;
        if (desiredContacts.length > 0) {
            const csv = buildContactsCsv(desiredContacts);
            const importRes = await importSubscribersCsvToGroup({
                groupId: mrGroup.id,
                fileName: `cot-${key}-${new Date().toISOString().slice(0, 10)}.csv`,
                csvContent: csv,
                existingSubscribers: 'replace',
            });
            importId = importRes.id ?? null;
        }

        const syncedAt = new Date().toISOString();
        updatedConfig[key] = {
            mailrelayGroupId: mrGroup.id,
            lastSyncedAt: syncedAt,
            lastImportId: importId,
            lastImportedCount: desiredContacts.length,
            lastRemovedCount: idsToRemove.length,
        };

        results.push({
            key,
            groupName: def.groupName,
            mailrelayGroupId: mrGroup.id,
            supabaseCount: desiredContacts.length,
            removedFromGroupCount: idsToRemove.length,
            importId,
            syncedAt,
        });
    }

    await saveStoredMarketingGroupsConfig(updatedConfig);
    return results;
}
