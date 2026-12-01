/** Lógica pura del módulo de Inventario (sin I/O). */

export const INVENTORY_CATEGORIES = [
    'Licor',
    'Bebida',
    'Pulpa',
    'Fruta',
    'Azúcar',
    'Agua y Hielo',
    'Otros',
] as const;

export type InventoryCategory = (typeof INVENTORY_CATEGORIES)[number];

export const INVENTORY_UNITS = [
    'botella',
    'lata',
    'bolsa',
    'malla',
    'kg',
    'bidón',
    'unidad',
] as const;

export type InventoryUnit = (typeof INVENTORY_UNITS)[number];

export interface InventoryItemRow {
    id: string;
    ingredient_id: string | null;
    name: string;
    category: InventoryCategory | string;
    unit_label: InventoryUnit | string;
    unit_price: number;
    supplier: string | null;
    optimal_stock: number;
    display_order: number;
    is_active: boolean;
}

export interface InventoryCountSummary {
    id: string;
    count_date: string;
    status: 'draft' | 'completed';
    total_value: number;
    notes: string | null;
    created_at: string;
    updated_at: string;
    completed_at: string | null;
}

export interface InventoryCountItemRow {
    id?: string;
    count_id: string;
    item_id: string;
    quantity: number;
    unit_price_snapshot: number;
    line_value: number;
    optimal_stock_snapshot: number;
}

export interface CategoryValuation {
    category: string;
    totalValue: number;
    itemCount: number;
    belowOptimalCount: number;
}

export interface InventorySummary {
    totalValue: number;
    optimalTotalValue: number;
    belowOptimalCount: number;
    estimatedRestockCost: number;
    valueDeltaVsPrev: number | null;
    byCategory: CategoryValuation[];
}

export interface ShoppingLine {
    itemId: string;
    name: string;
    category: string;
    unitLabel: string;
    unitPrice: number;
    supplier: string;
    currentStock: number;
    optimalStock: number;
    exactMissing: number;
    suggestedQty: number;
    estimatedCost: number;
}

export interface SupplierShoppingGroup {
    supplier: string;
    items: ShoppingLine[];
    subtotal: number;
}

const SUPPLIER_ALIASES: Record<string, string> = {
    dorsal: 'Distribuidora Dorsal',
    dorzal: 'Distribuidora Dorsal',
    'distribuidora dorsal': 'Distribuidora Dorsal',
    'distribuidora dorzal': 'Distribuidora Dorsal',
};

/** Normaliza nombres de proveedores evitando variaciones de escritura (ej. Dorsal/Dorzal). */
export function normalizeSupplierName(raw?: string | null): string | null {
    const trimmed = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
    if (!trimmed) return null;
    return SUPPLIER_ALIASES[trimmed.toLowerCase()] ?? trimmed;
}

export function roundQty(n: number, decimals = 2): number {
    const f = 10 ** decimals;
    return Math.round(n * f) / f;
}

export function parseDecimalInput(raw: string): number {
    const normalized = String(raw || '')
        .trim()
        .replace(',', '.');
    if (!normalized) return 0;
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return roundQty(parsed, 2);
}

export function formatQtyNumber(qty: number): string {
    const rounded = roundQty(qty, 2);
    if (Number.isInteger(rounded)) return rounded.toLocaleString('es-CL');
    return rounded.toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
}

const PLURAL_UNIT: Record<string, string> = {
    botella: 'botellas',
    lata: 'latas',
    bolsa: 'bolsas',
    malla: 'mallas',
    kg: 'kg',
    bidón: 'bidones',
    unidad: 'unidades',
};

export function formatInventoryUnit(qty: number, unitLabel: string): string {
    const unit = String(unitLabel || 'unidad').trim();
    if (unit === 'kg') return 'kg';
    if (Math.abs(roundQty(qty, 2) - 1) < 0.001) return unit;
    return PLURAL_UNIT[unit] || `${unit}s`;
}

export function formatInventoryQty(qty: number, unitLabel: string): string {
    return `${formatQtyNumber(qty)} ${formatInventoryUnit(qty, unitLabel)}`;
}

export function formatClp(amount: number): string {
    return `$${Math.round(Number(amount) || 0).toLocaleString('es-CL')}`;
}

