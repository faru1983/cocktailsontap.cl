import type { CocktailForWizard, Comuna, Region, WizardState, WizardSelection, Quote, QuoteItem } from './types';
import { formatCurrency } from './utils';
import { formatQuoteAddress } from './geo';
import { formatGlasswareLabel, calculateGlasswareCost, normalizeDisposableGlasswareQty } from './glassware';
import { SITE_URL, WHATSAPP_URL, MURO_INSTALLATION_COST, MURO_COMPATIBLE_SIZES, MURO_MIN_LITERS, PORTATIL_COMPATIBLE_SIZES, PORTATIL_MIN_LITERS, PROJECT_TIMEZONE, COCKTAILS_PER_LITER } from './config';
import {
    barrelsFromLiters,
    isBlueExpressZone,
    quoteBlueExpressHome,
    type ShippingCarrier,
} from './blueExpress';
import {
    isFreeShippingApplicable,
    validateShippingDate,
    getMinSelectableDate,
    type ShippingMethodConfig,
    type ShippingMethodsSettings,
} from './shippingMethods';

export type ShippingResolution = {
    shippingCost: number;
    shippingLabel: string;
    isPending: boolean;
    shippingCarrier: ShippingCarrier;
};

/** Rendimiento y precio aprox. por trago para catálogo (solo formatos en litros). */
export function getDrinkYieldInfo(offerPrice: number, liters: number, unit = 'L') {
    if (unit !== 'L' || liters <= 0) return null;
    const cocktailCount = liters * COCKTAILS_PER_LITER;
    const pricePerDrink = Math.round(offerPrice / cocktailCount);
    return { cocktailCount, pricePerDrink };
}

export type EventMinLitersResolution = {
    minPortatilLiters: number;
    minMuroLiters: number;
};

/**
 * Resuelve los litros mínimos efectivos para eventos desde la región correspondiente
 * (si un campo es null, hereda el estándar global PORTATIL_MIN_LITERS / MURO_MIN_LITERS).
 */
export function resolveRegionEventMinLiters(
    region?: Pick<Region, 'eventMinPortatilLiters' | 'eventMinMuroLiters'> | null
): EventMinLitersResolution {
    return {
        minPortatilLiters: region?.eventMinPortatilLiters ?? PORTATIL_MIN_LITERS,
        minMuroLiters: region?.eventMinMuroLiters ?? MURO_MIN_LITERS,
    };
}

/**
 * Resuelve los litros mínimos efectivos para eventos según comuna/región seleccionada.
 * Si aún no hay comuna o región seleccionada, cae en los mínimos globales (10L / 60L).
 */
export function resolveEventMinLiters(opts: {
    comunaName?: string | null;
    regionCode?: string | null;
    comunas?: Comuna[];
    regions?: Pick<Region, 'code' | 'name' | 'shortName' | 'eventMinPortatilLiters' | 'eventMinMuroLiters'>[];
}): EventMinLitersResolution {
    const comunaClean = (opts.comunaName || '').trim().toLowerCase();
    const regionClean = (opts.regionCode || '').trim().toLowerCase();

    if (comunaClean && opts.comunas?.length) {
        const matchedComuna =
            opts.comunas.find((c) => {
                if (c.name.trim().toLowerCase() !== comunaClean) return false;
                if (!regionClean) return true;
                return (
                    c.regionCode.trim().toLowerCase() === regionClean ||
                    c.regionShortName.trim().toLowerCase() === regionClean ||
                    c.regionName.trim().toLowerCase() === regionClean
                );
            }) || opts.comunas.find((c) => c.name.trim().toLowerCase() === comunaClean);

        if (matchedComuna) {
            return {
                minPortatilLiters: matchedComuna.regionEventMinPortatilLiters ?? PORTATIL_MIN_LITERS,
                minMuroLiters: matchedComuna.regionEventMinMuroLiters ?? MURO_MIN_LITERS,
            };
        }
    }

    if (regionClean && opts.regions?.length) {
        const matchedRegion = opts.regions.find(
            (r) =>
                r.code.trim().toLowerCase() === regionClean ||
                r.shortName.trim().toLowerCase() === regionClean ||
                r.name.trim().toLowerCase() === regionClean
        );
        if (matchedRegion) {
            return resolveRegionEventMinLiters(matchedRegion);
        }
    }

    if (regionClean && opts.comunas?.length) {
        const matchedByRegion = opts.comunas.find(
            (c) =>
                c.regionCode.trim().toLowerCase() === regionClean ||
                c.regionShortName.trim().toLowerCase() === regionClean ||
                c.regionName.trim().toLowerCase() === regionClean
        );
        if (matchedByRegion) {
            return {
                minPortatilLiters: matchedByRegion.regionEventMinPortatilLiters ?? PORTATIL_MIN_LITERS,
                minMuroLiters: matchedByRegion.regionEventMinMuroLiters ?? MURO_MIN_LITERS,
            };
        }
    }

    return {
        minPortatilLiters: PORTATIL_MIN_LITERS,
        minMuroLiters: MURO_MIN_LITERS,
    };
}

/**
 * Resuelve tarifa de despacho.
 * Eventos: siempre traslado propio (cost + Evento Gratis / free_from). Nunca Blue Express.
 * Barriles + carrier propio: tarifa desechable; sin umbral de litros gratis.
 * Barriles Blue Express: paquetes M/L según litros (5L = 1 barril). Override plano de comuna gana si existe.
 */
