'use client';

import { useEffect, useMemo, useRef, useState, useTransition, Fragment } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { adminTabHref, isUnmodifiedLeftClick, parseAdminTab, replaceAdminTab } from '@/lib/adminTabUrl';
import Modal from '@/components/admin/Modal';
import { formatCurrency } from '@/lib/utils';
import {
    saveIngredient,
    toggleIngredientStatus,
    deleteIngredient,
    updateIngredientPrice,
    patchIngredient,
    saveRecipe,
    toggleRecipeStatus,
    deleteRecipe,
    getConfirmedQuotesForProduction,
    type ProductionQuoteRow,
} from '@/app/actions/admin/recetarioActions';
import {
    INGREDIENT_CATEGORIES,
    costPerUnit,
    costRecipe,
    scaleProduction,
    aggregateFromQuotes,
    buildProductionWhatsAppMessage,
    formatProductionProductLine,
    roundQty,
    isBottleCategory,
    formatBottleCount,
    normalizeAppliesTo,
    sortRecipeItemsForDisplay,
    type ProductionResult,
    type QuoteRange,
    type IngredientCategory,
    type RecipeAppliesTo,
    type FormatUnit,
} from '@/lib/services/productionService';
import type { IngredientPatchInput } from '@/lib/types';
import {
    Plus,
    Pencil,
    Trash2,
    Check,
    X,
    Package,
    BookOpen,
    Calculator,
    MessageCircle,
    Printer,
    Search,
    ArrowLeft,
    ChevronLeft,
    ChevronRight,
    ChevronsUpDown,
    Eye,
    EyeOff,
} from 'lucide-react';

type Tab = 'insumos' | 'recetas' | 'produccion';
type ProdMode = 'manual' | 'quotes';

const TAB_IDS = ['insumos', 'recetas', 'produccion'] as const;
const DEFAULT_TAB: Tab = 'produccion';

const APPLIES_TO_LABELS: Record<RecipeAppliesTo, string> = {
    all: 'Todos',
    disposable: 'Desechables',
    event: 'Eventos',
};

type Ingredient = {
    id: string;
    name: string;
    category: string;
    format_qty: number;
    format_unit: string;
    format_price: number;
    supplier: string | null;
    is_active: boolean;
    hide_in_production?: boolean;
};

type IngEditField = 'name' | 'category' | 'format' | 'format_price' | 'supplier';

type RecipeItem = {
    id?: string;
    ingredient_id: string;
    qty_base: number;
    applies_to?: RecipeAppliesTo | string | null;
    ingredients?: Ingredient | null;
};

type Recipe = {
    id: string;
    product_id: string;
    base_liters: number;
    notes: string | null;
    is_active: boolean;
    products?: { id: string; name: string; is_active: boolean } | null;
    recipe_items?: RecipeItem[];
};

type ProductRow = {
    id: string;
    name: string;
    is_active: boolean;
    hide_from_recipes?: boolean;
    product_prices?: {
        id: string;
        size: string;
        size_value: number | null;
        price: number;
        offer_price: number | null;
        is_active: boolean;
        display_order: number | null;
        is_disposable?: boolean | null;
    }[];
};

const NEW_PRODUCT_VALUE = '__new__';
const fieldClass =
    'bg-admin-bg border border-admin-border rounded-xl px-3 py-2.5 text-sm text-admin-fg outline-none focus:border-[#E2A049]/50';
const inputClass = `w-full ${fieldClass}`;
const labelClass = 'block text-[11px] font-bold uppercase tracking-widest text-admin-muted mb-1.5';

