/** Lógica pura de cálculo logístico y checklist de carga para /admin/agenda (sin I/O). */

export type AgendaGlassType = 'vaso_450' | 'copa_480' | 'sour_200';
export type AgendaIceType = 'cubo' | 'frappe';
export type AgendaGarnishType = 'naranja' | 'limon' | 'none';
export type AgendaFilterLane = 'portatil' | 'muro' | 'direct';

export const DEFAULT_AGENDA_FILTER_LANES: AgendaFilterLane[] = ['portatil', 'muro', 'direct'];
export const AGENDA_CONFIG_SETTING_KEY = 'agenda_checklist_config';

export interface ProductAgendaRule {
    glassType: AgendaGlassType;
    iceType: AgendaIceType;
    /** 1 = normal (4 kg/5L), 0.5 = mitad (ej. Pisco Sour), 0 = sin hielo */
    iceFactor: number;
    /** Si true (ej. Pisco Sour), cuando el resto del pedido es solo frappé, suma como frappé */
    allowFrappeOverride: boolean;
    garnish: AgendaGarnishType;
    mint: boolean;
    straws: boolean;
}

export interface AgendaChecklistConfig {
    iceKgPer5L: number;
    dispenserIceKgPerUnit: number;
    strawsPer5L: number;
    garnishPacksPer5L: number;
    mintPacksPer5L: number;
    barrelsPerDispenser: number;
    dispensersPerTable: number;
    muroTables: number;
    muroPineapplePlates: number;
    muroTongs: number;
    productRules: Record<string, ProductAgendaRule>;
}

export const DEFAULT_AGENDA_CHECKLIST_CONFIG: AgendaChecklistConfig = {
    iceKgPer5L: 4,
    dispenserIceKgPerUnit: 6,
    strawsPer5L: 25,
    garnishPacksPer5L: 1,
    mintPacksPer5L: 1,
    barrelsPerDispenser: 2,
    dispensersPerTable: 2,
    muroTables: 1,
    muroPineapplePlates: 1,
    muroTongs: 1,
    productRules: {},
};

export interface AgendaProductCatalogItem {
    id: string;
    name: string;
    categoryName: string | null;
    isActive: boolean;
    hideFromRecipes: boolean;
}

export interface AgendaQuotePayment {
    amount?: number | string | null;
}

export interface AgendaQuoteItemInput {
    id: string;
    product_id: string | null;
    product_name: string;
    size: string;
    size_value: number | null;
    quantity: number;
    is_disposable: boolean | null;
    variant: string | null;
}

export interface AgendaQuoteInput {
    id: string;
    token: string;
    status: string;
    service_type: string | null;
    dispenser: string | null;
    glassware_type: string | null;
    glassware_quantity?: number | null;
    event_date: string | null;
    start_time: string | null;
    pickup_date: string | null;
    pickup_time: string | null;
    client_name: string;
    client_lastname: string | null;
    client_phone: string | null;
    client_address: string | null;
    comuna_name: string | null;
    comuna_other: string | null;
    region_name: string | null;
    guests: number | null;
    comments: string | null;
    total_price: number | null;
    total_liters: number | null;
    payments: AgendaQuotePayment[] | null;
    dispatch_mode: string | null;
    dispatch_carrier_name: string | null;
    dispatch_tracking_number: string | null;
    quote_items: AgendaQuoteItemInput[];
}

export interface AgendaKegLine {
    key: string;
    productName: string;
    sizeLiters: number;
    sizeLabel: string;
    variant: string | null;
    quantity: number;
    isDisposable: boolean;
}

export interface AgendaOrderGlassSummary {
    mode: 'disposable_pet' | 'reusable';
    pet360: number;
    vaso450: number;
    copa480: number;
    sour200: number;
    guestsUsed: number;
    guestsEstimated: boolean;
    unifiedSangriaToCopa: boolean;
}

export interface AgendaOrderEquipmentSummary {
    dispensers: number;
    muros: number;
    inoxTrays: number;
    co2Tanks: number;
    acrylics: number;
    tables: number;
    tablecloths: number;
    pineapplePlates: number;
    tongs: number;
    iceBins: number;
    shovels: number;
}