export function resolveShipping(opts: {
    serviceType: 'event' | 'direct' | '';
    regionCode: string;
    comunaName: string;
    totalLiters: number;
    comunas: Comuna[];
    subtotal?: number;
    shippingMethodsConfig?: ShippingMethodsSettings;
}): ShippingResolution {
    const { serviceType, regionCode, comunaName, totalLiters, comunas, subtotal = 0, shippingMethodsConfig } = opts;
    const pending = (label: string, carrier: ShippingCarrier = 'own'): ShippingResolution => ({
        shippingCost: 0,
        shippingLabel: label,
        isPending: true,
        shippingCarrier: carrier,
    });

    if (!comunaName) {
        return pending('Por calcular');
    }

    if (comunaName === 'Otra') {
        return pending('Pendiente de factibilidad');
    }

    const selected =
        comunas.find((c) => c.regionCode === regionCode && c.name === comunaName) ||
        // Fallback legacy: cotizaciones sin región guardada
        (!regionCode ? comunas.find((c) => c.name === comunaName) : undefined);

    if (!selected) {
        return pending('Por confirmar');
    }

    const effectiveMethodsConfig = shippingMethodsConfig || selected.shippingMethodsConfig || comunas[0]?.shippingMethodsConfig;
    const carrier: ShippingCarrier = selected.shippingCarrier || selected.regionShippingCarrier || 'own';

    // Eventos: siempre traslado propio. Blue Express solo aplica a desechables.
    if (serviceType !== 'direct') {
        const eventCost = selected.cost ?? selected.regionCost;
        const eventFreeFrom = selected.freeFrom ?? selected.regionFreeFrom;

        if (eventCost === null || eventCost === undefined) {
            return pending('Por confirmar', 'own');
        }

        // Envío gratis según método configurable (por monto o litros)
        if (isFreeShippingApplicable(effectiveMethodsConfig?.own_events, subtotal, totalLiters)) {
            return {
                shippingCost: 0,
                shippingLabel: '¡Gratis!',
                isPending: false,
                shippingCarrier: 'own',
            };
        }

        // Fallback por umbral de comuna/región
        if (eventFreeFrom !== null && totalLiters >= eventFreeFrom) {
            return {
                shippingCost: 0,
                shippingLabel: '¡Gratis!',
                isPending: false,
                shippingCarrier: 'own',
            };
        }

        return {
            shippingCost: eventCost,
            shippingLabel: formatCurrency(eventCost),
            isPending: false,
            shippingCarrier: 'own',
        };
    }

    // Barriles desechables: verificar si aplica envío gratis configurable
    const directMethodConfig = carrier === 'blue_express'
        ? effectiveMethodsConfig?.blue_express
        : effectiveMethodsConfig?.own_direct;

    if (isFreeShippingApplicable(directMethodConfig, subtotal, totalLiters)) {
        return {
            shippingCost: 0,
            shippingLabel: '¡Gratis!',
            isPending: false,
            shippingCarrier: carrier,
        };
    }

    // Barriles + Blue Express: fórmula por paquetes, salvo override numérico en la comuna.
    if (serviceType === 'direct' && carrier === 'blue_express') {
        const zone = selected.blueExpressZone || selected.regionBlueExpressZone;
        const beZone = isBlueExpressZone(zone) ? zone : null;

        if (selected.directSaleDeliveryCost !== null && selected.directSaleDeliveryCost !== undefined) {
            return {
                shippingCost: selected.directSaleDeliveryCost,
                shippingLabel: formatCurrency(selected.directSaleDeliveryCost),
                isPending: false,
                shippingCarrier: 'blue_express',
            };
        }

        if (!beZone) {
            return pending('Por confirmar', 'blue_express');
        }

        const barrels = barrelsFromLiters(totalLiters);
        if (barrels < 1) {
            return pending('Por calcular', 'blue_express');
        }

        const quoted = quoteBlueExpressHome(barrels, beZone, selected.blueExpressRates);
        return {
            shippingCost: quoted.cost,
            shippingLabel: formatCurrency(quoted.cost),
            isPending: false,
            shippingCarrier: 'blue_express',
        };
    }

    const effectiveCost = selected.directSaleDeliveryCost ?? selected.regionDirectSaleDeliveryCost;

    if (effectiveCost === null || effectiveCost === undefined) {
        return pending('Por confirmar', carrier);
    }

    return {
        shippingCost: effectiveCost,
        shippingLabel: formatCurrency(effectiveCost),
        isPending: false,
        shippingCarrier: carrier,
    };
}

/**
 * Carrier efectivo para venta directa según comuna/región.
 */
export function resolveDirectSaleCarrier(
    comunaName: string,
    regionCode: string,
    comunas: Comuna[]
): ShippingCarrier {
    if (!comunaName) return 'own';
    return resolveShipping({
        serviceType: 'direct',
        regionCode,
        comunaName,
        totalLiters: 5,
        comunas,
    }).shippingCarrier;
}

/**
 * Acepta code (RM), short_name (Metropolitana) o name oficial y devuelve el code.
 * @deprecated Import from `@/lib/geo` instead.
 */
export { resolveRegionCode, resolveRegionShortName } from './geo';

/**
 * UTILS DE FECHAS
 * ─────────────────────────────────────────────────────────────────────────────
 */

/**
 * Retorna la fecha de hoy en formato 'YYYY-MM-DD' ajustada a la zona horaria chilena.
 */
export function getTodayString(): string {
    return getMinDateString(0);
}

/**
 * Retorna una fecha en formato 'YYYY-MM-DD' con un offset de días, ajustada a la zona horaria chilena.
 */
export function getMinDateString(offsetDays: number = 0): string {
    const now = new Date();
    const chileTime = new Date(now.toLocaleString('en-US', { timeZone: PROJECT_TIMEZONE }));
    chileTime.setDate(chileTime.getDate() + offsetDays);
    return chileTime.toISOString().split('T')[0];
}

/** Mínimo de días de anticipación para fecha de entrega en venta directa. */
export const DIRECT_SALE_MIN_DISPATCH_OFFSET_DAYS = 2;

export function validateDirectSaleDate(date: string, methodConfig?: ShippingMethodConfig | null): string | null {
    return validateShippingDate(date, methodConfig, DIRECT_SALE_MIN_DISPATCH_OFFSET_DAYS);
}