export function formatShortDateEs(ymd: string): string {
    if (!ymd) return '—';
    const [y, m, d] = ymd.split('-').map(Number);
    if (!y || !m || !d) return ymd;
    const dt = new Date(y, m - 1, d, 12, 0, 0);
    return dt.toLocaleDateString('es-CL', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    });
}

/**
 * Calcula valorización total, objetivo óptimo, faltantes y variación contra la toma anterior.
 */
export function computeInventorySummary(
    items: InventoryItemRow[],
    currentQuantities: Record<string, number>,
    previousCountTotalValue?: number | null
): InventorySummary {
    const activeItems = items.filter((item) => item.is_active);
    let totalValue = 0;
    let optimalTotalValue = 0;
    let belowOptimalCount = 0;
    let estimatedRestockCost = 0;

    const categoryMap = new Map<string, CategoryValuation>();
    for (const cat of INVENTORY_CATEGORIES) {
        categoryMap.set(cat, { category: cat, totalValue: 0, itemCount: 0, belowOptimalCount: 0 });
    }

    for (const item of activeItems) {
        const qty = Math.max(0, Number(currentQuantities[item.id] ?? 0));
        const price = Math.max(0, Number(item.unit_price) || 0);
        const optimal = Math.max(0, Number(item.optimal_stock) || 0);
        const lineValue = Math.round(qty * price);
        const optimalValue = Math.round(optimal * price);

        totalValue += lineValue;
        optimalTotalValue += optimalValue;

        const isBelow = optimal > 0 && qty < optimal;
        if (isBelow) {
            belowOptimalCount += 1;
            estimatedRestockCost += Math.round((optimal - qty) * price);
        }

        const catKey = item.category || 'Otros';
        const catEntry = categoryMap.get(catKey) || {
            category: catKey,
            totalValue: 0,
            itemCount: 0,
            belowOptimalCount: 0,
        };
        catEntry.totalValue += lineValue;
        catEntry.itemCount += 1;
        if (isBelow) catEntry.belowOptimalCount += 1;
        categoryMap.set(catKey, catEntry);
    }

    const byCategory = Array.from(categoryMap.values()).filter((c) => c.itemCount > 0);
    const valueDeltaVsPrev =
        previousCountTotalValue !== undefined && previousCountTotalValue !== null
            ? totalValue - Math.round(previousCountTotalValue)
            : null;

    return {
        totalValue,
        optimalTotalValue,
        belowOptimalCount,
        estimatedRestockCost,
        valueDeltaVsPrev,
        byCategory,
    };
}

/**
 * Genera la lista de compras agrupada por proveedor comparando Stock Óptimo vs Stock Actual.
 */
export function computeShoppingList(
    items: InventoryItemRow[],
    currentQuantities: Record<string, number>,
    roundUpUnits = true
): { groups: SupplierShoppingGroup[]; grandTotal: number; totalLines: number } {
    const bySupplier = new Map<string, ShoppingLine[]>();
    let grandTotal = 0;
    let totalLines = 0;

    for (const item of items) {
        if (!item.is_active) continue;
        const optimal = Math.max(0, Number(item.optimal_stock) || 0);
        if (optimal <= 0) continue;

        const current = Math.max(0, Number(currentQuantities[item.id] ?? 0));
        const exactMissing = roundQty(optimal - current, 2);
        if (exactMissing <= 0) continue;

        const suggestedQty =
            roundUpUnits && item.unit_label !== 'kg'
                ? Math.ceil(exactMissing)
                : roundUpUnits && item.unit_label === 'kg'
                  ? Math.ceil(exactMissing)
                  : exactMissing;

        const price = Math.max(0, Number(item.unit_price) || 0);
        const estimatedCost = Math.round(suggestedQty * price);
        const supplier = normalizeSupplierName(item.supplier) || 'Sin proveedor';

        const list = bySupplier.get(supplier) || [];
        list.push({
            itemId: item.id,
            name: item.name,
            category: item.category,
            unitLabel: item.unit_label,
            unitPrice: price,
            supplier,
            currentStock: current,
            optimalStock: optimal,
            exactMissing,
            suggestedQty,
            estimatedCost,
        });
        bySupplier.set(supplier, list);
        grandTotal += estimatedCost;
        totalLines += 1;
    }

    const groups: SupplierShoppingGroup[] = Array.from(bySupplier.entries())
        .sort(([a], [b]) => {
            if (a === 'Sin proveedor') return 1;
            if (b === 'Sin proveedor') return -1;
            return a.localeCompare(b, 'es');
        })
        .map(([supplier, supplierItems]) => {
            supplierItems.sort((a, b) => a.name.localeCompare(b.name, 'es'));
            const subtotal = supplierItems.reduce((sum, l) => sum + l.estimatedCost, 0);
            return { supplier, items: supplierItems, subtotal };
        });

    return { groups, grandTotal, totalLines };
}