export interface AgendaOrderBreakdown {
    quoteId: string;
    lane: AgendaFilterLane;
    totalLiters: number;
    totalKegs: number;
    kegs: AgendaKegLine[];
    customItems: AgendaQuoteItemInput[];
    iceCuboKg: number;
    iceFrappeKg: number;
    iceDispenserKg: number;
    sourConvertedToFrappe: boolean;
    glasses: AgendaOrderGlassSummary;
    equipment: AgendaOrderEquipmentSummary;
    garnishLimonPacks: number;
    garnishNaranjaPacks: number;
    mintPacks: number;
    straws: number;
    paidAmount: number;
    pendingBalance: number;
}

export interface AgendaDayTotals {
    orderCount: number;
    eventCount: number;
    directCount: number;
    totalLiters: number;
    eventKegs: AgendaKegLine[];
    directKegs: AgendaKegLine[];
    customItems: { label: string; quantity: number }[];
    iceCuboKg: number;
    iceFrappeKg: number;
    iceDispenserKg: number;
    pet360: number;
    vaso450: number;
    copa480: number;
    sour200: number;
    dispensers: number;
    muros: number;
    inoxTrays: number;
    co2Tanks: number;
    acrylics: number;
    tables: number;
    tablecloths: number;
    pineapplePlates: number;
    tongs: number;
    iceBins: number;
    shovels: number;
    garnishLimonPacks: number;
    garnishNaranjaPacks: number;
    mintPacks: number;
    straws: number;
}

export interface AgendaChecklistItem {
    key: string;
    label: string;
    detail: string;
}

export interface AgendaChecklistGroup {
    id: string;
    title: string;
    items: AgendaChecklistItem[];
}