/**
 * Extrae el número de litros de un string (ej: "10L" -> 10).
 */
export function getSizeLiters(size: string): number {
    const s = size.toUpperCase();
    
    // El label ahora es consistente: "5L", "10L", "5L DESECHABLE"
    // Buscamos un número seguido inmediatamente de una L
    const match = s.match(/^(\d+(?:\.\d+)?)L(?:\s|$)/);
    
    if (match) {
        return parseFloat(match[1]);
    }
    
    return 0; // Si no es litros, no suma volumen líquido
}

/** Indica si un barril en litros es compatible con el dispensador elegido en eventos. */
export function isEventBarrelCompatibleWithDispenser(
    sizeLiters: number,
    dispenser: 'portatil' | 'muro' | 'desechable' | ''
): boolean {
    if (!sizeLiters) return true;
    if (dispenser === 'muro') return MURO_COMPATIBLE_SIZES.includes(sizeLiters);
    if (dispenser === 'portatil') return PORTATIL_COMPATIBLE_SIZES.includes(sizeLiters);
    if (dispenser === 'desechable') return sizeLiters === 5;
    return true;
}

/** Indica si el label de tamaño (ej. "10L") es compatible con el dispensador elegido. */
export function isEventBarrelSizeLabelCompatible(
    size: string,
    dispenser: 'portatil' | 'muro' | 'desechable' | ''
): boolean {
    const liters = getSizeLiters(size);
    if (!liters) return true;
    return isEventBarrelCompatibleWithDispenser(liters, dispenser);
}

/**
 * Calcula la fecha máxima permitida para el retiro (24h después).
 */
export function calculateMaxPickupDate(dateStr: string): string {
    if (!dateStr) return '';
    const d = new Date(dateStr + 'T12:00:00');
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
}

/** Retiro de evento: mismo día o día siguiente. */
export function isAllowedEventPickupDate(eventDate: string, pickupDate: string): boolean {
    if (!eventDate || !pickupDate) return false;
    return pickupDate === eventDate || pickupDate === calculateMaxPickupDate(eventDate);
}

/** Horario estándar por defecto de retiro al día siguiente para eventos. */
export const EVENT_DEFAULT_NEXT_DAY_PICKUP_TIME = '12:00 a 14:00' as const;

/** Rangos de retiro al día siguiente (wizard y link de cotización). */
export const EVENT_NEXT_DAY_PICKUP_SLOTS = ['12:00 a 14:00', '14:00 a 16:00', '16:00 a 18:00'] as const;

/**
 * Formatea una fecha ISO a formato humano chileno (ej: "Lunes, 14 de Marzo de 2026").
 */
export function formatEventDate(dateStr: string | null | undefined): string {
    if (!dateStr || dateStr === 'null') return 'No especificada';
    try {
        const d = new Date(dateStr + 'T12:00:00');
        if (isNaN(d.getTime())) return 'Fecha inválida';
        const formatted = d.toLocaleDateString('es-CL', {
            weekday: 'long',
            day: '2-digit',
            month: 'long',
            year: 'numeric',
        });
        return formatted.charAt(0).toUpperCase() + formatted.slice(1);
    } catch (e) {
        return 'Fecha inválida';
    }
}

/**
 * LÓGICA DE BARRILES (SMART CONFIG)
 * ─────────────────────────────────────────────────────────────────────────────
 * Determina automáticamente el tamaño de barril más eficiente basado en:
 * - Cantidad de invitados.
 * - Promedio de tragos por persona (determina la variedad sugerida).
 * - Regla oficial de negocio: 1 Litro = 5 Cócteles (vaso estándar 200ml).
 */
