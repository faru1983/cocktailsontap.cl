import { createServerClient } from '@/lib/supabaseServer';
import { getEventCapacityConfig } from '@/lib/services/eventCapacityService';
import { ACTIVE_CAPACITY_STATUSES, type EventCapacityConfig } from '@/lib/eventCapacity';
import {
    AGENDA_CONFIG_SETTING_KEY,
    DEFAULT_AGENDA_CHECKLIST_CONFIG,
    parseAgendaChecklistConfig,
    type AgendaChecklistConfig,
    type AgendaProductCatalogItem,
    type AgendaQuoteInput,
} from '@/lib/agendaChecklist';

export interface AgendaRangePayload {
    startDate: string;
    endDate: string;
    quotes: AgendaQuoteInput[];
    catalog: AgendaProductCatalogItem[];
    config: AgendaChecklistConfig;
    capacityConfig: EventCapacityConfig;
    checklistStates: Record<string, string[]>;
}

export async function getAgendaChecklistConfig(): Promise<AgendaChecklistConfig> {
    const db = createServerClient();
    const { data, error } = await db
        .from('site_settings')
        .select('value, is_active')
        .eq('key', AGENDA_CONFIG_SETTING_KEY)
        .maybeSingle();

    if (error) {
        console.error('[agendaService] getAgendaChecklistConfig error:', error);
        return { ...DEFAULT_AGENDA_CHECKLIST_CONFIG, productRules: {} };
    }
    if (!data || !data.is_active) {
        return { ...DEFAULT_AGENDA_CHECKLIST_CONFIG, productRules: {} };
    }
    return parseAgendaChecklistConfig(data.value);
}

export async function getAgendaDataForRange(
    startDate: string,
    endDate: string,
): Promise<AgendaRangePayload> {
    const db = createServerClient();

    const [quotesRes, productsRes, config, capacityConfig, checklistRes] = await Promise.all([
        db
            .from('quotes')
            .select(`
                id,
                token,
                status,
                service_type,
                dispenser,
                glassware_type,
                glassware_quantity,
                event_date,
                start_time,
                pickup_date,
                pickup_time,
                client_name,
                client_lastname,
                client_phone,
                client_address,
                comuna_name,
                comuna_other,
                region_name,
                guests,
                comments,
                total_price,
                total_liters,
                payments,
                dispatch_mode,
                dispatch_carrier_name,
                dispatch_tracking_number,
                quote_items (
                    id,
                    product_id,
                    product_name,
                    size,
                    size_value,
                    quantity,
                    is_disposable,
                    variant
                )
            `)
            .in('status', [...ACTIVE_CAPACITY_STATUSES])
            .gte('event_date', startDate)
            .lte('event_date', endDate)
            .order('event_date', { ascending: true })
            .order('start_time', { ascending: true, nullsFirst: false }),
        db
            .from('products')
            .select('id, name, is_active, hide_from_recipes, categories(name)')
            .order('display_order', { ascending: true }),
        getAgendaChecklistConfig(),
        getEventCapacityConfig(),
        db
            .from('agenda_checklist_states')
            .select('checklist_date, checked_keys')
            .gte('checklist_date', startDate)
            .lte('checklist_date', endDate),
    ]);

    if (quotesRes.error) console.error('[agendaService] quotes error:', quotesRes.error);
    if (productsRes.error) console.error('[agendaService] products error:', productsRes.error);
    if (checklistRes.error) console.error('[agendaService] checklist_states error:', checklistRes.error);

    const catalog: AgendaProductCatalogItem[] = (productsRes.data || []).map((p: any) => ({
        id: p.id,
        name: p.name,
        categoryName: Array.isArray(p.categories) ? p.categories[0]?.name ?? null : p.categories?.name ?? null,
        isActive: Boolean(p.is_active),
        hideFromRecipes: Boolean(p.hide_from_recipes),
    }));

    const checklistStates: Record<string, string[]> = {};
    for (const row of checklistRes.data || []) {
        const key = String(row.checklist_date).slice(0, 10);
        checklistStates[key] = Array.isArray(row.checked_keys)
            ? row.checked_keys.filter((v: unknown): v is string => typeof v === 'string')
            : [];
    }

    return {
        startDate,
        endDate,
        quotes: (quotesRes.data || []) as unknown as AgendaQuoteInput[],
        catalog,
        config,
        capacityConfig,
        checklistStates,
    };
}

export async function saveAgendaChecklistState(
    checklistDate: string,
    checkedKeys: string[],
): Promise<{ ok: boolean; error?: string }> {
    const db = createServerClient();
    const { error } = await db
        .from('agenda_checklist_states')
        .upsert(
            {
                checklist_date: checklistDate,
                checked_keys: checkedKeys,
                updated_at: new Date().toISOString(),
            },
            { onConflict: 'checklist_date' },
        );

    if (error) {
        console.error('[agendaService] saveAgendaChecklistState error:', error);
        return { ok: false, error: error.message };
    }
    return { ok: true };
}

export async function saveAgendaChecklistConfig(
    config: AgendaChecklistConfig,
): Promise<{ ok: boolean; error?: string }> {
    const db = createServerClient();
    const { error } = await db
        .from('site_settings')
        .upsert(
            {
                key: AGENDA_CONFIG_SETTING_KEY,
                category: 'agenda',
                value: JSON.stringify(config),
                is_active: true,
                description: 'Reglas de cálculo de vasos, hielo, garnish y equipos para /admin/agenda',
            },
            { onConflict: 'key' },
        );

    if (error) {
        console.error('[agendaService] saveAgendaChecklistConfig error:', error);
        return { ok: false, error: error.message };
    }
    return { ok: true };
}
