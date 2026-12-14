import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { after } from 'next/server';
import { z } from 'zod';
import { SITE_URL, MURO_INSTALLATION_COST, MURO_MIN_LITERS, PORTATIL_MIN_LITERS, COCKTAILS_PER_LITER } from '@/lib/config';
import { fetchAllProductData } from '@/lib/serverData';
import {
    IntegrationContactSchema,
    IntegrationDirectSaleSchema,
    IntegrationEventQuoteSchema,
} from '@/lib/integrationSchemas';
import {
    applyConfirmNowPickupDefault,
    applyContactRegionFromCatalog,
    mapDirectSaleToWizardState,
    mapEventQuoteToWizardState,
} from '@/lib/integrationMapper';
import { validateConfirmNowState } from '@/lib/confirmNowValidation';
import { normalizeQuoteSource } from '@/lib/quoteSource';
import { createQuoteCore } from '@/lib/services/createQuoteCore';
import { updateDraftQuoteCore } from '@/lib/services/updateDraftQuoteCore';
import { markClientsLostIfNoActiveOrWonQuotes } from '@/lib/services/clientLifecycleService';
import { syncMcpEventQuoteToDeskcomm } from '@/lib/services/deskcommService';
import {
    type RawMcpItem,
    findComunaMatch,
    findComunaAlternatives,
    normalizeText,
    normalizeCatalogArgs,
    normalizeCalculateProposalArgs,
    normalizeCreateEventQuoteArgs,
    normalizeUpdateEventQuoteArgs,
    normalizeCreateDirectSaleArgs,
    normalizeAvailabilityArgs,
    normalizeGetActiveQuoteArgs,
    normalizeCancelDraftQuoteArgs,
} from '@/lib/mcp/mcpInputNormalizer';

/** Ejecuta la sincronización hacia DeskcommCRM en segundo plano para evitar timeouts en el cliente MCP. */
function scheduleMcpDeskcommSync(payload: Parameters<typeof syncMcpEventQuoteToDeskcomm>[0]): boolean {
    const runSync = async () => {
        try {
            await syncMcpEventQuoteToDeskcomm(payload);
        } catch (err) {
            console.error('[cocktailsMcpServer] Error en syncMcpEventQuoteToDeskcomm en segundo plano:', err);
        }
    };
    try {
        after(runSync);
        return true;
    } catch {
        void runSync();
        return false;
    }
}
import { buildEmptyDaySummary, evaluateCapacityForRequest } from '@/lib/eventCapacity';
import { getEventOccupancyByDateRange } from '@/lib/services/eventCapacityService';
import {
    formatOffsetShortLabel,
    getFirstAvailableDate,
    getMinSelectableDate,
    isDateBlocked,
    isWeekdayAllowed,
    resolveOffsetMode,
    type ShippingMethodConfig,
} from '@/lib/shippingMethods';
import { formatDateYMD, getChileNoonDate } from '@/lib/businessDays';
import { createServerClient } from '@/lib/supabaseServer';
import { advanceClientStage } from '@/lib/services/clientLifecycleService';
import {
    appendClientCrmNote,
    recordTouchpoint,
    resolveOrCreateClient,
} from '@/lib/services/clientService';
import {
    calculateEstimatedProposal,
    calculateSmartConfig,
    calculateSummaryData,
    formatEventDate,
    formatProductWithVariant,
    getSizeLiters,
    resolveEventMinLiters,
    resolveRegionEventMinLiters,
    isEventBarrelSizeLabelCompatible,
    resolveShipping,
} from '@/lib/wizardLogic';
import { formatCurrency } from '@/lib/utils';
import { resolveProductVariant } from '@/lib/catalogPricing';
import type { CocktailForWizard, Comuna, WizardState } from '@/lib/types';
import { DEFAULT_REGION_CODE } from '@/lib/types';

// Lock en memoria (15s) para prevenir duplicaciones por llamadas paralelas del LLM en el mismo turno
const IN_FLIGHT_QUOTE_CREATES = new Map<string, number>();
const IN_FLIGHT_TTL_MS = 15_000;

function acquireInFlightQuoteLock(key: string): boolean {
    const now = Date.now();
    for (const [k, expiresAt] of IN_FLIGHT_QUOTE_CREATES.entries()) {
        if (expiresAt <= now) IN_FLIGHT_QUOTE_CREATES.delete(k);
    }
    const existing = IN_FLIGHT_QUOTE_CREATES.get(key);
    if (existing && existing > now) return false;
    IN_FLIGHT_QUOTE_CREATES.set(key, now + IN_FLIGHT_TTL_MS);
    return true;
}

function releaseInFlightQuoteLock(key: string): void {
    IN_FLIGHT_QUOTE_CREATES.delete(key);
}

export interface CocktailsMcpContext {
    contactPhone?: string;
    contactId?: string;
    channel?: string;
}

const SERVER_NAME = 'cocktails-on-tap';
const SERVER_VERSION = '1.0.0';

function buildEventSchedulePolicy(eventConfig?: ShippingMethodConfig | null) {
    const todayChile = formatDateYMD(getChileNoonDate());
    const offsetMode = resolveOffsetMode(eventConfig, 'calendar');
    const minOffsetDays = typeof eventConfig?.minOffsetDays === 'number' ? eventConfig.minOffsetDays : 2;
    const minSelectableDate = getMinSelectableDate(eventConfig, 2);
    const firstAvailableDate = getFirstAvailableDate(eventConfig, 2);
    const upcomingBlockedDates = (eventConfig?.blockedDates ?? []).filter((d) => d >= todayChile).slice(0, 12);

    return {
        advanceLabel: formatOffsetShortLabel(eventConfig, 2, 'calendar'),
        offsetMode,
        minOffsetDays,
        ...(eventConfig?.cutoffEnabled ? { cutoffTime: eventConfig.cutoffTime || '18:00' } : {}),
        minSelectableDate,
        firstAvailableDate,
        upcomingBlockedDates,
    };
}

function okResult<T extends Record<string, unknown>>(data: T) {
    return {
        content: [{ type: 'text' as const, text: JSON.stringify(data) }],
        structuredContent: data,
    };
}

function errorResult(message: string) {
    return {
        isError: true as const,
        content: [{ type: 'text' as const, text: message }],
    };
}

const PRODUCT_NAME_ALIASES: Record<string, string> = {
    caipirinha: 'caipirina',
    'gin tonic': 'gin and tonic',
    'gin & tonic': 'gin and tonic',
    'gin y tonic': 'gin and tonic',
    'pisco sour': 'pisco sour clasico',
    margarita: 'tequila margarita',
    aperol: 'aperol spritz',
    'mojito clasico': 'mojito tradicional',
    'mojito clasico sin alcohol': 'mojito tradicional sin alcohol',
    'whiskcola': 'whiskcola johnnie walker black label 40°',
    'whiscola': 'whiskcola johnnie walker black label 40°',
};

/**
 * Resuelve `productId` (acepta UUID exacto o nombre/slug normalizado del catálogo)
 * y `size` (acepta "5L", "5l", "5", 5, etc.) contra los precios reales del producto.
 */
function resolveMcpItemsAgainstCatalog(
    items: RawMcpItem[],
    cocktails: CocktailForWizard[]
): { resolved: RawMcpItem[]; error: null } | { resolved: null; error: string } {
    const byId = new Map(cocktails.map((c) => [c.id, c]));
    const resolved: RawMcpItem[] = [];

    for (const item of items) {
        const rawKey = item.productId.trim();
        let product = byId.get(rawKey);

        if (!product) {
            const rawNorm = normalizeText(rawKey.replace(/[-_]+/g, ' ').replace(/\s+/g, ' '));
            const needle = PRODUCT_NAME_ALIASES[rawNorm] ?? rawNorm;
            const exact = cocktails.filter((c) => normalizeText(c.name) === needle);
            if (exact.length === 1) {
                product = exact[0];
            } else {
                const partial = cocktails.filter((c) => normalizeText(c.name).includes(needle));
                if (partial.length === 1) {
                    product = partial[0];
                } else if (partial.length > 1) {
                    // Si el cliente no pidió explícitamente "sin alcohol", evitar ambigüedad falsa cuando existe 1 solo cóctel con alcohol exacto-prefijo
                    const wantsSinAlcohol = needle.includes('sin alcohol') || needle.includes('mocktail');
                    const nonMocktail = !wantsSinAlcohol
                        ? partial.filter((p) => !normalizeText(p.name).includes('sin alcohol'))
                        : [];
                    if (nonMocktail.length === 1 && normalizeText(nonMocktail[0].name) === needle) {
                        product = nonMocktail[0];
                    } else {
                        return {
                            resolved: null,
                            error: `Producto ambiguo "${item.productId}". Especifica uno exacto: ${partial.map((p) => p.name).join(', ')}.`,
                        };
                    }
                }
            }
        }

        if (!product) {
            return { resolved: null, error: `Producto no encontrado: ${item.productId}` };
        }

        const targetSizeNorm = normalizeText(item.size);
        const matchedSizeKey = Object.keys(product.prices).find(
            (key) => normalizeText(key) === targetSizeNorm
        );

        if (!matchedSizeKey) {
            const available = Object.keys(product.prices).join(', ');
            return {
                resolved: null,
                error: `Tamaño "${item.size}" no válido para ${product.name}. Disponibles: ${available}.`,
            };
        }

        const resolvedVariant = resolveProductVariant(item.variant, product);
        resolved.push({
            ...item,
            productId: product.id,
            size: matchedSizeKey,
            ...(resolvedVariant ? { variant: resolvedVariant } : {}),
        });
    }

    return { resolved, error: null };
}

function findComuna(comunas: Comuna[], query?: string): Comuna | undefined {
    return findComunaMatch(comunas, query);
}

type ComunaAmbiguity = {
    /** Comunas que el texto del cliente puede estar nombrando. */
    options: { comuna: string; region: string; events: boolean }[];
    /** Comuna asumida por defecto (siempre la que tiene cobertura de eventos; RM primero). */
    assumed: string;
    note: string;
};

/**
 * Resuelve la comuna tolerando nombres ambiguos ("Florida" = La Florida RM / Florida Biobío).
 * Cuando hay más de una comuna posible asume la que tiene cobertura de eventos (RM primero) y
 * devuelve la instrucción para que el agente lo reconfirme con el cliente, en vez de descartar el lead.
 */