export function calculateSmartConfig(
    guests: number,
    avgDrinks: number,
    isDirect: boolean = false,
    dispenser?: 'portatil' | 'muro',
    minLitersOverride?: number | Partial<EventMinLitersResolution>
) {
    if (guests <= 0 || avgDrinks <= 0) {
        return {
            config: '',
            liters: 0,
            totalDrinks: 0,
            varietiesCount: 0,
            counts: { 5: 0, 10: 0, 20: 0, 30: 0 },
        };
    }

    const totalRequired = Math.ceil(guests * avgDrinks);

    // Si es Directo, se calcula en base a barriles desechables de 5L (5L * 5 = 25 cócteles c/u)
    if (isDirect) {
        const drinksPerBarrel = 5 * COCKTAILS_PER_LITER; // 25 cócteles
        const numBarrels = Math.ceil(totalRequired / drinksPerBarrel);
        const totalLiters = numBarrels * 5;
        const totalDrinks = totalLiters * COCKTAILS_PER_LITER;
        const labelText = numBarrels === 1 ? '1 Barril Desechable' : `${numBarrels} Barriles Desechables`;

        return {
            config: `${labelText} de 5L`,
            liters: totalLiters,
            totalDrinks: totalDrinks
        };
    }

    // Compatibilidad estricta: Portátil = solo 5L/10L (mín. regional o 10L); Muro = solo 20L/30L (mín. regional o 60L).
    // Nunca mezclar tamaños incompatibles entre formatos.
    const resolvedMinPortatil =
        typeof minLitersOverride === 'number'
            ? minLitersOverride
            : (minLitersOverride?.minPortatilLiters ?? PORTATIL_MIN_LITERS);
    const resolvedMinMuro =
        typeof minLitersOverride === 'number'
            ? minLitersOverride
            : (minLitersOverride?.minMuroLiters ?? MURO_MIN_LITERS);
    const requiredLitersRaw = totalRequired / COCKTAILS_PER_LITER;
    const effectiveDispenser: 'portatil' | 'muro' =
        dispenser ?? (guests >= 100 && requiredLitersRaw >= resolvedMinMuro ? 'muro' : 'portatil');
    const minLitersForFormat = effectiveDispenser === 'muro' ? resolvedMinMuro : resolvedMinPortatil;

    // Target Variedad: Intentar ofrecer 1 variedad por cada trago por persona
    let targetVariedad = Math.max(1, Math.round(avgDrinks));

    // Regla especial: Para 10 personas o menos, máximo 1 variedad
    if (guests <= 10) targetVariedad = 1;

    interface Combination {
        counts: { [key: number]: number };
        totalYield: number; // Basado en 1L = 5 cócteles
        variedad: number;
        exceso: number;
        distinctSizes: number;
    }

    const combinations: Combination[] = [];

    if (effectiveDispenser === 'muro') {
        for (let c30 = 0; c30 <= 12; c30++) {
            for (let c20 = 0; c20 <= 8; c20++) {
                const totalLiters = (c30 * 30) + (c20 * 20);
                const yieldTotal = totalLiters * COCKTAILS_PER_LITER;
                const totalBarrels = c30 + c20;

                if (totalBarrels > 0 && totalBarrels <= 12 && totalLiters >= minLitersForFormat && yieldTotal >= totalRequired) {
                    const distinctSizes = (c30 > 0 ? 1 : 0) + (c20 > 0 ? 1 : 0);
                    combinations.push({
                        counts: { 5: 0, 10: 0, 20: c20, 30: c30 },
                        totalYield: yieldTotal,
                        variedad: totalBarrels,
                        exceso: yieldTotal - totalRequired,
                        distinctSizes,
                    });
                }
            }
        }
    } else {
        for (let c10 = 0; c10 <= 12; c10++) {
            for (let c5 = 0; c5 <= 8; c5++) {
                const totalLiters = (c10 * 10) + (c5 * 5);
                const yieldTotal = totalLiters * COCKTAILS_PER_LITER;
                const totalBarrels = c10 + c5;

                if (totalBarrels > 0 && totalBarrels <= 12 && totalLiters >= minLitersForFormat && yieldTotal >= totalRequired) {
                    const distinctSizes = (c10 > 0 ? 1 : 0) + (c5 > 0 ? 1 : 0);
                    combinations.push({
                        counts: { 5: c5, 10: c10, 20: 0, 30: 0 },
                        totalYield: yieldTotal,
                        variedad: totalBarrels,
                        exceso: yieldTotal - totalRequired,
                        distinctSizes,
                    });
                }
            }
        }
    }

    // SISTEMA DE SCORING (Basado en variedad ideal, eficiencia y balance)
    combinations.sort((a, b) => {
        // 1. Cercanía a la variedad ideal (variedades = tragos por persona)
        const aDiff = Math.abs(a.variedad - targetVariedad);
        const bDiff = Math.abs(b.variedad - targetVariedad);
        if (aDiff !== bDiff) return aDiff - bDiff;

        // 2. Si empatan en variedad, preferir el que tenga MENOR exceso de cócteles (eficiencia)
        if (a.exceso !== b.exceso) return a.exceso - b.exceso;

        // 3. Si empatan en variedad y exceso, preferir tamaños homogéneos
        if (a.distinctSizes !== b.distinctSizes) return a.distinctSizes - b.distinctSizes;

        // 4. Si empatan en lo anterior, preferir menos barriles físicos
        return a.variedad - b.variedad;
    });

    const fallbackBarrelSize = effectiveDispenser === 'muro' ? 30 : 10;
    const fallbackDrinksPerBarrel = fallbackBarrelSize * COCKTAILS_PER_LITER;
    const fallbackBarrels = Math.max(
        Math.ceil(minLitersForFormat / fallbackBarrelSize),
        Math.ceil(totalRequired / fallbackDrinksPerBarrel)
    );
    const best = combinations[0] || {
        counts: {
            5: 0,
            10: effectiveDispenser === 'portatil' ? fallbackBarrels : 0,
            20: 0,
            30: effectiveDispenser === 'muro' ? fallbackBarrels : 0,
        },
        totalYield: fallbackBarrels * fallbackDrinksPerBarrel,
        variedad: fallbackBarrels,
        exceso: (fallbackBarrels * fallbackDrinksPerBarrel) - totalRequired,
        distinctSizes: 1,
    };

    // Formatear el label llamativo (ej: "2 Barriles de 20L")
    const parts: string[] = [];
    [30, 20, 10, 5].forEach(size => {
        const count = best.counts[size];
        if (count > 0) {
            const unitLabel = count === 1 ? 'Barril' : 'Barriles';
            parts.push(`${count} ${unitLabel} de ${size}L`);
        }
    });

    const finalLiters = (best.counts[5] * 5) + (best.counts[10] * 10) + (best.counts[20] * 20) + (best.counts[30] * 30);

    return {
        config: parts.length > 1 ? parts.join(' + ') : parts[0] || '1 Barril de 10L',
        liters: finalLiters,
        totalDrinks: finalLiters * COCKTAILS_PER_LITER,
        varietiesCount: best.variedad,
        counts: best.counts as { 5: number; 10: number; 20: number; 30: number },
    };
}

/**
 * Calcula el presupuesto estimado de una propuesta sugerida para eventos
 * basándose en los precios de oferta reales más convenientes de la categoría Cocktails.
 */