function normalizeText(value: string | null | undefined): string {
    return (value || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

export function isSangriaName(name: string): boolean {
    return normalizeText(name).includes('sangria');
}

/**
 * Regla por defecto inteligente para cada cóctel según el catálogo oficial.
 * Se usa si el producto aún no tiene una regla personalizada guardada en `productRules`.
 */
export function resolveDefaultRuleForProduct(
    productName: string,
    categoryName?: string | null,
): ProductAgendaRule {
    const n = normalizeText(productName);
    const c = normalizeText(categoryName);

    if (n.includes('sour')) {
        return {
            glassType: 'sour_200',
            iceType: 'cubo',
            iceFactor: 0.5,
            allowFrappeOverride: true,
            garnish: 'limon',
            mint: false,
            straws: false,
        };
    }

    if (n.includes('spritz') || n.includes('tropical gin')) {
        return {
            glassType: 'copa_480',
            iceType: 'cubo',
            iceFactor: 1,
            allowFrappeOverride: false,
            garnish: 'naranja',
            mint: false,
            straws: true,
        };
    }

    if (n.includes('gin') && n.includes('tonic')) {
        return {
            glassType: 'copa_480',
            iceType: 'cubo',
            iceFactor: 1,
            allowFrappeOverride: false,
            garnish: 'limon',
            mint: false,
            straws: false,
        };
    }

    if (n.includes('sangria')) {
        return {
            glassType: 'vaso_450',
            iceType: 'cubo',
            iceFactor: 1,
            allowFrappeOverride: false,
            garnish: 'naranja',
            mint: false,
            straws: true,
        };
    }

    if (n.includes('mojito') || n.includes('moscow mule')) {
        return {
            glassType: 'vaso_450',
            iceType: 'frappe',
            iceFactor: 1,
            allowFrappeOverride: false,
            garnish: 'limon',
            mint: true,
            straws: true,
        };
    }

    if (n.includes('caipir')) {
        return {
            glassType: 'vaso_450',
            iceType: 'frappe',
            iceFactor: 1,
            allowFrappeOverride: false,
            garnish: 'limon',
            mint: false,
            straws: true,
        };
    }

    if (n.includes('margarita')) {
        return {
            glassType: 'vaso_450',
            iceType: 'cubo',
            iceFactor: 1,
            allowFrappeOverride: false,
            garnish: 'limon',
            mint: false,
            straws: true,
        };
    }

    if (n.includes('piscola') || n.includes('whiskcola') || c.includes('combinad')) {
        return {
            glassType: 'vaso_450',
            iceType: 'cubo',
            iceFactor: 1,
            allowFrappeOverride: false,
            garnish: 'none',
            mint: false,
            straws: false,
        };
    }

    return {
        glassType: 'vaso_450',
        iceType: 'cubo',
        iceFactor: 1,
        allowFrappeOverride: false,
        garnish: 'limon',
        mint: false,
        straws: true,
    };
}

export function parseAgendaChecklistConfig(raw: string | null | undefined): AgendaChecklistConfig {
    if (!raw) return { ...DEFAULT_AGENDA_CHECKLIST_CONFIG, productRules: {} };
    try {
        const parsed = JSON.parse(raw) as Partial<AgendaChecklistConfig>;
        const num = (v: unknown, fallback: number, min = 0) => {
            const n = Number(v);
            return Number.isFinite(n) && n >= min ? n : fallback;
        };
        const productRules: Record<string, ProductAgendaRule> = {};
        if (parsed.productRules && typeof parsed.productRules === 'object') {
            for (const [id, r] of Object.entries(parsed.productRules)) {
                if (!r || typeof r !== 'object') continue;
                const rule = r as Partial<ProductAgendaRule>;
                productRules[id] = {
                    glassType:
                        rule.glassType === 'copa_480' || rule.glassType === 'sour_200'
                            ? rule.glassType
                            : 'vaso_450',
                    iceType: rule.iceType === 'frappe' ? 'frappe' : 'cubo',
                    iceFactor:
                        typeof rule.iceFactor === 'number' && Number.isFinite(rule.iceFactor) && rule.iceFactor >= 0
                            ? rule.iceFactor
                            : 1,
                    allowFrappeOverride: Boolean(rule.allowFrappeOverride),
                    garnish:
                        rule.garnish === 'naranja' || rule.garnish === 'none'
                            ? rule.garnish
                            : 'limon',
                    mint: Boolean(rule.mint),
                    straws: rule.straws !== false,
                };
            }
        }
        return {
            iceKgPer5L: num(parsed.iceKgPer5L, DEFAULT_AGENDA_CHECKLIST_CONFIG.iceKgPer5L),
            dispenserIceKgPerUnit: num(parsed.dispenserIceKgPerUnit, DEFAULT_AGENDA_CHECKLIST_CONFIG.dispenserIceKgPerUnit),
            strawsPer5L: num(parsed.strawsPer5L, DEFAULT_AGENDA_CHECKLIST_CONFIG.strawsPer5L),
            garnishPacksPer5L: num(parsed.garnishPacksPer5L, DEFAULT_AGENDA_CHECKLIST_CONFIG.garnishPacksPer5L),
            mintPacksPer5L: num(parsed.mintPacksPer5L, DEFAULT_AGENDA_CHECKLIST_CONFIG.mintPacksPer5L),
            barrelsPerDispenser: Math.max(1, num(parsed.barrelsPerDispenser, DEFAULT_AGENDA_CHECKLIST_CONFIG.barrelsPerDispenser, 1)),
            dispensersPerTable: Math.max(1, num(parsed.dispensersPerTable, DEFAULT_AGENDA_CHECKLIST_CONFIG.dispensersPerTable, 1)),
            muroTables: num(parsed.muroTables, DEFAULT_AGENDA_CHECKLIST_CONFIG.muroTables),
            muroPineapplePlates: num(parsed.muroPineapplePlates, DEFAULT_AGENDA_CHECKLIST_CONFIG.muroPineapplePlates),
            muroTongs: num(parsed.muroTongs, DEFAULT_AGENDA_CHECKLIST_CONFIG.muroTongs),
            productRules,
        };
    } catch {
        return { ...DEFAULT_AGENDA_CHECKLIST_CONFIG, productRules: {} };
    }
}

export function getRuleForItem(
    item: Pick<AgendaQuoteItemInput, 'product_id' | 'product_name'>,
    config: AgendaChecklistConfig,
    catalogById: Map<string, AgendaProductCatalogItem>,
): ProductAgendaRule {
    if (item.product_id && config.productRules[item.product_id]) {
        return config.productRules[item.product_id];
    }
    const catItem = item.product_id ? catalogById.get(item.product_id) : undefined;
    return resolveDefaultRuleForProduct(item.product_name, catItem?.categoryName);
}

export function resolveItemSizeLiters(item: Pick<AgendaQuoteItemInput, 'size' | 'size_value'>): number {
    if (item.size_value && item.size_value > 0) return Number(item.size_value);
    const match = String(item.size || '').match(/(\d+(?:\.\d+)?)/);
    return match ? Number(match[1]) : 0;
}

export function resolveOrderLane(quote: Pick<AgendaQuoteInput, 'service_type' | 'dispenser'>): AgendaFilterLane {
    if (
        quote.service_type === 'direct' ||
        quote.service_type === 'direct_sale' ||
        quote.dispenser === 'desechable'
    ) {
        return 'direct';
    }
    if (quote.dispenser === 'muro') return 'muro';
    return 'portatil';
}

function roundUpTo5(n: number): number {
    if (n <= 0) return 0;
    return Math.ceil(n / 5) * 5;
}

function roundUpHalf(n: number): number {
    return Math.round(n * 10) / 10;
}

function isCocktailItem(
    item: AgendaQuoteItemInput,
    catalogById: Map<string, AgendaProductCatalogItem>,
): boolean {
    if (!item.product_id) return false;
    const catItem = catalogById.get(item.product_id);
    if (catItem?.hideFromRecipes) return false;
    const sizeLiters = resolveItemSizeLiters(item);
    return sizeLiters > 0;
}

export function calculateOrderBreakdown(
    quote: AgendaQuoteInput,
    config: AgendaChecklistConfig,
    catalogById: Map<string, AgendaProductCatalogItem>,
): AgendaOrderBreakdown {
    const lane = resolveOrderLane(quote);
    const kegMap = new Map<string, AgendaKegLine>();
    const customItems: AgendaQuoteItemInput[] = [];

    let totalLiters = 0;
    let totalKegs = 0;

    let normalCuboKg = 0;
    let normalFrappeKg = 0;
    let overrideIceKg = 0;

    let garnishLimonLiters = 0;
    let garnishNaranjaLiters = 0;
    let mintLiters = 0;
    let strawsLiters = 0;

    const glassLiters: Record<AgendaGlassType, number> = {
        vaso_450: 0,
        copa_480: 0,
        sour_200: 0,
    };
    let nonSangriaInVaso450 = false;

    for (const item of quote.quote_items || []) {
        const qty = Math.max(0, Number(item.quantity) || 0);
        if (qty === 0) continue;

        if (!isCocktailItem(item, catalogById)) {
            customItems.push(item);
            continue;
        }

        const sizeLiters = resolveItemSizeLiters(item);
        const itemLiters = sizeLiters * qty;
        totalLiters += itemLiters;
        totalKegs += qty;

        const isDisp = Boolean(item.is_disposable) || lane === 'direct';
        const variantClean = item.variant?.trim() || null;
        const kegKey = `${item.product_name}__${sizeLiters}__${variantClean || ''}__${isDisp ? '1' : '0'}`;
        const existingKeg = kegMap.get(kegKey);
        if (existingKeg) {
            existingKeg.quantity += qty;
        } else {
            kegMap.set(kegKey, {
                key: kegKey,
                productName: item.product_name,
                sizeLiters,
                sizeLabel: `${sizeLiters}L`,
                variant: variantClean,
                quantity: qty,
                isDisposable: isDisp,
            });
        }

        if (lane === 'direct') {
            continue;
        }

        const rule = getRuleForItem(item, config, catalogById);

        glassLiters[rule.glassType] += itemLiters;
        if (rule.glassType === 'vaso_450' && !isSangriaName(item.product_name)) {
            nonSangriaInVaso450 = true;
        }

        const baseIceKg = (itemLiters / 5) * config.iceKgPer5L * rule.iceFactor;
        if (rule.allowFrappeOverride) {
            overrideIceKg += baseIceKg;
        } else if (rule.iceType === 'frappe') {
            normalFrappeKg += baseIceKg;
        } else {
            normalCuboKg += baseIceKg;
        }

        if (rule.garnish === 'limon') garnishLimonLiters += itemLiters;
        if (rule.garnish === 'naranja') garnishNaranjaLiters += itemLiters;
        if (rule.mint) mintLiters += itemLiters;
        if (rule.straws) strawsLiters += itemLiters;
    }

    // Hielo final (regla Pisco Sour: si el resto del pedido es solo frappé, va como frappé extra)
    let iceCuboKg = normalCuboKg;
    let iceFrappeKg = normalFrappeKg;
    let sourConvertedToFrappe = false;

    if (overrideIceKg > 0) {
        if (normalCuboKg === 0 && normalFrappeKg > 0) {
            iceFrappeKg += overrideIceKg;
            sourConvertedToFrappe = true;
        } else {
            iceCuboKg += overrideIceKg;
        }
    }

    iceCuboKg = roundUpHalf(iceCuboKg);
    iceFrappeKg = roundUpHalf(iceFrappeKg);

    // Vasos y copas (solo eventos)
    const guestsEstimated = !quote.guests || quote.guests <= 0;
    const guestsUsed =
        lane === 'direct'
            ? 0
            : !guestsEstimated
              ? Number(quote.guests)
              : totalLiters > 0
                ? Math.max(1, Math.round((totalLiters * 5) / 3))
                : 0;

    const glassMode: 'disposable_pet' | 'reusable' =
        quote.glassware_type === 'reusable' ? 'reusable' : 'disposable_pet';

    let pet360 = 0;
    let vaso450 = 0;
    let copa480 = 0;
    let sour200 = 0;
    let unifiedSangriaToCopa = false;

    if (lane !== 'direct' && guestsUsed > 0) {
        if (glassMode === 'disposable_pet') {
            const explicitQty = Math.round(Number(quote.glassware_quantity) || 0);
            pet360 = explicitQty > 0 ? explicitQty : guestsUsed;
        } else {
            // Excepción Sangría + Copas (sin otros cócteles de vaso 450 ni sour 200)
            if (glassLiters.copa_480 > 0 && glassLiters.sour_200 === 0 && glassLiters.vaso_450 > 0 && !nonSangriaInVaso450) {
                copa480 = guestsUsed;
                unifiedSangriaToCopa = true;
            } else {
                const activeTypes = (['vaso_450', 'copa_480', 'sour_200'] as AgendaGlassType[]).filter(
                    (t) => glassLiters[t] > 0,
                );
                if (activeTypes.length === 1) {
                    const only = activeTypes[0];
                    if (only === 'vaso_450') vaso450 = guestsUsed;
                    if (only === 'copa_480') copa480 = guestsUsed;
                    if (only === 'sour_200') sour200 = guestsUsed;
                } else if (activeTypes.length > 1) {
                    const totalTyped = activeTypes.reduce((sum, t) => sum + glassLiters[t], 0);
                    const alloc = (t: AgendaGlassType) =>
                        glassLiters[t] > 0
                            ? Math.min(guestsUsed, roundUpTo5(guestsUsed * (glassLiters[t] / totalTyped) * 1.2))
                            : 0;
                    vaso450 = alloc('vaso_450');
                    copa480 = alloc('copa_480');
                    sour200 = alloc('sour_200');
                }
            }
        }
    }

    // Equipos (solo eventos)
    const iceBins = lane === 'direct' ? 0 : (iceCuboKg > 0 ? 1 : 0) + (iceFrappeKg > 0 ? 1 : 0);
    const shovels = iceBins;

    let dispensers = 0;
    let muros = 0;
    let inoxTrays = 0;
    let co2Tanks = 0;
    let acrylics = 0;
    let tables = 0;
    let tablecloths = 0;
    let pineapplePlates = 0;
    let tongs = 0;

    if (lane === 'portatil' && totalKegs > 0) {
        dispensers = Math.max(1, Math.ceil(totalKegs / config.barrelsPerDispenser));
        inoxTrays = dispensers;
        co2Tanks = dispensers;
        acrylics = dispensers;
        tables = Math.ceil(dispensers / config.dispensersPerTable);
        tablecloths = tables;
        pineapplePlates = tables;
        tongs = tables;
    } else if (lane === 'muro') {
        muros = 1;
        tables = config.muroTables;
        tablecloths = config.muroTables;
        pineapplePlates = config.muroPineapplePlates;
        tongs = config.muroTongs;
    }

    const iceDispenserKg =
        lane === 'portatil' && dispensers > 0
            ? roundUpHalf(dispensers * config.dispenserIceKgPerUnit)
            : 0;

    const paidAmount = (quote.payments || []).reduce((sum, p) => sum + (Number(p?.amount) || 0), 0);
    const totalPrice = Number(quote.total_price) || 0;
    const pendingBalance = Math.max(0, totalPrice - paidAmount);

    return {
        quoteId: quote.id,
        lane,
        totalLiters,
        totalKegs,
        kegs: Array.from(kegMap.values()).sort((a, b) => b.sizeLiters - a.sizeLiters || a.productName.localeCompare(b.productName)),
        customItems,
        iceCuboKg,
        iceFrappeKg,
        iceDispenserKg,
        sourConvertedToFrappe,
        glasses: {
            mode: glassMode,
            pet360,
            vaso450,
            copa480,
            sour200,
            guestsUsed,
            guestsEstimated,
            unifiedSangriaToCopa,
        },
        equipment: {
            dispensers,
            muros,
            inoxTrays,
            co2Tanks,
            acrylics,
            tables,
            tablecloths,
            pineapplePlates,
            tongs,
            iceBins,
            shovels,
        },
        garnishLimonPacks: lane === 'direct' ? 0 : Math.ceil((garnishLimonLiters / 5) * config.garnishPacksPer5L),
        garnishNaranjaPacks: lane === 'direct' ? 0 : Math.ceil((garnishNaranjaLiters / 5) * config.garnishPacksPer5L),
        mintPacks: lane === 'direct' ? 0 : Math.ceil((mintLiters / 5) * config.mintPacksPer5L),
        straws: lane === 'direct' ? 0 : Math.ceil((strawsLiters / 5) * config.strawsPer5L),
        paidAmount,
        pendingBalance,
    };
}

export function aggregateDayTotals(breakdowns: AgendaOrderBreakdown[]): AgendaDayTotals {
    const eventKegsMap = new Map<string, AgendaKegLine>();
    const directKegsMap = new Map<string, AgendaKegLine>();
    const customMap = new Map<string, { label: string; quantity: number }>();

    const totals: AgendaDayTotals = {
        orderCount: breakdowns.length,
        eventCount: 0,
        directCount: 0,
        totalLiters: 0,
        eventKegs: [],
        directKegs: [],
        customItems: [],
        iceCuboKg: 0,
        iceFrappeKg: 0,
        iceDispenserKg: 0,
        pet360: 0,
        vaso450: 0,
        copa480: 0,
        sour200: 0,
        dispensers: 0,
        muros: 0,
        inoxTrays: 0,
        co2Tanks: 0,
        acrylics: 0,
        tables: 0,
        tablecloths: 0,
        pineapplePlates: 0,
        tongs: 0,
        iceBins: 0,
        shovels: 0,
        garnishLimonPacks: 0,
        garnishNaranjaPacks: 0,
        mintPacks: 0,
        straws: 0,
    };

    for (const b of breakdowns) {
        if (b.lane === 'direct') totals.directCount += 1;
        else totals.eventCount += 1;

        totals.totalLiters += b.totalLiters;

        const targetMap = b.lane === 'direct' ? directKegsMap : eventKegsMap;
        for (const k of b.kegs) {
            const existing = targetMap.get(k.key);
            if (existing) {
                existing.quantity += k.quantity;
            } else {
                targetMap.set(k.key, { ...k });
            }
        }

        for (const c of b.customItems) {
            const label = c.variant ? `${c.product_name} (${c.variant})` : c.product_name;
            const prev = customMap.get(label);
            if (prev) prev.quantity += c.quantity;
            else customMap.set(label, { label, quantity: c.quantity });
        }

        totals.iceCuboKg = roundUpHalf(totals.iceCuboKg + b.iceCuboKg);
        totals.iceFrappeKg = roundUpHalf(totals.iceFrappeKg + b.iceFrappeKg);
        totals.iceDispenserKg = roundUpHalf(totals.iceDispenserKg + b.iceDispenserKg);

        totals.pet360 += b.glasses.pet360;
        totals.vaso450 += b.glasses.vaso450;
        totals.copa480 += b.glasses.copa480;
        totals.sour200 += b.glasses.sour200;

        totals.dispensers += b.equipment.dispensers;
        totals.muros += b.equipment.muros;
        totals.inoxTrays += b.equipment.inoxTrays;
        totals.co2Tanks += b.equipment.co2Tanks;
        totals.acrylics += b.equipment.acrylics;
        totals.tables += b.equipment.tables;
        totals.tablecloths += b.equipment.tablecloths;
        totals.pineapplePlates += b.equipment.pineapplePlates;
        totals.tongs += b.equipment.tongs;
        totals.iceBins += b.equipment.iceBins;
        totals.shovels += b.equipment.shovels;

        totals.garnishLimonPacks += b.garnishLimonPacks;
        totals.garnishNaranjaPacks += b.garnishNaranjaPacks;
        totals.mintPacks += b.mintPacks;
        totals.straws += b.straws;
    }

    const sortKegs = (a: AgendaKegLine, b: AgendaKegLine) =>
        a.productName.localeCompare(b.productName) || b.sizeLiters - a.sizeLiters;

    totals.eventKegs = Array.from(eventKegsMap.values()).sort(sortKegs);
    totals.directKegs = Array.from(directKegsMap.values()).sort(sortKegs);
    totals.customItems = Array.from(customMap.values()).sort((a, b) => a.label.localeCompare(b.label));

    return totals;
}

export interface AgendaOrderChecklist {
    quoteId: string;
    title: string;
    subtitle: string;
    lane: AgendaFilterLane;
    items: AgendaChecklistItem[];
}

export function buildOrderChecklists(
    orders: { quote: AgendaQuoteInput; breakdown: AgendaOrderBreakdown }[],
): AgendaOrderChecklist[] {
    return orders.map(({ quote, breakdown }) => {
        const items: AgendaChecklistItem[] = [];
        const prefix = `order:${quote.id}`;

        // 1. Barriles y extras
        for (const k of breakdown.kegs) {
            const baseLabel = k.variant ? `${k.productName} (${k.variant})` : k.productName;
            const label =
                breakdown.lane === 'direct' || k.isDisposable
                    ? `${baseLabel} (Desechable)`
                    : baseLabel;
            items.push({
                key: `${prefix}:keg:${k.key}`,
                label,
                detail: `${k.quantity} × ${k.sizeLabel}`,
            });
        }

        for (const c of breakdown.customItems) {
            const label = c.variant ? `${c.product_name} (${c.variant})` : c.product_name;
            items.push({
                key: `${prefix}:custom:${c.id}`,
                label,
                detail: `${c.quantity} u`,
            });
        }

        // Si es Desechables 5L, solo barriles + extras
        if (breakdown.lane !== 'direct') {
            // 2. Equipos y mobiliario
            if (breakdown.equipment.dispensers > 0) {
                items.push({ key: `${prefix}:equip:dispensers`, label: 'Dispensadores Portátiles', detail: `${breakdown.equipment.dispensers} u` });
            }
            if (breakdown.equipment.muros > 0) {
                items.push({ key: `${prefix}:equip:muros`, label: 'Muro de Coctelería (paneles + neón)', detail: `${breakdown.equipment.muros} u` });
            }
            if (breakdown.equipment.inoxTrays > 0) {
                items.push({ key: `${prefix}:equip:inoxTrays`, label: 'Bandejas Inox', detail: `${breakdown.equipment.inoxTrays} u` });
            }
            if (breakdown.equipment.co2Tanks > 0) {
                items.push({ key: `${prefix}:equip:co2Tanks`, label: 'Reguladores + Tanques CO₂', detail: `${breakdown.equipment.co2Tanks} u` });
            }
            if (breakdown.equipment.acrylics > 0) {
                items.push({ key: `${prefix}:equip:acrylics`, label: 'Acrílicos Nombre', detail: `${breakdown.equipment.acrylics} u` });
            }
            if (breakdown.equipment.tables > 0) {
                items.push({ key: `${prefix}:equip:tables`, label: 'Mesas', detail: `${breakdown.equipment.tables} u` });
            }
            if (breakdown.equipment.tablecloths > 0) {
                items.push({ key: `${prefix}:equip:tablecloths`, label: 'Manteles', detail: `${breakdown.equipment.tablecloths} u` });
            }

            // 3. Hielo y frío
            if (breakdown.iceCuboKg > 0) {
                items.push({ key: `${prefix}:ice:cubo`, label: 'Hielo Cubo (vasos)', detail: `${breakdown.iceCuboKg} kg` });
            }
            if (breakdown.iceFrappeKg > 0) {
                items.push({ key: `${prefix}:ice:frappe`, label: 'Hielo Frappé (vasos)', detail: `${breakdown.iceFrappeKg} kg` });
            }
            if (breakdown.iceDispenserKg > 0) {
                items.push({ key: `${prefix}:ice:dispenser`, label: 'Hielo Dispensador (Cubo)', detail: `${breakdown.iceDispenserKg} kg` });
            }
            if (breakdown.equipment.iceBins > 0) {
                items.push({ key: `${prefix}:equip:iceBins`, label: 'Depósitos de Hielo', detail: `${breakdown.equipment.iceBins} u` });
            }
            if (breakdown.equipment.shovels > 0) {
                items.push({ key: `${prefix}:equip:shovels`, label: 'Palas de Hielo', detail: `${breakdown.equipment.shovels} u` });
            }

            // 4. Vasos y bombillas
            if (breakdown.glasses.pet360 > 0) {
                items.push({ key: `${prefix}:glass:pet360`, label: 'Vasos PET 360 ml', detail: `${breakdown.glasses.pet360} u` });
            }
            if (breakdown.glasses.vaso450 > 0) {
                items.push({ key: `${prefix}:glass:vaso450`, label: 'Vasos Reutilizables 450 ml', detail: `${breakdown.glasses.vaso450} u` });
            }
            if (breakdown.glasses.copa480 > 0) {
                items.push({ key: `${prefix}:glass:copa480`, label: 'Copas Reutilizables 480 ml', detail: `${breakdown.glasses.copa480} u` });
            }
            if (breakdown.glasses.sour200 > 0) {
                items.push({ key: `${prefix}:glass:sour200`, label: 'Vasos Pisco Sour 200 ml', detail: `${breakdown.glasses.sour200} u` });
            }
            if (breakdown.straws > 0) {
                items.push({ key: `${prefix}:bar:straws`, label: 'Bombillas', detail: `${breakdown.straws} u` });
            }

            // 5. Garnish y accesorios
            if (breakdown.garnishNaranjaPacks > 0) {
                items.push({ key: `${prefix}:bar:naranja`, label: 'Naranja deshidratada (pack 25u)', detail: `${breakdown.garnishNaranjaPacks} packs` });
            }
            if (breakdown.garnishLimonPacks > 0) {
                items.push({ key: `${prefix}:bar:limon`, label: 'Limón deshidratado (pack 25u)', detail: `${breakdown.garnishLimonPacks} packs` });
            }
            if (breakdown.mintPacks > 0) {
                items.push({ key: `${prefix}:bar:menta`, label: 'Menta fresca (pack 25u)', detail: `${breakdown.mintPacks} packs` });
            }
            if (breakdown.equipment.pineapplePlates > 0) {
                items.push({ key: `${prefix}:equip:pineapplePlates`, label: 'Platos Piña', detail: `${breakdown.equipment.pineapplePlates} u` });
            }
            if (breakdown.equipment.tongs > 0) {
                items.push({ key: `${prefix}:equip:tongs`, label: 'Pinzas', detail: `${breakdown.equipment.tongs} u` });
            }
        }

        const comuna = quote.comuna_name === 'Otra' ? quote.comuna_other : quote.comuna_name;
        const subtitle = [quote.start_time, comuna, `${breakdown.totalLiters} L`].filter(Boolean).join(' · ');

        return {
            quoteId: quote.id,
            title: `${quote.client_name}${quote.client_lastname ? ` ${quote.client_lastname}` : ''}`,
            subtitle,
            lane: breakdown.lane,
            items,
        };
    });
}
