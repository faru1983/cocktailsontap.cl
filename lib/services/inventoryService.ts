import { createServerClient } from '@/lib/supabaseServer';
import {
    normalizeSupplierName,
    roundQty,
    type InventoryCountItemRow,
    type InventoryCountSummary,
    type InventoryItemRow,
} from '@/lib/inventory';
import type { InventoryCountSaveInput } from '@/lib/types';

type RawInventoryItemRow = {
    id: string;
    ingredient_id: string | null;
    name: string;
    category: string;
    unit_label: string;
    unit_price: number | string;
    supplier: string | null;
    optimal_stock: number | string;
    display_order: number | null;
    is_active: boolean;
    ingredients?:
        | {
              id: string;
              format_price: number | string;
              supplier: string | null;
              is_active: boolean;
          }
        | {
              id: string;
              format_price: number | string;
              supplier: string | null;
              is_active: boolean;
          }[]
        | null;
};

export interface InventoryDashboardPayload {
    items: InventoryItemRow[];
    counts: InventoryCountSummary[];
    latestCompletedCount: InventoryCountSummary | null;
    previousCompletedCount: InventoryCountSummary | null;
    activeDraftCount: InventoryCountSummary | null;
    latestQuantities: Record<string, number>;
    previousQuantities: Record<string, number>;
    draftQuantities: Record<string, number>;
    supplierOptions: string[];
    migrationPending?: boolean;
}

function mapRawItem(row: RawInventoryItemRow): InventoryItemRow {
    const linked = Array.isArray(row.ingredients) ? row.ingredients[0] : row.ingredients;
    const unitPrice = linked ? Number(linked.format_price) : Number(row.unit_price);
    const supplier = normalizeSupplierName(linked ? linked.supplier : row.supplier);

    return {
        id: row.id,
        ingredient_id: row.ingredient_id,
        name: row.name,
        category: row.category,
        unit_label: row.unit_label,
        unit_price: Number.isFinite(unitPrice) ? unitPrice : 0,
        supplier,
        optimal_stock: Number(row.optimal_stock) || 0,
        display_order: Number(row.display_order) || 0,
        is_active: row.is_active,
    };
}

function mapRawCount(row: Record<string, unknown>): InventoryCountSummary {
    return {
        id: String(row.id),
        count_date: String(row.count_date),
        status: row.status === 'completed' ? 'completed' : 'draft',
        total_value: Number(row.total_value) || 0,
        notes: row.notes ? String(row.notes) : null,
        created_at: String(row.created_at),
        updated_at: String(row.updated_at),
        completed_at: row.completed_at ? String(row.completed_at) : null,
    };
}

async function fetchQuantitiesForCount(
    db: ReturnType<typeof createServerClient>,
    countId: string | null | undefined
): Promise<Record<string, number>> {
    if (!countId) return {};
    const { data, error } = await db
        .from('inventory_count_items')
        .select('item_id, quantity')
        .eq('count_id', countId);

    if (error || !data) return {};
    const out: Record<string, number> = {};
    for (const row of data) {
        out[String(row.item_id)] = Number(row.quantity) || 0;
    }
    return out;
}