export function calculateEstimatedProposal(
    guests: number,
    drinksPerPerson: number,
    cocktails: CocktailForWizard[] = [],
    dispenser?: 'portatil' | 'muro',
    minLitersOverride?: number | Partial<EventMinLitersResolution>
) {
    const config = calculateSmartConfig(guests, drinksPerPerson, false, dispenser, minLitersOverride);

    // Priorizar cócteles base de la categoría 'Cocktails' (excluyendo complementos como Otros)
    const baseCocktails = cocktails.filter(c => c.category?.toLowerCase() === 'cocktails');
    const targetCocktails = baseCocktails.length > 0 ? baseCocktails : cocktails.filter(c => c.category !== 'Otros');
    
    const getMinPriceForSize = (sizeLiters: number): number => {
        const prices: number[] = [];
        for (const c of targetCocktails) {
            for (const [, p] of Object.entries(c.prices || {})) {
                if (p.sizeValue === sizeLiters && !p.isDisposable && p.unit === 'L' && p.offerPrice > 0) {
                    prices.push(p.offerPrice);
                }
            }
        }
        if (prices.length === 0) {
            if (sizeLiters === 5) return 69990;
            if (sizeLiters === 10) return 109990;
            if (sizeLiters === 20) return 169900;
            if (sizeLiters === 30) return 239990;
            return sizeLiters * 8000;
        }
        return Math.min(...prices);
    };

    const min5 = getMinPriceForSize(5);
    const min10 = getMinPriceForSize(10);
    const min20 = getMinPriceForSize(20);
    const min30 = getMinPriceForSize(30);

    const counts = config.counts || { 5: 0, 10: 0, 20: 0, 30: 0 };
    const rawTotal = (counts[5] * min5) + (counts[10] * min10) + (counts[20] * min20) + (counts[30] * min30);
    
    // Valor real de catálogo
    const estimatedTotal = rawTotal;
    const totalDrinks = config.totalDrinks || 0;
    const estimatedPricePerDrink = totalDrinks > 0 ? Math.round(estimatedTotal / totalDrinks) : 0;

    return {
        ...config,
        estimatedTotal,
        estimatedPricePerDrink,
    };
}

/**
 * CÁLCULO DE RESUMEN DE COTIZACIÓN
 * ─────────────────────────────────────────────────────────────────────────────
 * Función pura que calcula todos los precios, descuentos, envíos e instalaciones.
 * Se utiliza tanto en el Wizard como en la vista de Cotización.
 */
export function formatProductWithVariant(name: string, variant?: string | null): string {
    const v = typeof variant === 'string' ? variant.trim() : '';
    return v ? `${name} (${v})` : name;
}

export interface SummaryData {
    items: (Omit<CocktailForWizard, 'prices'> & { selectedSize: string; variant?: string | null; quantity: number; totalNormalPrice: number; totalOfferPrice: number })[];
    totalNormalPrice: number;
    totalOfferPrice: number;
    totalDiscount: number;
    totalLiters: number;
    shippingCost: number;
    shippingLabel: string;
    shippingCarrier: ShippingCarrier;
    installationCost: number;
    glasswareQuantity: number;
    glasswareCost: number;
    totalPrice: number;
    eventTypeDisplay: string;
    comunaDisplay: string;
    dispenserLabel: string;
    formattedDate: string;
    formattedPickupDate: string;
    canHaveMuro: boolean;
    canHavePortatil: boolean;
    minPortatilLiters: number;
    minMuroLiters: number;
    manualDiscount: number;
    totalCocktails: number; 
    serviceType?: 'event' | 'direct' | '';
}

