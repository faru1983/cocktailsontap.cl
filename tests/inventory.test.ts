import { describe, expect, it } from 'vitest';
import {
    computeInventorySummary,
    computeShoppingList,
    normalizeSupplierName,
    type InventoryItemRow,
} from '@/lib/inventory';

const sampleItems: InventoryItemRow[] = [
    {
        id: '1',
        ingredient_id: null,
        name: 'Ron Blanco',
        category: 'Licor',
        unit_label: 'botella',
        unit_price: 8000,
        supplier: 'dorsal',
        optimal_stock: 10,
        display_order: 1,
        is_active: true,
    },
    {
        id: '2',
        ingredient_id: null,
        name: 'Azúcar',
        category: 'Azúcar',
        unit_label: 'kg',
        unit_price: 700,
        supplier: 'Supermercado',
        optimal_stock: 20,
        display_order: 2,
        is_active: true,
    },
];

describe('inventory', () => {
    it('normaliza nombres de proveedores conocidos', () => {
        expect(normalizeSupplierName('dorsal')).toBe('Distribuidora Dorsal');
        expect(normalizeSupplierName('Distribuidora Dorzal')).toBe('Distribuidora Dorsal');
        expect(normalizeSupplierName('  ')).toBeNull();
    });

    it('calcula valorización total, delta vs toma anterior y costo de reposición', () => {
        const summary = computeInventorySummary(sampleItems, { '1': 6, '2': 20 }, 50000);
        expect(summary.totalValue).toBe(6 * 8000 + 20 * 700);
        expect(summary.belowOptimalCount).toBe(1);
        expect(summary.estimatedRestockCost).toBe(4 * 8000);
        expect(summary.valueDeltaVsPrev).toBe(summary.totalValue - 50000);
    });

    it('agrupa lista de compras por proveedor normalizado', () => {
        const list = computeShoppingList(sampleItems, { '1': 6.5, '2': 20 }, true);
        expect(list.totalLines).toBe(1);
        expect(list.groups[0].supplier).toBe('Distribuidora Dorsal');
        expect(list.groups[0].items[0].suggestedQty).toBe(4);
        expect(list.grandTotal).toBe(32000);
    });
});