export async function fetchInventoryDashboardData(): Promise<InventoryDashboardPayload> {
    const db = createServerClient();

    const [itemsRes, countsRes, ingSuppliersRes] = await Promise.all([
        db
            .from('inventory_items')
            .select(`
                id,
                ingredient_id,
                name,
                category,
                unit_label,
                unit_price,
                supplier,
                optimal_stock,
                display_order,
                is_active,
                ingredients ( id, format_price, supplier, is_active )
            `)
            .order('display_order', { ascending: true })
            .order('name', { ascending: true }),
        db
            .from('inventory_counts')
            .select('id, count_date, status, total_value, notes, created_at, updated_at, completed_at')
            .order('count_date', { ascending: false })
            .order('created_at', { ascending: false })
            .limit(25),
        db.from('ingredients').select('supplier').not('supplier', 'is', null),
    ]);

    if (itemsRes.error) {
        const msg = itemsRes.error.message || '';
        const isMissingTable =
            itemsRes.error.code === '42P01' ||
            itemsRes.error.code === 'PGRST205' ||
            msg.includes('inventory_items');
        if (!isMissingTable) {
            console.error('fetchInventoryDashboardData items:', itemsRes.error);
        }
        return {
            items: [],
            counts: [],
            latestCompletedCount: null,
            previousCompletedCount: null,
            activeDraftCount: null,
            latestQuantities: {},
            previousQuantities: {},
            draftQuantities: {},
            supplierOptions: ['Distribuidora Dorsal'],
            migrationPending: isMissingTable,
        };
    }

    const items = ((itemsRes.data || []) as RawInventoryItemRow[]).map(mapRawItem);
    const counts = ((countsRes.data || []) as Record<string, unknown>[]).map(mapRawCount);

    const completedCounts = counts.filter((c) => c.status === 'completed');
    const latestCompletedCount = completedCounts[0] || null;
    const previousCompletedCount = completedCounts[1] || null;
    const activeDraftCount = counts.find((c) => c.status === 'draft') || null;

    const [latestQuantities, previousQuantities, draftQuantities] = await Promise.all([
        fetchQuantitiesForCount(db, latestCompletedCount?.id),
        fetchQuantitiesForCount(db, previousCompletedCount?.id),
        fetchQuantitiesForCount(db, activeDraftCount?.id),
    ]);

    const supplierSet = new Set<string>(['Distribuidora Dorsal']);
    for (const item of items) {
        if (item.supplier) supplierSet.add(item.supplier);
    }
    for (const row of (ingSuppliersRes.data || []) as { supplier: string | null }[]) {
        const norm = normalizeSupplierName(row.supplier);
        if (norm) supplierSet.add(norm);
    }

    return {
        items,
        counts,
        latestCompletedCount,
        previousCompletedCount,
        activeDraftCount,
        latestQuantities,
        previousQuantities,
        draftQuantities,
        supplierOptions: Array.from(supplierSet).sort((a, b) => a.localeCompare(b, 'es')),
    };
}

export async function fetchInventoryCountDetail(countId: string): Promise<{
    count: InventoryCountSummary | null;
    items: (InventoryCountItemRow & { name: string; category: string; unit_label: string })[];
}> {
    const db = createServerClient();

    const [countRes, linesRes] = await Promise.all([
        db
            .from('inventory_counts')
            .select('id, count_date, status, total_value, notes, created_at, updated_at, completed_at')
            .eq('id', countId)
            .maybeSingle(),
        db
            .from('inventory_count_items')
            .select(`
                id,
                count_id,
                item_id,
                quantity,
                unit_price_snapshot,
                line_value,
                optimal_stock_snapshot,
                inventory_items ( name, category, unit_label )
            `)
            .eq('count_id', countId),
    ]);

    if (countRes.error || !countRes.data) {
        return { count: null, items: [] };
    }

    const lines = ((linesRes.data || []) as Array<Record<string, unknown>>).map((row) => {
        const meta = Array.isArray(row.inventory_items)
            ? (row.inventory_items[0] as Record<string, unknown> | undefined)
            : (row.inventory_items as Record<string, unknown> | undefined);
        return {
            id: String(row.id),
            count_id: String(row.count_id),
            item_id: String(row.item_id),
            quantity: Number(row.quantity) || 0,
            unit_price_snapshot: Number(row.unit_price_snapshot) || 0,
            line_value: Number(row.line_value) || 0,
            optimal_stock_snapshot: Number(row.optimal_stock_snapshot) || 0,
            name: String(meta?.name || 'Producto'),
            category: String(meta?.category || 'Otros'),
            unit_label: String(meta?.unit_label || 'unidad'),
        };
    });

    lines.sort((a, b) => a.name.localeCompare(b.name, 'es'));

    return {
        count: mapRawCount(countRes.data as Record<string, unknown>),
        items: lines,
    };
}