export function calculateSummaryData(
    state: WizardState,
    cocktails: CocktailForWizard[],
    comunas: Comuna[]
): SummaryData {
    const cocktailsById = new Map(cocktails.map((c) => [c.id, c]));
    let totalNormalPrice = 0;
    let totalOfferPrice = 0;
    let totalLiters = 0;

    // Mapear selecciones del estado a items con precios calculados
    const items = state.selections.map((s: WizardSelection) => {
        const cocktail = cocktailsById.get(s.id);
        
        // Blindaje contra IDs no encontrados o nulos
        if (!cocktail) {
            const unitPrice = s.customPrice || 0;
            const itemTotal = unitPrice * s.quantity;
            totalNormalPrice += itemTotal;
            totalOfferPrice += itemTotal;
            
            return {
                id: s.id || 'manual',
                name: s.customName || 'Producto Personalizado',
                category_id: 'manual',
                category: 'Manual',
                desc: 'Producto añadido manualmente',
                image: '',
                selectedSize: s.size,
                quantity: s.quantity,
                totalNormalPrice: itemTotal,
                totalOfferPrice: itemTotal,
                priceData: { price: unitPrice, offerPrice: unitPrice, sizeValue: getSizeLiters(s.size), unit: getSizeLiters(s.size) > 0 ? 'L' : 'u', isDisposable: false }
            };
        }

        const priceData = cocktail.prices[s.size] ?? { price: 0, offerPrice: 0, sizeValue: 0, unit: '', isDisposable: false };
        
        // Use custom price if provided (for admin overrides), otherwise use standard offer price
        const unitPrice = s.customPrice !== undefined ? s.customPrice : priceData.offerPrice;
        
        const itemNormal = priceData.price * s.quantity;
        const itemOffer = unitPrice * s.quantity;
        
        totalNormalPrice += itemNormal;
        totalOfferPrice += itemOffer;

        // SOLO sumar litros si la unidad es 'L' (Litros) y no es categoría 'Otros'
        if (priceData.unit === 'L' && cocktail?.category !== 'Otros') {
            totalLiters += priceData.sizeValue * s.quantity;
        }
        
        const variant = cocktail.variant_config?.options?.length
            ? (s.variant && cocktail.variant_config.options.includes(s.variant) ? s.variant : cocktail.variant_config.default)
            : null;

        return { ...cocktail, selectedSize: s.size, variant, quantity: s.quantity, totalNormalPrice: itemNormal, totalOfferPrice: itemOffer, priceData };
    });

    // Lógica dinámica de Envío (región + override comuna; pendiente si no hay tarifa)
    const { shippingCost, shippingLabel, shippingCarrier } = resolveShipping({
        serviceType: state.serviceType,
        regionCode: state.contact.region || '',
        comunaName: state.contact.comuna,
        totalLiters,
        comunas,
        subtotal: totalOfferPrice,
    });

    const eventTypeDisplay = state.eventData.type === 'Otro' ? state.eventData.otherType : state.eventData.type;
    const comunaDisplay = state.contact.comuna === 'Otra' ? state.contact.otherComuna : (state.contact.comuna || 'No especificada');

    // Lógica del Muro de Coctelería
    // REGLA: No debe tener barriles de formato incompatible y debe sumar al menos MURO_MIN_LITERS.
    // Solo consideramos items de tipo líquido (L) para esta validación.
    const hasMuroIncompatibleSize = items.some((item) => {
        const pd = (item as any).priceData;
        if (pd.unit !== 'L') return false; // Items no líquidos no bloquean el muro
        return !MURO_COMPATIBLE_SIZES.includes(pd.sizeValue);
    });
    const hasPortatilIncompatibleSize = items.some((item) => {
        const pd = (item as any).priceData;
        if (pd.unit !== 'L') return false;
        return !PORTATIL_COMPATIBLE_SIZES.includes(pd.sizeValue);
    });
    const { minPortatilLiters, minMuroLiters } = resolveEventMinLiters({
        comunaName: state.contact.comuna,
        regionCode: state.contact.region,
        comunas,
    });
    const canHaveMuro = !hasMuroIncompatibleSize && totalLiters >= minMuroLiters;
    const canHavePortatil = !hasPortatilIncompatibleSize && totalLiters >= minPortatilLiters;
    
    let dispenserLabel = 'Dispensador Portátil';
    if (state.dispenser === 'muro') dispenserLabel = 'Muro de Coctelería';
    if (state.serviceType === 'direct') dispenserLabel = 'Barril Desechable';

    const installationCost = (state.dispenser === 'muro') ? MURO_INSTALLATION_COST : 0;
    const isDirect = state.serviceType === 'direct' || state.dispenser === 'desechable';
    const glasswareQuantity =
        !isDirect && state.eventData.glasswareType === 'disposable_pet'
            ? normalizeDisposableGlasswareQty(state.eventData.glasswareQuantity, state.consumption?.guests)
            : 0;
    const glasswareCost = isDirect ? 0 : calculateGlasswareCost(state.eventData.glasswareType, glasswareQuantity);

    return {
        items, 
        totalNormalPrice, 
        totalOfferPrice,
        totalDiscount: totalNormalPrice - totalOfferPrice,
        totalLiters, 
        shippingCost, 
        shippingLabel,
        shippingCarrier,
        installationCost,
        glasswareQuantity,
        glasswareCost,
        totalPrice: totalOfferPrice + (shippingCost || 0) + installationCost + glasswareCost,
        eventTypeDisplay, 
        comunaDisplay,
        dispenserLabel,
        formattedDate: formatEventDate(state.eventData.date),
        formattedPickupDate: formatEventDate(state.eventData.pickupDate),
        canHaveMuro,
        canHavePortatil,
        minPortatilLiters,
        minMuroLiters,
        manualDiscount: 0,
        totalCocktails: totalLiters * 5,
        serviceType: state.serviceType
    };
}

/**
 * CONSTRUCCIÓN DEL MENSAJE DE WHATSAPP
 * ─────────────────────────────────────────────────────────────────────────────
 * Genera el texto formateado para enviar la cotización por WhatsApp.
 */
