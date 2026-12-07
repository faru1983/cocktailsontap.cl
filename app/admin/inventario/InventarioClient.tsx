'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    AlertTriangle,
    Boxes,
    Check,
    CheckCircle2,
    ClipboardCheck,
    Copy,
    Eye,
    EyeOff,
    History,
    Link2,
    MessageCircle,
    Pencil,
    Plus,
    RotateCcw,
    Save,
    Search,
    ShoppingCart,
    Trash2,
    TrendingDown,
    TrendingUp,
} from 'lucide-react';
import Modal from '@/components/admin/Modal';
import {
    adminTabHref,
    isUnmodifiedLeftClick,
    parseAdminTab,
    replaceAdminTab,
} from '@/lib/adminTabUrl';
import { copyToClipboard, matchesSearchTerms } from '@/lib/utils';
import {
    INVENTORY_CATEGORIES,
    INVENTORY_UNITS,
    buildInventoryStockWhatsAppMessage,
    buildShoppingListWhatsAppMessage,
    computeInventorySummary,
    computeShoppingList,
    formatClp,
    formatInventoryQty,
    formatQtyNumber,
    formatShortDateEs,
    parseDecimalInput,
    roundQty,
    type InventoryCategory,
    type InventoryCountSummary,
    type InventoryItemRow,
    type InventoryUnit,
} from '@/lib/inventory';
import {
    deleteInventoryCount,
    deleteInventoryItem,
    getInventoryCountDetail,
    patchInventoryItem,
    saveInventoryCount,
    saveInventoryItem,
} from '@/app/actions/admin/inventoryActions';
import type { InventoryDashboardPayload } from '@/lib/services/inventoryService';

type Tab = 'stock' | 'toma' | 'compras';
const TAB_IDS = ['stock', 'toma', 'compras'] as const;
const DEFAULT_TAB: Tab = 'stock';

const fieldClass =
    'bg-admin-bg border border-admin-border rounded-xl px-3 py-2.5 text-sm text-admin-fg outline-none focus:border-[#E2A049]/50';
const inputClass = `w-full ${fieldClass}`;
const labelClass = 'block text-[11px] font-bold uppercase tracking-widest text-admin-muted mb-1.5';

function formatEditableNumber(n: number): string {
    if (!n) return '';
    return String(roundQty(n, 2));
}

function buildInitialDraftInputs(
    items: InventoryItemRow[],
    draftQuantities: Record<string, number>,
    latestQuantities: Record<string, number>,
    hasDraft: boolean
): Record<string, string> {
    const out: Record<string, string> = {};
    const source = hasDraft ? draftQuantities : latestQuantities;
    for (const item of items) {
        const val = source[item.id];
        out[item.id] = val !== undefined && val > 0 ? formatEditableNumber(val) : '';
    }
    return out;
}

