'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { validateSession, validateStaffOrAdminSession } from '@/lib/adminAuth';
import { createServerClient } from '@/lib/supabaseServer';
import { normalizeSupplierName } from '@/lib/inventory';
import {
    InventoryCountSaveSchema,
    InventoryItemPatchSchema,
    InventoryItemSaveSchema,
    type InventoryCountSaveInput,
    type InventoryItemPatchInput,
    type InventoryItemSaveInput,
} from '@/lib/types';
import {
    fetchInventoryCountDetail,
    saveInventoryCountCore,
} from '@/lib/services/inventoryService';

async function checkAuth() {
    const isAuth = await validateSession();
    if (!isAuth) throw new Error('No autorizado. Sesión inválida.');
}

async function checkStaffOrAdminAuth() {
    const isAuth = await validateStaffOrAdminSession();
    if (!isAuth) throw new Error('No autorizado. Sesión inválida.');
}

function revalidateInventoryAndCatalog(syncRecetario = false) {
    revalidatePath('/admin/inventario');
    if (syncRecetario) {
        revalidatePath('/admin/recetario');
        revalidateTag('product-data', 'max');
    }
}

export async function saveInventoryItem(raw: InventoryItemSaveInput) {
    await checkAuth();
    const parsed = InventoryItemSaveSchema.safeParse(raw);
    if (!parsed.success) {
        return { success: false, error: parsed.error.issues[0]?.message || 'Datos inválidos' };
    }
    const data = parsed.data;
    const db = createServerClient();
    const normalizedSupplier = normalizeSupplierName(data.supplier);
    const nowIso = new Date().toISOString();

    const payload = {
        name: data.name.trim(),
        category: data.category,
        unit_label: data.unit_label,
        unit_price: data.unit_price,
        supplier: normalizedSupplier,
        optimal_stock: data.optimal_stock,
        display_order: data.display_order ?? 0,
        is_active: data.is_active ?? true,
        updated_at: nowIso,
    };

    let linkedIngredientId = data.ingredient_id || null;

    if (data.id) {
        const { data: existing } = await db
            .from('inventory_items')
            .select('ingredient_id')
            .eq('id', data.id)
            .maybeSingle();
        if (existing?.ingredient_id) linkedIngredientId = existing.ingredient_id;

        const { error } = await db.from('inventory_items').update(payload).eq('id', data.id);
        if (error) {
            console.error('saveInventoryItem update:', error);
            return {
                success: false,
                error: error.code === '23505' ? 'Ya existe un producto con ese nombre.' : 'No se pudo actualizar.',
            };
        }
    } else {
        const { error } = await db
            .from('inventory_items')
            .insert([{ ...payload, ingredient_id: linkedIngredientId, created_at: nowIso }]);
        if (error) {
            console.error('saveInventoryItem insert:', error);
            return {
                success: false,
                error: error.code === '23505' ? 'Ya existe un producto con ese nombre.' : 'No se pudo crear.',
            };
        }
    }

    if (linkedIngredientId) {
        await db
            .from('ingredients')
            .update({
                format_price: data.unit_price,
                supplier: normalizedSupplier,
                updated_at: nowIso,
            })
            .eq('id', linkedIngredientId);
    }

    revalidateInventoryAndCatalog(Boolean(linkedIngredientId));
    return { success: true };
}

export async function patchInventoryItem(raw: InventoryItemPatchInput) {
    await checkAuth();
    const parsed = InventoryItemPatchSchema.safeParse(raw);
    if (!parsed.success) {
        return { success: false, error: parsed.error.issues[0]?.message || 'Datos inválidos' };
    }

    const { id, ...fields } = parsed.data;
    const nowIso = new Date().toISOString();
    const payload: Record<string, unknown> = { updated_at: nowIso };
    const ingPayload: Record<string, unknown> = { updated_at: nowIso };

    if (fields.name !== undefined) payload.name = fields.name.trim();
    if (fields.category !== undefined) payload.category = fields.category;
    if (fields.unit_label !== undefined) payload.unit_label = fields.unit_label;
    if (fields.unit_price !== undefined) {
        payload.unit_price = fields.unit_price;
        ingPayload.format_price = fields.unit_price;
    }
    if (fields.supplier !== undefined) {
        const norm = normalizeSupplierName(fields.supplier);
        payload.supplier = norm;
        ingPayload.supplier = norm;
    }
    if (fields.optimal_stock !== undefined) payload.optimal_stock = fields.optimal_stock;
    if (fields.display_order !== undefined) payload.display_order = fields.display_order;
    if (fields.is_active !== undefined) payload.is_active = fields.is_active;

    if (Object.keys(payload).length <= 1) {
        return { success: false, error: 'Sin cambios.' };
    }

    const db = createServerClient();
    const { data: updated, error } = await db
        .from('inventory_items')
        .update(payload)
        .eq('id', id)
        .select('ingredient_id')
        .single();

    if (error) {
        console.error('patchInventoryItem:', error);
        return {
            success: false,
            error: error.code === '23505' ? 'Ya existe un producto con ese nombre.' : 'No se pudo actualizar.',
        };
    }

    const syncIng = Boolean(updated?.ingredient_id) && Object.keys(ingPayload).length > 1;
    if (syncIng && updated?.ingredient_id) {
        await db.from('ingredients').update(ingPayload).eq('id', updated.ingredient_id);
    }

    revalidateInventoryAndCatalog(syncIng);
    return { success: true };
}

export async function deleteInventoryItem(id: string) {
    await checkAuth();
    const db = createServerClient();

    const { count, error: countErr } = await db
        .from('inventory_count_items')
        .select('id', { count: 'exact', head: true })
        .eq('item_id', id);

    if (countErr) {
        console.error('deleteInventoryItem count:', countErr);
        return { success: false, error: 'No se pudo verificar el historial del producto.' };
    }
    if ((count ?? 0) > 0) {
        return {
            success: false,
            error: 'Este producto ya aparece en tomas anteriores. Desactívalo en lugar de eliminarlo.',
        };
    }

    const { error } = await db.from('inventory_items').delete().eq('id', id);
    if (error) {
        console.error('deleteInventoryItem:', error);
        return { success: false, error: 'No se pudo eliminar el producto.' };
    }

    revalidateInventoryAndCatalog(false);
    return { success: true };
}

export async function saveInventoryCount(raw: InventoryCountSaveInput) {
    await checkStaffOrAdminAuth();
    const parsed = InventoryCountSaveSchema.safeParse(raw);
    if (!parsed.success) {
        return { success: false, error: parsed.error.issues[0]?.message || 'Datos inválidos' };
    }

    const result = await saveInventoryCountCore(parsed.data);
    if (result.success) {
        revalidateInventoryAndCatalog(false);
    }
    return result;
}

export async function deleteInventoryCount(countId: string) {
    await checkAuth();
    const db = createServerClient();
    const { error } = await db.from('inventory_counts').delete().eq('id', countId);
    if (error) {
        console.error('deleteInventoryCount:', error);
        return { success: false, error: 'No se pudo eliminar la toma.' };
    }
    revalidateInventoryAndCatalog(false);
    return { success: true };
}

export async function getInventoryCountDetail(countId: string) {
    await checkStaffOrAdminAuth();
    return fetchInventoryCountDetail(countId);
}