export function buildWhatsAppMessage(state: WizardState, data: SummaryData, token?: string): string {
    const guests = state.consumption.guests || 0;
    const N = new Intl.NumberFormat('es-CL');

    const isDirect = state.serviceType === 'direct';
    const isConfirmed = Boolean(state.eventData?.pickupDate && state.contact?.address);

    // 1. Título contextual
    let title = '*COTIZACIÓN EVENTO*';
    if (isDirect) {
        title = '*PEDIDO BARRIL DESECHABLE*';
    } else if (isConfirmed) {
        title = '*RESERVA EVENTO CONFIRMADA*';
    }

    let msg = `${title}\n\n`;

    // 2. Datos de contacto directos sin títulos
    const fullName = [state.contact.firstName, state.contact.lastName].filter(Boolean).join(' ').trim();
    const contactLines: string[] = [];
    if (fullName) contactLines.push(fullName);
    if (state.contact.phone) contactLines.push(state.contact.phone);
    if (state.contact.email) contactLines.push(state.contact.email);

    if (contactLines.length > 0) {
        msg += `${contactLines.join('\n')}\n\n`;
    }

    // 3. Detalles de entrega / evento
    const detailLines: string[] = [];
    if (isDirect) {
        if (state.deliveryEstimate?.deliveryEstimateLabel) {
            detailLines.push(`📦 Llegada estimada: ${state.deliveryEstimate.deliveryEstimateLabel} (Blue Express)`);
        } else if (state.eventData.date) {
            detailLines.push(`📅 Fecha de entrega: ${data.formattedDate}`);
        }

        const address = formatQuoteAddress({
            client_address: state.contact.address,
            comuna_name: state.contact.comuna,
            comuna_other: state.contact.otherComuna,
            region_name: state.contact.region,
        });
        if (address) {
            detailLines.push(`📍 ${address}`);
        }
    } else {
        // Eventos
        if (state.eventData.date) {
            const timeStr = state.eventData.startTime ? ` · ${state.eventData.startTime} hrs` : '';
            detailLines.push(`📅 Evento: ${data.formattedDate}${timeStr}`);
        }

        const address = formatQuoteAddress({
            client_address: state.contact.address,
            comuna_name: state.contact.comuna,
            comuna_other: state.contact.otherComuna,
            region_name: state.contact.region,
        });
        if (address) {
            detailLines.push(`📍 ${address}`);
        }

        if (state.eventData.pickupDate) {
            const pickupTimeStr = state.eventData.pickupTime ? ` · ${state.eventData.pickupTime} hrs` : '';
            detailLines.push(`🔄 Retiro: ${data.formattedPickupDate}${pickupTimeStr}`);
        }

        if (data.eventTypeDisplay) {
            detailLines.push(`🎉 ${data.eventTypeDisplay}${guests > 0 ? ` · ${guests} invitados` : ''}`);
        } else if (guests > 0) {
            detailLines.push(`👥 ${guests} invitados`);
        }

        if (data.dispenserLabel) {
            detailLines.push(`🍸 Formato: ${data.dispenserLabel}`);
        }
        if (state.eventData.glasswareType) {
            detailLines.push(`🥂 Vasos: ${formatGlasswareLabel(state.eventData.glasswareType, data.glasswareQuantity)}`);
        }
    }

    if (detailLines.length > 0) {
        msg += `*${isDirect ? 'Detalles de Entrega:' : isConfirmed ? 'Detalles de la Reserva:' : 'Detalles del Evento:'}*\n`;
        msg += `${detailLines.join('\n')}\n\n`;
    }

    // 4. Productos
    const itemsText = data.items.map((s) => {
        const hasOffer = s.totalNormalPrice > s.totalOfferPrice;
        return `• x${s.quantity} ${formatProductWithVariant(s.name, s.variant)} (${s.selectedSize}): ${hasOffer ? `~$${N.format(s.totalNormalPrice)}~ ` : ''}*$${N.format(s.totalOfferPrice)}*`;
    }).join('\n');

    msg += `*PRODUCTOS:*\n${itemsText}\n\n`;

    // 5. Totales
    msg += `*Subtotal:* ${formatCurrency(data.totalNormalPrice)}\n`;
    if (data.totalDiscount > 0) msg += `*Descuento:* -${formatCurrency(data.totalDiscount)}\n`;
    msg += `*${isDirect ? 'Despacho' : 'Traslados'}:* ${data.shippingLabel}\n`;
    if (!isDirect) {
        msg += `*${data.dispenserLabel}:* ${data.installationCost === 0 ? '¡Gratis!' : formatCurrency(data.installationCost)}\n`;
        if (data.glasswareCost > 0) {
            msg += `*Vasos desechables (${data.glasswareQuantity} unid.):* ${formatCurrency(data.glasswareCost)}\n`;
        }
    }
    msg += `*TOTAL: ${formatCurrency(data.totalPrice)}*\n`;
    msg += `_Valores netos. No incluyen IVA._\n\n`;

    // 6. Rendimiento y notas (Eventos)
    if (!isDirect && data.totalLiters > 0) {
        msg += `_${data.totalLiters}L en total · aprox. ${data.totalCocktails} cócteles`;
        if (guests > 0) {
            const avgDrinks = (data.totalCocktails / guests).toFixed(1);
            msg += ` (${avgDrinks} cócteles p/p)`;
        }
        msg += `_\n_Rendimiento aproximado basado en porciones de 200 ml de líquido en vaso con hielo (1 litro ≈ 5 tragos)._\n\n`;
    }

    // 7. Enlace
    if (token) {
        const linkLabel = isDirect
            ? '*Ver comprobante y seguimiento del pedido:*'
            : isConfirmed
              ? '*Ver reserva y comprobante digital:*'
              : '*Ver y confirmar cotización aquí:*';
        msg += `${linkLabel}\n${SITE_URL}/cotizar/${token}\n`;
    }

    return msg;
}

/**
 * Mensaje de WhatsApp a partir de una cotización ya persistida (vista /cotizar/[token]).
 */