/**
 * Construye mensaje WhatsApp con el resumen de stock contado y valorización.
 */
export function buildInventoryStockWhatsAppMessage(params: {
    countDate: string | null;
    items: InventoryItemRow[];
    quantities: Record<string, number>;
    summary: InventorySummary;
    includeZeroStock?: boolean;
}): string {
    const { countDate, items, quantities, summary, includeZeroStock = false } = params;
    const dateLabel = countDate ? formatShortDateEs(countDate) : 'Sin fecha';
    let msg = `*Inventario Cocktails on Tap*\nFecha: ${dateLabel}\nValor total en stock: *${formatClp(summary.totalValue)}*\n`;

    const active = items.filter((i) => i.is_active);
    for (const cat of INVENTORY_CATEGORIES) {
        const catItems = active
            .filter((i) => i.category === cat)
            .filter((i) => includeZeroStock || Number(quantities[i.id] ?? 0) > 0)
            .sort((a, b) => a.name.localeCompare(b.name, 'es'));

        if (catItems.length === 0) continue;

        const catVal = summary.byCategory.find((c) => c.category === cat)?.totalValue ?? 0;
        msg += `\n*${cat}* (${formatClp(catVal)})\n`;
        for (const item of catItems) {
            const qty = Math.max(0, Number(quantities[item.id] ?? 0));
            const lineVal = Math.round(qty * (Number(item.unit_price) || 0));
            msg += `- ${item.name}: ${formatInventoryQty(qty, item.unit_label)} (${formatClp(lineVal)})\n`;
        }
    }

    if (summary.belowOptimalCount > 0) {
        msg += `\nBajo stock óptimo: ${summary.belowOptimalCount} producto(s) · Reposición est.: ${formatClp(summary.estimatedRestockCost)}`;
    }

    return msg.trim();
}

/**
 * Construye mensaje WhatsApp con la lista de compras (todos los proveedores o uno específico).
 */
export function buildShoppingListWhatsAppMessage(params: {
    groups: SupplierShoppingGroup[];
    countDate: string | null;
    customBuyQty?: Record<string, number>;
    includePrices?: boolean;
    onlySupplier?: string;
}): string {
    const { groups, countDate, customBuyQty = {}, includePrices = true, onlySupplier } = params;
    const targetGroups = onlySupplier
        ? groups.filter((g) => g.supplier === onlySupplier)
        : groups;

    const dateLabel = countDate ? formatShortDateEs(countDate) : 'Hoy';
    let msg = onlySupplier
        ? `*Pedido ${onlySupplier}*\nRef. inventario: ${dateLabel}\n`
        : `*Lista de Compras Semanal*\nRef. inventario: ${dateLabel}\n`;

    let total = 0;
    for (const group of targetGroups) {
        const linesWithQty = group.items
            .map((line) => {
                const qty = customBuyQty[line.itemId] ?? line.suggestedQty;
                return { ...line, buyQty: qty, buyCost: Math.round(qty * line.unitPrice) };
            })
            .filter((l) => l.buyQty > 0);

        if (linesWithQty.length === 0) continue;

        const groupTotal = linesWithQty.reduce((s, l) => s + l.buyCost, 0);
        total += groupTotal;

        if (!onlySupplier) {
            msg += includePrices
                ? `\n*${group.supplier}* (est. ${formatClp(groupTotal)})\n`
                : `\n*${group.supplier}*\n`;
        } else {
            msg += '\n';
        }

        for (const line of linesWithQty) {
            const qtyText = formatInventoryQty(line.buyQty, line.unitLabel);
            msg += includePrices
                ? `- ${line.name}: ${qtyText} (${formatClp(line.buyCost)})\n`
                : `- ${line.name}: ${qtyText}\n`;
        }
    }

    if (includePrices && total > 0) {
        msg += `\n*Total estimado:* ${formatClp(total)}`;
    }

    return msg.trim();
}