export async function saveInventoryCountCore(
    input: InventoryCountSaveInput
): Promise<{ success: boolean; countId?: string; totalValue?: number; error?: string }> {
    const db = createServerClient();

    const { data: rawItems, error: itemsError } = await db
        .from('inventory_items')
        .select('id, ingredient_id, unit_price, optimal_stock, is_active, ingredients ( format_price )');

    if (itemsError || !rawItems) {
        console.error('saveInventoryCountCore fetch items:', itemsError);
        return { success: false, error: 'No se pudieron cargar los ítems de inventario.' };
    }

    const itemById = new Map<string, { unitPrice: number; optimalStock: number }>();
    for (const row of rawItems as Array<{
        id: string;
        unit_price: number | string;
        optimal_stock: number | string;
        ingredients?: { format_price: number | string } | { format_price: number | string }[] | null;
    }>) {
        const linked = Array.isArray(row.ingredients) ? row.ingredients[0] : row.ingredients;
        const unitPrice = linked ? Number(linked.format_price) : Number(row.unit_price);
        itemById.set(row.id, {
            unitPrice: Math.max(0, Number.isFinite(unitPrice) ? unitPrice : 0),
            optimalStock: Math.max(0, Number(row.optimal_stock) || 0),
        });
    }

    const lineRows: Array<{
        item_id: string;
        quantity: number;
        unit_price_snapshot: number;
        line_value: number;
        optimal_stock_snapshot: number;
    }> = [];

    let totalValue = 0;
    const seen = new Set<string>();

    for (const line of input.items) {
        if (seen.has(line.item_id)) continue;
        seen.add(line.item_id);
        const meta = itemById.get(line.item_id);
        if (!meta) continue;

        const qty = Math.max(0, roundQty(Number(line.quantity) || 0, 2));
        const lineValue = Math.round(qty * meta.unitPrice);
        totalValue += lineValue;

        lineRows.push({
            item_id: line.item_id,
            quantity: qty,
            unit_price_snapshot: meta.unitPrice,
            line_value: lineValue,
            optimal_stock_snapshot: meta.optimalStock,
        });
    }

    const nowIso = new Date().toISOString();
    let countId = input.id || null;

    if (countId) {
        const { error: updateErr } = await db
            .from('inventory_counts')
            .update({
                count_date: input.count_date,
                status: input.status,
                total_value: totalValue,
                notes: input.notes?.trim() ? input.notes.trim() : null,
                updated_at: nowIso,
                completed_at: input.status === 'completed' ? nowIso : null,
            })
            .eq('id', countId);

        if (updateErr) {
            console.error('saveInventoryCountCore update:', updateErr);
            return { success: false, error: 'No se pudo actualizar la toma de inventario.' };
        }

        await db.from('inventory_count_items').delete().eq('count_id', countId);
    } else {
        const { data: inserted, error: insertErr } = await db
            .from('inventory_counts')
            .insert({
                count_date: input.count_date,
                status: input.status,
                total_value: totalValue,
                notes: input.notes?.trim() ? input.notes.trim() : null,
                created_at: nowIso,
                updated_at: nowIso,
                completed_at: input.status === 'completed' ? nowIso : null,
            })
            .select('id')
            .single();

        if (insertErr || !inserted) {
            console.error('saveInventoryCountCore insert:', insertErr);
            return { success: false, error: 'No se pudo crear la toma de inventario.' };
        }
        countId = inserted.id;
    }

    if (lineRows.length > 0) {
        const { error: linesErr } = await db.from('inventory_count_items').insert(
            lineRows.map((row) => ({
                count_id: countId,
                ...row,
            }))
        );
        if (linesErr) {
            console.error('saveInventoryCountCore insert lines:', linesErr);
            return { success: false, error: 'No se pudieron guardar las cantidades de la toma.' };
        }
    }

    return { success: true, countId: countId ?? undefined, totalValue };
}