function resolveComunaWithAlternatives(
    comunas: Comuna[],
    regions: { code: string; isActive: boolean; availableForEvents: boolean }[],
    query?: string
): { matched: Comuna | undefined; ambiguity: ComunaAmbiguity | null } {
    const matched = findComunaMatch(comunas, query);
    const alternatives = findComunaAlternatives(comunas, query);
    if (alternatives.length < 2) return { matched, ambiguity: null };

    const hasEvents = (c: Comuna) => {
        const region = regions.find((r) => r.code === c.regionCode);
        return Boolean(region?.isActive && region?.availableForEvents);
    };
    const covered = alternatives.filter(hasEvents);
    const preferred = covered.find((c) => c.regionCode === DEFAULT_REGION_CODE) ?? covered[0] ?? matched;
    if (!preferred) return { matched, ambiguity: null };

    const options = alternatives.map((c) => ({
        comuna: c.name,
        region: c.regionShortName,
        events: hasEvents(c),
    }));
    const shown = options
        .map((o) => `${o.comuna} (${o.region}${o.events ? ', con cobertura de eventos' : ', sin cobertura de eventos'})`)
        .join(' o ');

    return {
        matched: preferred,
        ambiguity: {
            options,
            assumed: preferred.name,
            note: `"${(query ?? '').trim()}" calza con más de una comuna: ${shown}. Se asumió ${preferred.name} (${preferred.regionShortName}). Confírmalo con el cliente en UNA pregunta breve y con tus propias palabras, nombrando la comuna y la región que asumiste (ej.: "solo para no equivocarme, ¿te refieres a ${preferred.name}, en ${preferred.regionShortName}?"). No descartes el lead ni digas que no hay cobertura sin esa confirmación.`,
        },
    };
}

function normalizeContactPhone(phone?: string | null): string | undefined {
    const raw = (phone ?? '').trim();
    if (!raw) return undefined;
    const digits = raw.replace(/[^\d]/g, '');
    if (!digits) return undefined;
    return `+${digits}`;
}

function buildItemSignature(items: { product_id?: string | null; productId?: string | null; size: string; quantity: number }[]): string[] {
    return items
        .map((item) => `${item.product_id ?? item.productId ?? ''}::${normalizeText(item.size)}::${item.quantity}`)
        .sort();
}

type DuplicateDraftMatch = {
    kind: 'exact' | 'existing_same_client_date';
    quoteId: string;
    token: string;
    status: string;
    totalPriceClp: number;
};

async function findRecentDuplicateEventDraft(params: {
    source: string;
    email?: string | null;
    phone?: string | null;
    eventDate?: string | null;
    comunaName?: string | null;
    dispenser: 'portatil' | 'muro';
    items: { productId?: string | null; size: string; quantity: number }[];
}): Promise<DuplicateDraftMatch | null> {
    const normalizedEmail = (params.email ?? '').trim().toLowerCase() || null;
    const normalizedPhone = normalizeContactPhone(params.phone) ?? null;
    if (!normalizedEmail && !normalizedPhone) return null;

    try {
        const supabase = createServerClient();
        // Ventana de 30 min para detectar duplicados o modificaciones que debieron usar update_event_quote
        const cutoffIso = new Date(Date.now() - 30 * 60_000).toISOString();
        let query = supabase
            .from('quotes')
            .select('id, token, status, total_price, client_email, client_phone, comuna_name, dispenser, created_at, quote_items(product_id, size, quantity)')
            .eq('status', 'draft')
            .eq('service_type', 'event')
            .eq('source', params.source)
            .gte('created_at', cutoffIso)
            .order('created_at', { ascending: false })
            .limit(15);

        query = params.eventDate ? query.eq('event_date', params.eventDate) : query.is('event_date', null);

        const { data, error } = await query;
        if (error || !data?.length) return null;

        const targetComuna = normalizeText(params.comunaName ?? '');
        const expectedSignature = buildItemSignature(params.items);
        let sameClientDateCandidate: DuplicateDraftMatch | null = null;

        for (const row of data) {
            if (!row.token) continue;
            const rowEmail = (row.client_email ?? '').trim().toLowerCase() || null;
            const rowPhone = normalizeContactPhone(row.client_phone) ?? null;

            const matchesPhone = Boolean(normalizedPhone && rowPhone && rowPhone === normalizedPhone);
            const matchesEmail = Boolean(normalizedEmail && rowEmail && rowEmail === normalizedEmail);
            if (!matchesPhone && !matchesEmail) continue;

            const rowItems = Array.isArray(row.quote_items) ? row.quote_items : [];
            const rowSignature = buildItemSignature(rowItems);
            const sameItems =
                row.dispenser === params.dispenser &&
                (!targetComuna || normalizeText(row.comuna_name ?? '') === targetComuna) &&
                rowSignature.length === expectedSignature.length &&
                rowSignature.every((sig, idx) => sig === expectedSignature[idx]);

            if (sameItems) {
                return {
                    kind: 'exact',
                    quoteId: row.id,
                    token: row.token,
                    status: row.status ?? 'draft',
                    totalPriceClp: Number(row.total_price ?? 0),
                };
            }

            if (!sameClientDateCandidate && params.source === 'whatsapp') {
                sameClientDateCandidate = {
                    kind: 'existing_same_client_date',
                    quoteId: row.id,
                    token: row.token,
                    status: row.status ?? 'draft',
                    totalPriceClp: Number(row.total_price ?? 0),
                };
            }
        }

        return sameClientDateCandidate;
    } catch (dedupErr) {
        console.warn('[cocktailsMcpServer] Duplicate event quote lookup failed:', dedupErr);
    }

    return null;
}

function validateEventDispenserAndItems(
    dispenser: 'portatil' | 'muro',
    items: { productId?: string | null; size: string; quantity: number }[],
    cocktails: CocktailForWizard[],
    minLiters?: { minPortatilLiters?: number; minMuroLiters?: number }
): string | null {
    const minPortatilLiters = minLiters?.minPortatilLiters ?? PORTATIL_MIN_LITERS;
    const minMuroLiters = minLiters?.minMuroLiters ?? MURO_MIN_LITERS;
    const byId = new Map(cocktails.map((c) => [c.id, c]));
    let totalLiquidLiters = 0;

    for (const item of items) {
        const cocktail = item.productId ? byId.get(item.productId) : undefined;
        if (cocktail && cocktail.category === 'Otros') continue;
        const priceData = cocktail?.prices[item.size];
        const liters = priceData ? (priceData.unit === 'L' ? priceData.sizeValue : 0) : getSizeLiters(item.size);
        if (liters <= 0) continue;

        totalLiquidLiters += liters * item.quantity;

        if (!isEventBarrelSizeLabelCompatible(item.size, dispenser)) {
            if (dispenser === 'muro') {
                return `El Muro de Coctelería solo admite barriles de 20L y 30L ("${cocktail?.name ?? item.productId}" está en ${item.size}). Usa dispenser="portatil" para 5L/10L o elige formatos de 20L/30L.`;
            }
            return `El Dispensador Portátil solo admite barriles de 5L y 10L ("${cocktail?.name ?? item.productId}" está en ${item.size}). Usa dispenser="muro" (mín. ${minMuroLiters}L) o divide en barriles de 10L y 5L.`;
        }
    }

    if (dispenser === 'muro' && totalLiquidLiters < minMuroLiters) {
        return `El Muro de Coctelería requiere un pedido mínimo de ${minMuroLiters}L para esta región (actual: ${totalLiquidLiters}L). Agrega más litros en 20L/30L o usa dispenser="portatil" (mín. ${minPortatilLiters}L).`;
    }
    if (dispenser === 'portatil' && totalLiquidLiters < minPortatilLiters) {
        return `El Dispensador Portátil requiere un pedido mínimo de ${minPortatilLiters}L para esta región (actual: ${totalLiquidLiters}L).`;
    }
    return null;
}

function getActiveEventRegionNames(
    regions: { isActive: boolean; availableForEvents: boolean; shortName: string; name: string }[]
): string[] {
    return regions
        .filter((r) => r.isActive && r.availableForEvents)
        .map((r) => r.shortName || r.name)
        .filter(Boolean);
}

export function formatMcpEventQuoteText(params: {
    eventDate?: string | null;
    comuna?: string | null;
    regionName?: string | null;
    eventType?: string | null;
    guests?: number | null;
    dispenser: 'portatil' | 'muro';
    items: {
        name: string;
        size: string;
        quantity: number;
        variant?: string | null;
        totalNormalPrice: number;
        totalOfferPrice: number;
    }[];
    productsNormalSubtotalClp: number;
    discountClp: number;
    shippingCostClp: number;
    installationCostClp: number;
    glasswareQuantity?: number;
    glasswareCostClp?: number;
    totalPriceClp: number;
    totalLiters: number;
    totalCocktails: number;
}): string {
    const dispenserLabel = params.dispenser === 'muro' ? 'Muro de Coctelería' : 'Dispensador Portátil';
    const guests = typeof params.guests === 'number' && params.guests > 0 ? params.guests : 0;
    const avgPerGuest = guests > 0 ? (params.totalCocktails / guests).toFixed(1) : null;

    const detailLines: string[] = [];
    const dateLabel = params.eventDate ? formatEventDate(params.eventDate) : 'Por definir';
    detailLines.push(`📅 Evento: ${dateLabel}`);

    const comunaClean = (params.comuna ?? '').trim();
    const regionClean = (params.regionName ?? '').trim();
    if (comunaClean) {
        detailLines.push(regionClean ? `📍 ${comunaClean}, ${regionClean}` : `📍 ${comunaClean}`);
    }

    const eventTypeClean = (params.eventType ?? '').trim();
    if (eventTypeClean && guests > 0) {
        detailLines.push(`🎉 ${eventTypeClean} · ${guests} invitados`);
    } else if (eventTypeClean) {
        detailLines.push(`🎉 ${eventTypeClean}`);
    } else if (guests > 0) {
        detailLines.push(`🎉 ${guests} invitados`);
    }

    detailLines.push(`🍸 Formato: ${dispenserLabel}`);

    const itemsLines = params.items.map((item) => {
        const hasOffer = item.totalNormalPrice > item.totalOfferPrice;
        const label = formatProductWithVariant(item.name, item.variant);
        const priceStr = hasOffer
            ? `~${formatCurrency(item.totalNormalPrice)}~ *${formatCurrency(item.totalOfferPrice)}*`
            : `*${formatCurrency(item.totalOfferPrice)}*`;
        return `• x${item.quantity} ${label} (${item.size}): ${priceStr}`;
    });

    const totalsLines: string[] = [
        `*Subtotal:* ${formatCurrency(params.productsNormalSubtotalClp)}`,
        ...(params.discountClp > 0 ? [`*Descuento:* -${formatCurrency(params.discountClp)}`] : []),
        `*Traslados:* ${params.shippingCostClp === 0 ? '¡Gratis!' : formatCurrency(params.shippingCostClp)}`,
        `*${dispenserLabel}:* ${params.installationCostClp === 0 ? '¡Gratis!' : formatCurrency(params.installationCostClp)}`,
        ...((params.glasswareCostClp ?? 0) > 0
            ? [
                  `*Vasos desechables${(params.glasswareQuantity ?? 0) > 0 ? ` (${params.glasswareQuantity} unid.)` : ''}:* ${formatCurrency(params.glasswareCostClp ?? 0)}`,
              ]
            : []),
        `*TOTAL: ${formatCurrency(params.totalPriceClp)}*`,
        `_Valores netos. No incluyen IVA._`,
    ];

    const yieldParts = [
        `_${params.totalLiters}L en total · aprox. ${params.totalCocktails} cócteles${avgPerGuest ? ` (${avgPerGuest} cócteles p/p)` : ''}_`,
        `_Rendimiento aproximado basado en porciones de 200 ml de líquido en vaso con hielo (1 litro ≈ 5 tragos)._`,
    ];

    return [
        `*COTIZACIÓN EVENTO*`,
        ``,
        `*Detalles del Evento:*\n${detailLines.join('\n')}`,
        ``,
        `*PRODUCTOS:*\n${itemsLines.join('\n')}`,
        ``,
        totalsLines.join('\n'),
        ``,
        yieldParts.join('\n'),
    ].join('\n');
}