export function buildWhatsAppMessageFromQuote(quote: Quote & { quote_items: QuoteItem[] }): string {
    const N = new Intl.NumberFormat('es-CL');
    const isDirect = quote.service_type === 'direct';
    const isConfirmed = quote.status === 'confirmed';
    const items = quote.quote_items || [];

    // 1. Título contextual
    let title = '*COTIZACIÓN EVENTO*';
    if (isDirect) {
        title = '*PEDIDO BARRIL DESECHABLE*';
    } else if (isConfirmed) {
        title = '*RESERVA EVENTO CONFIRMADA*';
    }

    let msg = `${title}\n\n`;

    // 2. Datos de contacto directos sin títulos
    const fullName = [quote.client_name, quote.client_lastname].filter(Boolean).join(' ').trim();
    const contactLines: string[] = [];
    if (fullName) contactLines.push(fullName);
    if (quote.client_phone) contactLines.push(quote.client_phone);
    if (quote.client_email) contactLines.push(quote.client_email);

    if (contactLines.length > 0) {
        msg += `${contactLines.join('\n')}\n\n`;
    }

    // 3. Detalles de entrega / evento
    const detailLines: string[] = [];
    if (isDirect) {
        if (quote.delivery_estimate_label) {
            detailLines.push(`📦 Llegada estimada: ${quote.delivery_estimate_label} (Blue Express)`);
        } else if (quote.event_date) {
            detailLines.push(`📅 Fecha de entrega: ${formatEventDate(quote.event_date)}`);
        }

        const address = formatQuoteAddress(quote);
        if (address) {
            detailLines.push(`📍 ${address}`);
        }
    } else {
        // Eventos
        if (quote.event_date) {
            const timeStr = quote.start_time ? ` · ${quote.start_time} hrs` : '';
            detailLines.push(`📅 Evento: ${formatEventDate(quote.event_date)}${timeStr}`);
        }

        const address = formatQuoteAddress(quote);
        if (address) {
            detailLines.push(`📍 ${address}`);
        }

        if (quote.pickup_date) {
            const pickupTimeStr = quote.pickup_time ? ` · ${quote.pickup_time} hrs` : '';
            detailLines.push(`🔄 Retiro: ${formatEventDate(quote.pickup_date)}${pickupTimeStr}`);
        }

        const eventType = quote.event_type_other || quote.event_type_id;
        const guests = quote.guests || 0;
        if (eventType) {
            detailLines.push(`🎉 ${eventType}${guests > 0 ? ` · ${guests} invitados` : ''}`);
        } else if (guests > 0) {
            detailLines.push(`👥 ${guests} invitados`);
        }

        const dispenserLabel = quote.dispenser === 'muro' ? 'Muro de Coctelería' : quote.dispenser === 'desechable' ? 'Barril Desechable' : 'Dispensador Portátil';
        if (dispenserLabel) {
            detailLines.push(`🍸 Formato: ${dispenserLabel}`);
        }
        if (quote.glassware_type) {
            detailLines.push(`🥂 Vasos: ${formatGlasswareLabel(quote.glassware_type, quote.glassware_quantity)}`);
        }
    }

    if (detailLines.length > 0) {
        msg += `*${isDirect ? 'Detalles de Entrega:' : isConfirmed ? 'Detalles de la Reserva:' : 'Detalles del Evento:'}*\n`;
        msg += `${detailLines.join('\n')}\n\n`;
    }

    // 4. Productos
    const itemsText = items.map((item) => {
        const normal = item.price_at_time * item.quantity;
        const offer = item.offer_price_at_time * item.quantity;
        const hasOffer = normal > offer;
        return `• x${item.quantity} ${formatProductWithVariant(item.product_name, item.variant)} (${item.size}): ${hasOffer ? `~$${N.format(normal)}~ ` : ''}*$${N.format(offer)}*`;
    }).join('\n');

    msg += `*PRODUCTOS:*\n${itemsText}\n\n`;

    // 5. Totales
    const totalLiters = quote.total_liters ?? items.reduce((sum, i) => sum + (i.size_value || 0) * i.quantity, 0);
    const totalCocktails = totalLiters * 5;
    const guests = quote.guests || 0;
    const shippingLabel = quote.shipping_cost === 0 ? '¡Gratis!' : formatCurrency(quote.shipping_cost);
    const dispenserLabel = quote.dispenser === 'muro' ? 'Muro de Coctelería' : quote.dispenser === 'desechable' ? 'Barril Desechable' : 'Dispensador Portátil';
    const discount = Math.max(0, (quote.total_normal_price || 0) - (quote.total_offer_price || 0)) + (quote.manual_discount || 0);

    msg += `*Subtotal:* ${formatCurrency(quote.total_normal_price || 0)}\n`;
    if (discount > 0) msg += `*Descuento:* -${formatCurrency(discount)}\n`;
    msg += `*${isDirect ? 'Despacho' : 'Traslados'}:* ${shippingLabel}\n`;
    if (!isDirect) {
        msg += `*${dispenserLabel}:* ${quote.installation_cost === 0 ? '¡Gratis!' : formatCurrency(quote.installation_cost || 0)}\n`;
        if ((quote.glassware_cost || 0) > 0) {
            const qtyLabel = (quote.glassware_quantity || 0) > 0 ? ` (${quote.glassware_quantity} unid.)` : '';
            msg += `*Vasos desechables${qtyLabel}:* ${formatCurrency(quote.glassware_cost || 0)}\n`;
        }
    }
    msg += `*TOTAL: ${formatCurrency(quote.total_price || 0)}*\n`;
    msg += `_Valores netos. No incluyen IVA._\n\n`;

    // 6. Rendimiento y notas (Eventos)
    if (!isDirect && totalLiters > 0) {
        msg += `_${totalLiters}L en total · aprox. ${totalCocktails} cócteles`;
        if (guests > 0) {
            msg += ` (${(totalCocktails / guests).toFixed(1)} cócteles p/p)`;
        }
        msg += `_\n_Rendimiento aproximado basado en porciones de 200 ml de líquido en vaso con hielo (1 litro ≈ 5 tragos)._\n\n`;
    }

    // 7. Enlace
    const linkLabel = isDirect
        ? '*Ver comprobante y seguimiento del pedido:*'
        : isConfirmed
          ? '*Ver reserva y comprobante digital:*'
          : '*Ver y confirmar cotización aquí:*';
    msg += `${linkLabel}\n${SITE_URL}/cotizar/${quote.token}\n`;

    return msg;
}

/** URL wa.me con mensaje prearmado (usar en `<a href>`, no en window.open). */
export function getWhatsAppUrl(message: string): string {
    return `${WHATSAPP_URL}?text=${encodeURIComponent(message)}`;
}

/**
 * Tips de consumo para el wizard de eventos (barra complemento vs principal).
 */
export function getEventConsumptionGuidance(drinksPerPerson: number) {
    const complementTip = 'Barra complemento: unos 2 tragos por persona.';
    const mainTip = 'Barra principal: 3 o más tragos por persona.';
    const activeTip = drinksPerPerson <= 2 ? complementTip : mainTip;
    const compactActiveTip = drinksPerPerson <= 2 ? 'Complemento · ~2 tr/p' : 'Principal · 3+ tr/p';

    return { complementTip, mainTip, activeTip, compactActiveTip };
}

/**
 * LÓGICA DE SUGERENCIA PARA COTIZADOR EN VIVO
 * ─────────────────────────────────────────────────────────────────────────────
 */
export function calculateLiveQuoterSuggestion(guests: number, drinks: number) {
    if (guests === 0 || drinks === 0) return { recommendedLiters: 0 };

    const totalDrinks = guests * drinks;
    const exactLiters = totalDrinks / COCKTAILS_PER_LITER;

    let recommendedLiters = 0;
    if (exactLiters <= 5) {
        recommendedLiters = 5;
    } else if (exactLiters < 60) {
        recommendedLiters = Math.ceil(exactLiters / 5) * 5;
    } else {
        recommendedLiters = Math.round(exactLiters / 5) * 5;
    }

    return { recommendedLiters };
}
