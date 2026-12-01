import type { CocktailForWizard, QuoteItem } from '@/lib/types';

export type ConfirmLineInput = {
    product_id: string | null;
    size: string;
    quantity: number;
    variant?: string | null;
};

function normalizeVariantKey(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/** Resuelve la variante contra `variant_config` del producto (Zero Trust, tolerante a alias/mayúsculas). */
export function resolveProductVariant(
    requestedVariant: string | null | undefined,
    cocktail: Pick<CocktailForWizard, 'variant_config'>
): string | null {
    const config = cocktail.variant_config;
    if (!config || !config.options || config.options.length === 0) return null;
    const trimmed = typeof requestedVariant === 'string' ? requestedVariant.trim() : '';
    if (trimmed) {
        if (config.options.includes(trimmed)) return trimmed;
        const needle = normalizeVariantKey(trimmed);
        const exactNorm = config.options.find((opt) => normalizeVariantKey(opt) === needle);
        if (exactNorm) return exactNorm;

        // Alias comunes de bebidas en Chile (ej. "Coca-Cola Zero" -> "Coca Zero", "Coca Normal" -> "Coca Original")
        const wantsZero = /\b(zero|cero|light|sin azucar)\b/.test(needle);
        const wantsCoca = /\bcoca\b/.test(needle);
        const wantsSprite = /\bsprite\b/.test(needle);
        if (wantsCoca) {
            const matched = config.options.find((opt) => {
                const k = normalizeVariantKey(opt);
                return k.includes('coca') && (wantsZero ? k.includes('zero') : !k.includes('zero'));
            });
            if (matched) return matched;
        }
        if (wantsSprite) {
            const matched = config.options.find((opt) => {
                const k = normalizeVariantKey(opt);
                return k.includes('sprite') && (wantsZero ? k.includes('zero') : !k.includes('zero'));
            });
            if (matched) return matched;
        }
    }
    return config.default || config.options[0];
}

/**
 * Resuelve líneas de cotización contra el catálogo del servidor (Zero Trust).
 */
export function resolveQuoteItemsFromCatalog(
    lines: ConfirmLineInput[],
    cocktails: CocktailForWizard[]
): { items: Omit<QuoteItem, 'id' | 'quote_id'>[]; error?: string } {
    const byId = new Map(cocktails.map((c) => [c.id, c]));
    const resolved: Omit<QuoteItem, 'id' | 'quote_id'>[] = [];

    for (const line of lines) {
        if (!line.product_id) {
            return { items: [], error: 'Producto inválido en la cotización.' };
        }
        const cocktail = byId.get(line.product_id);
        if (!cocktail) {
            return { items: [], error: `Producto no encontrado: ${line.product_id}` };
        }
        const priceData = cocktail.prices[line.size];
        if (!priceData) {
            return { items: [], error: `Tamaño "${line.size}" no válido para ${cocktail.name}.` };
        }
        resolved.push({
            product_id: line.product_id,
            product_name: cocktail.name,
            size: line.size,
            size_value: priceData.sizeValue,
            unit_id: priceData.unitId,
            is_disposable: priceData.isDisposable,
            quantity: line.quantity,
            variant: resolveProductVariant(line.variant, cocktail),
            price_at_time: priceData.price,
            offer_price_at_time: priceData.offerPrice,
        });
    }

    return { items: resolved };
}

/** Elimina customPrice de selecciones cuando el caller no es admin. */
export function stripClientPricing<T extends { customPrice?: number }>(selections: T[]): T[] {
    return selections.map(({ customPrice: _ignored, ...rest }) => rest as T);
}