export function createCocktailsMcpServer(ctx: CocktailsMcpContext = {}): McpServer {
    const server = new McpServer({
        name: SERVER_NAME,
        version: SERVER_VERSION,
    });

    server.registerTool(
        'get_catalog_and_delivery',
        {
            description:
                'Catálogo vivo de cócteles, precios CLP, cobertura, mínimos regionales y tarifa de despacho por comuna.',
            inputSchema: z.looseObject({
                category: z.string().optional(),
                serviceType: z.string().optional().describe('"event" | "direct" | "all"'),
                search: z.string().optional(),
                comuna: z.string().optional().describe('Comuna para validar cobertura y traslado'),
            }),
            annotations: { readOnlyHint: true },
        },
        async (rawArgs) => {
            try {
                const args = normalizeCatalogArgs(rawArgs);
                const catalog = await fetchAllProductData();
                const serviceType = args.serviceType;
                const catFilter = args.category ? normalizeText(args.category) : null;
                const searchFilter = args.search ? normalizeText(args.search) : null;

                const matchedProducts = catalog.products
                    .filter((p) => (!catFilter || normalizeText(p.category) === catFilter))
                    .filter(
                        (p) =>
                            !searchFilter ||
                            normalizeText(p.name).includes(searchFilter) ||
                            normalizeText(p.description).includes(searchFilter)
                    )
                    .map((p) => ({
                        id: p.id,
                        name: p.name,
                        category: p.category,
                        description: p.description,
                        variant_config: p.variant_config,
                        sizes: p.sizes.filter((s) => {
                            if (serviceType === 'direct') return s.isDisposable;
                            if (serviceType === 'event') return !s.isDisposable;
                            return true;
                        }),
                    }))
                    .filter((p) => p.sizes.length > 0);

                const isBroadList = matchedProducts.length > 10 && !searchFilter;
                const includeDesc = Boolean(searchFilter) && matchedProducts.length <= 5;
                const products = isBroadList
                    ? undefined
                    : matchedProducts.map((p) => ({
                          id: p.id,
                          name: p.name,
                          category: p.category,
                          ...(includeDesc ? { desc: p.description.slice(0, 80) } : {}),
                          ...(p.variant_config ? { variants: p.variant_config } : {}),
                          sizes: p.sizes.map((s) => ({
                              size: s.size,
                              liters: s.sizeValue,
                              disp: s.isDisposable,
                              clp: s.price,
                              ...(s.offerPrice != null ? { offerClp: s.offerPrice } : {}),
                          })),
                      }));

                const mixerOptions = Array.from(
                    new Set(
                        matchedProducts.flatMap((p) => p.variant_config?.options ?? [])
                    )
                );

                const catalogSummary = isBroadList
                    ? matchedProducts.reduce<Record<string, string[]>>((acc, p) => {
                          const cat = p.category || 'Otros';
                          if (!acc[cat]) acc[cat] = [];
                          const prices = p.sizes
                              .map((s) => `${s.sizeValue}${s.unit}:$${s.offerPrice ?? s.price}`)
                              .join(',');
                          acc[cat].push(`${p.name} [${prices}]`);
                          return acc;
                      }, {})
                    : undefined;

                const activeComunas = catalog.comunas.filter((c) => c.isActive);
                const eventRegions = getActiveEventRegionNames(catalog.regions);
                const comunaResolution = resolveComunaWithAlternatives(activeComunas, catalog.regions, args.comuna);
                const matchedComuna = comunaResolution.matched;

                let deliveryLookup: Record<string, unknown> | null = null;
                if (args.comuna) {
                    if (matchedComuna) {
                        const matchedRegion = catalog.regions.find((r) => r.code === matchedComuna.regionCode);
                        const availableForEvents = Boolean(
                            matchedRegion?.isActive && matchedRegion?.availableForEvents
                        );
                        const regionMinLiters = resolveRegionEventMinLiters(matchedRegion);
                        const eventShipping =
                            serviceType === 'direct' || !availableForEvents
                                ? null
                                : resolveShipping({
                                      serviceType: 'event',
                                      regionCode: matchedComuna.regionCode,
                                      comunaName: matchedComuna.name,
                                      totalLiters: regionMinLiters.minPortatilLiters,
                                      comunas: activeComunas,
                                      shippingMethodsConfig: catalog.shippingMethodsConfig,
                                  });
                        const directShipping =
                            serviceType === 'event'
                                ? null
                                : resolveShipping({
                                      serviceType: 'direct',
                                      regionCode: matchedComuna.regionCode,
                                      comunaName: matchedComuna.name,
                                      totalLiters: 5,
                                      comunas: activeComunas,
                                      shippingMethodsConfig: catalog.shippingMethodsConfig,
                                  });
                        const usesBlueExpress =
                            eventShipping?.shippingCarrier === 'blue_express' ||
                            directShipping?.shippingCarrier === 'blue_express';
                        deliveryLookup = {
                            found: true,
                            comuna: matchedComuna.name,
                            region: matchedComuna.regionShortName,
                            availableForEvents,
                            ...(availableForEvents
                                ? {
                                      minPortatilLiters: regionMinLiters.minPortatilLiters,
                                      minMuroLiters: regionMinLiters.minMuroLiters,
                                  }
                                : {}),
                            ...(eventShipping
                                ? {
                                      eventShipping,
                                      freeEventFromLiters:
                                          matchedComuna.freeFrom ?? matchedComuna.regionFreeFrom,
                                  }
                                : {}),
                            ...(!availableForEvents && serviceType !== 'direct'
                                ? {
                                      eventCoverageNote: `La comuna "${matchedComuna.name}" (${matchedComuna.regionShortName}) no tiene cobertura de eventos habilitada actualmente. Regiones habilitadas para eventos: ${eventRegions.join(', ') || 'ninguna'}. Ofrece barriles desechables 5L en ${SITE_URL}/barriles.`,
                                  }
                                : {}),
                            ...(directShipping ? { directShipping } : {}),
                            ...(usesBlueExpress
                                ? {
                                      blueExpressZone:
                                          matchedComuna.blueExpressZone ??
                                          matchedComuna.regionBlueExpressZone,
                                      blueExpressRates: catalog.blueExpressRates,
                                      blueExpressTransitDays: catalog.blueExpressTransitDays,
                                  }
                                : {}),
                            ...(comunaResolution.ambiguity
                                ? { ambiguousComuna: comunaResolution.ambiguity }
                                : {}),
                        };
                    } else {
                        deliveryLookup = {
                            found: false,
                            requestedComuna: args.comuna,
                            availableForEvents: false,
                            note: `Comuna no encontrada en el listado activo; verifica la ortografía o confirma si pertenece a las regiones habilitadas para eventos (${eventRegions.join(', ') || 'consultar en panel'}).`,
                        };
                    }
                }

                const eventSchedulePolicy =
                    serviceType !== 'direct'
                        ? buildEventSchedulePolicy(catalog.shippingMethodsConfig.own_events)
                        : undefined;

                const payload: Record<string, unknown> = {
                    ...(!searchFilter
                        ? {
                              rules: {
                                  cocktailsPerLiter: COCKTAILS_PER_LITER,
                                  portatilMinLiters: PORTATIL_MIN_LITERS,
                                  portatilSizes: [5, 10],
                                  muroMinLiters: MURO_MIN_LITERS,
                                  muroSizes: [20, 30],
                                  muroInstallationCostClp: MURO_INSTALLATION_COST,
                                  eventRegions,
                                  ...(mixerOptions.length > 0 ? { mixerOptions } : {}),
                                  ...(eventSchedulePolicy ? { eventSchedulePolicy } : {}),
                              },
                          }
                        : {}),
                    ...(products ? { products } : {}),
                    ...(catalogSummary
                        ? {
                              catalogSummary,
                              note: 'Puedes pasar el nombre exacto del cóctel o su UUID como productId y tamaños "5L","10L","20L","30L".',
                          }
                        : {}),
                    ...(deliveryLookup ? { deliveryLookup } : {}),
                    ...(!isBroadList && serviceType !== 'direct' && !searchFilter
                        ? {
                              eventTypes: catalog.eventTypes.map((e) => ({
                                  id: e.id,
                                  name: e.name,
                              })),
                          }
                        : {}),
                    ...(!isBroadList && !args.comuna && !searchFilter
                        ? {
                              regions: catalog.regions
                                  .filter((r) => r.isActive)
                                  .map((r) => ({
                                      code: r.code,
                                      name: r.shortName,
                                      events: r.availableForEvents,
                                      minPortatilLiters: r.eventMinPortatilLiters ?? PORTATIL_MIN_LITERS,
                                      minMuroLiters: r.eventMinMuroLiters ?? MURO_MIN_LITERS,
                                      direct: r.availableForDirect,
                                      carrier: r.shippingCarrier,
                                      eventClp: r.cost,
                                      freeFromL: r.freeFrom,
                                      directClp: r.directSaleDeliveryCost,
                                  })),
                          }
                        : {}),
                };

                return okResult(payload);
            } catch (err) {
                return errorResult(err instanceof Error ? err.message : 'Error consultando catálogo');
            }
        }
    );

    server.registerTool(
        'calculate_event_proposal',
        {
            description:
                'Calcula litros recomendados y costo estimado o exacto (productos + traslado + instalación) para un evento.',
            inputSchema: z.looseObject({
                guests: z.union([z.number(), z.string()]).optional().describe('Invitados'),
                drinksPerPerson: z.union([z.number(), z.string()]).optional().describe('Tragos p/p (default 3)'),
                serviceType: z.string().optional().describe('"event" | "direct"'),
                comuna: z.string().optional().describe('Comuna del evento'),
                dispenser: z.string().optional().describe('"portatil" o "muro"'),
                items: z.array(z.looseObject({})).optional().describe('Ítems elegidos para cálculo exacto'),
            }),
            annotations: { readOnlyHint: true },
        },
        async (rawArgs) => {
            try {
                const norm = normalizeCalculateProposalArgs(rawArgs);
                if (!norm.ok) {
                    return errorResult(norm.error);
                }
                const args = norm.data;
                const catalog = await fetchAllProductData();
                const comunaResolution = resolveComunaWithAlternatives(
                    catalog.comunas.filter((c) => c.isActive),
                    catalog.regions,
                    args.comuna
                );
                const matchedComuna = comunaResolution.matched;
                const matchedRegion = matchedComuna
                    ? catalog.regions.find((r) => r.code === matchedComuna.regionCode)
                    : undefined;
                const regionMinLiters = matchedRegion
                    ? resolveRegionEventMinLiters(matchedRegion)
                    : resolveEventMinLiters({
                          comunaName: args.comuna,
                          comunas: catalog.comunas,
                          regions: catalog.regions,
                      });
                const smart = calculateSmartConfig(
                    args.guests,
                    args.drinksPerPerson,
                    args.serviceType === 'direct',
                    args.dispenser,
                    args.serviceType === 'event' ? regionMinLiters : undefined
                );
                const estimate =
                    args.serviceType === 'event'
                        ? calculateEstimatedProposal(
                              args.guests,
                              args.drinksPerPerson,
                              catalog.cocktails,
                              args.dispenser,
                              regionMinLiters
                          )
                        : null;
                let exactSummary: Record<string, unknown> | null = null;

                if (args.items && args.items.length > 0) {
                    const resolvedItemsRes = resolveMcpItemsAgainstCatalog(args.items, catalog.cocktails);
                    if (resolvedItemsRes.error !== null) {
                        return errorResult(resolvedItemsRes.error);
                    }
                    const resolvedItems = resolvedItemsRes.resolved;
                    const inferredDispenser =
                        args.dispenser ??
                        (args.serviceType === 'event' && resolvedItems.every((i) => isEventBarrelSizeLabelCompatible(i.size, 'muro'))
                            ? 'muro'
                            : 'portatil');
                    if (args.serviceType === 'event' && args.dispenser) {
                        const dispenserErr = validateEventDispenserAndItems(
                            args.dispenser,
                            resolvedItems,
                            catalog.cocktails,
                            regionMinLiters
                        );
                        if (dispenserErr) {
                            return errorResult(dispenserErr);
                        }
                    }

                    const dummyState: WizardState = {
                        step: 4,
                        serviceType: args.serviceType,
                        eventData: {
                            type: 'Evento',
                            otherType: '',
                            date: '',
                            startTime: '20:00',
                            pickupDate: '',
                            pickupTime: '',
                        },
                        consumption: {
                            guests: args.guests,
                            drinksPerPerson: args.drinksPerPerson,
                        },
                        selections: resolvedItems.map((i) => ({
                            id: i.productId,
                            size: i.size,
                            quantity: i.quantity,
                            ...(i.variant ? { variant: i.variant } : {}),
                        })),
                        dispenser: args.serviceType === 'event' ? inferredDispenser : '',
                        expandedCocktailId: null,
                        expandedCategoryId: '',
                        contact: {
                            firstName: '',
                            lastName: '',
                            email: '',
                            phone: '',
                            address: '',
                            region: matchedComuna?.regionCode ?? 'RM',
                            comuna: matchedComuna?.name ?? (args.comuna || ''),
                            otherComuna: '',
                            comments: '',
                        },
                    };

                    const summary = calculateSummaryData(dummyState, catalog.cocktails, catalog.comunas);
                    const mappedExactItems = summary.items.map((item) => ({
                        id: item.id,
                        name: item.name,
                        size: item.selectedSize,
                        quantity: item.quantity,
                        ...(item.variant ? { variant: item.variant } : {}),
                        totalNormalPrice: item.totalNormalPrice,
                        totalOfferPrice: item.totalOfferPrice,
                    }));
                    exactSummary = {
                        totalLiters: summary.totalLiters,
                        totalCocktails: summary.totalCocktails,
                        avgCocktailsPerGuest:
                            args.guests > 0 ? Number((summary.totalCocktails / args.guests).toFixed(1)) : 0,
                        productsNormalSubtotalClp: summary.totalNormalPrice,
                        productsSubtotalClp: summary.totalOfferPrice,
                        discountClp: summary.totalDiscount,
                        shippingCostClp: summary.shippingCost,
                        shippingLabel: summary.shippingLabel,
                        shippingCarrier: summary.shippingCarrier,
                        installationCostClp: summary.installationCost,
                        totalPriceClp: summary.totalPrice,
                        canHaveMuro: summary.canHaveMuro,
                        canHavePortatil: summary.canHavePortatil,
                        minPortatilLiters: summary.minPortatilLiters,
                        minMuroLiters: summary.minMuroLiters,
                        pricePerCocktailClp:
                            summary.totalCocktails > 0 ? Math.round(summary.totalPrice / summary.totalCocktails) : 0,
                        items: mappedExactItems,
                        ...(args.serviceType === 'event'
                            ? {
                                  formattedQuoteText: formatMcpEventQuoteText({
                                      comuna: matchedComuna?.name ?? args.comuna ?? null,
                                      regionName: matchedComuna?.regionShortName ?? null,
                                      guests: args.guests,
                                      dispenser: inferredDispenser,
                                      items: mappedExactItems,
                                      productsNormalSubtotalClp: summary.totalNormalPrice,
                                      discountClp: summary.totalDiscount,
                                      shippingCostClp: summary.shippingCost,
                                      installationCostClp: summary.installationCost,
                                      totalPriceClp: summary.totalPrice,
                                      totalLiters: summary.totalLiters,
                                      totalCocktails: summary.totalCocktails,
                                  }),
                              }
                            : {}),
                    };
                }

                return okResult({
                    recommendation: smart,
                    estimate,
                    exactSummary,
                    ...(args.serviceType === 'event' ? { minLiters: regionMinLiters } : {}),
                    ...(comunaResolution.ambiguity
                        ? { ambiguousComuna: comunaResolution.ambiguity }
                        : {}),
                    resolvedComuna: matchedComuna
                        ? {
                              name: matchedComuna.name,
                              regionCode: matchedComuna.regionCode,
                              regionName: matchedComuna.regionName,
                              availableForEvents: Boolean(matchedRegion?.isActive && matchedRegion?.availableForEvents),
                              minPortatilLiters: regionMinLiters.minPortatilLiters,
                              minMuroLiters: regionMinLiters.minMuroLiters,
                          }
                        : null,
                });
            } catch (err) {
                return errorResult(err instanceof Error ? err.message : 'Error calculando propuesta');
            }
        }
    );

    server.registerTool(
        'create_event_quote_or_reservation',
        {
            description:
                'Crea cotización formal de evento (confirmNow: false), envía copia al correo, actualiza automáticamente el lead en el CRM y retorna formattedQuoteText + enlace /cotizar/<token>.',
            inputSchema: z.looseObject({
                confirmNow: z.boolean().optional(),
                client: z
                    .looseObject({
                        firstName: z.string().optional().describe('Nombre del cliente'),
                        lastName: z.string().optional(),
                        email: z.string().optional().describe('Correo electrónico'),
                        phone: z.string().optional(),
                        comuna: z.string().optional().describe('Comuna del evento'),
                        address: z.string().optional(),
                    })
                    .optional(),
                event: z
                    .looseObject({
                        type: z.string().optional(),
                        date: z.string().optional().describe('YYYY-MM-DD'),
                        startTime: z.string().optional(),
                    })
                    .optional(),
                consumption: z
                    .looseObject({
                        guests: z.union([z.number(), z.string()]).optional(),
                        drinksPerPerson: z.union([z.number(), z.string()]).optional(),
                    })
                    .optional(),
                dispenser: z.string().optional().describe('"portatil" o "muro"'),
                items: z.array(z.looseObject({})).optional().describe('Cócteles [{ productId, size, quantity, variant? }]'),
            }),
            annotations: { readOnlyHint: false },
        },
        async (rawArgs) => {
            let lockKey: string | null = null;
            try {
                const norm = normalizeCreateEventQuoteArgs(rawArgs, { contactPhone: ctx.contactPhone });
                if (!norm.ok) {
                    return errorResult(norm.error);
                }
                const args = norm.data;
                const phoneFallback = normalizeContactPhone(args.client.phone) ?? normalizeContactPhone(ctx.contactPhone);
                const parsed = IntegrationEventQuoteSchema.safeParse({
                    source: 'whatsapp',
                    confirmNow: args.confirmNow,
                    client: {
                        firstName: args.client.firstName,
                        lastName: args.client.lastName,
                        email: args.client.email,
                        address: args.client.address,
                        region: args.client.region,
                        comuna: args.client.comuna,
                        otherComuna: args.client.otherComuna,
                        comments: args.client.comments,
                        ...(phoneFallback ? { phone: phoneFallback } : {}),
                    },
                    event: {
                        type: args.event.type,
                        otherType: args.event.otherType,
                        date: args.event.date,
                        startTime: args.event.startTime,
                        pickupDate: args.event.pickupDate,
                        pickupTime: args.event.pickupTime,
                    },
                    consumption: args.consumption,
                    dispenser: args.dispenser,
                    items: args.items,
                    ctwaClid: args.ctwaClid,
                    fbc: args.fbc,
                    fbp: args.fbp,
                });

                if (!parsed.success) {
                    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
                    return errorResult(`Datos inválidos para cotización de evento: ${msg}`);
                }

                const catalog = await fetchAllProductData();
                const resolvedItemsRes = resolveMcpItemsAgainstCatalog(parsed.data.items, catalog.cocktails);
                if (resolvedItemsRes.error !== null) {
                    return errorResult(resolvedItemsRes.error);
                }
                parsed.data.items = resolvedItemsRes.resolved;

                const eventRegions = getActiveEventRegionNames(catalog.regions);
                const comunaResolution = resolveComunaWithAlternatives(
                    catalog.comunas.filter((c) => c.isActive),
                    catalog.regions,
                    parsed.data.client.comuna
                );
                const matchedComuna = comunaResolution.matched;
                let regionMinLiters = resolveRegionEventMinLiters(null);
                if (matchedComuna) {
                    const region = catalog.regions.find((r) => r.code === matchedComuna.regionCode);
                    if (!region || !region.isActive || !region.availableForEvents) {
                        return errorResult(
                            `La comuna "${matchedComuna.name}" (${matchedComuna.regionShortName}) está fuera de la cobertura de eventos habilitada (${eventRegions.join(', ') || 'sin regiones activas'}). Ofrece barriles desechables 5L en ${SITE_URL}/barriles.`
                        );
                    }
                    regionMinLiters = resolveRegionEventMinLiters(region);
                    parsed.data.client.comuna = matchedComuna.name;
                    parsed.data.client.region = matchedComuna.regionCode;
                } else {
                    return errorResult(
                        `Comuna no encontrada: "${parsed.data.client.comuna}". Verifica la ortografía o confirma si pertenece a las regiones habilitadas (${eventRegions.join(', ') || 'consultar'}).`
                    );
                }

                const dispenserErr = validateEventDispenserAndItems(
                    parsed.data.dispenser,
                    parsed.data.items,
                    catalog.cocktails,
                    regionMinLiters
                );
                if (dispenserErr) {
                    return errorResult(dispenserErr);
                }

                const state = mapEventQuoteToWizardState(parsed.data);
                applyContactRegionFromCatalog(state, catalog.comunas);

                if (parsed.data.confirmNow) {
                    applyConfirmNowPickupDefault(state);
                    const confirmErr = validateConfirmNowState(state);
                    if (confirmErr) {
                        return errorResult(confirmErr);
                    }
                }

                const quoteSource = normalizeQuoteSource(parsed.data.source);
                const summary = calculateSummaryData(state, catalog.cocktails, catalog.comunas);
                const guests = state.consumption.guests || 0;
                const buildBreakdown = (quoteId: string, token: string, status: string, totalPriceClp: number, extra: Record<string, unknown> = {}) => {
                    const mappedItems = summary.items.map((item) => ({
                        id: item.id,
                        name: item.name,
                        size: item.selectedSize,
                        quantity: item.quantity,
                        ...(item.variant ? { variant: item.variant } : {}),
                        totalNormalPrice: item.totalNormalPrice,
                        totalOfferPrice: item.totalOfferPrice,
                    }));
                    return {
                        success: true,
                        quoteId,
                        token,
                        status,
                        dispenser: parsed.data.dispenser,
                        comuna: state.contact.comuna,
                        eventDate: state.eventData.date,
                        totalLiters: summary.totalLiters,
                        totalCocktails: summary.totalCocktails,
                        avgCocktailsPerGuest: guests > 0 ? Number((summary.totalCocktails / guests).toFixed(1)) : 0,
                        productsNormalSubtotalClp: summary.totalNormalPrice,
                        productsSubtotalClp: summary.totalOfferPrice,
                        discountClp: summary.totalDiscount,
                        shippingCostClp: summary.shippingCost,
                        shippingLabel: summary.shippingLabel,
                        installationCostClp: summary.installationCost,
                        totalPriceClp,
                        items: mappedItems,
                        formattedQuoteText: formatMcpEventQuoteText({
                            eventDate: state.eventData.date,
                            comuna: state.contact.comuna,
                            regionName: matchedComuna.regionShortName || null,
                            eventType: summary.eventTypeDisplay,
                            guests,
                            dispenser: parsed.data.dispenser,
                            items: mappedItems,
                            productsNormalSubtotalClp: summary.totalNormalPrice,
                            discountClp: summary.totalDiscount,
                            shippingCostClp: summary.shippingCost,
                            installationCostClp: summary.installationCost,
                            totalPriceClp,
                            totalLiters: summary.totalLiters,
                            totalCocktails: summary.totalCocktails,
                        }),
                        url: `${SITE_URL}/cotizar/${token}`,
                        ...extra,
                    };
                };

                lockKey = `evt:${quoteSource}:${normalizeContactPhone(state.contact.phone) ?? state.contact.email.toLowerCase()}:${state.eventData.date}`;
                if (!acquireInFlightQuoteLock(lockKey)) {
                    lockKey = null;
                    return errorResult(
                        'Ya hay una emisión en curso para este cliente en este mismo instante. Espera el resultado o consulta get_active_event_quote sin duplicar.'
                    );
                }

                if (!parsed.data.confirmNow) {
                    const existingDraft = await findRecentDuplicateEventDraft({
                        source: quoteSource,
                        email: state.contact.email,
                        phone: state.contact.phone,
                        eventDate: state.eventData.date,
                        comunaName: state.contact.comuna && state.contact.comuna !== 'Otra' ? state.contact.comuna : state.contact.otherComuna,
                        dispenser: parsed.data.dispenser,
                        items: parsed.data.items,
                    });
                    if (existingDraft?.kind === 'exact') {
                        return okResult(
                            buildBreakdown(existingDraft.quoteId, existingDraft.token, existingDraft.status, existingDraft.totalPriceClp, {
                                deduplicated: true,
                            })
                        );
                    }
                    if (existingDraft?.kind === 'existing_same_client_date') {
                        return errorResult(
                            `Ya existe una cotización borrador reciente para este cliente y fecha (token: "${existingDraft.token}", enlace: ${SITE_URL}/cotizar/${existingDraft.token}). Para modificar ítems, litros o comuna sin duplicar cotizaciones ni correos, usa update_event_quote con token="${existingDraft.token}".`
                        );
                    }
                }

                const result = await createQuoteCore({
                    state,
                    cocktails: catalog.cocktails,
                    comunas: catalog.comunas,
                    confirmNow: Boolean(parsed.data.confirmNow),
                    source: quoteSource,
                    skipEmail: !state.contact.email,
                    ctwaClid: parsed.data.ctwaClid ?? null,
                    fbc: parsed.data.fbc ?? null,
                    fbp: parsed.data.fbp ?? null,
                });

                if (!result.success || !result.token) {
                    return errorResult(result.error ?? 'No se pudo crear la cotización de evento.');
                }

                const finalTotalClp = result.totalPrice ?? summary.totalPrice;
                const itemsSummary = summary.items
                    .map((i) => `${formatProductWithVariant(i.name, i.variant)} ${i.selectedSize}${i.quantity > 1 ? ` ×${i.quantity}` : ''}`)
                    .join('; ');
                const crmSyncScheduled = scheduleMcpDeskcommSync({
                    deskcommContactId: ctx.contactId ?? null,
                    phone: state.contact.phone || ctx.contactPhone || null,
                    email: state.contact.email || null,
                    firstName: state.contact.firstName || null,
                    lastName: state.contact.lastName || null,
                    token: result.token,
                    totalPriceClp: finalTotalClp,
                    eventDate: state.eventData.date || null,
                    comuna: state.contact.comuna || null,
                    guests: guests || null,
                    eventType: summary.eventTypeDisplay || null,
                    dispenser: parsed.data.dispenser,
                    itemsSummary,
                    isUpdate: false,
                });

                return okResult(
                    buildBreakdown(
                        result.quoteId ?? '',
                        result.token,
                        result.status ?? 'draft',
                        finalTotalClp,
                        {
                            crmLeadSynced: crmSyncScheduled,
                            ...(comunaResolution.ambiguity
                                ? { ambiguousComuna: comunaResolution.ambiguity }
                                : {}),
                        }
                    )
                );
            } catch (err) {
                return errorResult(err instanceof Error ? err.message : 'Error creando cotización de evento');
            } finally {
                if (lockKey) releaseInFlightQuoteLock(lockKey);
            }
        }
    );

    server.registerTool(
        'update_event_quote',
        {
            description:
                'Actualiza una cotización borrador existente por token (mantiene el mismo enlace, actualiza el lead en el CRM sin duplicar).',
            inputSchema: z.looseObject({
                token: z.string().optional().describe('Token o URL /cotizar/<token>'),
                comuna: z.string().optional(),
                eventDate: z.string().optional().describe('YYYY-MM-DD'),
                eventType: z.string().optional(),
                guests: z.union([z.number(), z.string()]).optional(),
                dispenser: z.string().optional().describe('"portatil" o "muro"'),
                email: z.string().optional(),
                items: z.array(z.looseObject({})).optional().describe('Lista completa actualizada de productos'),
            }),
            annotations: { readOnlyHint: false },
        },
        async (rawArgs) => {
            try {
                const norm = normalizeUpdateEventQuoteArgs(rawArgs);
                if (!norm.ok) {
                    return errorResult(norm.error);
                }
                const args = norm.data;
                const token = args.token;
                const db = createServerClient();
                const { data: existingQuote, error: fetchErr } = await db
                    .from('quotes')
                    .select('id, status, service_type, dispenser, event_date, guests, event_type_id, event_type_other, comuna_name, region_name, client_name, client_lastname, client_email, client_phone, quote_items(id, product_id, size, quantity, variant)')
                    .eq('token', token)
                    .single();

                if (fetchErr || !existingQuote) {
                    return errorResult('No se encontró una cotización con ese token.');
                }
                if (existingQuote.status !== 'draft') {
                    return errorResult(
                        `La cotización ya está en estado "${existingQuote.status}" y no se puede editar automáticamente.`
                    );
                }
                if (existingQuote.service_type === 'direct' || existingQuote.dispenser === 'desechable') {
                    return errorResult('Esta herramienta solo actualiza cotizaciones de eventos en borrador.');
                }

                const catalog = await fetchAllProductData();

                let nextItems: {
                    id?: string;
                    product_id?: string | null;
                    size: string;
                    quantity: number;
                    variant?: string | null;
                }[];

                if (args.items && args.items.length > 0) {
                    const resolvedItemsRes = resolveMcpItemsAgainstCatalog(args.items, catalog.cocktails);
                    if (resolvedItemsRes.error !== null) {
                        return errorResult(resolvedItemsRes.error);
                    }
                    nextItems = resolvedItemsRes.resolved.map((i) => ({
                        product_id: i.productId,
                        size: i.size,
                        quantity: i.quantity,
                        variant: i.variant ?? null,
                    }));
                } else {
                    const existingItems = (existingQuote.quote_items ?? []) as {
                        id: string;
                        product_id: string | null;
                        size: string;
                        quantity: number;
                        variant?: string | null;
                    }[];
                    if (existingItems.length === 0) {
                        return errorResult('La cotización no tiene productos para conservar; indica los items.');
                    }
                    nextItems = existingItems.map((i) => ({
                        id: i.id,
                        product_id: i.product_id,
                        size: i.size,
                        quantity: i.quantity,
                        variant: i.variant ?? null,
                    }));
                }

                let nextComuna: { comuna_name: string; region_name: string } | undefined;
                let comunaAmbiguity: ComunaAmbiguity | null = null;
                let regionMinLiters = resolveEventMinLiters({
                    comunaName: existingQuote.comuna_name,
                    regionCode: existingQuote.region_name,
                    comunas: catalog.comunas,
                    regions: catalog.regions,
                });
                if (args.comuna?.trim()) {
                    const activeComunas = catalog.comunas.filter((c) => c.isActive);
                    const eventRegions = getActiveEventRegionNames(catalog.regions);
                    const comunaResolution = resolveComunaWithAlternatives(activeComunas, catalog.regions, args.comuna);
                    const matchedComuna = comunaResolution.matched;
                    comunaAmbiguity = comunaResolution.ambiguity;
                    if (!matchedComuna) {
                        return errorResult(
                            `Comuna no encontrada: "${args.comuna}". Verifica la ortografía o confirma si pertenece a las regiones habilitadas (${eventRegions.join(', ') || 'consultar'}).`
                        );
                    }
                    const region = catalog.regions.find((r) => r.code === matchedComuna.regionCode);
                    if (!region || !region.isActive || !region.availableForEvents) {
                        return errorResult(
                            `La comuna "${matchedComuna.name}" (${matchedComuna.regionShortName}) está fuera de la cobertura de eventos habilitada (${eventRegions.join(', ') || 'sin regiones activas'}).`
                        );
                    }
                    regionMinLiters = resolveRegionEventMinLiters(region);
                    nextComuna = {
                        comuna_name: matchedComuna.name,
                        region_name: matchedComuna.regionShortName,
                    };
                }

                const inferredDispenser: 'portatil' | 'muro' =
                    args.dispenser ??
                    (args.items && args.items.length > 0
                        ? nextItems.every((i) => isEventBarrelSizeLabelCompatible(i.size, 'muro'))
                            ? 'muro'
                            : 'portatil'
                        : existingQuote.dispenser === 'muro'
                          ? 'muro'
                          : 'portatil');

                const dispenserErr = validateEventDispenserAndItems(
                    inferredDispenser,
                    nextItems.map((i) => ({ productId: i.product_id, size: i.size, quantity: i.quantity })),
                    catalog.cocktails,
                    regionMinLiters
                );
                if (dispenserErr) {
                    return errorResult(dispenserErr);
                }

                const updateResult = await updateDraftQuoteCore({
                    token,
                    dispenser: inferredDispenser,
                    items: nextItems,
                    ...(nextComuna ?? {}),
                    ...(args.eventDate ? { event_date: args.eventDate } : {}),
                    ...(args.guests !== undefined ? { guests: args.guests } : {}),
                    ...(args.eventType ? { event_type_id: args.eventType } : {}),
                    ...(args.email?.trim() ? { client_email: args.email.trim() } : {}),
                });

                if (!updateResult.success || !updateResult.quote) {
                    return errorResult(updateResult.error ?? 'No se pudo actualizar la cotización de evento.');
                }

                const totalNormal = updateResult.quote.total_normal_price;
                const totalOffer = updateResult.quote.total_offer_price;
                const discountClp = Math.max(0, totalNormal - totalOffer);
                const updatedCocktails = updateResult.quote.total_liters * COCKTAILS_PER_LITER;
                const updatedDispenser: 'portatil' | 'muro' =
                    updateResult.quote.dispenser === 'muro' ? 'muro' : 'portatil';
                const resolvedDate = args.eventDate ?? existingQuote.event_date ?? null;
                const resolvedGuests = args.guests ?? existingQuote.guests ?? null;
                const rawEventTypeKey =
                    args.eventType ?? existingQuote.event_type_other ?? existingQuote.event_type_id ?? null;
                const matchedEventType = rawEventTypeKey
                    ? catalog.eventTypes.find(
                          (e) =>
                              normalizeText(e.id) === normalizeText(rawEventTypeKey) ||
                              normalizeText(e.name) === normalizeText(rawEventTypeKey)
                      )
                    : undefined;
                const resolvedEventTypeLabel = matchedEventType?.name ?? rawEventTypeKey;
                const mappedUpdatedItems = (updateResult.items ?? []).map((item) => ({
                    id: item.product_id ?? item.id,
                    name: item.product_name,
                    size: item.size,
                    quantity: item.quantity,
                    ...(item.variant ? { variant: item.variant } : {}),
                    totalNormalPrice: Number(item.price_at_time) * item.quantity,
                    totalOfferPrice: Number(item.offer_price_at_time) * item.quantity,
                }));

                const updatedItemsSummary = mappedUpdatedItems
                    .map((i) => `${formatProductWithVariant(i.name, i.variant)} ${i.size}${i.quantity > 1 ? ` ×${i.quantity}` : ''}`)
                    .join('; ');
                const crmSyncScheduled = scheduleMcpDeskcommSync({
                    deskcommContactId: ctx.contactId ?? null,
                    phone: existingQuote.client_phone || ctx.contactPhone || null,
                    email: args.email?.trim() || existingQuote.client_email || null,
                    firstName: existingQuote.client_name || null,
                    lastName: existingQuote.client_lastname || null,
                    token,
                    totalPriceClp: updateResult.quote.total_price,
                    eventDate: resolvedDate,
                    comuna: updateResult.quote.comuna_name,
                    guests: resolvedGuests,
                    eventType: resolvedEventTypeLabel,
                    dispenser: updatedDispenser,
                    itemsSummary: updatedItemsSummary,
                    isUpdate: true,
                });

                return okResult({
                    success: true,
                    updated: true,
                    crmLeadSynced: crmSyncScheduled,
                    quoteId: existingQuote.id,
                    token,
                    status: 'draft',
                    dispenser: updateResult.quote.dispenser,
                    comuna: updateResult.quote.comuna_name,
                    eventDate: resolvedDate,
                    totalLiters: updateResult.quote.total_liters,
                    totalCocktails: updatedCocktails,
                    productsNormalSubtotalClp: totalNormal,
                    productsSubtotalClp: totalOffer,
                    discountClp,
                    shippingCostClp: updateResult.quote.shipping_cost,
                    installationCostClp: updateResult.quote.installation_cost,
                    ...(updateResult.quote.glassware_cost > 0
                        ? {
                              glasswareQuantity: updateResult.quote.glassware_quantity,
                              glasswareCostClp: updateResult.quote.glassware_cost,
                          }
                        : {}),
                    totalPriceClp: updateResult.quote.total_price,
                    items: mappedUpdatedItems,
                    formattedQuoteText: formatMcpEventQuoteText({
                        eventDate: resolvedDate,
                        comuna: updateResult.quote.comuna_name,
                        regionName: updateResult.quote.region_name ?? 'Región Metropolitana',
                        eventType: resolvedEventTypeLabel,
                        guests: resolvedGuests,
                        dispenser: updatedDispenser,
                        items: mappedUpdatedItems,
                        productsNormalSubtotalClp: totalNormal,
                        discountClp,
                        shippingCostClp: updateResult.quote.shipping_cost,
                        installationCostClp: updateResult.quote.installation_cost,
                        glasswareQuantity: updateResult.quote.glassware_quantity,
                        glasswareCostClp: updateResult.quote.glassware_cost,
                        totalPriceClp: updateResult.quote.total_price,
                        totalLiters: updateResult.quote.total_liters,
                        totalCocktails: updatedCocktails,
                    }),
                    url: `${SITE_URL}/cotizar/${token}`,
                    ...(comunaAmbiguity ? { ambiguousComuna: comunaAmbiguity } : {}),
                });
            } catch (err) {
                return errorResult(err instanceof Error ? err.message : 'Error actualizando cotización de evento');
            }
        }
    );

    server.registerTool(
        'create_keg_direct_sale',
        {
            description:
                'Registra un pedido/venta directa de barriles desechables de 5L (despacho a domicilio o regiones vía Blue Express) y retorna el enlace web /cotizar/<token> con el resumen y transferencia.',
            inputSchema: z.looseObject({
                client: z
                    .looseObject({
                        firstName: z.string().optional(),
                        lastName: z.string().optional(),
                        email: z.string().optional(),
                        phone: z.string().optional(),
                        address: z.string().optional(),
                        comuna: z.string().optional(),
                    })
                    .optional(),
                event: z
                    .looseObject({
                        date: z.string().optional().describe('Fecha solicitada de entrega (YYYY-MM-DD)'),
                        startTime: z.string().optional(),
                    })
                    .optional(),
                items: z.array(z.looseObject({})).optional(),
            }),
            annotations: { readOnlyHint: false },
        },
        async (rawArgs) => {
            try {
                const norm = normalizeCreateDirectSaleArgs(rawArgs, { contactPhone: ctx.contactPhone });
                if (!norm.ok) {
                    return errorResult(norm.error);
                }
                const args = norm.data;
                const phoneFallback = normalizeContactPhone(args.client.phone) ?? normalizeContactPhone(ctx.contactPhone);
                const parsed = IntegrationDirectSaleSchema.safeParse({
                    source: 'whatsapp',
                    client: {
                        firstName: args.client.firstName,
                        lastName: args.client.lastName,
                        email: args.client.email,
                        address: args.client.address,
                        region: args.client.region,
                        comuna: args.client.comuna,
                        otherComuna: args.client.otherComuna,
                        comments: args.client.comments,
                        ...(phoneFallback ? { phone: phoneFallback } : {}),
                    },
                    event: {
                        date: args.event.date,
                        startTime: args.event.startTime,
                    },
                    items: args.items,
                    comments: args.comments,
                    ctwaClid: args.ctwaClid,
                    fbc: args.fbc,
                    fbp: args.fbp,
                });

                if (!parsed.success) {
                    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
                    return errorResult(`Datos inválidos para venta de barriles: ${msg}`);
                }

                const catalog = await fetchAllProductData();
                const resolvedItemsRes = resolveMcpItemsAgainstCatalog(parsed.data.items, catalog.cocktails);
                if (resolvedItemsRes.error !== null) {
                    return errorResult(resolvedItemsRes.error);
                }
                parsed.data.items = resolvedItemsRes.resolved;

                const state = mapDirectSaleToWizardState(parsed.data);
                applyContactRegionFromCatalog(state, catalog.comunas);

                const result = await createQuoteCore({
                    state,
                    cocktails: catalog.cocktails,
                    comunas: catalog.comunas,
                    confirmNow: false,
                    source: normalizeQuoteSource(parsed.data.source),
                    skipEmail: !state.contact.email,
                    ctwaClid: parsed.data.ctwaClid ?? null,
                    fbc: parsed.data.fbc ?? null,
                    fbp: parsed.data.fbp ?? null,
                });

                if (!result.success || !result.token) {
                    return errorResult(result.error ?? 'No se pudo crear el pedido de barriles.');
                }

                return okResult({
                    success: true,
                    quoteId: result.quoteId,
                    token: result.token,
                    status: result.status,
                    totalPriceClp: result.totalPrice,
                    url: `${SITE_URL}/cotizar/${result.token}`,
                });
            } catch (err) {
                return errorResult(err instanceof Error ? err.message : 'Error creando pedido de barriles');
            }
        }
    );

    server.registerTool(
        'sync_cot_contact_stage',
        {
            description:
                'Registra notas o touchpoints en un cliente ya existente de Cocktails on Tap (sin crear fichas nuevas antes de cotizar).',
            inputSchema: {
                phone: z.string().optional().describe('Teléfono E.164 del cliente (usa el del chat actual si se omite)'),
                firstName: z.string().optional(),
                lastName: z.string().optional(),
                email: z.string().optional(),
                touchpointType: z
                    .enum(['bot_started', 'human_reply', 'intent_selected', 'menu_choice', 'engaged', 'admin_note', 'profile_name'])
                    .default('engaged'),
                intent: z.enum(['event', 'direct', 'unknown']).optional(),
                crmNote: z.string().optional(),
                engagedGuests: z.number().int().min(1).max(5000).optional(),
                engagedComuna: z.string().optional(),
                sendCapiLead: z.boolean().optional().default(false),
                ctwaClid: z.string().optional(),
                fbc: z.string().optional(),
                fbp: z.string().optional(),
            },
            annotations: { readOnlyHint: false },
        },
        async (args) => {
            try {
                const phone = normalizeContactPhone(args.phone) ?? normalizeContactPhone(ctx.contactPhone);
                const parsed = IntegrationContactSchema.safeParse({
                    phone,
                    firstName: args.firstName,
                    lastName: args.lastName,
                    email: args.email,
                    source: 'whatsapp',
                    touchpointType: args.touchpointType,
                    intent: args.intent,
                    crmNote: args.crmNote,
                    engagedGuests: args.engagedGuests,
                    engagedComuna: args.engagedComuna,
                    sendCapiLead: false,
                    ctwaClid: args.ctwaClid,
                    fbc: args.fbc,
                    fbp: args.fbp,
                });

                if (!parsed.success) {
                    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
                    return errorResult(`Datos inválidos para sincronizar contacto: ${msg}`);
                }

                const db = createServerClient();
                const { data: idRow } = await db
                    .from('client_identifiers')
                    .select('client_id')
                    .eq('type', 'phone')
                    .eq('value', parsed.data.phone)
                    .maybeSingle();

                if (!idRow?.client_id) {
                    return okResult({
                        success: true,
                        clientId: null,
                        created: false,
                        deferredUntilQuote: true,
                    });
                }

                const touchpointId = await recordTouchpoint({
                    clientId: idRow.client_id,
                    channel: parsed.data.source,
                    type: parsed.data.touchpointType,
                    meta_ctwa_clid: parsed.data.ctwaClid ?? null,
                    meta_fbc: parsed.data.fbc ?? null,
                    meta_fbp: parsed.data.fbp ?? null,
                    payload: {
                        via: 'deskcomm_mcp',
                        ...(ctx.contactId ? { deskcomm_contact_id: ctx.contactId } : {}),
                        ...(parsed.data.intent ? { intent: parsed.data.intent } : {}),
                    },
                });

                if (parsed.data.crmNote) {
                    await appendClientCrmNote(idRow.client_id, parsed.data.crmNote);
                }

                return okResult({
                    success: true,
                    clientId: idRow.client_id,
                    created: false,
                    touchpointId,
                });
            } catch (err) {
                return errorResult(err instanceof Error ? err.message : 'Error sincronizando contacto');
            }
        }
    );

    server.registerTool(
        'check_event_availability',
        {
            description:
                'Verifica disponibilidad real de fechas para eventos (cupo diario, bloqueos y anticipación mínima).',
            inputSchema: z.looseObject({
                date: z.string().optional().describe('YYYY-MM-DD'),
                endDate: z.string().optional().describe('Fin rango (máx. 14 días)'),
                dispenser: z.string().optional().describe('"portatil" o "muro"'),
                kegCount: z.union([z.number(), z.string()]).optional().describe('Total barriles 5L/10L'),
            }),
            annotations: { readOnlyHint: true },
        },
        async (rawArgs) => {
            try {
                const norm = normalizeAvailabilityArgs(rawArgs);
                if (!norm.ok) {
                    return errorResult(norm.error);
                }
                const args = norm.data;
                const startDate = args.date;
                const endDate = args.endDate || startDate;
                const startMs = Date.parse(`${startDate}T00:00:00Z`);
                const endMs = Date.parse(`${endDate}T00:00:00Z`);
                if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
                    return errorResult('Rango de fechas inválido. endDate debe ser igual o posterior a date.');
                }
                const diffDays = Math.round((endMs - startMs) / (1000 * 60 * 60 * 24));
                if (diffDays > 14) {
                    return errorResult('El rango máximo de consulta es de 14 días.');
                }

                const [{ config, days }, catalog] = await Promise.all([
                    getEventOccupancyByDateRange(startDate, endDate),
                    fetchAllProductData(),
                ]);
                const eventConfig = catalog.shippingMethodsConfig.own_events;
                const schedulePolicy = buildEventSchedulePolicy(eventConfig);
                const kegsToEvaluate = args.kegCount ?? 1;
                const results = [];

                for (let i = 0; i <= diffDays; i++) {
                    const d = new Date(startMs + i * 86400000);
                    const dateKey = d.toISOString().slice(0, 10);
                    const summary = days[dateKey] || buildEmptyDaySummary(dateKey, config);
                    const evaluation = evaluateCapacityForRequest(summary, args.dispenser, kegsToEvaluate);
                    const blocked = isDateBlocked(dateKey, eventConfig);
                    const weekdayAllowed = isWeekdayAllowed(dateKey, eventConfig);
                    const shortNotice = dateKey < schedulePolicy.minSelectableDate;

                    let status: string;
                    let available: boolean;
                    let note: string | undefined;
                    let requiresHumanApproval = false;

                    if (blocked) {
                        available = false;
                        status = 'Fecha bloqueada';
                        note = 'Fecha bloqueada manualmente en agenda (sin disponibilidad para eventos).';
                    } else if (!weekdayAllowed) {
                        available = false;
                        status = 'Día no operativo';
                        note = 'No operamos eventos ese día de la semana.';
                    } else if (!evaluation.available) {
                        available = false;
                        status =
                            args.dispenser === 'muro'
                                ? 'Todo reservado'
                                : summary.portableAvailable === 0
                                  ? 'Todo reservado'
                                  : 'Cupo insuficiente';
                        note = evaluation.reason;
                    } else if (shortNotice) {
                        available = false;
                        requiresHumanApproval = true;
                        status = 'Fuera de plazo mínimo (requiere revisión humana)';
                        note =
                            schedulePolicy.minOffsetDays > 0
                                ? `Requiere al menos ${schedulePolicy.advanceLabel} de anticipación (primera fecha normal: ${schedulePolicy.firstAvailableDate}). Se puede emitir cotización sujeta a disponibilidad y derivar a humano.`
                                : `Fecha fuera de ventana disponible (primera fecha normal: ${schedulePolicy.firstAvailableDate}). Requiere revisión humana.`;
                    } else {
                        available = true;
                        status = 'Disponible';
                    }

                    results.push({
                        date: dateKey,
                        available,
                        status,
                        ...(blocked ? { isBlockedDate: true } : {}),
                        ...(shortNotice ? { isShortNotice: true } : {}),
                        ...(requiresHumanApproval ? { requiresHumanApproval: true } : {}),
                        portableUsed: summary.portableUsed,
                        portableTotal: summary.portableTotal,
                        portableAvailable: summary.portableAvailable,
                        maxPortableKegsAvailable: summary.maxPortableKegsAvailable,
                        muroUsed: summary.muroUsed,
                        muroTotal: summary.muroTotal,
                        muroAvailable: summary.muroAvailable,
                        ...(note ? { note } : {}),
                    });
                }

                return okResult({
                    dispenser: args.dispenser,
                    ...(args.kegCount ? { requestedKegs: args.kegCount } : {}),
                    schedulePolicy,
                    capacityConfig: config,
                    days: results,
                });
            } catch (err) {
                return errorResult(err instanceof Error ? err.message : 'Error consultando disponibilidad');
            }
        }
    );

    server.registerTool(
        'get_active_event_quote',
        {
            description:
                'Recupera la cotización o reserva de evento más reciente del cliente (por token, teléfono o correo) para editar sin duplicar.',
            inputSchema: z.looseObject({
                token: z.string().optional(),
                phone: z.string().optional(),
                email: z.string().optional(),
            }),
            annotations: { readOnlyHint: true },
        },
        async (rawArgs) => {
            try {
                const args = normalizeGetActiveQuoteArgs(rawArgs);
                const db = createServerClient();
                const selectFields =
                    'id, token, status, service_type, dispenser, glassware_type, glassware_quantity, glassware_cost, event_date, event_type_other, event_types(name), comuna_name, comuna_other, region_name, guests, total_liters, total_normal_price, total_offer_price, shipping_cost, installation_cost, total_price, client_name, client_lastname, client_email, client_phone, created_at, updated_at, quote_items(product_id, product_name, size, quantity, variant, price_at_time, offer_price_at_time)';

                let row: Record<string, unknown> | null = null;

                if (args.token) {
                    const cleanToken = args.token;
                    const { data } = await db
                        .from('quotes')
                        .select(selectFields)
                        .eq('token', cleanToken)
                        .maybeSingle();
                    if (data) row = data as Record<string, unknown>;
                }

                if (!row) {
                    const phoneNorm = normalizeContactPhone(args.phone) ?? normalizeContactPhone(ctx.contactPhone);
                    const emailNorm = (args.email ?? '').trim().toLowerCase() || null;
                    if (!phoneNorm && !emailNorm) {
                        return okResult({ found: false, reason: 'Sin teléfono, correo ni token para buscar cotización.' });
                    }

                    const orFilters: string[] = [];
                    if (phoneNorm) {
                        const digits = phoneNorm.replace(/[^\d]/g, '');
                        orFilters.push(`client_phone.eq.${phoneNorm}`);
                        if (digits && digits !== phoneNorm) orFilters.push(`client_phone.eq.${digits}`);
                    }
                    if (emailNorm) {
                        orFilters.push(`client_email.ilike.${emailNorm}`);
                    }

                    const { data } = await db
                        .from('quotes')
                        .select(selectFields)
                        .eq('service_type', 'event')
                        .in('status', ['draft', 'confirmed'])
                        .or(orFilters.join(','))
                        .order('updated_at', { ascending: false })
                        .limit(5);

                    if (data && data.length > 0) {
                        // Priorizar borrador editable reciente o reserva confirmada más próxima
                        const confirmedUpcoming = data.find(
                            (q) => q.status === 'confirmed' && (!q.event_date || q.event_date >= formatDateYMD(getChileNoonDate()))
                        );
                        const latestDraft = data.find((q) => q.status === 'draft');
                        row = (latestDraft ?? confirmedUpcoming ?? data[0]) as Record<string, unknown>;
                    }
                }

                if (!row) {
                    return okResult({ found: false });
                }

                const status = String(row.status ?? 'draft');
                const token = String(row.token ?? '');
                const items = Array.isArray(row.quote_items) ? row.quote_items : [];
                const dispenser: 'portatil' | 'muro' = row.dispenser === 'muro' ? 'muro' : 'portatil';
                const totalLiters = Number(row.total_liters ?? 0);
                const totalCocktails = Math.round(totalLiters * 5);
                const mappedItems = items.map((it: Record<string, unknown>) => {
                    const quantity = Number(it.quantity ?? 1);
                    const unitNormal = Number(it.price_at_time ?? 0);
                    const unitOffer = Number(it.offer_price_at_time ?? it.price_at_time ?? 0);
                    return {
                        id: it.product_id,
                        name: String(it.product_name ?? ''),
                        size: String(it.size ?? ''),
                        quantity,
                        ...(it.variant ? { variant: String(it.variant) } : {}),
                        totalNormalPrice: unitNormal * quantity,
                        totalOfferPrice: unitOffer * quantity,
                    };
                });
                const productsNormalSubtotalClp = Number(
                    row.total_normal_price ?? mappedItems.reduce((sum, i) => sum + i.totalNormalPrice, 0)
                );
                const productsOfferSubtotalClp = Number(
                    row.total_offer_price ?? mappedItems.reduce((sum, i) => sum + i.totalOfferPrice, 0)
                );
                const discountClp = Math.max(0, productsNormalSubtotalClp - productsOfferSubtotalClp);
                const shippingCostClp = Number(row.shipping_cost ?? 0);
                const installationCostClp = Number(row.installation_cost ?? 0);
                const glasswareQuantity = Number(row.glassware_quantity ?? 0);
                const glasswareCostClp = Number(row.glassware_cost ?? 0);
                const totalPriceClp = Number(row.total_price ?? 0);
                const eventTypeJoin = row.event_types as { name?: string } | { name?: string }[] | null | undefined;
                const joinedEventTypeName = Array.isArray(eventTypeJoin) ? eventTypeJoin[0]?.name : eventTypeJoin?.name;
                const resolvedEventType =
                    (row.event_type_other ? String(row.event_type_other).trim() : '') ||
                    (joinedEventTypeName && joinedEventTypeName !== 'Otro' ? joinedEventTypeName : '') ||
                    null;
                const resolvedComuna = String(row.comuna_name ?? row.comuna_other ?? '').trim() || null;
                const resolvedRegion = row.region_name ? String(row.region_name).trim() : null;
                const guests = typeof row.guests === 'number' ? row.guests : Number(row.guests ?? 0) || null;
                const formattedQuoteText = formatMcpEventQuoteText({
                    eventDate: row.event_date ? String(row.event_date) : null,
                    comuna: resolvedComuna,
                    regionName: resolvedRegion,
                    eventType: resolvedEventType,
                    guests,
                    dispenser,
                    items: mappedItems,
                    productsNormalSubtotalClp,
                    discountClp,
                    shippingCostClp,
                    installationCostClp,
                    glasswareQuantity,
                    glasswareCostClp,
                    totalPriceClp,
                    totalLiters,
                    totalCocktails,
                });

                return okResult({
                    found: true,
                    quoteId: row.id,
                    token,
                    url: `${SITE_URL}/cotizar/${token}`,
                    status,
                    canEditDraft: status === 'draft',
                    isConfirmedReservation: status === 'confirmed',
                    ...(status === 'confirmed'
                        ? {
                              operationalNotice:
                                  'Esta reserva ya está confirmada. Cualquier cambio operativo, entrega, retiro o reclamo debe derivarse a atención humana.',
                          }
                        : {}),
                    eventDate: row.event_date,
                    comuna: resolvedComuna,
                    guests,
                    dispenser,
                    totalLiters,
                    totalCocktails,
                    ...(glasswareCostClp > 0 ? { glasswareQuantity, glasswareCostClp } : {}),
                    totalPriceClp,
                    formattedQuoteText,
                    clientName: [row.client_name, row.client_lastname].filter(Boolean).join(' ').trim(),
                    clientEmail: row.client_email,
                    items: mappedItems.map((it) => ({
                        id: it.id,
                        name: it.name,
                        size: it.size,
                        quantity: it.quantity,
                        ...(it.variant ? { variant: it.variant } : {}),
                    })),
                });
            } catch (err) {
                return errorResult(err instanceof Error ? err.message : 'Error consultando cotización activa');
            }
        }
    );

    server.registerTool(
        'cancel_event_quote_draft',
        {
            description:
                'Cancela una cotización de evento en estado borrador (draft) cuando el cliente avisa que no realizará el evento, frenando recordatorios web. NUNCA cancela reservas ya confirmadas (status confirmed/completed).',
            inputSchema: z.looseObject({
                token: z.string().optional(),
                phone: z.string().optional(),
                email: z.string().optional(),
                reason: z.string().optional(),
            }),
            annotations: { destructiveHint: false, idempotentHint: true },
        },
        async (rawArgs) => {
            try {
                const args = normalizeCancelDraftQuoteArgs(rawArgs);
                const db = createServerClient();
                const selectFields = 'id, token, status, service_type, client_id, comments';

                let row: Record<string, unknown> | null = null;

                if (args.token) {
                    const { data } = await db
                        .from('quotes')
                        .select(selectFields)
                        .eq('token', args.token)
                        .maybeSingle();
                    if (data) row = data as Record<string, unknown>;
                }

                if (!row) {
                    const phoneNorm = normalizeContactPhone(args.phone) ?? normalizeContactPhone(ctx.contactPhone);
                    const emailNorm = (args.email ?? '').trim().toLowerCase() || null;
                    if (!phoneNorm && !emailNorm) {
                        return okResult({
                            cancelled: false,
                            found: false,
                            reason: 'Sin token, teléfono ni correo para identificar la cotización.',
                        });
                    }

                    const orFilters: string[] = [];
                    if (phoneNorm) {
                        const digits = phoneNorm.replace(/[^\d]/g, '');
                        orFilters.push(`client_phone.eq.${phoneNorm}`);
                        if (digits && digits !== phoneNorm) orFilters.push(`client_phone.eq.${digits}`);
                    }
                    if (emailNorm) {
                        orFilters.push(`client_email.ilike.${emailNorm}`);
                    }

                    const { data } = await db
                        .from('quotes')
                        .select(selectFields)
                        .eq('service_type', 'event')
                        .in('status', ['draft', 'confirmed'])
                        .or(orFilters.join(','))
                        .order('updated_at', { ascending: false })
                        .limit(5);

                    if (data && data.length > 0) {
                        const latestDraft = data.find((q) => q.status === 'draft');
                        row = (latestDraft ?? data[0]) as Record<string, unknown>;
                    }
                }

                if (!row) {
                    return okResult({ cancelled: false, found: false });
                }

                const quoteId = String(row.id ?? '');
                const token = String(row.token ?? '');
                const status = String(row.status ?? '');
                const serviceType = String(row.service_type ?? '');

                if (serviceType !== 'event') {
                    return errorResult('Esta herramienta solo cancela borradores de eventos, no pedidos de barriles desechables.');
                }

                if (status === 'cancelled') {
                    return okResult({
                        cancelled: true,
                        alreadyCancelled: true,
                        quoteId,
                        token,
                        status: 'cancelled',
                    });
                }

                if (status !== 'draft') {
                    return okResult({
                        cancelled: false,
                        found: true,
                        quoteId,
                        token,
                        status,
                        isConfirmedReservation: status === 'confirmed',
                        error: 'Esta reserva ya está confirmada o cerrada y no puede cancelarse automáticamente. Derivar obligatoriamente a atención humana.',
                    });
                }

                const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
                const note = `[${stamp}] Borrador cancelado vía WhatsApp (Pipe): ${args.reason}`;
                const existingComments = typeof row.comments === 'string' && row.comments.trim() ? row.comments.trim() : '';
                const nextComments = existingComments ? `${existingComments}\n${note}` : note;

                const { data: updated, error: updateErr } = await db
                    .from('quotes')
                    .update({
                        status: 'cancelled',
                        comments: nextComments,
                        updated_at: new Date().toISOString(),
                    })
                    .eq('id', quoteId)
                    .eq('status', 'draft')
                    .select('id, status')
                    .maybeSingle();

                if (updateErr) {
                    return errorResult(`No se pudo cancelar el borrador: ${updateErr.message}`);
                }

                if (!updated) {
                    return okResult({
                        cancelled: false,
                        found: true,
                        quoteId,
                        token,
                        error: 'La cotización ya no estaba en estado draft al intentar cancelarla.',
                    });
                }

                const clientId = typeof row.client_id === 'string' ? row.client_id : null;
                if (clientId) {
                    await markClientsLostIfNoActiveOrWonQuotes([clientId], {
                        reason: `Borrador cancelado vía WhatsApp: ${args.reason}`,
                        source: 'whatsapp',
                    }).catch((err) => {
                        console.error('[cancel_event_quote_draft] Error actualizando lifecycle_stage:', err);
                    });
                }

                return okResult({
                    cancelled: true,
                    quoteId,
                    token,
                    previousStatus: 'draft',
                    newStatus: 'cancelled',
                });
            } catch (err) {
                return errorResult(err instanceof Error ? err.message : 'Error cancelando borrador de cotización');
            }
        }
    );

    return server;
}