export default function InventarioClient({
    initialPayload,
    initialToday,
    initialTab,
    isReadOnly = false,
}: {
    initialPayload: InventoryDashboardPayload;
    initialToday: string;
    initialTab?: string;
    isReadOnly?: boolean;
}) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();

    const [tab, setTabState] = useState<Tab>(() => parseAdminTab(initialTab, TAB_IDS, DEFAULT_TAB));
    const setTab = (next: Tab) => {
        setTabState(next);
        replaceAdminTab(next, DEFAULT_TAB);
    };

    const {
        items,
        counts,
        latestCompletedCount,
        previousCompletedCount,
        activeDraftCount,
        latestQuantities,
        draftQuantities,
        supplierOptions,
        migrationPending,
    } = initialPayload;

    // Filtros compartidos / por vista
    const [searchQuery, setSearchQuery] = useState('');
    const [categoryFilter, setCategoryFilter] = useState<string>('Todas');
    const [showInactive, setShowInactive] = useState(false);

    // Estado de Toma de Inventario
    const [editingCountId, setEditingCountId] = useState<string | null>(activeDraftCount?.id ?? null);
    const [countDate, setCountDate] = useState<string>(activeDraftCount?.count_date ?? initialToday);
    const [countNotes, setCountNotes] = useState<string>(activeDraftCount?.notes ?? '');
    const [countInputs, setCountInputs] = useState<Record<string, string>>(() =>
        buildInitialDraftInputs(items, draftQuantities, latestQuantities, Boolean(activeDraftCount))
    );

    useEffect(() => {
        if (activeDraftCount) {
            setEditingCountId(activeDraftCount.id);
            setCountDate(activeDraftCount.count_date);
            setCountNotes(activeDraftCount.notes || '');
        }
        setCountInputs(
            buildInitialDraftInputs(items, draftQuantities, latestQuantities, Boolean(activeDraftCount))
        );
    }, [items, activeDraftCount, draftQuantities, latestQuantities]);

    // Estado Lista de Compras
    const [roundUpUnits, setRoundUpUnits] = useState(true);
    const [includePricesInWa, setIncludePricesInWa] = useState(true);
    const [customBuyQty, setCustomBuyQty] = useState<Record<string, number>>({});
    const [copiedKey, setCopiedKey] = useState<string | null>(null);
    const [bannerMsg, setBannerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    // Modal Producto (crear / editar)
    const [itemModal, setItemModal] = useState<{
        open: boolean;
        data: {
            id?: string | null;
            name: string;
            category: InventoryCategory;
            unit_label: InventoryUnit;
            unit_price: number;
            supplier: string;
            optimal_stock: number;
            is_active: boolean;
            ingredient_id?: string | null;
        };
    }>({
        open: false,
        data: {
            name: '',
            category: 'Licor',
            unit_label: 'botella',
            unit_price: 0,
            supplier: 'Distribuidora Dorsal',
            optimal_stock: 0,
            is_active: true,
        },
    });
    const [itemModalError, setItemModalError] = useState<string | null>(null);

    // Modal Detalle de Toma Histórica
    const [detailModal, setDetailModal] = useState<{
        open: boolean;
        loading: boolean;
        count: InventoryCountSummary | null;
        items: {
            item_id: string;
            name: string;
            category: string;
            unit_label: string;
            quantity: number;
            unit_price_snapshot: number;
            line_value: number;
        }[];
    }>({ open: false, loading: false, count: null, items: [] });

    const flashCopied = async (key: string, text: string) => {
        const ok = await copyToClipboard(text);
        if (ok) {
            setCopiedKey(key);
            setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
        }
    };

    const showBanner = (type: 'ok' | 'err', text: string) => {
        setBannerMsg({ type, text });
        setTimeout(() => setBannerMsg((prev) => (prev?.text === text ? null : prev)), 4000);
    };

    // Resumen sobre última toma completada
    const stockSummary = useMemo(
        () =>
            computeInventorySummary(
                items,
                latestQuantities,
                previousCompletedCount ? previousCompletedCount.total_value : null
            ),
        [items, latestQuantities, previousCompletedCount]
    );

    // Cantidades numéricas en vivo para la toma actual
    const liveTakeQuantities = useMemo(() => {
        const map: Record<string, number> = {};
        for (const item of items) {
            map[item.id] = parseDecimalInput(countInputs[item.id] || '');
        }
        return map;
    }, [items, countInputs]);

    const liveTakeSummary = useMemo(
        () => computeInventorySummary(items, liveTakeQuantities, null),
        [items, liveTakeQuantities]
    );

    const countedNonZeroCount = useMemo(
        () =>
            items.filter((i) => i.is_active && (liveTakeQuantities[i.id] ?? 0) > 0).length,
        [items, liveTakeQuantities]
    );

    // Lista de compras
    const shopping = useMemo(
        () => computeShoppingList(items, latestQuantities, roundUpUnits),
        [items, latestQuantities, roundUpUnits]
    );

    const effectiveShoppingTotal = useMemo(() => {
        let total = 0;
        for (const group of shopping.groups) {
            for (const line of group.items) {
                const qty = customBuyQty[line.itemId] ?? line.suggestedQty;
                total += Math.round(qty * line.unitPrice);
            }
        }
        return total;
    }, [shopping, customBuyQty]);

    // Filtrado de ítems
    const filteredItems = useMemo(() => {
        return items
            .filter((item) => {
                if (!showInactive && !item.is_active) return false;
                if (categoryFilter !== 'Todas' && item.category !== categoryFilter) return false;
                return matchesSearchTerms(searchQuery, item.name, item.supplier, item.category);
            })
            .sort((a, b) => {
                const catA = INVENTORY_CATEGORIES.indexOf(a.category as InventoryCategory);
                const catB = INVENTORY_CATEGORIES.indexOf(b.category as InventoryCategory);
                if (catA !== catB) return (catA === -1 ? 99 : catA) - (catB === -1 ? 99 : catB);
                if (a.display_order !== b.display_order) return a.display_order - b.display_order;
                return a.name.localeCompare(b.name, 'es');
            });
    }, [items, showInactive, categoryFilter, searchQuery]);

    const activeItemsGrouped = useMemo(() => {
        return INVENTORY_CATEGORIES.map((cat) => {
            if (categoryFilter !== 'Todas' && categoryFilter !== cat) {
                return { category: cat, items: [] as InventoryItemRow[] };
            }
            const catItems = items
                .filter((i) => i.is_active && i.category === cat)
                .filter((i) => matchesSearchTerms(searchQuery, i.name, i.supplier))
                .sort((a, b) => {
                    if (a.display_order !== b.display_order) return a.display_order - b.display_order;
                    return a.name.localeCompare(b.name, 'es');
                });
            return { category: cat, items: catItems };
        }).filter((g) => g.items.length > 0);
    }, [items, categoryFilter, searchQuery]);

    const openItemModal = (item?: InventoryItemRow) => {
        setItemModalError(null);
        if (item) {
            setItemModal({
                open: true,
                data: {
                    id: item.id,
                    ingredient_id: item.ingredient_id,
                    name: item.name,
                    category: (INVENTORY_CATEGORIES.includes(item.category as InventoryCategory)
                        ? item.category
                        : 'Otros') as InventoryCategory,
                    unit_label: (INVENTORY_UNITS.includes(item.unit_label as InventoryUnit)
                        ? item.unit_label
                        : 'unidad') as InventoryUnit,
                    unit_price: item.unit_price,
                    supplier: item.supplier || '',
                    optimal_stock: item.optimal_stock,
                    is_active: item.is_active,
                },
            });
        } else {
            setItemModal({
                open: true,
                data: {
                    name: '',
                    category: 'Licor',
                    unit_label: 'botella',
                    unit_price: 0,
                    supplier: 'Distribuidora Dorsal',
                    optimal_stock: 0,
                    is_active: true,
                },
            });
        }
    };

    const submitItemModal = (e: React.FormEvent) => {
        e.preventDefault();
        setItemModalError(null);
        startTransition(async () => {
            const res = await saveInventoryItem({
                ...itemModal.data,
                supplier: itemModal.data.supplier.trim() || null,
                display_order: 0,
            });
            if (!res.success) {
                setItemModalError(res.error || 'No se pudo guardar.');
                return;
            }
            setItemModal((p) => ({ ...p, open: false }));
            showBanner('ok', 'Producto guardado.');
            router.refresh();
        });
    };

    const applyPatch = (id: string, patch: Parameters<typeof patchInventoryItem>[0]) => {
        startTransition(async () => {
            const res = await patchInventoryItem(patch);
            if (!res.success) {
                showBanner('err', res.error || 'No se pudo actualizar.');
                return;
            }
            router.refresh();
        });
    };

    const adjustTakeQty = (itemId: string, delta: number) => {
        setCountInputs((prev) => {
            const current = parseDecimalInput(prev[itemId] || '');
            const next = Math.max(0, roundQty(current + delta, 2));
            return { ...prev, [itemId]: next > 0 ? String(next) : '0' };
        });
    };

    const prefillFromLatest = () => {
        const next: Record<string, string> = {};
        for (const item of items) {
            const val = latestQuantities[item.id];
            next[item.id] = val !== undefined && val > 0 ? formatEditableNumber(val) : '';
        }
        setCountInputs(next);
        showBanner('ok', 'Cantidades copiadas desde la última toma.');
    };

    const clearTakeToZero = () => {
        setCountInputs({});
    };

    const submitCount = (status: 'draft' | 'completed') => {
        const activeList = items.filter((i) => i.is_active);
        const payloadItems = activeList.map((i) => ({
            item_id: i.id,
            quantity: parseDecimalInput(countInputs[i.id] || ''),
        }));

        startTransition(async () => {
            const res = await saveInventoryCount({
                id: editingCountId,
                count_date: countDate || initialToday,
                status,
                notes: countNotes.trim() || null,
                items: payloadItems,
            });
            if (!res.success) {
                showBanner('err', res.error || 'No se pudo guardar la toma.');
                return;
            }
            if (status === 'completed') {
                setEditingCountId(null);
                setCountDate(initialToday);
                setCountNotes('');
                setTab('stock');
                showBanner(
                    'ok',
                    `Toma finalizada (${formatClp(res.totalValue || 0)} en stock).`
                );
            } else {
                if (res.countId) setEditingCountId(res.countId);
                showBanner('ok', 'Borrador guardado.');
            }
            router.refresh();
        });
    };

    const openHistoricalDetail = (count: InventoryCountSummary) => {
        setDetailModal({ open: true, loading: true, count, items: [] });
        startTransition(async () => {
            const detail = await getInventoryCountDetail(count.id);
            setDetailModal({
                open: true,
                loading: false,
                count: detail.count || count,
                items: detail.items,
            });
        });
    };

    const shareContextualWhatsApp = () => {
        if (tab === 'compras') {
            const msg = buildShoppingListWhatsAppMessage({
                groups: shopping.groups,
                countDate: latestCompletedCount?.count_date ?? initialToday,
                customBuyQty,
                includePrices: includePricesInWa,
            });
            window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
            return;
        }
        const quantities = tab === 'toma' ? liveTakeQuantities : latestQuantities;
        const summary = tab === 'toma' ? liveTakeSummary : stockSummary;
        const date = tab === 'toma' ? countDate : latestCompletedCount?.count_date ?? initialToday;
        const msg = buildInventoryStockWhatsAppMessage({
            countDate: date,
            items,
            quantities,
            summary,
        });
        window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
    };

    if (migrationPending) {
        return (
            <div className="bg-admin-surface border border-amber-500/30 rounded-2xl p-6 text-admin-fg max-w-2xl">
                <div className="flex items-center gap-3 text-amber-700 admin-dark:text-amber-300 font-black text-lg mb-2">
                    <AlertTriangle size={22} /> Migración de Inventario pendiente
                </div>
                <p className="text-sm text-admin-fg-secondary leading-relaxed">
                    Falta aplicar la migración SQL{' '}
                    <code className="text-admin-fg">20261130120000_inventory.sql</code> en Supabase para crear las
                    tablas de inventario y normalizar los insumos.
                </p>
            </div>
        );
    }

    const activeCount = items.filter((i) => i.is_active).length;

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div>
                    <h1 className="text-admin-fg text-2xl font-black mb-1 flex items-center gap-2.5">
                        <Boxes size={24} className="text-admin-accent" />
                        Inventario
                    </h1>
                    <p className="text-admin-fg-secondary text-sm">
                        {activeCount} productos activos ·{' '}
                        {latestCompletedCount
                            ? `Última toma: ${formatShortDateEs(latestCompletedCount.count_date)} (${formatClp(
                                  stockSummary.totalValue
                              )})`
                            : 'Aún no registras una toma de inventario'}
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    {!isReadOnly && (
                        <button
                            type="button"
                            onClick={() => openItemModal()}
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-admin-elevated hover:bg-admin-elevated border border-admin-border text-admin-fg text-sm font-bold cursor-pointer transition-colors"
                        >
                            <Plus size={16} /> Producto
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={shareContextualWhatsApp}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-700 admin-dark:text-emerald-300 text-sm font-bold cursor-pointer transition-colors"
                    >
                        <MessageCircle size={16} /> WhatsApp
                    </button>
                    {tab !== 'toma' && (
                        <button
                            type="button"
                            onClick={() => setTab('toma')}
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#E2A049] hover:bg-[#eab062] text-black text-sm font-black border-none cursor-pointer transition-colors"
                        >
                            <ClipboardCheck size={16} />
                            {activeDraftCount ? 'Continuar toma' : 'Tomar inventario'}
                        </button>
                    )}
                </div>
            </div>

            {/* Feedback Banner */}
            {bannerMsg && (
                <div
                    className={`rounded-xl px-4 py-3 text-sm font-bold flex items-center gap-2 border ${
                        bannerMsg.type === 'ok'
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 admin-dark:text-emerald-300'
                            : 'bg-rose-500/10 border-rose-500/30 text-rose-700 admin-dark:text-rose-300'
                    }`}
                >
                    {bannerMsg.type === 'ok' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                    {bannerMsg.text}
                </div>
            )}

            {/* Tabs */}
            <div className="flex flex-wrap gap-2 border-b border-admin-border pb-3">
                {(
                    [
                        { id: 'stock' as const, label: 'Stock y Valorización', icon: Boxes },
                        {
                            id: 'toma' as const,
                            label: activeDraftCount ? 'Tomar Inventario (Borrador)' : 'Tomar Inventario',
                            icon: ClipboardCheck,
                        },
                        {
                            id: 'compras' as const,
                            label: `Lista de Compras${shopping.totalLines > 0 ? ` (${shopping.totalLines})` : ''}`,
                            icon: ShoppingCart,
                        },
                    ] as const
                ).map((t) => {
                    const Icon = t.icon;
                    const active = tab === t.id;
                    return (
                        <Link
                            key={t.id}
                            href={adminTabHref('/admin/inventario', t.id, DEFAULT_TAB)}
                            aria-current={active ? 'page' : undefined}
                            onClick={(e) => {
                                if (!isUnmodifiedLeftClick(e)) return;
                                e.preventDefault();
                                setTab(t.id);
                            }}
                            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold no-underline transition-all border ${
                                active
                                    ? 'bg-[#E2A049]/15 text-admin-accent border-[#E2A049]/40'
                                    : 'bg-admin-elevated text-admin-fg-secondary border-admin-border hover:text-admin-fg hover:bg-admin-elevated'
                            }`}
                        >
                            <Icon size={16} />
                            {t.label}
                        </Link>
                    );
                })}
            </div>

            {/* ============================================================== */}
            {/* TAB 1: STOCK Y VALORIZACIÓN                                    */}
            {/* ============================================================== */}
            {tab === 'stock' && (
                <div className="space-y-6">
                    {/* KPI Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                        <div className="bg-admin-surface border border-admin-border rounded-2xl p-5">
                            <div className="text-[11px] font-bold uppercase tracking-widest text-admin-muted mb-1">
                                Plata en Mercadería
                            </div>
                            <div className="text-2xl font-black text-admin-fg tabular-nums">
                                {formatClp(stockSummary.totalValue)}
                            </div>
                            {stockSummary.valueDeltaVsPrev !== null ? (
                                <div
                                    className={`mt-1.5 text-xs font-bold inline-flex items-center gap-1 ${
                                        stockSummary.valueDeltaVsPrev >= 0 ? 'text-emerald-700 admin-dark:text-emerald-300' : 'text-amber-700 admin-dark:text-amber-300'
                                    }`}
                                >
                                    {stockSummary.valueDeltaVsPrev >= 0 ? (
                                        <TrendingUp size={13} />
                                    ) : (
                                        <TrendingDown size={13} />
                                    )}
                                    {stockSummary.valueDeltaVsPrev >= 0 ? '+' : ''}
                                    {formatClp(stockSummary.valueDeltaVsPrev)} vs toma anterior
                                </div>
                            ) : (
                                <div className="mt-1.5 text-xs text-admin-muted">
                                    {latestCompletedCount ? 'Primera toma registrada' : 'Haz tu primera toma semanal'}
                                </div>
                            )}
                        </div>

                        <div className="bg-admin-surface border border-admin-border rounded-2xl p-5">
                            <div className="text-[11px] font-bold uppercase tracking-widest text-admin-muted mb-1">
                                Stock Óptimo (Meta)
                            </div>
                            <div className="text-2xl font-black text-admin-accent tabular-nums">
                                {formatClp(stockSummary.optimalTotalValue)}
                            </div>
                            <div className="mt-1.5 text-xs text-admin-muted">
                                Valor ideal de bodega completa
                            </div>
                        </div>

                        <div className="bg-admin-surface border border-admin-border rounded-2xl p-5">
                            <div className="text-[11px] font-bold uppercase tracking-widest text-admin-muted mb-1">
                                Bajo Stock Óptimo
                            </div>
                            <div className="text-2xl font-black text-admin-fg tabular-nums">
                                {stockSummary.belowOptimalCount}{' '}
                                <span className="text-sm font-bold text-admin-fg-secondary">productos</span>
                            </div>
                            <div className="mt-1.5 text-xs text-amber-700 admin-dark:text-amber-300 font-bold">
                                Compra est.: {formatClp(stockSummary.estimatedRestockCost)}
                            </div>
                        </div>

                        <div className="bg-admin-surface border border-admin-border rounded-2xl p-5">
                            <div className="text-[11px] font-bold uppercase tracking-widest text-admin-muted mb-1">
                                Última Toma Cerrada
                            </div>
                            <div className="text-lg font-black text-admin-fg">
                                {latestCompletedCount
                                    ? formatShortDateEs(latestCompletedCount.count_date)
                                    : 'Sin tomas'}
                            </div>
                            <div className="mt-1.5 text-xs text-admin-muted">
                                {counts.filter((c) => c.status === 'completed').length} toma(s) en historial
                            </div>
                        </div>
                    </div>

                    {/* Desglose rápido por categoría (funciona como filtro) */}
                    <div className="flex flex-wrap gap-2">
                        <button
                            type="button"
                            onClick={() => setCategoryFilter('Todas')}
                            className={`px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                                categoryFilter === 'Todas'
                                    ? 'bg-[#E2A049] text-black border-[#E2A049]'
                                    : 'bg-admin-elevated text-admin-fg-secondary border-admin-border hover:bg-admin-elevated'
                            }`}
                        >
                            Todas ({formatClp(stockSummary.totalValue)})
                        </button>
                        {stockSummary.byCategory.map((cat) => (
                            <button
                                key={cat.category}
                                type="button"
                                onClick={() =>
                                    setCategoryFilter((prev) => (prev === cat.category ? 'Todas' : cat.category))
                                }
                                className={`px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                                    categoryFilter === cat.category
                                        ? 'bg-[#E2A049] text-black border-[#E2A049]'
                                        : 'bg-admin-elevated text-admin-fg-secondary border-admin-border hover:bg-admin-elevated'
                                }`}
                            >
                                {cat.category} · {formatClp(cat.totalValue)}
                                {cat.belowOptimalCount > 0 && (
                                    <span
                                        className={`ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] ${
                                            categoryFilter === cat.category
                                                ? 'bg-admin-elevated/70 text-black'
                                                : 'bg-amber-500/20 text-amber-700 admin-dark:text-amber-300'
                                        }`}
                                    >
                                        {cat.belowOptimalCount} bajos
                                    </span>
                                )}
                            </button>
                        ))}
                    </div>

                    {/* Barra de búsqueda y filtros */}
                    <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                        <div className="relative flex-1 max-w-md">
                            <Search
                                size={15}
                                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-admin-muted pointer-events-none"
                            />
                            <input
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Buscar producto o proveedor…"
                                className={`${inputClass} pl-10`}
                            />
                        </div>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setShowInactive((v) => !v)}
                                className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${
                                    showInactive
                                        ? 'bg-[#E2A049]/15 border-[#E2A049]/40 text-admin-accent'
                                        : 'bg-admin-elevated border-admin-border text-admin-fg-secondary'
                                }`}
                            >
                                {showInactive ? <Eye size={14} /> : <EyeOff size={14} />}
                                {showInactive ? 'Mostrando inactivos' : 'Ver inactivos'}
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    flashCopied(
                                        'stock-wa',
                                        buildInventoryStockWhatsAppMessage({
                                            countDate: latestCompletedCount?.count_date ?? initialToday,
                                            items,
                                            quantities: latestQuantities,
                                            summary: stockSummary,
                                        })
                                    )
                                }
                                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold bg-admin-elevated border border-admin-border text-admin-fg-secondary hover:text-admin-fg cursor-pointer"
                            >
                                {copiedKey === 'stock-wa' ? <Check size={14} /> : <Copy size={14} />}
                                {copiedKey === 'stock-wa' ? 'Copiado' : 'Copiar resumen'}
                            </button>
                        </div>
                    </div>

                    {/* Vista Móvil (Tarjetas) */}
                    <div className="grid grid-cols-1 gap-3 md:hidden">
                        {filteredItems.map((item) => {
                            const qty = latestQuantities[item.id] ?? 0;
                            const val = Math.round(qty * item.unit_price);
                            const missing = Math.max(0, roundQty(item.optimal_stock - qty, 2));
                            const isLow = item.optimal_stock > 0 && qty < item.optimal_stock;
                            return (
                                <div
                                    key={item.id}
                                    className={`bg-admin-surface border rounded-2xl p-4 space-y-3 ${
                                        !item.is_active
                                            ? 'opacity-50 border-admin-border'
                                            : isLow
                                              ? 'border-amber-500/30'
                                              : 'border-admin-border'
                                    }`}
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <span className="text-admin-fg font-black text-base">
                                                    {item.name}
                                                </span>
                                                {item.ingredient_id && (
                                                    <span
                                                        title="Precio y proveedor sincronizados con Recetario"
                                                        className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-700 admin-dark:text-sky-300"
                                                    >
                                                        <Link2 size={10} /> Recetario
                                                    </span>
                                                )}
                                            </div>
                                            <div className="text-xs text-admin-fg-secondary mt-0.5">
                                                {item.category} · {item.supplier || 'Sin proveedor'}
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                            {!isReadOnly && (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            applyPatch(item.id, {
                                                                id: item.id,
                                                                is_active: !item.is_active,
                                                            })
                                                        }
                                                        className="p-2 rounded-xl bg-admin-elevated text-admin-fg-secondary border-none cursor-pointer"
                                                        title={item.is_active ? 'Desactivar' : 'Activar'}
                                                    >
                                                        {item.is_active ? <Eye size={15} /> : <EyeOff size={15} />}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => openItemModal(item)}
                                                        className="p-2 rounded-xl bg-admin-elevated text-admin-fg-secondary hover:text-admin-accent border-none cursor-pointer"
                                                    >
                                                        <Pencil size={15} />
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-3 gap-2 text-xs bg-admin-bg rounded-xl p-3">
                                        <div>
                                            <div className="text-[10px] uppercase tracking-wider text-admin-muted font-bold">
                                                Stock hoy
                                            </div>
                                            <div className="text-admin-fg font-black text-sm mt-0.5">
                                                {formatInventoryQty(qty, item.unit_label)}
                                            </div>
                                        </div>
                                        <div>
                                            <div className="text-[10px] uppercase tracking-wider text-admin-muted font-bold">
                                                Valor
                                            </div>
                                            <div className="text-emerald-700 admin-dark:text-emerald-300 font-black text-sm mt-0.5">
                                                {formatClp(val)}
                                            </div>
                                        </div>
                                        <div>
                                            <div className="text-[10px] uppercase tracking-wider text-admin-muted font-bold">
                                                Falta
                                            </div>
                                            <div
                                                className={`font-black text-sm mt-0.5 ${
                                                    missing > 0 ? 'text-amber-700 admin-dark:text-amber-300' : 'text-admin-muted'
                                                }`}
                                            >
                                                {missing > 0 ? formatInventoryQty(missing, item.unit_label) : 'OK'}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-3 pt-1">
                                        <div>
                                            <label className="block text-[10px] font-bold uppercase tracking-wider text-admin-muted mb-1">
                                                Stock óptimo ({item.unit_label})
                                            </label>
                                            <input
                                                type="number"
                                                min={0}
                                                step="any"
                                                disabled={isReadOnly}
                                                key={`m-opt-${item.id}-${item.optimal_stock}`}
                                                defaultValue={item.optimal_stock}
                                                onBlur={(e) => {
                                                    if (isReadOnly) return;
                                                    const valNum = parseDecimalInput(e.target.value);
                                                    if (valNum === item.optimal_stock) return;
                                                    applyPatch(item.id, { id: item.id, optimal_stock: valNum });
                                                }}
                                                className="w-full bg-admin-bg border border-admin-border rounded-xl px-3 py-2 text-sm text-admin-fg outline-none focus:border-[#E2A049]/50 disabled:opacity-70"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[10px] font-bold uppercase tracking-wider text-admin-muted mb-1">
                                                Precio unit. ($)
                                            </label>
                                            <input
                                                type="number"
                                                min={0}
                                                step={1}
                                                disabled={isReadOnly}
                                                key={`m-prc-${item.id}-${item.unit_price}`}
                                                defaultValue={item.unit_price}
                                                onBlur={(e) => {
                                                    if (isReadOnly) return;
                                                    const valNum = Math.max(0, Math.round(Number(e.target.value) || 0));
                                                    if (valNum === item.unit_price) return;
                                                    applyPatch(item.id, { id: item.id, unit_price: valNum });
                                                }}
                                                className="w-full bg-admin-bg border border-admin-border rounded-xl px-3 py-2 text-sm text-admin-fg outline-none focus:border-[#E2A049]/50 disabled:opacity-70"
                                            />
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {/* Vista Desktop (Tabla) */}
                    <div className="hidden md:block bg-admin-surface rounded-2xl border border-admin-border overflow-hidden shadow-2xl">
                        <div className="overflow-x-auto">
                            <table className="w-full border-collapse">
                                <thead>
                                    <tr className="bg-white/[0.02] text-left text-[11px] font-bold uppercase tracking-widest text-admin-muted border-b border-admin-border">
                                        <th className="py-3.5 px-4">Producto</th>
                                        <th className="py-3.5 px-3">Categoría</th>
                                        <th className="py-3.5 px-3">Proveedor</th>
                                        <th className="py-3.5 px-3 text-right">Precio Unit.</th>
                                        <th className="py-3.5 px-3 text-right">Stock Actual</th>
                                        <th className="py-3.5 px-3 text-right">Valor Stock</th>
                                        <th className="py-3.5 px-3 text-right">Stock Óptimo</th>
                                        <th className="py-3.5 px-3 text-right">Falta</th>
                                        <th className="py-3.5 px-4 text-right">Acciones</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredItems.map((item) => {
                                        const qty = latestQuantities[item.id] ?? 0;
                                        const val = Math.round(qty * item.unit_price);
                                        const missing = Math.max(0, roundQty(item.optimal_stock - qty, 2));
                                        return (
                                            <tr
                                                key={item.id}
                                                className={`border-b border-admin-border hover:bg-white/[0.02] ${
                                                    !item.is_active ? 'opacity-45' : ''
                                                }`}
                                            >
                                                <td className="py-3 px-4">
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-bold text-admin-fg text-sm">
                                                            {item.name}
                                                        </span>
                                                        {item.ingredient_id && (
                                                            <span
                                                                title="Sincronizado con Recetario"
                                                                className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 admin-dark:text-sky-300"
                                                            >
                                                                <Link2 size={10} /> Rec.
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-[11px] text-admin-muted">
                                                        Unidad: {item.unit_label}
                                                    </div>
                                                </td>
                                                <td className="py-3 px-3 text-xs font-semibold text-admin-fg-secondary">
                                                    {item.category}
                                                </td>
                                                <td className="py-3 px-3 text-xs text-admin-fg-secondary">
                                                    {item.supplier || '—'}
                                                </td>
                                                <td className="py-3 px-3 text-right">
                                                    <input
                                                        type="number"
                                                        min={0}
                                                        step={1}
                                                        disabled={isReadOnly}
                                                        key={`d-prc-${item.id}-${item.unit_price}`}
                                                        defaultValue={item.unit_price}
                                                        onBlur={(e) => {
                                                            if (isReadOnly) return;
                                                            const valNum = Math.max(
                                                                0,
                                                                Math.round(Number(e.target.value) || 0)
                                                            );
                                                            if (valNum === item.unit_price) return;
                                                            applyPatch(item.id, {
                                                                id: item.id,
                                                                unit_price: valNum,
                                                            });
                                                        }}
                                                        className="w-24 text-right bg-admin-bg border border-admin-border rounded-lg px-2 py-1 text-xs font-bold text-admin-fg outline-none focus:border-[#E2A049]/50 tabular-nums disabled:opacity-70"
                                                    />
                                                </td>
                                                <td className="py-3 px-3 text-right text-sm font-black text-admin-fg tabular-nums">
                                                    {formatInventoryQty(qty, item.unit_label)}
                                                </td>
                                                <td className="py-3 px-3 text-right text-sm font-bold text-emerald-700 admin-dark:text-emerald-300 tabular-nums">
                                                    {formatClp(val)}
                                                </td>
                                                <td className="py-3 px-3 text-right">
                                                    <input
                                                        type="number"
                                                        min={0}
                                                        step="any"
                                                        disabled={isReadOnly}
                                                        key={`d-opt-${item.id}-${item.optimal_stock}`}
                                                        defaultValue={item.optimal_stock}
                                                        onBlur={(e) => {
                                                            if (isReadOnly) return;
                                                            const valNum = parseDecimalInput(e.target.value);
                                                            if (valNum === item.optimal_stock) return;
                                                            applyPatch(item.id, {
                                                                id: item.id,
                                                                optimal_stock: valNum,
                                                            });
                                                        }}
                                                        className="w-20 text-right bg-admin-bg border border-admin-border rounded-lg px-2 py-1 text-xs font-bold text-admin-accent outline-none focus:border-[#E2A049]/50 tabular-nums disabled:opacity-70"
                                                    />
                                                </td>
                                                <td className="py-3 px-3 text-right text-xs font-black tabular-nums">
                                                    {missing > 0 ? (
                                                        <span className="inline-flex items-center px-2 py-1 rounded-lg bg-amber-500/15 text-amber-700 admin-dark:text-amber-300">
                                                            {formatInventoryQty(missing, item.unit_label)}
                                                        </span>
                                                    ) : item.optimal_stock > 0 ? (
                                                        <span className="text-emerald-700 admin-dark:text-emerald-300">OK</span>
                                                    ) : (
                                                        <span className="text-admin-muted">—</span>
                                                    )}
                                                </td>
                                                <td className="py-3 px-4 text-right">
                                                    {!isReadOnly && (
                                                        <div className="inline-flex items-center gap-1">
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    applyPatch(item.id, {
                                                                        id: item.id,
                                                                        is_active: !item.is_active,
                                                                    })
                                                                }
                                                                className="p-1.5 rounded-lg bg-admin-elevated text-admin-fg-secondary hover:text-admin-fg border-none cursor-pointer"
                                                                title={item.is_active ? 'Desactivar' : 'Activar'}
                                                            >
                                                                {item.is_active ? (
                                                                    <Eye size={14} />
                                                                ) : (
                                                                    <EyeOff size={14} />
                                                                )}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => openItemModal(item)}
                                                                className="p-1.5 rounded-lg bg-admin-elevated text-admin-fg-secondary hover:text-admin-accent border-none cursor-pointer"
                                                                title="Editar"
                                                            >
                                                                <Pencil size={14} />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    startTransition(async () => {
                                                                        if (!confirm(`¿Eliminar "${item.name}"?`)) return;
                                                                        const res = await deleteInventoryItem(item.id);
                                                                        if (!res.success) {
                                                                            showBanner('err', res.error || 'Error');
                                                                        } else {
                                                                            showBanner('ok', 'Producto eliminado.');
                                                                            router.refresh();
                                                                        }
                                                                    })
                                                                }
                                                                className="p-1.5 rounded-lg bg-red-500/10 text-rose-700 admin-dark:text-rose-300/70 hover:text-rose-700 admin-dark:text-rose-300 border-none cursor-pointer"
                                                                title="Eliminar"
                                                            >
                                                                <Trash2 size={14} />
                                                            </button>
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    {filteredItems.length === 0 && (
                                        <tr>
                                            <td colSpan={9} className="py-10 text-center text-sm text-admin-muted">
                                                No hay productos para mostrar con este filtro.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Historial de Tomas */}
                    <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-4">
                        <div className="flex items-center justify-between">
                            <h2 className="text-admin-fg font-black text-base flex items-center gap-2">
                                <History size={18} className="text-admin-accent" />
                                Historial de Tomas Semanales
                            </h2>
                            <span className="text-xs text-admin-muted">{counts.length} registro(s)</span>
                        </div>

                        {counts.length === 0 ? (
                            <div className="text-sm text-admin-fg-secondary py-4">
                                Aún no has guardado tomas de inventario. Usa{' '}
                                <button
                                    type="button"
                                    onClick={() => setTab('toma')}
                                    className="text-admin-accent font-bold underline bg-transparent border-none cursor-pointer"
                                >
                                    Tomar Inventario
                                </button>{' '}
                                para registrar tu primer conteo semanal.
                            </div>
                        ) : (
                            <div className="divide-y divide-admin-border">
                                {counts.map((c) => (
                                    <div
                                        key={c.id}
                                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                                    >
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <span className="text-sm font-bold text-admin-fg">
                                                    {formatShortDateEs(c.count_date)}
                                                </span>
                                                <span
                                                    className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                                                        c.status === 'completed'
                                                            ? 'bg-emerald-500/15 text-emerald-700 admin-dark:text-emerald-300'
                                                            : 'bg-amber-500/15 text-amber-700 admin-dark:text-amber-300'
                                                    }`}
                                                >
                                                    {c.status === 'completed' ? 'Cerrada' : 'Borrador'}
                                                </span>
                                            </div>
                                            {c.notes && (
                                                <p className="text-xs text-admin-fg-secondary mt-0.5">{c.notes}</p>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-3">
                                            <span className="text-sm font-black text-emerald-700 admin-dark:text-emerald-300 tabular-nums">
                                                {formatClp(c.total_value)}
                                            </span>
                                            {c.status === 'draft' ? (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setEditingCountId(c.id);
                                                        setCountDate(c.count_date);
                                                        setCountNotes(c.notes || '');
                                                        setTab('toma');
                                                    }}
                                                    className="px-3 py-1.5 rounded-lg bg-[#E2A049]/15 text-admin-accent text-xs font-bold border-none cursor-pointer"
                                                >
                                                    Continuar
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => openHistoricalDetail(c)}
                                                    className="px-3 py-1.5 rounded-lg bg-admin-elevated hover:bg-admin-elevated text-admin-fg text-xs font-bold border-none cursor-pointer"
                                                >
                                                    Ver detalle
                                                </button>
                                            )}
                                            {!isReadOnly && (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        startTransition(async () => {
                                                            if (!confirm('¿Eliminar esta toma del historial?')) return;
                                                            const res = await deleteInventoryCount(c.id);
                                                            if (!res.success) {
                                                                showBanner('err', res.error || 'Error');
                                                            } else {
                                                                if (editingCountId === c.id) setEditingCountId(null);
                                                                showBanner('ok', 'Toma eliminada.');
                                                                router.refresh();
                                                            }
                                                        })
                                                    }
                                                    className="p-1.5 rounded-lg bg-red-500/10 text-rose-700 admin-dark:text-rose-300/70 hover:text-rose-700 admin-dark:text-rose-300 border-none cursor-pointer"
                                                    title="Eliminar toma"
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* ============================================================== */}
            {/* TAB 2: TOMA DE INVENTARIO (MODO BAR MÓVIL + DESKTOP)           */}
            {/* ============================================================== */}
            {tab === 'toma' && (
                <div className="space-y-5 pb-24">
                    {/* Controles de la toma */}
                    <div className="bg-admin-surface border border-admin-border rounded-2xl p-4 sm:p-5 space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                                <div className="flex items-center justify-between mb-1.5">
                                    <label className={labelClass + ' mb-0'}>Fecha de toma</label>
                                    {countDate !== initialToday && (
                                        <button
                                            type="button"
                                            onClick={() => setCountDate(initialToday)}
                                            className="text-[11px] font-bold text-admin-accent bg-transparent border-none cursor-pointer p-0"
                                        >
                                            Poner hoy
                                        </button>
                                    )}
                                </div>
                                <input
                                    type="date"
                                    value={countDate}
                                    onChange={(e) => setCountDate(e.target.value)}
                                    className={inputClass}
                                />
                            </div>
                            <div className="sm:col-span-2">
                                <label className={labelClass}>Notas (opcional)</label>
                                <input
                                    value={countNotes}
                                    onChange={(e) => setCountNotes(e.target.value)}
                                    placeholder="Ej. Inventario lunes previo a pedido Dorsal"
                                    className={inputClass}
                                />
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="text-xs text-admin-fg-secondary">
                                Ingresa botellas/envases con decimales (ej. <strong className="text-admin-fg">1</strong> completa,{' '}
                                <strong className="text-admin-fg">0,5</strong> mitad,{' '}
                                <strong className="text-admin-fg">0,25</strong> cuarto).
                            </div>
                            <div className="flex items-center gap-2">
                                {latestCompletedCount && (
                                    <button
                                        type="button"
                                        onClick={prefillFromLatest}
                                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-admin-elevated hover:bg-admin-elevated text-admin-fg text-xs font-bold border border-admin-border cursor-pointer"
                                    >
                                        <Copy size={13} /> Copiar última toma
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={clearTakeToZero}
                                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-admin-elevated hover:bg-admin-elevated text-admin-fg-secondary text-xs font-bold border border-admin-border cursor-pointer"
                                >
                                    <RotateCcw size={13} /> Dejar en 0
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Filtros rápidos de categoría y búsqueda */}
                    <div className="flex flex-col sm:flex-row gap-3">
                        <div className="relative flex-1 max-w-md">
                            <Search
                                size={15}
                                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-admin-muted pointer-events-none"
                            />
                            <input
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Buscar producto a contar…"
                                className={`${inputClass} pl-10`}
                            />
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            <button
                                type="button"
                                onClick={() => setCategoryFilter('Todas')}
                                className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                                    categoryFilter === 'Todas'
                                        ? 'bg-[#E2A049] text-black border-[#E2A049]'
                                        : 'bg-admin-elevated text-admin-fg-secondary border-admin-border'
                                }`}
                            >
                                Todas
                            </button>
                            {INVENTORY_CATEGORIES.filter((c) =>
                                items.some((i) => i.is_active && i.category === c)
                            ).map((cat) => (
                                <button
                                    key={cat}
                                    type="button"
                                    onClick={() =>
                                        setCategoryFilter((prev) => (prev === cat ? 'Todas' : cat))
                                    }
                                    className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                                        categoryFilter === cat
                                            ? 'bg-[#E2A049] text-black border-[#E2A049]'
                                            : 'bg-admin-elevated text-admin-fg-secondary border-admin-border'
                                    }`}
                                >
                                    {cat}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Lista agrupada por categoría */}
                    <div className="space-y-6">
                        {activeItemsGrouped.map((group) => (
                            <div key={group.category} className="space-y-2.5">
                                <div className="flex items-center justify-between px-1">
                                    <h3 className="text-xs font-black uppercase tracking-widest text-admin-accent">
                                        {group.category} ({group.items.length})
                                    </h3>
                                    <span className="text-xs font-bold text-admin-fg-secondary tabular-nums">
                                        {formatClp(
                                            liveTakeSummary.byCategory.find((c) => c.category === group.category)
                                                ?.totalValue ?? 0
                                        )}
                                    </span>
                                </div>

                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                                    {group.items.map((item) => {
                                        const qtyNum = liveTakeQuantities[item.id] ?? 0;
                                        const lineVal = Math.round(qtyNum * item.unit_price);
                                        const prevQty = latestQuantities[item.id];
                                        return (
                                            <div
                                                key={item.id}
                                                className="bg-admin-surface border border-admin-border rounded-2xl p-3.5 sm:p-4 flex flex-col gap-3"
                                            >
                                                <div className="flex items-start justify-between gap-2">
                                                    <div className="min-w-0">
                                                        <div className="font-black text-admin-fg text-sm sm:text-base truncate">
                                                            {item.name}
                                                        </div>
                                                        <div className="text-xs text-admin-fg-secondary mt-0.5 flex flex-wrap gap-x-2">
                                                            <span>
                                                                {formatClp(item.unit_price)} / {item.unit_label}
                                                            </span>
                                                            {prevQty !== undefined && (
                                                                <span className="text-admin-muted">
                                                                    · Ant: {formatQtyNumber(prevQty)}
                                                                </span>
                                                            )}
                                                            {item.optimal_stock > 0 && (
                                                                <span className="text-admin-muted">
                                                                    · Ópt: {formatQtyNumber(item.optimal_stock)}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <div className="text-right shrink-0">
                                                        <div className="text-sm font-black text-emerald-700 admin-dark:text-emerald-300 tabular-nums">
                                                            {formatClp(lineVal)}
                                                        </div>
                                                        <div className="text-[11px] text-admin-muted">
                                                            {item.unit_label}
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Controles táctiles rápidos */}
                                                <div className="flex items-center gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => adjustTakeQty(item.id, -0.5)}
                                                        className="px-2.5 py-2 rounded-xl bg-admin-bg hover:bg-admin-elevated border border-admin-border text-admin-fg-secondary text-xs font-bold cursor-pointer"
                                                    >
                                                        -0.5
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => adjustTakeQty(item.id, -0.25)}
                                                        className="px-2 py-2 rounded-xl bg-admin-bg hover:bg-admin-elevated border border-admin-border text-admin-fg-secondary text-xs font-bold cursor-pointer hidden sm:inline-flex"
                                                    >
                                                        -0.25
                                                    </button>
                                                    <input
                                                        type="text"
                                                        inputMode="decimal"
                                                        placeholder="0"
                                                        value={countInputs[item.id] ?? ''}
                                                        onChange={(e) => {
                                                            const v = e.target.value;
                                                            if (/^[0-9]*[.,]?[0-9]{0,2}$/.test(v) || v === '') {
                                                                setCountInputs((prev) => ({
                                                                    ...prev,
                                                                    [item.id]: v,
                                                                }));
                                                            }
                                                        }}
                                                        className="flex-1 min-w-[4.5rem] text-center bg-admin-bg border border-admin-border focus:border-[#E2A049] rounded-xl py-2 px-2 text-base font-black text-admin-fg outline-none tabular-nums"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => adjustTakeQty(item.id, 0.25)}
                                                        className="px-2 py-2 rounded-xl bg-admin-bg hover:bg-admin-elevated border border-admin-border text-admin-fg text-xs font-bold cursor-pointer hidden sm:inline-flex"
                                                    >
                                                        +0.25
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => adjustTakeQty(item.id, 0.5)}
                                                        className="px-2.5 py-2 rounded-xl bg-admin-bg hover:bg-admin-elevated border border-admin-border text-admin-fg text-xs font-bold cursor-pointer"
                                                    >
                                                        +0.5
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => adjustTakeQty(item.id, 1)}
                                                        className="px-3 py-2 rounded-xl bg-[#E2A049]/15 hover:bg-[#E2A049]/25 border border-[#E2A049]/30 text-admin-accent text-xs font-black cursor-pointer"
                                                    >
                                                        +1
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Barra fija inferior para guardar / finalizar */}
                    <div className="fixed bottom-0 left-0 right-0 lg:left-60 z-30 bg-admin-bg backdrop-blur-md border-t border-admin-border px-4 py-3 sm:px-6">
                        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                            <div className="flex items-center justify-between sm:justify-start gap-4">
                                <div>
                                    <div className="text-[10px] font-bold uppercase tracking-wider text-admin-muted">
                                        Valor en vivo
                                    </div>
                                    <div className="text-lg sm:text-xl font-black text-emerald-700 admin-dark:text-emerald-300 tabular-nums">
                                        {formatClp(liveTakeSummary.totalValue)}
                                    </div>
                                </div>
                                <div className="text-xs text-admin-fg-secondary">
                                    {countedNonZeroCount} / {activeCount} con stock
                                </div>
                            </div>
                            <div className="flex items-center gap-2.5">
                                <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() => submitCount('draft')}
                                    className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-admin-elevated hover:bg-admin-elevated border border-admin-border text-admin-fg text-sm font-bold cursor-pointer disabled:opacity-50"
                                >
                                    <Save size={15} /> Guardar borrador
                                </button>
                                <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() => submitCount('completed')}
                                    className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#E2A049] hover:bg-[#eab062] text-black text-sm font-black border-none cursor-pointer disabled:opacity-50"
                                >
                                    <CheckCircle2 size={16} />
                                    {isPending ? 'Guardando…' : 'Finalizar toma'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ============================================================== */}
            {/* TAB 3: LISTA DE COMPRAS POR PROVEEDOR                          */}
            {/* ============================================================== */}
            {tab === 'compras' && (
                <div className="space-y-6">
                    {/* Controles superiores */}
                    <div className="bg-admin-surface border border-admin-border rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div>
                            <div className="text-[11px] font-bold uppercase tracking-widest text-admin-muted">
                                Presupuesto estimado de compra
                            </div>
                            <div className="text-2xl font-black text-admin-fg tabular-nums mt-0.5">
                                {formatClp(effectiveShoppingTotal)}
                            </div>
                            <div className="text-xs text-admin-fg-secondary mt-1">
                                Calculado comparando tu{' '}
                                <strong className="text-admin-fg">Stock Óptimo</strong> contra tu{' '}
                                <strong className="text-admin-fg">
                                    {latestCompletedCount
                                        ? `última toma (${formatShortDateEs(latestCompletedCount.count_date)})`
                                        : 'stock actual (0)'}
                                </strong>
                                .
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-admin-bg border border-admin-border text-xs font-bold text-admin-fg-secondary cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={roundUpUnits}
                                    onChange={(e) => {
                                        setRoundUpUnits(e.target.checked);
                                        setCustomBuyQty({});
                                    }}
                                    className="accent-[#E2A049]"
                                />
                                Redondear hacia arriba
                            </label>
                            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-admin-bg border border-admin-border text-xs font-bold text-admin-fg-secondary cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={includePricesInWa}
                                    onChange={(e) => setIncludePricesInWa(e.target.checked)}
                                    className="accent-[#E2A049]"
                                />
                                Incluir precios en WhatsApp
                            </label>
                            {shopping.groups.length > 0 && (
                                <>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            flashCopied(
                                                'buy-all',
                                                buildShoppingListWhatsAppMessage({
                                                    groups: shopping.groups,
                                                    countDate: latestCompletedCount?.count_date ?? initialToday,
                                                    customBuyQty,
                                                    includePrices: includePricesInWa,
                                                })
                                            )
                                        }
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-admin-elevated hover:bg-admin-elevated border border-admin-border text-admin-fg text-xs font-bold cursor-pointer"
                                    >
                                        {copiedKey === 'buy-all' ? <Check size={14} /> : <Copy size={14} />}
                                        {copiedKey === 'buy-all' ? 'Copiado' : 'Copiar todo'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={shareContextualWhatsApp}
                                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-700 admin-dark:text-emerald-300 text-xs font-bold cursor-pointer"
                                    >
                                        <MessageCircle size={14} /> WhatsApp Todo
                                    </button>
                                </>
                            )}
                        </div>
                    </div>

                    {shopping.groups.length === 0 ? (
                        <div className="bg-admin-surface border border-admin-border rounded-2xl p-8 text-center space-y-3">
                            <ShoppingCart size={32} className="mx-auto text-admin-muted" />
                            <div className="text-admin-fg font-black text-base">
                                {items.some((i) => i.is_active && i.optimal_stock > 0)
                                    ? 'Todo tu stock está al día respecto al Stock Óptimo'
                                    : 'Aún no configuras el Stock Óptimo'}
                            </div>
                            <p className="text-sm text-admin-fg-secondary max-w-md mx-auto">
                                {items.some((i) => i.is_active && i.optimal_stock > 0)
                                    ? 'No tienes productos por debajo de su nivel óptimo.'
                                    : 'En la pestaña "Stock y Valorización", ingresa cuánto quieres tener siempre de cada producto en la columna Stock Óptimo.'}
                            </p>
                            <button
                                type="button"
                                onClick={() => setTab('stock')}
                                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#E2A049] text-black text-sm font-black border-none cursor-pointer"
                            >
                                Configurar Stock Óptimo
                            </button>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {shopping.groups.map((group) => {
                                const groupTotal = group.items.reduce((sum, line) => {
                                    const qty = customBuyQty[line.itemId] ?? line.suggestedQty;
                                    return sum + Math.round(qty * line.unitPrice);
                                }, 0);

                                const supplierWaText = buildShoppingListWhatsAppMessage({
                                    groups: shopping.groups,
                                    countDate: latestCompletedCount?.count_date ?? initialToday,
                                    customBuyQty,
                                    includePrices: includePricesInWa,
                                    onlySupplier: group.supplier,
                                });

                                return (
                                    <div
                                        key={group.supplier}
                                        className="bg-admin-surface border border-admin-border rounded-2xl overflow-hidden flex flex-col"
                                    >
                                        <div className="px-5 py-4 bg-white/[0.02] border-b border-admin-border flex flex-wrap items-center justify-between gap-2">
                                            <div>
                                                <h3 className="text-admin-fg font-black text-base">
                                                    {group.supplier}
                                                </h3>
                                                <div className="text-xs text-admin-fg-secondary">
                                                    {group.items.length} producto(s) · Est.{' '}
                                                    <span className="text-emerald-700 admin-dark:text-emerald-300 font-bold">
                                                        {formatClp(groupTotal)}
                                                    </span>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                <button
                                                    type="button"
                                                    onClick={() => flashCopied(`sup-${group.supplier}`, supplierWaText)}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-admin-elevated hover:bg-admin-elevated text-admin-fg-secondary text-xs font-bold border-none cursor-pointer"
                                                >
                                                    {copiedKey === `sup-${group.supplier}` ? (
                                                        <Check size={13} />
                                                    ) : (
                                                        <Copy size={13} />
                                                    )}
                                                    {copiedKey === `sup-${group.supplier}` ? 'Copiado' : 'Copiar'}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        window.open(
                                                            `https://wa.me/?text=${encodeURIComponent(
                                                                supplierWaText
                                                            )}`,
                                                            '_blank'
                                                        )
                                                    }
                                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 admin-dark:text-emerald-300 text-xs font-bold border border-emerald-500/30 cursor-pointer"
                                                >
                                                    <MessageCircle size={13} /> WhatsApp
                                                </button>
                                            </div>
                                        </div>

                                        <div className="divide-y divide-admin-border px-5 py-1">
                                            {group.items.map((line) => {
                                                const buyQty = customBuyQty[line.itemId] ?? line.suggestedQty;
                                                const lineCost = Math.round(buyQty * line.unitPrice);
                                                return (
                                                    <div
                                                        key={line.itemId}
                                                        className="py-3 flex items-center justify-between gap-3"
                                                    >
                                                        <div className="min-w-0">
                                                            <div className="text-sm font-bold text-admin-fg truncate">
                                                                {line.name}
                                                            </div>
                                                            <div className="text-[11px] text-admin-fg-secondary">
                                                                Tienes {formatQtyNumber(line.currentStock)} / Ópt.{' '}
                                                                {formatQtyNumber(line.optimalStock)} {line.unitLabel} ·
                                                                Falta {formatQtyNumber(line.exactMissing)}
                                                            </div>
                                                        </div>
                                                        <div className="flex items-center gap-2 shrink-0">
                                                            <div className="flex items-center gap-1">
                                                                <input
                                                                    type="number"
                                                                    min={0}
                                                                    step="any"
                                                                    value={buyQty}
                                                                    onChange={(e) => {
                                                                        const v = parseDecimalInput(e.target.value);
                                                                        setCustomBuyQty((prev) => ({
                                                                            ...prev,
                                                                            [line.itemId]: v,
                                                                        }));
                                                                    }}
                                                                    className="w-16 text-center bg-admin-bg border border-admin-border rounded-lg py-1.5 px-1 text-sm font-black text-admin-accent outline-none tabular-nums"
                                                                />
                                                                <span className="text-xs text-admin-fg-secondary w-12 truncate">
                                                                    {line.unitLabel}
                                                                </span>
                                                            </div>
                                                            <div className="text-xs font-bold text-emerald-700 admin-dark:text-emerald-300 tabular-nums w-20 text-right">
                                                                {formatClp(lineCost)}
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}

            {/* ============================================================== */}
            {/* MODAL: NUEVO / EDITAR PRODUCTO                                 */}
            {/* ============================================================== */}
            <Modal
                isOpen={itemModal.open}
                onClose={() => setItemModal((p) => ({ ...p, open: false }))}
                title={itemModal.data.id ? 'Editar producto de inventario' : 'Nuevo producto de inventario'}
            >
                <form onSubmit={submitItemModal} className="space-y-4">
                    <div>
                        <label className={labelClass}>Nombre</label>
                        <input
                            required
                            className={inputClass}
                            value={itemModal.data.name}
                            onChange={(e) =>
                                setItemModal((p) => ({ ...p, data: { ...p.data, name: e.target.value } }))
                            }
                            placeholder="Ej. Gin Bombay"
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className={labelClass}>Categoría</label>
                            <select
                                className={inputClass}
                                value={itemModal.data.category}
                                onChange={(e) =>
                                    setItemModal((p) => ({
                                        ...p,
                                        data: { ...p.data, category: e.target.value as InventoryCategory },
                                    }))
                                }
                            >
                                {INVENTORY_CATEGORIES.map((c) => (
                                    <option key={c} value={c}>
                                        {c}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className={labelClass}>Unidad de conteo</label>
                            <select
                                className={inputClass}
                                value={itemModal.data.unit_label}
                                onChange={(e) =>
                                    setItemModal((p) => ({
                                        ...p,
                                        data: { ...p.data, unit_label: e.target.value as InventoryUnit },
                                    }))
                                }
                            >
                                {INVENTORY_UNITS.map((u) => (
                                    <option key={u} value={u}>
                                        {u}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className={labelClass}>Precio por unidad (CLP)</label>
                            <input
                                type="number"
                                min={0}
                                step={1}
                                required
                                className={inputClass}
                                value={itemModal.data.unit_price}
                                onChange={(e) =>
                                    setItemModal((p) => ({
                                        ...p,
                                        data: {
                                            ...p.data,
                                            unit_price: Math.max(0, Math.round(Number(e.target.value) || 0)),
                                        },
                                    }))
                                }
                            />
                        </div>
                        <div>
                            <label className={labelClass}>Stock óptimo</label>
                            <input
                                type="number"
                                min={0}
                                step="any"
                                className={inputClass}
                                value={itemModal.data.optimal_stock}
                                onChange={(e) =>
                                    setItemModal((p) => ({
                                        ...p,
                                        data: {
                                            ...p.data,
                                            optimal_stock: parseDecimalInput(e.target.value),
                                        },
                                    }))
                                }
                            />
                        </div>
                    </div>

                    <div>
                        <label className={labelClass}>Proveedor</label>
                        <input
                            list="inventory-suppliers-list"
                            className={inputClass}
                            value={itemModal.data.supplier}
                            onChange={(e) =>
                                setItemModal((p) => ({ ...p, data: { ...p.data, supplier: e.target.value } }))
                            }
                            placeholder="Ej. Distribuidora Dorsal"
                        />
                        <datalist id="inventory-suppliers-list">
                            {supplierOptions.map((s) => (
                                <option key={s} value={s} />
                            ))}
                        </datalist>
                    </div>

                    {itemModal.data.ingredient_id && (
                        <div className="text-xs text-sky-700 admin-dark:text-sky-300 bg-sky-500/10 border border-sky-500/20 rounded-xl px-3.5 py-2.5 flex items-center gap-2">
                            <Link2 size={14} className="shrink-0" />
                            Vinculado al Recetario: actualizar precio o proveedor aquí actualiza ambos módulos.
                        </div>
                    )}

                    {itemModalError && (
                        <div className="text-xs text-rose-700 admin-dark:text-rose-300 font-bold bg-rose-500/10 border border-rose-500/20 rounded-xl px-3.5 py-2.5">
                            {itemModalError}
                        </div>
                    )}

                    <div className="flex gap-3 pt-2">
                        <button
                            type="submit"
                            disabled={isPending}
                            className="flex-1 bg-[#E2A049] text-black py-3 rounded-xl font-black text-sm border-none cursor-pointer disabled:opacity-50"
                        >
                            {isPending ? 'Guardando…' : 'Guardar'}
                        </button>
                        <button
                            type="button"
                            onClick={() => setItemModal((p) => ({ ...p, open: false }))}
                            className="px-5 py-3 rounded-xl bg-admin-elevated text-admin-fg-secondary font-bold text-sm border-none cursor-pointer"
                        >
                            Cancelar
                        </button>
                    </div>
                </form>
            </Modal>

            {/* ============================================================== */}
            {/* MODAL: DETALLE DE TOMA HISTÓRICA                               */}
            {/* ============================================================== */}
            <Modal
                isOpen={detailModal.open}
                onClose={() => setDetailModal((p) => ({ ...p, open: false }))}
                title={
                    detailModal.count
                        ? `Toma ${formatShortDateEs(detailModal.count.count_date)}`
                        : 'Detalle de toma'
                }
                maxWidth="720px"
            >
                {detailModal.loading ? (
                    <div className="py-8 text-center text-sm text-admin-fg-secondary">Cargando detalle…</div>
                ) : (
                    <div className="space-y-4">
                        <div className="flex items-center justify-between bg-admin-bg rounded-xl p-4 border border-admin-border">
                            <div>
                                <div className="text-[11px] font-bold uppercase tracking-wider text-admin-muted">
                                    Valor total contado
                                </div>
                                <div className="text-xl font-black text-emerald-700 admin-dark:text-emerald-300 tabular-nums">
                                    {formatClp(detailModal.count?.total_value ?? 0)}
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    const qMap: Record<string, number> = {};
                                    const itemList: InventoryItemRow[] = detailModal.items.map((l) => {
                                        qMap[l.item_id] = l.quantity;
                                        return {
                                            id: l.item_id,
                                            ingredient_id: null,
                                            name: l.name,
                                            category: l.category,
                                            unit_label: l.unit_label,
                                            unit_price: l.unit_price_snapshot,
                                            supplier: null,
                                            optimal_stock: 0,
                                            display_order: 0,
                                            is_active: true,
                                        };
                                    });
                                    const sum = computeInventorySummary(itemList, qMap, null);
                                    const msg = buildInventoryStockWhatsAppMessage({
                                        countDate: detailModal.count?.count_date ?? initialToday,
                                        items: itemList,
                                        quantities: qMap,
                                        summary: sum,
                                    });
                                    window.open(
                                        `https://wa.me/?text=${encodeURIComponent(msg)}`,
                                        '_blank'
                                    );
                                }}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/15 text-emerald-700 admin-dark:text-emerald-300 border border-emerald-500/30 text-xs font-bold cursor-pointer"
                            >
                                <MessageCircle size={14} /> WhatsApp
                            </button>
                        </div>

                        {detailModal.count?.notes && (
                            <div className="text-xs text-admin-fg-secondary bg-admin-elevated rounded-xl px-3.5 py-2.5">
                                {detailModal.count.notes}
                            </div>
                        )}

                        <div className="max-h-96 overflow-y-auto divide-y divide-admin-border">
                            {detailModal.items
                                .filter((l) => l.quantity > 0)
                                .map((line) => (
                                    <div
                                        key={line.item_id}
                                        className="py-2.5 flex items-center justify-between gap-3 text-sm"
                                    >
                                        <div>
                                            <div className="font-bold text-admin-fg">{line.name}</div>
                                            <div className="text-xs text-admin-muted">
                                                {line.category} · {formatClp(line.unit_price_snapshot)}/{line.unit_label}
                                            </div>
                                        </div>
                                        <div className="text-right">
                                            <div className="font-bold text-admin-fg tabular-nums">
                                                {formatInventoryQty(line.quantity, line.unit_label)}
                                            </div>
                                            <div className="text-xs font-bold text-emerald-700 admin-dark:text-emerald-300 tabular-nums">
                                                {formatClp(line.line_value)}
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            {detailModal.items.filter((l) => l.quantity > 0).length === 0 && (
                                <div className="py-6 text-center text-sm text-admin-muted">
                                    No hubo productos con stock mayor a 0 en esta toma.
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </Modal>
        </div>
    );
}