function RecipeSwitcher({
    recipes,
    selected,
    onSelect,
}: {
    recipes: Recipe[];
    selected: Recipe | null;
    onSelect: (id: string) => void;
}) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [highlight, setHighlight] = useState(0);
    const rootRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return recipes;
        return recipes.filter((r) => (r.products?.name || '').toLowerCase().includes(q));
    }, [recipes, query]);

    const selectedIndex = recipes.findIndex((r) => r.id === selected?.id);

    const goRelative = (delta: number) => {
        if (recipes.length === 0) return;
        const i = selectedIndex < 0 ? 0 : selectedIndex;
        const next = recipes[(i + delta + recipes.length) % recipes.length];
        onSelect(next.id);
    };

    useEffect(() => {
        if (!open) return;
        const onDoc = (e: MouseEvent) => {
            if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener('mousedown', onDoc);
        return () => document.removeEventListener('mousedown', onDoc);
    }, [open]);

    useEffect(() => {
        if (!open) return;
        setQuery('');
        const idx = recipes.findIndex((r) => r.id === selected?.id);
        setHighlight(idx >= 0 ? idx : 0);
        requestAnimationFrame(() => inputRef.current?.focus());
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    useEffect(() => {
        optionRefs.current[highlight]?.scrollIntoView({ block: 'nearest' });
    }, [highlight]);

    const pick = (id: string) => {
        onSelect(id);
        setOpen(false);
    };

    const onKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (!open) {
                setOpen(true);
                return;
            }
            setHighlight((h) => Math.min(h + 1, Math.max(filtered.length - 1, 0)));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setHighlight((h) => Math.max(h - 1, 0));
        } else if (e.key === 'Enter') {
            e.preventDefault();
            const item = filtered[highlight];
            if (open && item) pick(item.id);
            else setOpen(true);
        } else if (e.key === 'Escape') {
            setOpen(false);
        }
    };

    const name = selected?.products?.name || 'Selecciona una receta';
    const positionLabel =
        selectedIndex >= 0 ? `${selectedIndex + 1} / ${recipes.length}` : `${recipes.length} recetas`;

    return (
        <div ref={rootRef} className="flex items-center gap-2 min-w-0 flex-1">
            <div className="relative min-w-0 flex-1">
                <button
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={open}
                    onClick={() => setOpen((v) => !v)}
                    onKeyDown={onKeyDown}
                    className="w-full flex items-center justify-between gap-3 bg-admin-bg border border-admin-border hover:border-[#E2A049]/40 rounded-xl px-4 py-2.5 text-left cursor-pointer"
                >
                    <span className="min-w-0">
                        <span className="block text-[10px] font-bold uppercase tracking-widest text-admin-muted">
                            Receta
                        </span>
                        <span className="block text-admin-fg font-black text-base truncate">{name}</span>
                    </span>
                    <ChevronsUpDown size={16} className="shrink-0 text-admin-muted" />
                </button>

                {open && (
                    <div className="absolute left-0 right-0 top-full mt-2 z-30 bg-admin-elevated border border-admin-border rounded-xl shadow-2xl overflow-hidden">
                        <div className="relative border-b border-admin-border">
                            <Search
                                size={14}
                                className="absolute left-3 top-1/2 -translate-y-1/2 text-admin-muted"
                            />
                            <input
                                ref={inputRef}
                                value={query}
                                onChange={(e) => {
                                    setQuery(e.target.value);
                                    setHighlight(0);
                                }}
                                onKeyDown={onKeyDown}
                                placeholder="Buscar cóctel…"
                                className="w-full bg-transparent border-none outline-none text-sm text-admin-fg pl-9 pr-3 py-2.5"
                            />
                        </div>
                        <div role="listbox" className="max-h-72 overflow-y-auto">
                            {filtered.length === 0 && (
                                <p className="px-4 py-6 text-center text-sm text-admin-muted">Sin coincidencias</p>
                            )}
                            {filtered.map((r, idx) => {
                                const active = r.id === selected?.id;
                                const highlighted = idx === highlight;
                                return (
                                    <button
                                        key={r.id}
                                        type="button"
                                        role="option"
                                        aria-selected={active}
                                        ref={(el) => {
                                            optionRefs.current[idx] = el;
                                        }}
                                        onMouseEnter={() => setHighlight(idx)}
                                        onClick={() => pick(r.id)}
                                        className={`w-full text-left px-4 py-2.5 border-none cursor-pointer flex items-center justify-between gap-3 ${
                                            highlighted ? 'bg-[#E2A049]/12' : 'bg-transparent'
                                        }`}
                                    >
                                        <span className="min-w-0">
                                            <span
                                                className={`block text-sm font-bold truncate ${
                                                    active ? 'text-admin-fg' : 'text-admin-fg-secondary'
                                                }`}
                                            >
                                                {r.products?.name || 'Sin producto'}
                                            </span>
                                            <span className="block text-[10px] uppercase tracking-widest text-admin-muted mt-0.5">
                                                {r.recipe_items?.length || 0} insumos
                                                {r.products && !r.products.is_active ? ' · Oculto' : ''}
                                                {!r.is_active ? ' · Inactiva' : ''}
                                            </span>
                                        </span>
                                        {active && <Check size={14} className="shrink-0 text-admin-accent" />}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>

            <div className="hidden lg:flex items-center gap-1 shrink-0">
                <button
                    type="button"
                    title="Receta anterior"
                    disabled={recipes.length < 2}
                    onClick={() => goRelative(-1)}
                    className="p-2 rounded-xl bg-admin-elevated text-admin-fg-secondary border-none cursor-pointer hover:text-admin-fg disabled:opacity-30"
                >
                    <ChevronLeft size={16} />
                </button>
                <span className="text-[11px] tabular-nums text-admin-muted font-bold min-w-[4.5rem] text-center">
                    {positionLabel}
                </span>
                <button
                    type="button"
                    title="Receta siguiente"
                    disabled={recipes.length < 2}
                    onClick={() => goRelative(1)}
                    className="p-2 rounded-xl bg-admin-elevated text-admin-fg-secondary border-none cursor-pointer hover:text-admin-fg disabled:opacity-30"
                >
                    <ChevronRight size={16} />
                </button>
            </div>
        </div>
    );
}

function ManualCocktailPicker({
    recipes,
    onAdd,
}: {
    recipes: Recipe[];
    onAdd: (productId: string) => void;
}) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [highlight, setHighlight] = useState(0);
    const rootRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return recipes;
        return recipes.filter((r) => (r.products?.name || '').toLowerCase().includes(q));
    }, [recipes, query]);

    useEffect(() => {
        if (!open) return;
        const onDoc = (e: MouseEvent) => {
            if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener('mousedown', onDoc);
        return () => document.removeEventListener('mousedown', onDoc);
    }, [open]);

    useEffect(() => {
        optionRefs.current[highlight]?.scrollIntoView({ block: 'nearest' });
    }, [highlight]);

    useEffect(() => {
        if (highlight >= filtered.length) setHighlight(0);
    }, [filtered.length, highlight]);

    useEffect(() => {
        if (open && recipes.length === 0) setOpen(false);
    }, [open, recipes.length]);

    const pick = (productId: string) => {
        onAdd(productId);
        setQuery('');
        setHighlight(0);
        setOpen(false);
        requestAnimationFrame(() => inputRef.current?.focus());
    };

    const onKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (!open) {
                setOpen(true);
                return;
            }
            setHighlight((h) => Math.min(h + 1, Math.max(filtered.length - 1, 0)));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setHighlight((h) => Math.max(h - 1, 0));
        } else if (e.key === 'Enter') {
            e.preventDefault();
            const item = filtered[highlight];
            if (item) pick(item.product_id);
            else setOpen(true);
        } else if (e.key === 'Escape') {
            setOpen(false);
        }
    };

    const disabled = recipes.length === 0;

    return (
        <div ref={rootRef} className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-admin-muted pointer-events-none" />
            <input
                ref={inputRef}
                value={query}
                disabled={disabled}
                placeholder={disabled ? 'No quedan cócteles por agregar' : 'Buscar y agregar cóctel…'}
                onChange={(e) => {
                    setQuery(e.target.value);
                    setOpen(true);
                    setHighlight(0);
                }}
                onFocus={() => {
                    if (!disabled) setOpen(true);
                }}
                onKeyDown={onKeyDown}
                className={`${inputClass} pl-9`}
            />
            {open && !disabled && (
                <div className="absolute left-0 right-0 top-full mt-2 z-30 bg-admin-elevated border border-admin-border rounded-xl shadow-2xl overflow-hidden">
                    <div role="listbox" className="max-h-72 overflow-y-auto">
                        {filtered.length === 0 && (
                            <p className="px-4 py-6 text-center text-sm text-admin-muted">Sin coincidencias</p>
                        )}
                        {filtered.map((r, idx) => {
                            const highlighted = idx === highlight;
                            return (
                                <button
                                    key={r.id}
                                    type="button"
                                    role="option"
                                    aria-selected={highlighted}
                                    ref={(el) => {
                                        optionRefs.current[idx] = el;
                                    }}
                                    onMouseEnter={() => setHighlight(idx)}
                                    onClick={() => pick(r.product_id)}
                                    className={`w-full text-left px-4 py-2.5 border-none cursor-pointer ${
                                        highlighted ? 'bg-[#E2A049]/12' : 'bg-transparent'
                                    }`}
                                >
                                    <span className="block text-sm font-bold truncate text-admin-fg">
                                        {r.products?.name || 'Sin producto'}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
}

export default function RecetarioClient({
    ingredients,
    recipes,
    products,
    categories = [],
    initialTab,
    isReadOnly = false,
}: {
    ingredients: Ingredient[];
    recipes: Recipe[];
    products: ProductRow[];
    categories?: { id: string; name: string; is_active: boolean }[];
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
    const [search, setSearch] = useState('');
    type IngSortKey =
        | 'name'
        | 'category'
        | 'supplier'
        | 'format_qty'
        | 'format_price'
        | 'cost'
        | 'is_active'
        | 'hide_in_production';
    const [ingSort, setIngSort] = useState<{ key: IngSortKey; dir: 'asc' | 'desc' }>({
        key: 'name',
        dir: 'asc',
    });
    const [ingEdit, setIngEdit] = useState<{ id: string; field: IngEditField } | null>(null);

    const toggleIngSort = (key: IngSortKey) => {
        setIngSort((prev) => ({
            key,
            dir: prev.key === key && prev.dir === 'desc' ? 'asc' : 'desc',
        }));
    };

    // ── Insumos modal ──
    const [ingModal, setIngModal] = useState<{
        open: boolean;
        data: {
            id?: string;
            name: string;
            category: IngredientCategory;
            format_qty: number;
            format_unit: FormatUnit;
            format_price: number;
            supplier: string;
            is_active: boolean;
            hide_in_production: boolean;
        };
    }>({
        open: false,
        data: {
            name: '',
            category: 'Licor',
            format_qty: 750,
            format_unit: 'ml',
            format_price: 0,
            supplier: '',
            is_active: true,
            hide_in_production: false,
        },
    });

    // ── Recetas modal ──
    const [recipeModal, setRecipeModal] = useState<{
        open: boolean;
        data: {
            id?: string;
            product_id: string;
            new_product_name?: string;
            new_product_category_id?: string;
            base_liters: number;
            notes: string;
            is_active: boolean;
            items: { ingredient_id: string; qty_base: number; applies_to: RecipeAppliesTo }[];
        };
    }>({
        open: false,
        data: {
            product_id: '',
            new_product_name: '',
            new_product_category_id: '',
            base_liters: 5,
            notes: '',
            is_active: true,
            items: [{ ingredient_id: '', qty_base: 0, applies_to: 'all' }],
        },
    });
    const [recipeError, setRecipeError] = useState<string | null>(null);
    const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
    const [mobileShowRecipeDetail, setMobileShowRecipeDetail] = useState(false);

    // ── Producción ──
    const [prodMode, setProdMode] = useState<ProdMode>('quotes');
    const [manualLiters, setManualLiters] = useState<Record<string, string>>({});
    const [selectedManualProductIds, setSelectedManualProductIds] = useState<string[]>([]);
    const [quoteRange, setQuoteRange] = useState<QuoteRange>('week');
    const [quotes, setQuotes] = useState<ProductionQuoteRow[]>([]);
    const [quoteRangeLabel, setQuoteRangeLabel] = useState({ from: '', to: '' });
    const [selectedQuoteItemKeys, setSelectedQuoteItemKeys] = useState<Set<string>>(new Set());
    const [loadingQuotes, setLoadingQuotes] = useState(false);
    const [result, setResult] = useState<ProductionResult | null>(null);
    const [skippedNotice, setSkippedNotice] = useState<string[]>([]);

    const activeIngredients = useMemo(
        () => ingredients.filter((i) => i.is_active).sort((a, b) => a.name.localeCompare(b.name, 'es')),
        [ingredients]
    );

    const recipeProductIds = useMemo(() => new Set(recipes.map((r) => r.product_id)), [recipes]);

    const activeRecipesSorted = useMemo(
        () =>
            recipes
                .filter((r) => r.is_active)
                .sort((a, b) => (a.products?.name || '').localeCompare(b.products?.name || '', 'es')),
        [recipes]
    );

    const remainingManualRecipes = useMemo(() => {
        const selected = new Set(selectedManualProductIds);
        return activeRecipesSorted.filter((r) => !selected.has(r.product_id));
    }, [activeRecipesSorted, selectedManualProductIds]);

    const selectedManualRecipes = useMemo(() => {
        const byProduct = new Map(activeRecipesSorted.map((r) => [r.product_id, r]));
        return selectedManualProductIds
            .map((id) => byProduct.get(id))
            .filter((r): r is Recipe => Boolean(r));
    }, [activeRecipesSorted, selectedManualProductIds]);

    const productsWithoutRecipe = useMemo(
        () => products.filter((p) => !p.hide_from_recipes && !recipeProductIds.has(p.id)),
        [products, recipeProductIds]
    );

    const supplierOptions = useMemo(() => {
        const set = new Set<string>();
        for (const i of ingredients) {
            const s = i.supplier?.trim();
            if (s) set.add(s);
        }
        return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
    }, [ingredients]);

    const filteredIngredients = useMemo(() => {
        const q = search.trim().toLowerCase();
        const list = !q
            ? [...ingredients]
            : ingredients.filter(
                  (i) =>
                      i.name.toLowerCase().includes(q) ||
                      i.category.toLowerCase().includes(q) ||
                      (i.supplier || '').toLowerCase().includes(q)
              );

        return list.sort((a, b) => {
            let valA: string | number;
            let valB: string | number;

            if (ingSort.key === 'cost') {
                valA = costPerUnit(a);
                valB = costPerUnit(b);
            } else if (ingSort.key === 'format_qty') {
                valA = Number(a.format_qty);
                valB = Number(b.format_qty);
            } else if (ingSort.key === 'format_price') {
                valA = Number(a.format_price);
                valB = Number(b.format_price);
            } else if (ingSort.key === 'is_active') {
                valA = a.is_active ? 1 : 0;
                valB = b.is_active ? 1 : 0;
            } else if (ingSort.key === 'hide_in_production') {
                valA = a.hide_in_production ? 1 : 0;
                valB = b.hide_in_production ? 1 : 0;
            } else if (ingSort.key === 'category') {
                valA = a.category.toLowerCase();
                valB = b.category.toLowerCase();
            } else if (ingSort.key === 'supplier') {
                valA = (a.supplier || '').toLowerCase();
                valB = (b.supplier || '').toLowerCase();
            } else {
                valA = a.name.toLowerCase();
                valB = b.name.toLowerCase();
            }

            if (valA < valB) return ingSort.dir === 'asc' ? -1 : 1;
            if (valA > valB) return ingSort.dir === 'asc' ? 1 : -1;
            // tie-break by name
            return a.name.localeCompare(b.name, 'es');
        });
    }, [ingredients, search, ingSort]);

    const filteredRecipes = useMemo(() => {
        const q = search.trim().toLowerCase();
        const list = !q
            ? [...recipes]
            : recipes.filter((r) => (r.products?.name || '').toLowerCase().includes(q));
        return list.sort((a, b) =>
            (a.products?.name || '').localeCompare(b.products?.name || '', 'es', { sensitivity: 'base' })
        );
    }, [recipes, search]);

    const sortedRecipes = useMemo(
        () =>
            [...recipes].sort((a, b) =>
                (a.products?.name || '').localeCompare(b.products?.name || '', 'es', { sensitivity: 'base' })
            ),
        [recipes]
    );

    const selectedRecipe = useMemo(
        () => recipes.find((r) => r.id === selectedRecipeId) || sortedRecipes[0] || null,
        [recipes, selectedRecipeId, sortedRecipes]
    );

    const selectedRecipeItems = useMemo(
        () => sortRecipeItemsForDisplay(selectedRecipe?.recipe_items || []),
        [selectedRecipe?.recipe_items]
    );

    useEffect(() => {
        if (selectedRecipe && !selectedRecipeId) setSelectedRecipeId(selectedRecipe.id);
    }, [selectedRecipe, selectedRecipeId]);

    useEffect(() => {
        if (tab === 'produccion' && prodMode === 'quotes') {
            loadQuotes(quoteRange);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tab, prodMode]);

    const loadQuotes = async (range: QuoteRange) => {
        setLoadingQuotes(true);
        try {
            const res = await getConfirmedQuotesForProduction(range);
            if (res.success && res.quotes) {
                setQuotes(res.quotes);
                setQuoteRangeLabel({ from: res.from || '', to: res.to || '' });
                setSelectedQuoteItemKeys(new Set());
                setResult(null);
            } else {
                alert(res.error || 'Error al cargar cotizaciones');
            }
        } finally {
            setLoadingQuotes(false);
        }
    };

    const openIngredientModal = (ing?: Ingredient) => {
        if (ing) {
            setIngModal({
                open: true,
                data: {
                    id: ing.id,
                    name: ing.name,
                    category: (INGREDIENT_CATEGORIES.includes(ing.category as IngredientCategory)
                        ? ing.category
                        : 'Otros') as IngredientCategory,
                    format_qty: Number(ing.format_qty),
                    format_unit: (ing.format_unit as FormatUnit) || 'ml',
                    format_price: Number(ing.format_price),
                    supplier: ing.supplier || '',
                    is_active: ing.is_active,
                    hide_in_production: !!ing.hide_in_production,
                },
            });
        } else {
            setIngModal({
                open: true,
                data: {
                    name: '',
                    category: 'Licor',
                    format_qty: 750,
                    format_unit: 'ml',
                    format_price: 0,
                    supplier: '',
                    is_active: true,
                    hide_in_production: false,
                },
            });
        }
    };

    const applyIngredientPatch = (id: string, patch: Omit<IngredientPatchInput, 'id'>) => {
        startTransition(async () => {
            const res = await patchIngredient({ id, ...patch });
            if (!res.success) alert(res.error);
            else {
                setIngEdit(null);
                router.refresh();
            }
        });
    };

    const submitIngredient = (e: React.FormEvent) => {
        e.preventDefault();
        startTransition(async () => {
            const res = await saveIngredient({
                ...ingModal.data,
                supplier: ingModal.data.supplier.trim() || null,
            });
            if (!res.success) {
                alert(res.error);
                return;
            }
            setIngModal((prev) => ({ ...prev, open: false }));
            router.refresh();
        });
    };

    const openRecipeModal = (recipe?: Recipe, productId?: string) => {
        setRecipeError(null);
        if (recipe) {
            setRecipeModal({
                open: true,
                data: {
                    id: recipe.id,
                    product_id: recipe.product_id,
                    new_product_name: '',
                    new_product_category_id: '',
                    base_liters: Number(recipe.base_liters) || 5,
                    notes: recipe.notes || '',
                    is_active: recipe.is_active,
                    items:
                        sortRecipeItemsForDisplay(recipe.recipe_items || []).map((i) => ({
                            ingredient_id: i.ingredient_id,
                            qty_base: Number(i.qty_base),
                            applies_to: normalizeAppliesTo(i.applies_to),
                        })) || [{ ingredient_id: '', qty_base: 0, applies_to: 'all' }],
                },
            });
        } else {
            setRecipeModal({
                open: true,
                data: {
                    product_id: productId || (productsWithoutRecipe[0] ? productsWithoutRecipe[0].id : NEW_PRODUCT_VALUE),
                    new_product_name: '',
                    new_product_category_id: categories[0]?.id || '',
                    base_liters: 5,
                    notes: '',
                    is_active: true,
                    items: [{ ingredient_id: '', qty_base: 0, applies_to: 'all' }],
                },
            });
        }
    };

    const submitRecipe = (e: React.FormEvent) => {
        e.preventDefault();
        setRecipeError(null);
        const creatingNew = recipeModal.data.product_id === NEW_PRODUCT_VALUE;
        if (creatingNew && !recipeModal.data.new_product_name?.trim()) {
            setRecipeError('Escribe el nombre del cóctel.');
            return;
        }
        if (creatingNew && !recipeModal.data.new_product_category_id) {
            setRecipeError('Elige la categoría del cóctel.');
            return;
        }
        const items = recipeModal.data.items.filter((i) => i.ingredient_id && i.qty_base > 0);
        if (items.length === 0) {
            setRecipeError('Agrega al menos un insumo y su cantidad (ej. Pisco 40° y ml).');
            return;
        }
        startTransition(async () => {
            try {
                const res = await saveRecipe({
                    id: recipeModal.data.id,
                    product_id: creatingNew ? null : recipeModal.data.product_id || null,
                    new_product_name: creatingNew ? recipeModal.data.new_product_name?.trim() || null : null,
                    new_product_category_id: creatingNew
                        ? recipeModal.data.new_product_category_id || null
                        : null,
                    base_liters: recipeModal.data.base_liters,
                    notes: recipeModal.data.notes || null,
                    is_active: recipeModal.data.is_active,
                    items,
                });
                if (!res.success) {
                    setRecipeError(res.error || 'No se pudo guardar la receta.');
                    return;
                }
                setRecipeModal((prev) => ({ ...prev, open: false }));
                router.refresh();
            } catch (err) {
                setRecipeError(err instanceof Error ? err.message : 'Error al guardar.');
            }
        });
    };

    const calculateManual = () => {
        if (selectedManualProductIds.length === 0) {
            setResult(null);
            setSkippedNotice([]);
            alert('Agrega al menos un cóctel.');
            return;
        }
        const litersByProductId: Record<string, number> = {};
        for (const productId of selectedManualProductIds) {
            const val = parseFloat(manualLiters[productId] || '0');
            if (val > 0) litersByProductId[productId] = val;
        }
        if (Object.keys(litersByProductId).length === 0) {
            setResult(null);
            setSkippedNotice([]);
            alert('Ingresa al menos un volumen en litros.');
            return;
        }
        const scaled = scaleProduction(litersByProductId, recipes);
        setResult(scaled);
        setSkippedNotice([]);
    };

    const getQuoteItemKey = (quoteId: string, item: { id?: string }, idx: number) =>
        item.id || `${quoteId}:${idx}`;

    const toggleQuoteAllItems = (q: ProductionQuoteRow) => {
        const keys = (q.quote_items || []).map((item, idx) => getQuoteItemKey(q.id, item, idx));
        if (keys.length === 0) return;
        setSelectedQuoteItemKeys((prev) => {
            const next = new Set(prev);
            const allChecked = keys.every((k) => next.has(k));
            if (allChecked) {
                keys.forEach((k) => next.delete(k));
            } else {
                keys.forEach((k) => next.add(k));
            }
            return next;
        });
    };

    const toggleQuoteSingleItem = (key: string) => {
        setSelectedQuoteItemKeys((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });
    };

    const allRangeItemKeys = useMemo(
        () =>
            quotes.flatMap((q) =>
                (q.quote_items || []).map((item, idx) => getQuoteItemKey(q.id, item, idx))
            ),
        [quotes]
    );

    const allRangeSelected =
        allRangeItemKeys.length > 0 && allRangeItemKeys.every((k) => selectedQuoteItemKeys.has(k));

    const toggleSelectAllQuotesInRange = () => {
        if (allRangeItemKeys.length === 0) return;
        setSelectedQuoteItemKeys((prev) => {
            const everySelected = allRangeItemKeys.every((k) => prev.has(k));
            if (everySelected) return new Set();
            return new Set(allRangeItemKeys);
        });
    };

    const selectedQuotesCount = useMemo(
        () =>
            quotes.filter((q) =>
                (q.quote_items || []).some((item, idx) =>
                    selectedQuoteItemKeys.has(getQuoteItemKey(q.id, item, idx))
                )
            ).length,
        [quotes, selectedQuoteItemKeys]
    );

    const calculateFromQuotes = () => {
        const selectedItems = quotes.flatMap((q) =>
            (q.quote_items || []).filter((item, idx) =>
                selectedQuoteItemKeys.has(getQuoteItemKey(q.id, item, idx))
            )
        );
        if (selectedItems.length === 0) {
            alert('Selecciona al menos un pedido o cóctel.');
            return;
        }
        const recipeIds = new Set(recipes.filter((r) => r.is_active).map((r) => r.product_id));
        const { litersByProductId, sizeBreakdownByProductId, scopedLitersByProductId, skipped } =
            aggregateFromQuotes(selectedItems, recipeIds);
        if (Object.keys(litersByProductId).length === 0) {
            setResult(null);
            setSkippedNotice(skipped);
            alert('No hay cócteles con receta en la selección actual.');
            return;
        }
        const scaled = scaleProduction(
            litersByProductId,
            recipes,
            sizeBreakdownByProductId,
            scopedLitersByProductId
        );
        setResult(scaled);
        setSkippedNotice(skipped);
    };

    const clearProduction = () => {
        setManualLiters({});
        setSelectedManualProductIds([]);
        setSelectedQuoteItemKeys(new Set());
        setResult(null);
        setSkippedNotice([]);
    };

    const addManualCocktail = (productId: string) => {
        setSelectedManualProductIds((prev) => (prev.includes(productId) ? prev : [...prev, productId]));
    };

    const removeManualCocktail = (productId: string) => {
        setSelectedManualProductIds((prev) => prev.filter((id) => id !== productId));
        setManualLiters((prev) => {
            if (!(productId in prev)) return prev;
            const next = { ...prev };
            delete next[productId];
            return next;
        });
    };

    const shareWhatsApp = () => {
        if (!result) return;
        const msg = buildProductionWhatsAppMessage(result);
        window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
    };

    const recipeCostEvent = selectedRecipe
        ? costRecipe(selectedRecipe.recipe_items || [], Number(selectedRecipe.base_liters) || 5, 'event')
        : null;
    const recipeCostDisposable = selectedRecipe
        ? costRecipe(selectedRecipe.recipe_items || [], Number(selectedRecipe.base_liters) || 5, 'disposable')
        : null;

    const selectedProduct = selectedRecipe
        ? products.find((p) => p.id === selectedRecipe.product_id)
        : null;

    const sortedProductPrices = useMemo(() => {
        if (!selectedProduct?.product_prices) return [];
        return [...selectedProduct.product_prices]
            .filter((p) => p.is_active !== false)
            .sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
    }, [selectedProduct]);

    const salePriceBySize = useMemo(() => {
        if (sortedProductPrices.length === 0) return [];
        return sortedProductPrices.map((price) => {
            const liters = Number(price.size_value) || 0;
            const sale = Number(price.offer_price ?? price.price) || 0;
            const perLiter = liters > 0 ? sale / liters : 0;
            const perDrink = perLiter / 5;
            return {
                id: price.id,
                size: price.size,
                sale,
                perLiter,
                perDrink,
            };
        });
    }, [sortedProductPrices]);

    const tabTitle =
        tab === 'produccion' ? 'Producción' : tab === 'recetas' ? 'Recetas y Costeo' : 'Insumos';

    return (
        <div className="pb-16 w-full print:pb-0">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8 print:hidden">
                <div>
                    <h1 className="text-admin-fg text-2xl font-black mb-1">{tabTitle}</h1>
                    <p className="text-admin-muted text-sm">
                        {tab === 'insumos' && `${filteredIngredients.length} insumos`}
                        {tab === 'recetas' && `${filteredRecipes.length} recetas · ${productsWithoutRecipe.length} sin receta`}
                        {tab === 'produccion' && 'Calcula lista de producción y compras'}
                    </p>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    {(tab === 'insumos' || tab === 'recetas') && (
                        <div
                            className={`relative flex-1 sm:flex-none ${
                                tab === 'recetas' ? 'lg:hidden' : ''
                            }`}
                        >
                            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-admin-muted" />
                            <input
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Buscar..."
                                className={`${inputClass} pl-9 w-full sm:w-44`}
                            />
                        </div>
                    )}
                    {!isReadOnly && tab === 'insumos' && (
                        <button
                            type="button"
                            onClick={() => openIngredientModal()}
                            className="bg-[#E2A049] text-black px-5 py-2.5 rounded-xl font-black text-sm flex items-center justify-center gap-2 cursor-pointer border-none"
                        >
                            <Plus size={18} /> Añadir Insumo
                        </button>
                    )}
                    {!isReadOnly && tab === 'recetas' && (
                        <button
                            type="button"
                            onClick={() => openRecipeModal()}
                            className="bg-[#E2A049] text-black px-5 py-2.5 rounded-xl font-black text-sm flex items-center justify-center gap-2 cursor-pointer border-none"
                        >
                            <Plus size={18} /> Nueva Receta
                        </button>
                    )}
                </div>
            </div>

            {/* Tabs */}
            <div className="flex flex-wrap sm:flex-nowrap gap-1.5 border-b border-admin-border mb-8 pb-3 print:hidden">
                {(
                    [
                        { id: 'produccion' as const, label: 'Producción', icon: <Calculator size={14} /> },
                        { id: 'recetas' as const, label: 'Recetas', icon: <BookOpen size={14} /> },
                        { id: 'insumos' as const, label: 'Insumos', icon: <Package size={14} /> },
                    ] as const
                ).map((t) => (
                    <Link
                        key={t.id}
                        href={adminTabHref('/admin/recetario', t.id, DEFAULT_TAB)}
                        scroll={false}
                        aria-current={tab === t.id ? 'page' : undefined}
                        onClick={(e) => {
                            if (!isUnmodifiedLeftClick(e)) return;
                            e.preventDefault();
                            setTab(t.id);
                            setSearch('');
                            setMobileShowRecipeDetail(false);
                        }}
                        className={`flex-1 sm:flex-none text-center px-4 py-2 rounded-lg text-sm font-bold transition-all whitespace-nowrap cursor-pointer flex items-center justify-center gap-2 no-underline ${
                            tab === t.id ? 'bg-[#E2A049]/10 text-admin-accent' : 'bg-transparent text-admin-muted hover:text-admin-fg-secondary'
                        }`}
                    >
                        {t.icon}
                        {t.label}
                    </Link>
                ))}
            </div>

            {/* ═══════════════ INSUMOS ═══════════════ */}
            {tab === 'insumos' && (
                <>
                    {/* Mobile cards */}
                    <div className="flex flex-col gap-3 md:hidden">
                        {filteredIngredients.length === 0 && (
                            <div className="bg-admin-surface rounded-2xl border border-admin-border p-8 text-center text-admin-muted text-sm font-bold">
                                Sin insumos.
                            </div>
                        )}
                        {filteredIngredients.map((ing) => {
                            const unitCost = costPerUnit(ing);
                            return (
                                <div
                                    key={ing.id}
                                    className={`bg-admin-surface rounded-2xl border border-admin-border p-5 shadow-lg ${
                                        !ing.is_active ? 'opacity-60' : ''
                                    }`}
                                >
                                    <div className="flex justify-between items-start gap-3 mb-3">
                                        <div className="min-w-0 flex-1">
                                            <div className="text-admin-fg font-black text-base tracking-tight truncate">
                                                {ing.name}
                                            </div>
                                            <div className="text-admin-accent text-[10px] font-black uppercase tracking-widest mt-1">
                                                {ing.category}
                                            </div>
                                        </div>
                                        {!isReadOnly && (
                                            <div className="flex gap-2 shrink-0">
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        startTransition(async () => {
                                                            await toggleIngredientStatus(ing.id, !ing.is_active);
                                                            router.refresh();
                                                        })
                                                    }
                                                    className={`p-2.5 rounded-xl border-none cursor-pointer ${
                                                        ing.is_active
                                                            ? 'bg-emerald-500/10 text-emerald-700 admin-dark:text-emerald-300'
                                                            : 'bg-rose-500/10 text-rose-700 admin-dark:text-rose-300'
                                                    }`}
                                                    title={ing.is_active ? 'Activo' : 'Inactivo'}
                                                >
                                                    {ing.is_active ? <Check size={16} /> : <X size={16} />}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        applyIngredientPatch(ing.id, {
                                                            hide_in_production: !ing.hide_in_production,
                                                        })
                                                    }
                                                    className={`p-2.5 rounded-xl border-none cursor-pointer ${
                                                        ing.hide_in_production
                                                            ? 'bg-[#E2A049]/15 text-admin-accent'
                                                            : 'bg-admin-elevated text-admin-fg-secondary'
                                                    }`}
                                                    title={
                                                        ing.hide_in_production
                                                            ? 'Oculto en producción (solo costeo)'
                                                            : 'Ocultar en producción'
                                                    }
                                                >
                                                    {ing.hide_in_production ? (
                                                        <EyeOff size={16} />
                                                    ) : (
                                                        <Eye size={16} />
                                                    )}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => openIngredientModal(ing)}
                                                    className="p-2.5 bg-admin-elevated rounded-xl text-admin-fg-secondary hover:text-admin-accent border-none cursor-pointer"
                                                >
                                                    <Pencil size={16} />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        startTransition(async () => {
                                                            if (!confirm('¿Eliminar este insumo?')) return;
                                                            const res = await deleteIngredient(ing.id);
                                                            if (!res.success) alert(res.error);
                                                            else router.refresh();
                                                        })
                                                    }
                                                    className="p-2.5 bg-red-500/5 rounded-xl text-rose-700 admin-dark:text-rose-300/70 hover:text-rose-700 admin-dark:text-rose-300 border-none cursor-pointer"
                                                >
                                                    <Trash2 size={16} />
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                    <div className="grid grid-cols-2 gap-3 text-sm">
                                        <div>
                                            <div className="text-[10px] text-admin-muted uppercase font-bold tracking-wider mb-1">
                                                Formato
                                            </div>
                                            <div className="text-admin-fg font-semibold">
                                                {Number(ing.format_qty)} {ing.format_unit}
                                            </div>
                                        </div>
                                        <div>
                                            <div className="text-[10px] text-admin-muted uppercase font-bold tracking-wider mb-1">
                                                Proveedor
                                            </div>
                                            <div className="text-admin-fg font-semibold truncate">
                                                {ing.supplier || '—'}
                                            </div>
                                        </div>
                                        <div>
                                            <div className="text-[10px] text-admin-muted uppercase font-bold tracking-wider mb-1">
                                                Costo/u
                                            </div>
                                            <div className="text-admin-fg font-semibold">
                                                {formatCurrency(unitCost)}/{ing.format_unit}
                                            </div>
                                        </div>
                                    </div>
                                    <div className="mt-4 pt-4 border-t border-admin-border">
                                        <div className="text-[10px] text-admin-muted uppercase font-bold tracking-wider mb-1.5">
                                            Precio formato
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <span className="text-admin-muted text-xs font-bold">$</span>
                                            <input
                                                type="number"
                                                min={0}
                                                defaultValue={Number(ing.format_price)}
                                                key={`m-${ing.id}-${ing.format_price}`}
                                                className="flex-1 bg-admin-bg border border-admin-border rounded-xl px-3 py-2 text-sm text-admin-fg"
                                                onBlur={(e) => {
                                                    const val = parseFloat(e.target.value);
                                                    if (Number.isNaN(val) || val === Number(ing.format_price)) return;
                                                    startTransition(async () => {
                                                        const res = await updateIngredientPrice(ing.id, val);
                                                        if (!res.success) alert(res.error);
                                                        else router.refresh();
                                                    });
                                                }}
                                            />
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {/* Desktop table — doble clic para editar celdas */}
                    <div className="hidden md:block bg-admin-surface rounded-2xl border border-admin-border overflow-hidden shadow-2xl">
                        <div className="overflow-x-auto">
                            <table className="w-full border-collapse">
                                <thead>
                                    <tr className="bg-white/[0.02]">
                                        {(
                                            [
                                                { label: 'Nombre', field: 'name' as const },
                                                { label: 'Categoría', field: 'category' as const },
                                                { label: 'Proveedor', field: 'supplier' as const },
                                                { label: 'Formato', field: 'format_qty' as const },
                                                { label: 'Precio', field: 'format_price' as const },
                                                { label: 'Costo/u', field: 'cost' as const },
                                                { label: 'Estado', field: 'is_active' as const },
                                                { label: 'Prod.', field: 'hide_in_production' as const },
                                            ] as const
                                        ).map((h) => (
                                            <th
                                                key={h.field}
                                                className="text-left py-4 px-4 text-admin-muted text-[11px] font-bold uppercase tracking-widest border-b border-admin-border cursor-pointer"
                                                onClick={() => toggleIngSort(h.field)}
                                            >
                                                <span
                                                    className={`inline-flex items-center gap-1 ${
                                                        ingSort.key === h.field ? 'text-admin-accent' : ''
                                                    }`}
                                                >
                                                    {h.label}
                                                    {ingSort.key === h.field &&
                                                        (ingSort.dir === 'asc' ? ' 🔼' : ' 🔽')}
                                                </span>
                                            </th>
                                        ))}
                                        <th className="text-left py-4 px-4 text-admin-muted text-[11px] font-bold uppercase tracking-widest border-b border-admin-border" />
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredIngredients.map((ing) => {
                                        const unitCost = costPerUnit(ing);
                                        const editing = (field: IngEditField) =>
                                            ingEdit?.id === ing.id && ingEdit.field === field;
                                        const cellClass =
                                            'py-3 px-4 text-sm cursor-default select-none';
                                        return (
                                            <tr
                                                key={ing.id}
                                                className={`border-b border-admin-border ${!ing.is_active ? 'opacity-50' : ''}`}
                                            >
                                                <td
                                                    className={`${cellClass} font-bold text-admin-fg`}
                                                    onDoubleClick={() => !isReadOnly && setIngEdit({ id: ing.id, field: 'name' })
                                                    }
                                                    title="Doble clic para editar"
                                                >
                                                    {editing('name') ? (
                                                        <input
                                                            autoFocus
                                                            defaultValue={ing.name}
                                                            className="w-full min-w-[10rem] bg-admin-bg border border-[#E2A049]/50 rounded-lg px-2 py-1.5 text-sm text-admin-fg outline-none"
                                                            onBlur={(e) => {
                                                                const val = e.target.value.trim();
                                                                if (!val || val === ing.name) {
                                                                    setIngEdit(null);
                                                                    return;
                                                                }
                                                                applyIngredientPatch(ing.id, { name: val });
                                                            }}
                                                            onKeyDown={(e) => {
                                                                if (e.key === 'Escape') setIngEdit(null);
                                                                if (e.key === 'Enter')
                                                                    (e.target as HTMLInputElement).blur();
                                                            }}
                                                        />
                                                    ) : (
                                                        ing.name
                                                    )}
                                                </td>
                                                <td
                                                    className={`${cellClass} text-xs text-admin-accent font-bold uppercase tracking-wider`}
                                                    onDoubleClick={() => !isReadOnly && setIngEdit({ id: ing.id, field: 'category' })
                                                    }
                                                    title="Doble clic para editar"
                                                >
                                                    {editing('category') ? (
                                                        <select
                                                            autoFocus
                                                            defaultValue={ing.category}
                                                            className="bg-admin-bg border border-[#E2A049]/50 rounded-lg px-2 py-1.5 text-xs text-admin-accent outline-none"
                                                            onBlur={(e) => {
                                                                const val = e.target.value as IngredientCategory;
                                                                if (val === ing.category) {
                                                                    setIngEdit(null);
                                                                    return;
                                                                }
                                                                applyIngredientPatch(ing.id, {
                                                                    category: val,
                                                                });
                                                            }}
                                                            onChange={(e) => {
                                                                const val = e.target.value as IngredientCategory;
                                                                if (val === ing.category) {
                                                                    setIngEdit(null);
                                                                    return;
                                                                }
                                                                applyIngredientPatch(ing.id, {
                                                                    category: val,
                                                                });
                                                            }}
                                                            onKeyDown={(e) => {
                                                                if (e.key === 'Escape') setIngEdit(null);
                                                            }}
                                                        >
                                                            {INGREDIENT_CATEGORIES.map((c) => (
                                                                <option key={c} value={c}>
                                                                    {c}
                                                                </option>
                                                            ))}
                                                        </select>
                                                    ) : (
                                                        ing.category
                                                    )}
                                                </td>
                                                <td
                                                    className={`${cellClass} text-admin-fg-secondary`}
                                                    onDoubleClick={() => !isReadOnly && setIngEdit({ id: ing.id, field: 'supplier' })
                                                    }
                                                    title="Doble clic para editar"
                                                >
                                                    {editing('supplier') ? (
                                                        <>
                                                            <input
                                                                autoFocus
                                                                list="ingredient-suppliers"
                                                                defaultValue={ing.supplier || ''}
                                                                className="w-full min-w-[8rem] bg-admin-bg border border-[#E2A049]/50 rounded-lg px-2 py-1.5 text-sm text-admin-fg outline-none"
                                                                onBlur={(e) => {
                                                                    const val = e.target.value.trim();
                                                                    const prev = (ing.supplier || '').trim();
                                                                    if (val === prev) {
                                                                        setIngEdit(null);
                                                                        return;
                                                                    }
                                                                    applyIngredientPatch(ing.id, {
                                                                        supplier: val || null,
                                                                    });
                                                                }}
                                                                onKeyDown={(e) => {
                                                                    if (e.key === 'Escape') setIngEdit(null);
                                                                    if (e.key === 'Enter')
                                                                        (e.target as HTMLInputElement).blur();
                                                                }}
                                                            />
                                                        </>
                                                    ) : (
                                                        ing.supplier || (
                                                            <span className="text-admin-muted">—</span>
                                                        )
                                                    )}
                                                </td>
                                                <td
                                                    className={`${cellClass} text-admin-fg-secondary`}
                                                    onDoubleClick={() => !isReadOnly && setIngEdit({ id: ing.id, field: 'format' })
                                                    }
                                                    title="Doble clic para editar"
                                                >
                                                    {editing('format') ? (
                                                        <div className="flex items-center gap-1.5">
                                                            <input
                                                                autoFocus
                                                                type="number"
                                                                min={0.01}
                                                                step="any"
                                                                defaultValue={Number(ing.format_qty)}
                                                                className="w-24 bg-admin-bg border border-[#E2A049]/50 rounded-lg px-2 py-1.5 text-sm text-admin-fg outline-none"
                                                                id={`fmt-qty-${ing.id}`}
                                                                onKeyDown={(e) => {
                                                                    if (e.key === 'Escape') setIngEdit(null);
                                                                    if (e.key === 'Enter')
                                                                        (e.target as HTMLInputElement).blur();
                                                                }}
                                                                onBlur={(e) => {
                                                                    const qty = parseFloat(e.target.value);
                                                                    const unitEl = document.getElementById(
                                                                        `fmt-unit-${ing.id}`
                                                                    ) as HTMLSelectElement | null;
                                                                    const unit = (unitEl?.value ||
                                                                        ing.format_unit) as FormatUnit;
                                                                    if (
                                                                        Number.isNaN(qty) ||
                                                                        qty <= 0 ||
                                                                        (qty === Number(ing.format_qty) &&
                                                                            unit === ing.format_unit)
                                                                    ) {
                                                                        setIngEdit(null);
                                                                        return;
                                                                    }
                                                                    applyIngredientPatch(ing.id, {
                                                                        format_qty: qty,
                                                                        format_unit: unit,
                                                                    });
                                                                }}
                                                            />
                                                            <select
                                                                id={`fmt-unit-${ing.id}`}
                                                                defaultValue={ing.format_unit}
                                                                className="bg-admin-bg border border-[#E2A049]/50 rounded-lg px-2 py-1.5 text-sm text-admin-fg outline-none"
                                                                onChange={(e) => {
                                                                    const unit = e.target.value as FormatUnit;
                                                                    const qtyEl = document.getElementById(
                                                                        `fmt-qty-${ing.id}`
                                                                    ) as HTMLInputElement | null;
                                                                    const qty = parseFloat(
                                                                        qtyEl?.value || String(ing.format_qty)
                                                                    );
                                                                    if (
                                                                        Number.isNaN(qty) ||
                                                                        qty <= 0 ||
                                                                        (qty === Number(ing.format_qty) &&
                                                                            unit === ing.format_unit)
                                                                    ) {
                                                                        setIngEdit(null);
                                                                        return;
                                                                    }
                                                                    applyIngredientPatch(ing.id, {
                                                                        format_qty: qty,
                                                                        format_unit: unit,
                                                                    });
                                                                }}
                                                                onKeyDown={(e) => {
                                                                    if (e.key === 'Escape') setIngEdit(null);
                                                                }}
                                                            >
                                                                <option value="ml">ml</option>
                                                                <option value="g">g</option>
                                                                <option value="u">u</option>
                                                            </select>
                                                        </div>
                                                    ) : (
                                                        `${Number(ing.format_qty)} ${ing.format_unit}`
                                                    )}
                                                </td>
                                                <td
                                                    className={cellClass}
                                                    onDoubleClick={() => !isReadOnly && setIngEdit({ id: ing.id, field: 'format_price' })
                                                    }
                                                    title="Doble clic para editar"
                                                >
                                                    {editing('format_price') ? (
                                                        <input
                                                            autoFocus
                                                            type="number"
                                                            min={0}
                                                            defaultValue={Number(ing.format_price)}
                                                            className="w-28 bg-admin-bg border border-[#E2A049]/50 rounded-lg px-2 py-1.5 text-sm text-admin-fg outline-none"
                                                            onBlur={(e) => {
                                                                const val = parseFloat(e.target.value);
                                                                if (
                                                                    Number.isNaN(val) ||
                                                                    val < 0 ||
                                                                    val === Number(ing.format_price)
                                                                ) {
                                                                    setIngEdit(null);
                                                                    return;
                                                                }
                                                                applyIngredientPatch(ing.id, {
                                                                    format_price: val,
                                                                });
                                                            }}
                                                            onKeyDown={(e) => {
                                                                if (e.key === 'Escape') setIngEdit(null);
                                                                if (e.key === 'Enter')
                                                                    (e.target as HTMLInputElement).blur();
                                                            }}
                                                        />
                                                    ) : (
                                                        <span className="text-admin-fg">
                                                            {formatCurrency(Number(ing.format_price))}
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="py-3 px-4 text-sm text-admin-fg-secondary">
                                                    {formatCurrency(unitCost)}/{ing.format_unit}
                                                </td>
                                                <td className="py-3 px-4">
                                                    <button
                                                        type="button"
                                                        disabled={isReadOnly}
                                                        onClick={() =>
                                                            startTransition(async () => {
                                                                await toggleIngredientStatus(
                                                                    ing.id,
                                                                    !ing.is_active
                                                                );
                                                                router.refresh();
                                                            })
                                                        }
                                                        className={`p-2 rounded-lg border-none ${isReadOnly ? 'cursor-default' : 'cursor-pointer'} ${
                                                            ing.is_active
                                                                ? 'bg-emerald-500/10 text-emerald-700 admin-dark:text-emerald-300'
                                                                : 'bg-rose-500/10 text-rose-700 admin-dark:text-rose-300'
                                                        }`}
                                                        title={ing.is_active ? 'Activo' : 'Inactivo'}
                                                    >
                                                        {ing.is_active ? <Check size={16} /> : <X size={16} />}
                                                    </button>
                                                </td>
                                                <td className="py-3 px-4">
                                                    <button
                                                        type="button"
                                                        disabled={isReadOnly}
                                                        onClick={() =>
                                                            applyIngredientPatch(ing.id, {
                                                                hide_in_production: !ing.hide_in_production,
                                                            })
                                                        }
                                                        className={`p-2 rounded-lg border-none ${isReadOnly ? 'cursor-default' : 'cursor-pointer'} ${
                                                            ing.hide_in_production
                                                                ? 'bg-[#E2A049]/15 text-admin-accent'
                                                                : 'bg-admin-elevated text-admin-fg-secondary'
                                                        }`}
                                                        title={
                                                            ing.hide_in_production
                                                                ? 'Oculto en producción (solo costeo)'
                                                                : 'Ocultar en producción'
                                                        }
                                                    >
                                                        {ing.hide_in_production ? (
                                                            <EyeOff size={16} />
                                                        ) : (
                                                            <Eye size={16} />
                                                        )}
                                                    </button>
                                                </td>
                                                <td className="py-3 px-4">
                                                    {!isReadOnly && (
                                                        <div className="flex gap-1">
                                                            <button
                                                                type="button"
                                                                onClick={() => openIngredientModal(ing)}
                                                                className="p-2 bg-admin-elevated text-admin-fg-secondary rounded-lg hover:text-admin-accent border-none cursor-pointer"
                                                            >
                                                                <Pencil size={16} />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    startTransition(async () => {
                                                                        if (!confirm('¿Eliminar este insumo?'))
                                                                            return;
                                                                        const res = await deleteIngredient(ing.id);
                                                                        if (!res.success) alert(res.error);
                                                                        else router.refresh();
                                                                    })
                                                                }
                                                                className="p-2 bg-admin-elevated text-admin-fg-secondary rounded-lg hover:text-rose-700 admin-dark:text-rose-300 border-none cursor-pointer"
                                                            >
                                                                <Trash2 size={16} />
                                                            </button>
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                            <datalist id="ingredient-suppliers">
                                {supplierOptions.map((s) => (
                                    <option key={s} value={s} />
                                ))}
                            </datalist>
                        </div>
                        <p className="px-4 py-2 text-[10px] text-admin-muted border-t border-admin-border">
                            Doble clic en una celda para editar (nombre, categoría, proveedor, formato, precio).
                        </p>
                    </div>
                </>
            )}

            {/* ═══════════════ RECETAS ═══════════════ */}
            {tab === 'recetas' && (
                <div>
                    {/* Móvil: lista de cards */}
                    <div
                        className={`flex flex-col gap-3 lg:hidden ${
                            mobileShowRecipeDetail ? 'hidden' : 'block'
                        }`}
                    >
                        {filteredRecipes.length === 0 && (
                            <div className="bg-admin-surface rounded-2xl border border-admin-border p-8 text-center text-admin-muted text-sm font-bold">
                                No hay recetas.
                            </div>
                        )}
                        {filteredRecipes.map((r) => (
                            <button
                                key={r.id}
                                type="button"
                                onClick={() => {
                                    setSelectedRecipeId(r.id);
                                    setMobileShowRecipeDetail(true);
                                }}
                                className="bg-admin-surface rounded-2xl border border-admin-border p-5 text-left shadow-lg cursor-pointer border-solid"
                            >
                                <div className="flex justify-between items-start gap-3">
                                    <div className="min-w-0">
                                        <div className="text-admin-fg font-black text-base tracking-tight">
                                            {r.products?.name || 'Sin producto'}
                                            {r.products && !r.products.is_active ? (
                                                <span className="ml-2 text-[10px] font-bold uppercase tracking-widest text-admin-muted">
                                                    Oculto
                                                </span>
                                            ) : null}
                                        </div>
                                        <div className="text-[10px] uppercase tracking-widest mt-1.5 text-admin-muted font-bold">
                                            {r.recipe_items?.length || 0} insumos · Base{' '}
                                            {Number(r.base_liters)} L
                                        </div>
                                    </div>
                                    <span
                                        className={`shrink-0 text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-lg ${
                                            r.is_active
                                                ? 'bg-emerald-500/10 text-emerald-700 admin-dark:text-emerald-300'
                                                : 'bg-rose-500/10 text-rose-700 admin-dark:text-rose-300'
                                        }`}
                                    >
                                        {r.is_active ? 'Activa' : 'Inactiva'}
                                    </span>
                                </div>
                            </button>
                        ))}
                    </div>

                    {/* Detalle: ancho completo en PC; selector arriba */}
                    <div
                        className={`bg-admin-surface rounded-2xl border border-admin-border p-4 sm:p-6 ${
                            mobileShowRecipeDetail ? 'block' : 'hidden lg:block'
                        }`}
                    >
                        {!selectedRecipe ? (
                            <p className="text-admin-muted text-center py-12">Selecciona una receta</p>
                        ) : (
                            <>
                                <button
                                    type="button"
                                    onClick={() => setMobileShowRecipeDetail(false)}
                                    className="lg:hidden mb-4 flex items-center gap-2 text-admin-fg-secondary text-sm font-bold bg-transparent border-none cursor-pointer hover:text-admin-fg"
                                >
                                    <ArrowLeft size={16} /> Volver a la lista
                                </button>

                                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 mb-6">
                                    <div className="lg:hidden">
                                        <h2 className="text-admin-fg text-xl font-black mb-1">
                                            {selectedRecipe.products?.name}
                                        </h2>
                                        <p className="text-admin-muted text-sm">
                                            Base {Number(selectedRecipe.base_liters)} L
                                        </p>
                                    </div>
                                    <div className="hidden lg:block min-w-0 flex-1">
                                        <RecipeSwitcher
                                            recipes={sortedRecipes}
                                            selected={selectedRecipe}
                                            onSelect={setSelectedRecipeId}
                                        />
                                        <p className="text-admin-muted text-xs mt-2 pl-1">
                                            Base {Number(selectedRecipe.base_liters)} L
                                        </p>
                                    </div>
                                    {!isReadOnly && (
                                        <div className="flex flex-wrap gap-2 w-full lg:w-auto shrink-0">
                                            <button
                                                type="button"
                                                onClick={() => openRecipeModal(selectedRecipe)}
                                                className="flex-1 sm:flex-none px-3 py-2 rounded-xl bg-admin-elevated text-admin-fg-secondary text-sm font-bold flex items-center justify-center gap-2 border-none cursor-pointer hover:text-admin-accent"
                                            >
                                                <Pencil size={14} /> Editar
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    startTransition(async () => {
                                                        await toggleRecipeStatus(
                                                            selectedRecipe.id,
                                                            !selectedRecipe.is_active
                                                        );
                                                        router.refresh();
                                                    })
                                                }
                                                className={`flex-1 sm:flex-none px-3 py-2 rounded-xl text-sm font-bold border-none cursor-pointer ${
                                                    selectedRecipe.is_active
                                                        ? 'bg-emerald-500/10 text-emerald-700 admin-dark:text-emerald-300'
                                                        : 'bg-rose-500/10 text-rose-700 admin-dark:text-rose-300'
                                                }`}
                                            >
                                                {selectedRecipe.is_active ? 'Activa' : 'Inactiva'}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    startTransition(async () => {
                                                        if (!confirm('¿Eliminar esta receta?')) return;
                                                        const res = await deleteRecipe(selectedRecipe.id);
                                                        if (!res.success) alert(res.error);
                                                        else {
                                                            setSelectedRecipeId(null);
                                                            setMobileShowRecipeDetail(false);
                                                            router.refresh();
                                                        }
                                                    })
                                                }
                                                className="px-3 py-2 rounded-xl bg-admin-elevated text-rose-700 admin-dark:text-rose-300 text-sm font-bold border-none cursor-pointer"
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        </div>
                                    )}
                                </div>

                                {/* Mobile: líneas como cards */}
                                <div className="flex flex-col gap-2 mb-6 sm:hidden">
                                    {selectedRecipeItems.map((item) => {
                                        const ing = item.ingredients;
                                        const line = ing ? Number(item.qty_base) * costPerUnit(ing) : 0;
                                        const applies = normalizeAppliesTo(item.applies_to);
                                        return (
                                            <div
                                                key={item.id || item.ingredient_id}
                                                className="bg-admin-bg rounded-xl border border-admin-border p-3"
                                            >
                                                <div className="flex items-start justify-between gap-2">
                                                    <div className="text-admin-fg text-sm font-bold">
                                                        {ing?.name || '—'}
                                                        {ing?.hide_in_production ? (
                                                            <span className="ml-2 text-[10px] font-bold uppercase tracking-wide text-admin-accent">
                                                                Solo costeo
                                                            </span>
                                                        ) : null}
                                                    </div>
                                                    {applies !== 'all' && (
                                                        <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-md bg-[#E2A049]/15 text-admin-accent">
                                                            {APPLIES_TO_LABELS[applies]}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="flex justify-between mt-1 text-xs text-admin-fg-secondary">
                                                    <span>
                                                        {Number(item.qty_base)} {ing?.format_unit}
                                                    </span>
                                                    <span className="font-semibold text-admin-fg-secondary">
                                                        {formatCurrency(line)}
                                                    </span>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>

                                {/* Desktop: tabla insumos */}
                                <div className="hidden sm:block overflow-x-auto rounded-xl border border-admin-border mb-6">
                                    <table className="w-full border-collapse">
                                        <thead>
                                            <tr className="bg-white/[0.02]">
                                                {['Insumo', 'Alcance', 'Cantidad', 'Costo línea'].map((h) => (
                                                    <th
                                                        key={h}
                                                        className="text-left py-3 px-4 text-admin-muted text-[11px] font-bold uppercase tracking-widest border-b border-admin-border"
                                                    >
                                                        {h}
                                                    </th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {selectedRecipeItems.map((item) => {
                                                const ing = item.ingredients;
                                                const line =
                                                    ing ? Number(item.qty_base) * costPerUnit(ing) : 0;
                                                const applies = normalizeAppliesTo(item.applies_to);
                                                return (
                                                    <tr
                                                        key={item.id || item.ingredient_id}
                                                        className="border-b border-admin-border"
                                                    >
                                                        <td className="py-3 px-4 text-sm text-admin-fg font-medium">
                                                            {ing?.name || '—'}
                                                            {ing?.hide_in_production ? (
                                                                <span className="ml-2 text-[10px] font-bold uppercase tracking-wide text-admin-accent">
                                                                    Solo costeo
                                                                </span>
                                                            ) : null}
                                                            <span className="block text-[10px] text-admin-muted uppercase">
                                                                {ing?.category}
                                                            </span>
                                                        </td>
                                                        <td className="py-3 px-4 text-sm text-admin-fg-secondary">
                                                            {APPLIES_TO_LABELS[applies]}
                                                        </td>
                                                        <td className="py-3 px-4 text-sm text-admin-fg-secondary">
                                                            {Number(item.qty_base)} {ing?.format_unit}
                                                        </td>
                                                        <td className="py-3 px-4 text-sm text-admin-fg-secondary">
                                                            {formatCurrency(line)}
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>

                                {selectedProduct?.product_prices && recipeCostEvent && recipeCostDisposable && (
                                    <div>
                                        <h3 className="text-sm font-bold text-admin-fg-secondary uppercase tracking-widest mb-3">
                                            Margen vs precio venta
                                        </h3>
                                        {/* Mobile margin cards */}
                                        <div className="flex flex-col gap-2 sm:hidden">
                                            {sortedProductPrices.map((price) => {
                                                    const liters = Number(price.size_value) || 0;
                                                    const sale =
                                                        Number(price.offer_price ?? price.price) || 0;
                                                    const perLiter = price.is_disposable
                                                        ? recipeCostDisposable.perLiter
                                                        : recipeCostEvent.perLiter;
                                                    const cost = perLiter * liters;
                                                    const margin = sale - cost;
                                                    const pct = sale > 0 ? (margin / sale) * 100 : 0;
                                                    return (
                                                        <div
                                                            key={price.id}
                                                            className="bg-admin-bg rounded-xl border border-admin-border p-3"
                                                        >
                                                            <div className="flex justify-between items-center mb-2">
                                                                <span className="text-admin-fg font-bold text-sm">
                                                                    {price.size}
                                                                </span>
                                                                <span
                                                                    className={`text-xs font-black ${
                                                                        margin >= 0
                                                                            ? 'text-emerald-700 admin-dark:text-emerald-300'
                                                                            : 'text-rose-700 admin-dark:text-rose-300'
                                                                    }`}
                                                                >
                                                                    {roundQty(pct, 1)}%
                                                                </span>
                                                            </div>
                                                            <div className="grid grid-cols-3 gap-2 text-[11px]">
                                                                <div>
                                                                    <div className="text-admin-muted uppercase font-bold">
                                                                        Venta
                                                                    </div>
                                                                    <div className="text-admin-fg-secondary">
                                                                        {formatCurrency(sale)}
                                                                    </div>
                                                                </div>
                                                                <div>
                                                                    <div className="text-admin-muted uppercase font-bold">
                                                                        Costo
                                                                    </div>
                                                                    <div className="text-admin-fg-secondary">
                                                                        {formatCurrency(cost)}
                                                                    </div>
                                                                </div>
                                                                <div>
                                                                    <div className="text-admin-muted uppercase font-bold">
                                                                        Margen
                                                                    </div>
                                                                    <div
                                                                        className={
                                                                            margin >= 0
                                                                                ? 'text-emerald-700 admin-dark:text-emerald-300 font-bold'
                                                                                : 'text-rose-700 admin-dark:text-rose-300 font-bold'
                                                                        }
                                                                    >
                                                                        {formatCurrency(margin)}
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                        </div>
                                        <div className="hidden sm:block overflow-x-auto rounded-xl border border-admin-border">
                                            <table className="w-full border-collapse">
                                                <thead>
                                                    <tr className="bg-white/[0.02]">
                                                        {['Tamaño', 'Venta', 'Costo', 'Margen', '%'].map(
                                                            (h) => (
                                                                <th
                                                                    key={h}
                                                                    className="text-left py-3 px-4 text-admin-muted text-[11px] font-bold uppercase tracking-widest border-b border-admin-border"
                                                                >
                                                                    {h}
                                                                </th>
                                                            )
                                                        )}
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {sortedProductPrices.map((price) => {
                                                            const liters = Number(price.size_value) || 0;
                                                            const sale =
                                                                Number(
                                                                    price.offer_price ?? price.price
                                                                ) || 0;
                                                            const cost =
                                                                (price.is_disposable
                                                                    ? recipeCostDisposable.perLiter
                                                                    : recipeCostEvent.perLiter) * liters;
                                                            const margin = sale - cost;
                                                            const pct =
                                                                sale > 0 ? (margin / sale) * 100 : 0;
                                                            return (
                                                                <tr
                                                                    key={price.id}
                                                                    className="border-b border-admin-border"
                                                                >
                                                                    <td className="py-3 px-4 text-sm text-admin-fg font-medium">
                                                                        {price.size}
                                                                    </td>
                                                                    <td className="py-3 px-4 text-sm text-admin-fg-secondary">
                                                                        {formatCurrency(sale)}
                                                                    </td>
                                                                    <td className="py-3 px-4 text-sm text-admin-fg-secondary">
                                                                        {formatCurrency(cost)}
                                                                    </td>
                                                                    <td
                                                                        className={`py-3 px-4 text-sm font-bold ${
                                                                            margin >= 0
                                                                                ? 'text-emerald-700 admin-dark:text-emerald-300'
                                                                                : 'text-rose-700 admin-dark:text-rose-300'
                                                                        }`}
                                                                    >
                                                                        {formatCurrency(margin)}
                                                                    </td>
                                                                    <td className="py-3 px-4 text-sm text-admin-fg-secondary">
                                                                        {roundQty(pct, 1)}%
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}

                                {salePriceBySize.length > 0 && (
                                    <div className="mt-6">
                                        <h3 className="text-sm font-bold text-admin-fg-secondary uppercase tracking-widest mb-3">
                                            Precio para el cliente
                                        </h3>
                                        <div className="flex flex-col gap-2 sm:hidden">
                                            {salePriceBySize.map((row) => (
                                                <div
                                                    key={row.id}
                                                    className="bg-admin-bg rounded-xl border border-admin-border p-3"
                                                >
                                                    <div className="text-admin-accent/80 text-[10px] font-bold uppercase tracking-wider mb-2">
                                                        {row.size}
                                                    </div>
                                                    <div className="grid grid-cols-3 gap-2 text-[11px]">
                                                        <div>
                                                            <div className="text-admin-muted uppercase font-bold">
                                                                Precio venta
                                                            </div>
                                                            <div className="text-admin-fg-secondary font-semibold tabular-nums">
                                                                {formatCurrency(row.sale)}
                                                            </div>
                                                        </div>
                                                        <div>
                                                            <div className="text-admin-muted uppercase font-bold">
                                                                Por litro
                                                            </div>
                                                            <div className="text-admin-fg-secondary tabular-nums">
                                                                {formatCurrency(row.perLiter)}
                                                            </div>
                                                        </div>
                                                        <div>
                                                            <div className="text-admin-muted uppercase font-bold">
                                                                Por trago
                                                            </div>
                                                            <div className="text-admin-fg-secondary tabular-nums">
                                                                {formatCurrency(row.perDrink)}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                        <div className="hidden sm:block overflow-x-auto rounded-xl border border-admin-border">
                                            <table className="w-full border-collapse">
                                                <thead>
                                                    <tr className="bg-white/[0.02]">
                                                        {[
                                                            'Tamaño',
                                                            'Precio venta',
                                                            'Por litro',
                                                            'Por trago (200 ml)',
                                                        ].map((h) => (
                                                            <th
                                                                key={h}
                                                                className="text-left py-3 px-4 text-admin-muted text-[11px] font-bold uppercase tracking-widest border-b border-admin-border"
                                                            >
                                                                {h}
                                                            </th>
                                                        ))}
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {salePriceBySize.map((row) => (
                                                        <tr key={row.id} className="border-b border-admin-border">
                                                            <td className="py-3 px-4 text-sm font-medium text-admin-accent/80">
                                                                {row.size}
                                                            </td>
                                                            <td className="py-3 px-4 text-sm text-admin-fg font-semibold tabular-nums">
                                                                {formatCurrency(row.sale)}
                                                            </td>
                                                            <td className="py-3 px-4 text-sm text-admin-fg-secondary tabular-nums">
                                                                {formatCurrency(row.perLiter)}
                                                            </td>
                                                            <td className="py-3 px-4 text-sm text-admin-fg-secondary tabular-nums">
                                                                {formatCurrency(row.perDrink)}
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                </div>
            )}

            {/* ═══════════════ PRODUCCIÓN ═══════════════ */}
            {tab === 'produccion' && (
                <div>
                    <div className="flex gap-2 mb-6 print:hidden">
                        {(
                            [
                                { id: 'quotes' as const, label: 'Desde pedidos' },
                                { id: 'manual' as const, label: 'Manual' },
                            ] as const
                        ).map((m) => (
                            <button
                                key={m.id}
                                type="button"
                                onClick={() => {
                                    setProdMode(m.id);
                                    setResult(null);
                                    setSkippedNotice([]);
                                }}
                                className={`px-4 py-2 rounded-xl text-sm font-bold border-none cursor-pointer ${
                                    prodMode === m.id
                                        ? 'bg-[#E2A049] text-black'
                                        : 'bg-admin-elevated text-admin-fg-secondary hover:text-admin-fg'
                                }`}
                            >
                                {m.label}
                            </button>
                        ))}
                    </div>

                    {prodMode === 'manual' && (
                        <div className="bg-admin-surface rounded-2xl border border-admin-border p-6 mb-6 print:hidden">
                            <h2 className="text-admin-fg font-bold mb-1">Cócteles a producir</h2>
                            <p className="text-admin-muted text-sm mb-4">
                                Elige primero los que necesitas y después escribe los litros.
                            </p>
                            <ManualCocktailPicker
                                recipes={remainingManualRecipes}
                                onAdd={addManualCocktail}
                            />
                            {selectedManualRecipes.length === 0 ? (
                                <p className="mt-6 py-8 text-center text-sm text-admin-muted">
                                    Todavía no hay cócteles. Búscalos arriba para armar la lista corta.
                                </p>
                            ) : (
                                <div className="flex flex-col gap-2 mt-4">
                                    {selectedManualRecipes.map((r) => (
                                        <div
                                            key={r.product_id}
                                            className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 bg-admin-bg rounded-xl border border-admin-border px-4 py-3"
                                        >
                                            <div className="min-w-0 flex-1 text-admin-fg font-bold truncate">
                                                {r.products?.name}
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                <input
                                                    type="number"
                                                    min={0}
                                                    step={0.1}
                                                    inputMode="decimal"
                                                    placeholder="0"
                                                    aria-label={`Litros de ${r.products?.name || 'cóctel'}`}
                                                    value={manualLiters[r.product_id] || ''}
                                                    onChange={(e) =>
                                                        setManualLiters((prev) => ({
                                                            ...prev,
                                                            [r.product_id]: e.target.value,
                                                        }))
                                                    }
                                                    className={`${fieldClass} w-24 text-right tabular-nums`}
                                                />
                                                <span className="text-admin-muted text-sm font-bold w-4">L</span>
                                                <button
                                                    type="button"
                                                    title="Quitar"
                                                    aria-label={`Quitar ${r.products?.name || 'cóctel'}`}
                                                    onClick={() => removeManualCocktail(r.product_id)}
                                                    className="p-2 bg-admin-elevated text-admin-fg-secondary rounded-lg hover:text-rose-700 admin-dark:text-rose-300 border-none cursor-pointer"
                                                >
                                                    <X size={16} />
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                            <div className="flex flex-wrap items-center gap-3 mt-6 pt-6 border-t border-admin-border">
                                <button
                                    type="button"
                                    onClick={calculateManual}
                                    className="bg-[#E2A049] text-black px-5 py-2.5 rounded-xl font-black text-sm border-none cursor-pointer"
                                >
                                    Calcular
                                </button>
                                <button
                                    type="button"
                                    onClick={clearProduction}
                                    className="bg-admin-elevated text-admin-fg-secondary px-5 py-2.5 rounded-xl font-bold text-sm border-none cursor-pointer"
                                >
                                    Limpiar
                                </button>
                                {selectedManualRecipes.length > 0 && (
                                    <span className="text-admin-muted text-xs font-bold ml-auto">
                                        {selectedManualRecipes.length}{' '}
                                        {selectedManualRecipes.length === 1 ? 'cóctel' : 'cócteles'}
                                    </span>
                                )}
                            </div>
                        </div>
                    )}

                    {prodMode === 'quotes' && (
                        <div className="bg-admin-surface rounded-2xl border border-admin-border p-6 mb-6 print:hidden">
                            <div className="flex flex-wrap items-center gap-3 mb-4">
                                <h2 className="text-admin-fg font-bold mr-auto">Cotizaciones confirmadas</h2>
                                {(
                                    [
                                        { id: 'week' as const, label: 'Esta semana' },
                                        { id: 'next7' as const, label: 'Próximos 7 días' },
                                        { id: 'month' as const, label: 'Mes actual' },
                                    ] as const
                                ).map((r) => (
                                    <button
                                        key={r.id}
                                        type="button"
                                        onClick={() => {
                                            setQuoteRange(r.id);
                                            loadQuotes(r.id);
                                        }}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border-none cursor-pointer ${
                                            quoteRange === r.id
                                                ? 'bg-[#E2A049]/15 text-admin-accent'
                                                : 'bg-admin-elevated text-admin-muted'
                                        }`}
                                    >
                                        {r.label}
                                    </button>
                                ))}
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                                {quoteRangeLabel.from ? (
                                    <p className="text-xs text-admin-muted">
                                        {quoteRangeLabel.from} → {quoteRangeLabel.to}
                                        {loadingQuotes ? ' · Cargando…' : ` · ${quotes.length} pedidos`}
                                    </p>
                                ) : (
                                    <span />
                                )}
                                {quotes.length > 0 && !loadingQuotes && (
                                    <button
                                        type="button"
                                        onClick={toggleSelectAllQuotesInRange}
                                        className="text-xs font-bold text-admin-accent hover:text-[#e8b064] bg-transparent border-none cursor-pointer"
                                    >
                                        {allRangeSelected ? 'Deseleccionar todos' : 'Seleccionar todos'}
                                    </button>
                                )}
                            </div>

                            <div className="max-h-[420px] overflow-y-auto rounded-xl border border-admin-border mb-4">
                                {quotes.length === 0 && !loadingQuotes && (
                                    <p className="p-6 text-admin-muted text-sm text-center">
                                        No hay cotizaciones confirmadas en este rango.
                                    </p>
                                )}
                                {quotes.map((q) => {
                                    const items = q.quote_items || [];
                                    const itemKeys = items.map((item, idx) => getQuoteItemKey(q.id, item, idx));
                                    const selectedCount = itemKeys.filter((k) => selectedQuoteItemKeys.has(k)).length;
                                    const allChecked = itemKeys.length > 0 && selectedCount === itemKeys.length;
                                    const someChecked = selectedCount > 0 && !allChecked;
                                    const name = [q.client_name, q.client_lastname].filter(Boolean).join(' ');
                                    return (
                                        <div
                                            key={q.id}
                                            className={`px-4 py-3 border-b border-admin-border transition-colors ${
                                                selectedCount > 0 ? 'bg-[#E2A049]/5' : 'hover:bg-white/[0.02]'
                                            }`}
                                        >
                                            <label className="flex items-start gap-3 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={allChecked}
                                                    ref={(el) => {
                                                        if (el) el.indeterminate = someChecked;
                                                    }}
                                                    onChange={() => toggleQuoteAllItems(q)}
                                                    className="mt-1 accent-[#E2A049] cursor-pointer"
                                                />
                                                <div className="flex-1 min-w-0 flex flex-wrap items-center justify-between gap-2">
                                                    <div className="min-w-0">
                                                        <div className="text-sm font-bold text-admin-fg truncate">
                                                            {name}
                                                        </div>
                                                        <div className="text-xs text-admin-muted">
                                                            {q.event_date}
                                                            {q.total_liters != null ? ` · ${q.total_liters} L` : ''}
                                                        </div>
                                                    </div>
                                                    {someChecked && (
                                                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-[#E2A049]/15 text-admin-accent">
                                                            {selectedCount} de {items.length} seleccionados
                                                        </span>
                                                    )}
                                                </div>
                                            </label>

                                            {items.length > 0 && (
                                                <div className="flex flex-wrap gap-1.5 mt-2.5 pl-7">
                                                    {items.map((item, idx) => {
                                                        const key = getQuoteItemKey(q.id, item, idx);
                                                        const itemSelected = selectedQuoteItemKeys.has(key);
                                                        return (
                                                            <button
                                                                key={key}
                                                                type="button"
                                                                onClick={() => toggleQuoteSingleItem(key)}
                                                                title={
                                                                    itemSelected
                                                                        ? 'Quitar este cóctel de la selección'
                                                                        : 'Incluir solo este cóctel en la producción'
                                                                }
                                                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                                                                    itemSelected
                                                                        ? 'bg-[#E2A049]/15 border-[#E2A049]/40 text-admin-accent'
                                                                        : 'bg-admin-bg border-admin-border text-admin-fg-secondary hover:border-admin-border-strong hover:text-admin-fg'
                                                                }`}
                                                            >
                                                                <span
                                                                    className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                                                                        itemSelected
                                                                            ? 'bg-[#E2A049] border-[#E2A049] text-black'
                                                                            : 'border-admin-border bg-transparent'
                                                                    }`}
                                                                >
                                                                    {itemSelected && <Check size={10} strokeWidth={3} />}
                                                                </span>
                                                                <span>
                                                                    {item.quantity}× {item.product_name} ({item.size})
                                                                </span>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>

                            <div className="flex flex-wrap items-center gap-3">
                                <button
                                    type="button"
                                    onClick={calculateFromQuotes}
                                    disabled={selectedQuoteItemKeys.size === 0}
                                    className="bg-[#E2A049] text-black px-5 py-2.5 rounded-xl font-black text-sm border-none cursor-pointer disabled:opacity-40"
                                >
                                    Calcular ({selectedQuotesCount}{' '}
                                    {selectedQuotesCount === 1 ? 'pedido' : 'pedidos'} · {selectedQuoteItemKeys.size}{' '}
                                    {selectedQuoteItemKeys.size === 1 ? 'ítem' : 'ítems'})
                                </button>
                                <button
                                    type="button"
                                    onClick={clearProduction}
                                    className="bg-admin-elevated text-admin-fg-secondary px-5 py-2.5 rounded-xl font-bold text-sm border-none cursor-pointer"
                                >
                                    Limpiar
                                </button>
                            </div>
                        </div>
                    )}

                    {skippedNotice.length > 0 && (
                        <div className="mb-4 p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-200 text-sm print:hidden">
                            Sin receta o no líquidos (omitidos): {skippedNotice.join(', ')}
                        </div>
                    )}

                    {result && (
                        <div id="production-result" className="space-y-6">
                            <div className="flex flex-wrap gap-3 print:hidden">
                                <button
                                    type="button"
                                    onClick={shareWhatsApp}
                                    className="bg-emerald-600 text-white px-5 py-2.5 rounded-xl font-bold text-sm flex items-center gap-2 border-none cursor-pointer"
                                >
                                    <MessageCircle size={16} /> WhatsApp
                                </button>
                                <button
                                    type="button"
                                    onClick={() => window.print()}
                                    className="bg-admin-elevated text-admin-fg px-5 py-2.5 rounded-xl font-bold text-sm flex items-center gap-2 border-none cursor-pointer"
                                >
                                    <Printer size={16} /> Imprimir
                                </button>
                            </div>

                            <div className="bg-admin-surface rounded-2xl border border-admin-border p-6 print:bg-white print:text-black print:border-slate-200">
                                <h2 className="text-lg font-black text-admin-fg print:text-black mb-4">
                                    Resumen de producción
                                </h2>
                                <ul className="space-y-1 mb-6">
                                    {Object.values(result.litersByProduct)
                                        .sort((a, b) => a.name.localeCompare(b.name, 'es'))
                                        .map((row) => (
                                            <li
                                                key={row.productId}
                                                className="text-sm text-admin-fg-secondary print:text-slate-800 font-medium"
                                            >
                                                {formatProductionProductLine(row)}
                                            </li>
                                        ))}
                                </ul>

                                <h3 className="text-base font-bold text-admin-fg print:text-black mb-3">
                                    Lista técnica
                                </h3>
                                <table className="w-full border-collapse text-sm table-fixed mb-2">
                                    <colgroup>
                                        <col />
                                        <col className="w-28" />
                                        <col className="w-16" />
                                    </colgroup>
                                    <thead>
                                        <tr>
                                            <th className="text-left py-1 text-admin-muted text-[10px] uppercase">
                                                Insumo
                                            </th>
                                            <th className="text-right py-1 pr-2 text-admin-muted text-[10px] uppercase">
                                                Cantidad
                                            </th>
                                            <th className="text-right py-1 text-admin-muted text-[10px] uppercase">
                                                Unidad
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {result.byCategory.map((group) => (
                                            <Fragment key={group.category}>
                                                <tr>
                                                    <td
                                                        colSpan={3}
                                                        className="pt-4 pb-1 text-sm font-bold text-admin-accent print:text-slate-700 border-b border-admin-border print:border-slate-200"
                                                    >
                                                        {group.category}
                                                    </td>
                                                </tr>
                                                {group.items.map((item) => (
                                                    <tr
                                                        key={item.ingredientId}
                                                        className="border-t border-admin-border print:border-slate-100"
                                                    >
                                                        <td className="py-1.5 text-admin-fg print:text-slate-800">
                                                            {item.name}
                                                        </td>
                                                        <td className="py-1.5 text-right pr-2 tabular-nums text-admin-fg-secondary print:text-slate-700">
                                                            <div className="flex items-baseline justify-end gap-2">
                                                                {isBottleCategory(item.category) &&
                                                                    item.formatQty > 0 && (
                                                                        <span className="text-[11px] text-admin-muted print:text-admin-muted shrink-0">
                                                                            (
                                                                            {formatBottleCount(
                                                                                item.qty,
                                                                                item.formatQty
                                                                            )}{' '}
                                                                            bot.)
                                                                        </span>
                                                                    )}
                                                                <span>{roundQty(item.qty)}</span>
                                                            </div>
                                                        </td>
                                                        <td className="py-1.5 text-right text-admin-fg-secondary">
                                                            {item.unit}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </Fragment>
                                        ))}
                                    </tbody>
                                </table>

                                <h3 className="text-base font-bold text-admin-fg print:text-black mb-3 mt-8">
                                    Recetas por cóctel
                                </h3>
                                {result.scaledRecipes.map((recipe) => (
                                    <div key={recipe.productId} className="mb-6 last:mb-0">
                                        <h4 className="text-sm font-black text-admin-fg print:text-black mb-3 pb-2 border-b border-admin-border print:border-slate-200">
                                            {recipe.name}
                                            <span className="text-admin-accent print:text-admin-muted font-bold ml-2">
                                                {roundQty(recipe.liters)} L
                                            </span>
                                        </h4>
                                        <table className="w-full border-collapse text-sm table-fixed mb-2">
                                            <colgroup>
                                                <col />
                                                <col className="w-28" />
                                                <col className="w-16" />
                                            </colgroup>
                                            <thead>
                                                <tr>
                                                    <th className="text-left py-1 text-admin-muted text-[10px] uppercase">
                                                        Insumo
                                                    </th>
                                                    <th className="text-right py-1 pr-2 text-admin-muted text-[10px] uppercase">
                                                        Cantidad
                                                    </th>
                                                    <th className="text-right py-1 text-admin-muted text-[10px] uppercase">
                                                        Unidad
                                                    </th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {recipe.items.map((item) => (
                                                    <tr
                                                        key={`${recipe.productId}-${item.ingredientId}`}
                                                        className="border-t border-admin-border print:border-slate-100"
                                                    >
                                                        <td className="py-1.5 text-admin-fg print:text-slate-800">
                                                            {item.name}
                                                        </td>
                                                        <td className="py-1.5 text-right pr-2 tabular-nums text-admin-fg-secondary print:text-slate-700">
                                                            <div className="flex items-baseline justify-end gap-2">
                                                                {isBottleCategory(item.category) &&
                                                                    item.formatQty > 0 && (
                                                                        <span className="text-[11px] text-admin-muted print:text-admin-muted shrink-0">
                                                                            (
                                                                            {formatBottleCount(
                                                                                item.qty,
                                                                                item.formatQty
                                                                            )}{' '}
                                                                            bot.)
                                                                        </span>
                                                                    )}
                                                                <span>{roundQty(item.qty)}</span>
                                                            </div>
                                                        </td>
                                                        <td className="py-1.5 text-right text-admin-fg-secondary">
                                                            {item.unit}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                ))}

                                <div className="pt-4 border-t border-admin-border print:border-slate-200 flex justify-between items-center mt-8">
                                    <span className="text-sm font-bold text-admin-fg-secondary print:text-admin-muted">
                                        Costo estimado total
                                    </span>
                                    <span className="text-xl font-black text-admin-accent print:text-black">
                                        {formatCurrency(result.totalCost)}
                                    </span>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* Modal Insumo */}
            <Modal
                isOpen={ingModal.open}
                onClose={() => setIngModal((p) => ({ ...p, open: false }))}
                title={ingModal.data.id ? 'Editar insumo' : 'Nuevo insumo'}
            >
                <form onSubmit={submitIngredient} className="space-y-4">
                    <div>
                        <label className={labelClass}>Nombre</label>
                        <input
                            required
                            className={inputClass}
                            value={ingModal.data.name}
                            onChange={(e) =>
                                setIngModal((p) => ({ ...p, data: { ...p.data, name: e.target.value } }))
                            }
                        />
                    </div>
                    <div>
                        <label className={labelClass}>Categoría</label>
                        <select
                            className={inputClass}
                            value={ingModal.data.category}
                            onChange={(e) =>
                                setIngModal((p) => ({
                                    ...p,
                                    data: { ...p.data, category: e.target.value as IngredientCategory },
                                }))
                            }
                        >
                            {INGREDIENT_CATEGORIES.map((c) => (
                                <option key={c} value={c}>
                                    {c}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className={labelClass}>Formato (cantidad)</label>
                            <input
                                type="number"
                                min={0.01}
                                step="any"
                                required
                                className={inputClass}
                                value={ingModal.data.format_qty}
                                onChange={(e) =>
                                    setIngModal((p) => ({
                                        ...p,
                                        data: { ...p.data, format_qty: parseFloat(e.target.value) || 0 },
                                    }))
                                }
                            />
                        </div>
                        <div>
                            <label className={labelClass}>Unidad</label>
                            <select
                                className={inputClass}
                                value={ingModal.data.format_unit}
                                onChange={(e) =>
                                    setIngModal((p) => ({
                                        ...p,
                                        data: { ...p.data, format_unit: e.target.value as FormatUnit },
                                    }))
                                }
                            >
                                <option value="ml">ml</option>
                                <option value="g">g</option>
                                <option value="u">u (unidad)</option>
                            </select>
                        </div>
                    </div>
                    <div>
                        <label className={labelClass}>Precio del formato (CLP)</label>
                        <input
                            type="number"
                            min={0}
                            step={1}
                            required
                            className={inputClass}
                            value={ingModal.data.format_price}
                            onChange={(e) =>
                                setIngModal((p) => ({
                                    ...p,
                                    data: { ...p.data, format_price: parseFloat(e.target.value) || 0 },
                                }))
                            }
                        />
                    </div>
                    <div>
                        <label className={labelClass}>Proveedor</label>
                        <input
                            list="ingredient-suppliers-modal"
                            className={inputClass}
                            placeholder="Ej. Distribuidora Dorsal"
                            value={ingModal.data.supplier}
                            onChange={(e) =>
                                setIngModal((p) => ({
                                    ...p,
                                    data: { ...p.data, supplier: e.target.value },
                                }))
                            }
                        />
                        <datalist id="ingredient-suppliers-modal">
                            {supplierOptions.map((s) => (
                                <option key={s} value={s} />
                            ))}
                        </datalist>
                    </div>
                    <label className="flex items-start gap-3 cursor-pointer">
                        <input
                            type="checkbox"
                            className="mt-1 accent-[#E2A049]"
                            checked={ingModal.data.hide_in_production}
                            onChange={(e) =>
                                setIngModal((p) => ({
                                    ...p,
                                    data: { ...p.data, hide_in_production: e.target.checked },
                                }))
                            }
                        />
                        <span>
                            <span className="block text-sm font-bold text-admin-fg">
                                Ocultar en producción
                            </span>
                            <span className="block text-xs text-admin-muted mt-0.5">
                                Sigue en el costeo de recetas, pero no aparece en la lista de producción.
                            </span>
                        </span>
                    </label>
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
                            onClick={() => setIngModal((p) => ({ ...p, open: false }))}
                            className="px-5 py-3 rounded-xl bg-admin-elevated text-admin-fg-secondary font-bold text-sm border-none cursor-pointer"
                        >
                            Cancelar
                        </button>
                    </div>
                </form>
            </Modal>

            {/* Modal Receta */}
            <Modal
                isOpen={recipeModal.open}
                onClose={() => setRecipeModal((p) => ({ ...p, open: false }))}
                title={recipeModal.data.id ? 'Editar receta' : 'Nueva receta'}
            >
                <form onSubmit={submitRecipe} noValidate className="space-y-4">
                    <div>
                        <label className={labelClass}>Producto del catálogo</label>
                        <select
                            required
                            className={inputClass}
                            value={recipeModal.data.product_id}
                            disabled={!!recipeModal.data.id}
                            onChange={(e) =>
                                setRecipeModal((p) => ({
                                    ...p,
                                    data: {
                                        ...p.data,
                                        product_id: e.target.value,
                                        new_product_name:
                                            e.target.value === NEW_PRODUCT_VALUE ? p.data.new_product_name : '',
                                    },
                                }))
                            }
                        >
                            {recipeModal.data.id ? (
                                products
                                    .filter((p) => p.id === recipeModal.data.product_id)
                                    .map((p) => (
                                        <option key={p.id} value={p.id}>
                                            {p.name}
                                            {!p.is_active ? ' (oculto)' : ''}
                                        </option>
                                    ))
                            ) : (
                                <>
                                    <option value={NEW_PRODUCT_VALUE}>+ Crear producto (oculto en catálogo)</option>
                                    {productsWithoutRecipe.map((p) => (
                                        <option key={p.id} value={p.id}>
                                            {p.name}
                                            {!p.is_active ? ' (oculto)' : ''}
                                        </option>
                                    ))}
                                </>
                            )}
                        </select>
                    </div>
                    {!recipeModal.data.id && recipeModal.data.product_id === NEW_PRODUCT_VALUE && (
                        <div className="space-y-4">
                            <div>
                                <label className={labelClass}>Nombre del cóctel</label>
                                <input
                                    className={inputClass}
                                    placeholder="Ej. Mojito de maracuyá"
                                    value={recipeModal.data.new_product_name || ''}
                                    onChange={(e) =>
                                        setRecipeModal((p) => ({
                                            ...p,
                                            data: { ...p.data, new_product_name: e.target.value },
                                        }))
                                    }
                                />
                            </div>
                            <div>
                                <label className={labelClass}>Categoría</label>
                                <select
                                    className={inputClass}
                                    value={recipeModal.data.new_product_category_id || ''}
                                    onChange={(e) =>
                                        setRecipeModal((p) => ({
                                            ...p,
                                            data: { ...p.data, new_product_category_id: e.target.value },
                                        }))
                                    }
                                >
                                    <option value="">— Selecciona —</option>
                                    {categories.map((c) => (
                                        <option key={c.id} value={c.id}>
                                            {c.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <p className="text-admin-muted text-xs">
                                Queda Oculto (sin precios ni foto). Para venderlo: Productos → formatos/precios →
                                Publicado.
                            </p>
                        </div>
                    )}
                    <div>
                        <label className={labelClass}>Base (litros)</label>
                        <input
                            type="number"
                            min={0.1}
                            step="any"
                            required
                            className={inputClass}
                            value={recipeModal.data.base_liters}
                            onChange={(e) =>
                                setRecipeModal((p) => ({
                                    ...p,
                                    data: { ...p.data, base_liters: parseFloat(e.target.value) || 5 },
                                }))
                            }
                        />
                    </div>

                    <div>
                        <div className="flex items-center justify-between mb-2">
                            <label className={labelClass + ' mb-0'}>Insumos (base)</label>
                            <button
                                type="button"
                                onClick={() =>
                                    setRecipeModal((p) => ({
                                        ...p,
                                        data: {
                                            ...p.data,
                                            items: [...p.data.items, { ingredient_id: '', qty_base: 0, applies_to: 'all' }],
                                        },
                                    }))
                                }
                                className="text-xs font-bold text-admin-accent bg-transparent border-none cursor-pointer"
                            >
                                + Línea
                            </button>
                        </div>
                        <div className="space-y-2 max-h-64 overflow-y-auto overflow-x-hidden">
                            {recipeModal.data.items.map((item, idx) => (
                                <div
                                    key={idx}
                                    className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_7rem_7.5rem_2rem] gap-2 items-center"
                                >
                                    <select
                                        className={`${fieldClass} w-full min-w-0`}
                                        value={item.ingredient_id}
                                        onChange={(e) => {
                                            const items = [...recipeModal.data.items];
                                            items[idx] = { ...items[idx], ingredient_id: e.target.value };
                                            setRecipeModal((p) => ({ ...p, data: { ...p.data, items } }));
                                        }}
                                    >
                                        <option value="">Insumo…</option>
                                        {activeIngredients.map((ing) => (
                                            <option key={ing.id} value={ing.id}>
                                                {ing.name} ({ing.format_unit})
                                            </option>
                                        ))}
                                    </select>
                                    <input
                                        type="number"
                                        min={0.01}
                                        step="any"
                                        size={8}
                                        placeholder="Cant."
                                        className={`${fieldClass} w-full min-w-0 max-w-full`}
                                        value={item.qty_base || ''}
                                        onChange={(e) => {
                                            const items = [...recipeModal.data.items];
                                            items[idx] = {
                                                ...items[idx],
                                                qty_base: parseFloat(e.target.value) || 0,
                                            };
                                            setRecipeModal((p) => ({ ...p, data: { ...p.data, items } }));
                                        }}
                                    />
                                    <select
                                        className={`${fieldClass} w-full min-w-0`}
                                        value={item.applies_to || 'all'}
                                        title="A qué canal aplica este insumo"
                                        onChange={(e) => {
                                            const items = [...recipeModal.data.items];
                                            items[idx] = {
                                                ...items[idx],
                                                applies_to: e.target.value as RecipeAppliesTo,
                                            };
                                            setRecipeModal((p) => ({ ...p, data: { ...p.data, items } }));
                                        }}
                                    >
                                        <option value="all">Todos</option>
                                        <option value="disposable">Desechables</option>
                                        <option value="event">Eventos</option>
                                    </select>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setRecipeModal((p) => ({
                                                ...p,
                                                data: {
                                                    ...p.data,
                                                    items: p.data.items.filter((_, i) => i !== idx),
                                                },
                                            }))
                                        }
                                        className="p-2 text-admin-muted hover:text-rose-700 admin-dark:text-rose-300 bg-transparent border-none cursor-pointer"
                                    >
                                        <X size={16} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div>
                        <label className={labelClass}>Notas</label>
                        <textarea
                            className={inputClass}
                            rows={2}
                            value={recipeModal.data.notes}
                            onChange={(e) =>
                                setRecipeModal((p) => ({ ...p, data: { ...p.data, notes: e.target.value } }))
                            }
                        />
                    </div>

                    {recipeError && (
                        <p className="text-rose-700 admin-dark:text-rose-300 text-sm font-bold bg-rose-500/10 border border-rose-500/20 rounded-xl px-4 py-3">
                            {recipeError}
                        </p>
                    )}

                    <div className="flex gap-3 pt-2">
                        <button
                            type="submit"
                            disabled={isPending}
                            className="flex-1 bg-[#E2A049] text-black py-3 rounded-xl font-black text-sm border-none cursor-pointer disabled:opacity-50"
                        >
                            {isPending ? 'Guardando…' : 'Guardar receta'}
                        </button>
                        <button
                            type="button"
                            onClick={() => setRecipeModal((p) => ({ ...p, open: false }))}
                            className="px-5 py-3 rounded-xl bg-admin-elevated text-admin-fg-secondary font-bold text-sm border-none cursor-pointer"
                        >
                            Cancelar
                        </button>
                    </div>
                </form>
            </Modal>
        </div>
    );
}
