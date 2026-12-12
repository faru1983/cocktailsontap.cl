'use client';

import { useState, useTransition, useEffect } from 'react';
import Link from 'next/link';
import { saveCategory, toggleCategoryStatus, saveProduct, toggleProductStatus, toggleProductHideFromRecipes, reorderItems, saveUnit, toggleUnitStatus, uploadImage, deleteImage, updateQuickPrice, listProductImages } from '@/app/actions/admin/productActions';
import Modal from '@/components/admin/Modal';
import CurrencyInput from '@/components/admin/ui/CurrencyInput';
import NumberInput from '@/components/admin/ui/NumberInput';
import { adminTabHref, isUnmodifiedLeftClick, parseAdminTab, replaceAdminTab } from '@/lib/adminTabUrl';
import { 
    GripVertical, 
    Plus, 
    Pencil, 
    Trash2, 
    Check, 
    X, 
    ArrowUpDown, 
    Image as ImageIcon,
    RefreshCw,
    Maximize2,
    Eye,
    EyeOff,
    Tag,
    Layers,
    Package,
    PlusCircle,
    ChevronDown,
    ChevronUp,
    Sparkles
} from 'lucide-react';

type Tab = 'products' | 'categories' | 'gallery' | 'units';
const TAB_IDS = ['products', 'categories', 'gallery', 'units'] as const;
const DEFAULT_TAB: Tab = 'products';

export default function ProductsClient({
    products,
    categories,
    measurementUnits,
    initialTab,
}: {
    products: any[];
    categories: any[];
    measurementUnits: any[];
    initialTab?: string;
}) {
    const [tab, setTabState] = useState<Tab>(() => parseAdminTab(initialTab, TAB_IDS, DEFAULT_TAB));
    const setTab = (next: Tab) => {
        setTabState(next);
        replaceAdminTab(next, DEFAULT_TAB);
    };
    const [isPending, startTransition] = useTransition();
    const [savingId, setSavingId] = useState<string | null>(null);
    const DEFAULT_IMG = '/assets/barril_sin_imagen.webp';

    // ─── Sorting & Data ──────────────────────────────────────────────────────
    const itemsWithIndex = (arr: any[]) => arr.map((item, idx) => ({ ...item, _idx: idx }));
    const [indexedProducts, setIndexedProducts] = useState(itemsWithIndex(products));
    const [indexedCategories, setIndexedCategories] = useState(itemsWithIndex(categories));
    const [indexedUnits, setIndexedUnits] = useState(itemsWithIndex(measurementUnits));
    
    const [sortProd, setSortProd] = useState<{ key: string, dir: 'asc' | 'desc' }>({ key: 'index', dir: 'asc' });
    const [sortCat, setSortCat] = useState<{ key: string, dir: 'asc' | 'desc' }>({ key: 'index', dir: 'asc' });
    const [sortUnit, setSortUnit] = useState<{ key: string, dir: 'asc' | 'desc' }>({ key: 'index', dir: 'asc' });

    useEffect(() => {
        setIndexedProducts(itemsWithIndex(products));
        setIndexedCategories(itemsWithIndex(categories));
        setIndexedUnits(itemsWithIndex(measurementUnits));
    }, [products, categories, measurementUnits]);

    useEffect(() => {
        if (tab === 'gallery') fetchGallery(false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tab]);

    const sortedProducts = [...indexedProducts].sort((a, b) => {
        let valA, valB;
        if (sortProd.key === 'category') {
            valA = a.categories?.name || '';
            valB = b.categories?.name || '';
        } else if (sortProd.key === 'price') {
            valA = a.product_prices?.[0]?.price || 0;
            valB = b.product_prices?.[0]?.price || 0;
        } else if (sortProd.key === 'offer_price') {
            valA = a.product_prices?.[0]?.offer_price || 0;
            valB = b.product_prices?.[0]?.offer_price || 0;
        } else if (sortProd.key === 'index') {
            valA = a._idx;
            valB = b._idx;
        } else {
            valA = a[sortProd.key];
            valB = b[sortProd.key];
        }

        if (valA < valB) return sortProd.dir === 'asc' ? -1 : 1;
        if (valA > valB) return sortProd.dir === 'asc' ? 1 : -1;
        return 0;
    });

    const sortedCategories = [...indexedCategories].sort((a, b) => {
        const valA = sortCat.key === 'index' ? a._idx : a[sortCat.key];
        const valB = sortCat.key === 'index' ? b._idx : b[sortCat.key];
        if (valA < valB) return sortCat.dir === 'asc' ? -1 : 1;
        if (valA > valB) return sortCat.dir === 'asc' ? 1 : -1;
        return 0;
    });

    // ─── Drag & Drop ─────────────────────────────────────────────────────────
    const [dragIndex, setDragIndex] = useState<number | null>(null);

    const onDragStart = (idx: number) => {
        if (sortProd.key !== 'index' && sortProd.key !== 'display_order') {
            return;
        }
        setDragIndex(idx);
    };

    const onDragOver = (e: React.DragEvent, idx: number) => {
        e.preventDefault();
    };

    const onDrop = async (idx: number, type: 'products' | 'categories' | 'measurement_units' | 'product_prices') => {
        if (dragIndex === null || dragIndex === idx) return;
        
        if (type === 'product_prices') {
            const list = [...modalProduct.prices];
            const movedItem = list.splice(dragIndex, 1)[0];
            list.splice(idx, 0, movedItem);
            setModalProduct(prev => ({ ...prev, prices: list }));
            setDragIndex(null);
            return;
        }

        const list = type === 'products' ? [...sortedProducts] : type === 'categories' ? [...sortedCategories] : [...indexedUnits].sort((a,b) => a.display_order - b.display_order);
        const movedItem = list.splice(dragIndex, 1)[0];
        list.splice(idx, 0, movedItem);

        const reordered = list.map((item, i) => ({ ...item, display_order: i + 1 }));
        
        if (type === 'products') setIndexedProducts(reordered.map((it, i) => ({...it, _idx: i})));
        else setIndexedCategories(reordered.map((it, i) => ({...it, _idx: i})));

        startTransition(async () => {
            const updates = reordered.map(item => ({ id: item.id, display_order: item.display_order }));
            await reorderItems(type as any, updates);
        });
        
        setDragIndex(null);
    };

    const toggleSortProd = (key: string) => {
        setSortProd(prev => ({ key, dir: prev.key === key && prev.dir === 'asc' ? 'desc' : 'asc' }));
    }
    const toggleSortCat = (key: string) => {
        setSortCat(prev => ({ key, dir: prev.key === key && prev.dir === 'asc' ? 'desc' : 'asc' }));
    }

    // ─── Modal States ────────────────────────────────────────────────────────
    const [modalCategory, setModalCategory] = useState<{ isOpen: boolean; data: any }>({ isOpen: false, data: null });
    const [modalProduct, setModalProduct] = useState<{ isOpen: boolean; data: any; prices: any[] }>({ isOpen: false, data: null, prices: [] });
    const [pdpSectionOpen, setPdpSectionOpen] = useState(false);
    const [modalUnit, setModalUnit] = useState<{ isOpen: boolean; data: any }>({ isOpen: false, data: null });
    const [modalGallery, setModalGallery] = useState<{ isOpen: boolean; onSelect?: (url: string) => void }>({ isOpen: false });
    const [galleryTarget, setGalleryTarget] = useState<{ index: number | 'product' | null }>({ index: null });

    // ─── Gallery Data ────────────────────────────────────────────────────────
    const [galleryImages, setGalleryImages] = useState<{ name: string; id: string; publicUrl: string }[]>([]);
    const [loadingGallery, setLoadingGallery] = useState(false);
    const [galleryError, setGalleryError] = useState<string | null>(null);
    const [galleryLoadedAt, setGalleryLoadedAt] = useState<number | null>(null);

    const fetchGallery = async (force = false) => {
        const now = Date.now();
        if (!force && galleryImages.length > 0 && galleryLoadedAt && now - galleryLoadedAt < 300000) {
            return;
        }

        setLoadingGallery(true);
        setGalleryError(null);
        try {
            const res = await listProductImages();
            if (!res.success) {
                setGalleryError(res.error || 'No se pudieron listar las imágenes.');
                setGalleryImages([]);
                return;
            }
            setGalleryImages(res.images || []);
            setGalleryLoadedAt(Date.now());
        } catch (err: any) {
            setGalleryError(err?.message || 'No se pudieron listar las imágenes.');
            setGalleryImages([]);
        } finally {
            setLoadingGallery(false);
        }
    };

    const openImageBank = async (onSelect: (url: string) => void, target: number | 'product') => {
        setGalleryTarget({ index: target });
        setModalGallery({ isOpen: true, onSelect });
        await fetchGallery(false);
    };

    const deleteFromGallery = async (name: string) => {
        if (!confirm('¿Eliminar esta imagen permanentemente?')) return;
        setLoadingGallery(true);
        try {
            await deleteImage(name);
            await fetchGallery(true);
        } catch (err: any) {
            alert('Error: ' + err.message);
        } finally {
            setLoadingGallery(false);
        }
    }

    const openCategoryModal = (cat: any = null) => {
        setModalCategory({ 
            isOpen: true, 
            data: cat || { name: '', display_order: 0, is_active: true } 
        });
    }

    const openProductModal = (prod: any = null) => {
        const rawPdp = prod?.pdp_metadata || {};
        const pdp_metadata = {
            headline: rawPdp.headline ?? '',
            commercial_desc: rawPdp.commercial_desc ?? '',
            abv: rawPdp.abv ?? '',
            serving_temperature: rawPdp.serving_temperature ?? '',
            glassware: rawPdp.glassware ?? '',
            garnish: rawPdp.garnish ?? '',
            flavor_profile: {
                sweetness: rawPdp.flavor_profile?.sweetness ?? 3,
                acidity: rawPdp.flavor_profile?.acidity ?? 3,
                intensity: rawPdp.flavor_profile?.intensity ?? 3,
                freshness: rawPdp.flavor_profile?.freshness ?? 3,
            },
            recommended_addon_ids: Array.isArray(rawPdp.recommended_addon_ids) ? rawPdp.recommended_addon_ids : [],
            related_product_ids: Array.isArray(rawPdp.related_product_ids) ? rawPdp.related_product_ids : [],
        };

        setModalProduct({ 
            isOpen: true, 
            data: prod ? { ...prod, pdp_metadata } : { 
                name: '', 
                description: '', 
                image_url: '', 
                display_order: 0, 
                category_id: categories[0]?.id || '', 
                is_active: true, 
                hide_from_recipes: false,
                pdp_metadata,
                variant_config: null,
            },
            prices: prod ? p_normalize(prod.product_prices) : [{ size: '', size_value: 0, unit_id: measurementUnits.find(u => u.abbreviation === 'L')?.id || '', is_disposable: false, price: 0, offer_price: null }]
        });
    }

    const p_normalize = (prices: any[]) => {
        return [...prices].sort((a, b) => (a.display_order || 0) - (b.display_order || 0)).map(p => ({
            ...p,
            size_value: p.size_value || 0,
            unit_id: p.unit_id || measurementUnits.find(u => u.abbreviation === 'L')?.id || '',
            is_disposable: p.is_disposable ?? false,
            is_active: p.is_active ?? true
        }));
    }

    const openUnitModal = (unit: any = null) => {
        setModalUnit({
            isOpen: true,
            data: unit || { name: '', abbreviation: '', display_order: 0, is_active: true }
        });
    }

    // ─── Handlers ────────────────────────────────────────────────────────────
    const submitCategory = async (e: React.FormEvent) => {
        e.preventDefault();
        startTransition(async () => {
            await saveCategory(modalCategory.data);
            setModalCategory({ isOpen: false, data: null });
        });
    }

    const submitProduct = async (e: React.FormEvent) => {
        e.preventDefault();
        startTransition(async () => {
            // Generar el string 'size' heredado para compatibilidad si es necesario, 
            // aunque ahora usaremos los campos estructurados.
            const updatedPrices = modalProduct.prices.map(p => {
                const unitAbbr = measurementUnits.find(u => u.id === p.unit_id)?.abbreviation || 'L';
                return {
                    ...p,
                    size: `${p.size_value}${unitAbbr}${p.is_disposable ? ' desechable' : ''}`
                };
            });
            await saveProduct(modalProduct.data, updatedPrices);
            setModalProduct({ isOpen: false, data: null, prices: [] });
        });
    }

    const submitUnit = async (e: React.FormEvent) => {
        e.preventDefault();
        startTransition(async () => {
            await saveUnit(modalUnit.data);
            setModalUnit({ isOpen: false, data: null });
        });
    }

    const toggleStatus = (id: string, type: 'prod' | 'cat' | 'unit', current: boolean) => {
        startTransition(async () => {
            try {
                if (type === 'cat') await toggleCategoryStatus(id, current);
                else if (type === 'unit') await toggleUnitStatus(id, current);
                else await toggleProductStatus(id, current);
            } catch (err: any) {
                alert(err?.message || 'No se pudo cambiar el estado.');
            }
        });
    }

    const toggleHideFromRecipes = (id: string, current: boolean) => {
        startTransition(async () => {
            try {
                await toggleProductHideFromRecipes(id, !current);
            } catch (err: any) {
                alert(err?.message || 'No se pudo cambiar el recetario.');
            }
        });
    };

    const addPriceRow = () => {
        setModalProduct(prev => ({ 
            ...prev, 
            prices: [...prev.prices, { size: '', size_value: 0, unit_id: measurementUnits.find(u => u.abbreviation === 'L')?.id || '', is_disposable: false, price: 0, offer_price: null, is_active: true }] 
        }));
    }

    const removePriceRow = (index: number) => {
        setModalProduct(prev => ({ ...prev, prices: prev.prices.filter((_, i) => i !== index) }));
    }

    const handleQuickSave = async (priceId: string, field: 'price' | 'offer_price', numValue: number | null) => {
        const resolved = numValue === null ? (field === 'offer_price' ? null : 0) : numValue;
        
        // Find current value in local state to avoid redundant calls
        const product = products.find(p => p.product_prices?.some((pr: any) => pr.id === priceId));
        const currentPrice = product?.product_prices?.find((pr: any) => pr.id === priceId);
        
        // If values match exactly (handling null for offer_price), don't save
        if (currentPrice && currentPrice[field] === resolved) return;

        setSavingId(`${priceId}-${field}`);
        try {
            await updateQuickPrice(priceId, { [field]: resolved });
        } catch (err: any) {
            console.error(err);
            alert('Error al guardar: ' + err.message);
        } finally {
            setSavingId(null);
        }
    };

    const [uploading, setUploading] = useState(false);

    const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>, insideProduct = true) => {
        const file = e.target.files?.[0];
        if (!file) return;
        
        setUploading(true);
        try {
            const formData = new FormData();
            formData.append('file', file);
            
            const { publicUrl } = await uploadImage(formData);
            
            if (insideProduct) {
                if (galleryTarget.index === 'product') {
                    setModalProduct(prev => ({ ...prev, data: { ...prev.data, image_url: publicUrl } }));
                } else if (typeof galleryTarget.index === 'number') {
                    const np = [...modalProduct.prices];
                    np[galleryTarget.index].image_url = publicUrl;
                    setModalProduct(prev => ({ ...prev, prices: np }));
                }
            } else {
                await fetchGallery(true);
            }
        } catch (err: any) {
            alert('Error: ' + err.message);
        } finally {
            setUploading(false);
        }
    };

    const formatPrice = (n: number) => new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'Clp', minimumFractionDigits: 0 }).format(n);

    const otrosCategory = categories.find(c => c.name.toLowerCase() === 'otros');
    const addonsAvailable = indexedProducts.filter(p => p.categories?.name?.toLowerCase() === 'otros' || p.category_id === otrosCategory?.id);
    const otherCocktailsAvailable = indexedProducts.filter(p => 
        (p.categories?.name?.toLowerCase() !== 'otros' && p.category_id !== otrosCategory?.id) &&
        p.id !== modalProduct.data?.id
    );

    return (
        <div className="pb-16 w-full">
            {/* Header Simplified */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
                <div>
                    <h1 className="text-admin-fg text-2xl font-black mb-1 capitalize">
                        {tab === 'products' ? 'Catálogo de Productos' : tab === 'categories' ? 'Categorías' : tab === 'units' ? 'Unidades de Medida' : 'Gestión de Imágenes'}
                    </h1>
                    <p className="text-admin-muted text-sm">
                        Total: {tab === 'products' ? sortedProducts.length : tab === 'categories' ? sortedCategories.length : tab === 'units' ? indexedUnits.length : galleryImages.length} registros
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    {tab !== 'gallery' && (
                        <button 
                            className="bg-[#E2A049] text-black px-5 py-2.5 rounded-xl font-black text-sm flex items-center justify-center gap-2 transition-transform active:scale-95 shadow-lg shadow-[#E2A049]/10"
                            onClick={() => {
                                if (tab === 'products') openProductModal();
                                else if (tab === 'categories') openCategoryModal();
                                else if (tab === 'units') openUnitModal();
                            }}
                        >
                           <Plus size={18} /> {tab === 'products' ? 'Añadir Producto' : tab === 'categories' ? 'Añadir Categoría' : 'Añadir Unidad'}
                        </button>
                    )}
                </div>
            </div>

            {/* Tabs with "Reminders" Style (No icons as requested for categories) */}
            <div className="flex gap-1.5 border-b border-admin-border mb-8 pb-3 overflow-x-auto scrollbar-none">
                {(
                    [
                        { id: 'products' as const, label: 'Productos' },
                        { id: 'categories' as const, label: 'Categorías' },
                        { id: 'units' as const, label: 'Unidades' },
                        { id: 'gallery' as const, label: 'Galería' },
                    ]
                ).map((t) => (
                    <Link
                        key={t.id}
                        href={adminTabHref('/admin/products', t.id, DEFAULT_TAB)}
                        scroll={false}
                        aria-current={tab === t.id ? 'page' : undefined}
                        onClick={(e) => {
                            if (!isUnmodifiedLeftClick(e)) return;
                            e.preventDefault();
                            setTab(t.id);
                        }}
                        className={`px-4 py-2 rounded-lg text-sm font-bold transition-all whitespace-nowrap cursor-pointer no-underline ${
                            tab === t.id ? 'bg-[#E2A049]/10 text-admin-accent' : 'text-admin-muted hover:text-admin-fg-secondary'
                        }`}
                    >
                        {t.label}
                    </Link>
                ))}
            </div>

            {/* Listing Section */}
            <div className="animate-in fade-in duration-500">
                {tab === 'products' && (
                    <>
                        <div className="md:hidden space-y-3">
                            {sortedProducts.map((p, idx) => (
                                <div key={p.id} className="bg-admin-surface rounded-2xl border border-admin-border p-4 flex gap-4 items-center">
                                    <div className="cursor-grab active:cursor-grabbing text-admin-muted"><GripVertical size={16}/></div>
                                    <img src={p.image_url || DEFAULT_IMG} className="w-12 h-12 rounded-xl object-contain bg-admin-elevated/70" alt="" />
                                    <div className="flex-1">
                                        <div className="text-admin-fg font-bold text-sm tracking-tight">{p.name}</div>
                                        <div className="text-[10px] text-admin-accent font-black uppercase tracking-widest">{p.categories?.name}</div>
                                    </div>
                                    <button type="button" onClick={() => toggleStatus(p.id, 'prod', p.is_active)} className={`p-2 rounded-lg ${p.is_active ? 'bg-emerald-500/10 text-emerald-700 admin-dark:text-emerald-300' : 'bg-rose-500/10 text-rose-700 admin-dark:text-rose-300'}`}>
                                        {p.is_active ? <Check size={16}/> : <X size={16}/>}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => toggleHideFromRecipes(p.id, !!p.hide_from_recipes)}
                                        className={`p-2 rounded-lg ${p.hide_from_recipes ? 'bg-[#E2A049]/15 text-admin-accent' : 'bg-admin-elevated text-admin-fg-secondary'}`}
                                        title={p.hide_from_recipes ? 'Oculto en recetas' : 'Ocultar de recetas'}
                                    >
                                        {p.hide_from_recipes ? <EyeOff size={16}/> : <Eye size={16}/>}
                                    </button>
                                    <button onClick={() => openProductModal(p)} className="p-2 bg-admin-elevated text-admin-fg-secondary rounded-lg hover:text-admin-accent"><Pencil size={16}/></button>
                                </div>
                            ))}
                        </div>

                        <div className="hidden md:block bg-admin-surface rounded-2xl border border-admin-border overflow-hidden shadow-2xl">
                            <table className="w-full border-collapse">
                                <thead>
                                    <tr className="bg-white/[0.02]">
                                        <th className="w-10 py-4 px-6 border-b border-admin-border"></th>
                                        <th className="text-left py-4 px-6 text-admin-muted text-[11px] font-bold uppercase tracking-widest border-b border-admin-border cursor-pointer" onClick={() => toggleSortProd('index')}>Posicion</th>
                                        <th className="text-left py-4 px-6 text-admin-muted text-[11px] font-bold uppercase tracking-widest border-b border-admin-border">Imagen</th>
                                        <th className="text-left py-4 px-6 text-admin-muted text-[11px] font-bold uppercase tracking-widest border-b border-admin-border cursor-pointer" onClick={() => toggleSortProd('name')}>Producto</th>
                                        <th className="text-left py-4 px-6 text-admin-muted text-[11px] font-bold uppercase tracking-widest border-b border-admin-border cursor-pointer" onClick={() => toggleSortProd('category')}>Categoría</th>
                                        <th className="hidden lg:table-cell text-left py-4 px-6 text-admin-muted text-[11px] font-bold uppercase tracking-widest border-b border-admin-border cursor-pointer" onClick={() => toggleSortProd('price')}>P. Normal</th>
                                        <th className="hidden lg:table-cell text-left py-4 px-6 text-admin-muted text-[11px] font-bold uppercase tracking-widest border-b border-admin-border cursor-pointer" onClick={() => toggleSortProd('offer_price')}>P. Oferta</th>
                                        <th className="text-left py-4 px-6 text-admin-muted text-[11px] font-bold uppercase tracking-widest border-b border-admin-border cursor-pointer" onClick={() => toggleSortProd('is_active')}>Estado</th>
                                        <th className="text-left py-4 px-6 text-admin-muted text-[11px] font-bold uppercase tracking-widest border-b border-admin-border cursor-pointer" onClick={() => toggleSortProd('hide_from_recipes')}>Recetas</th>
                                        <th className="text-right py-4 px-6 text-admin-muted text-[11px] font-bold uppercase tracking-widest border-b border-admin-border"></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {sortedProducts.map((p, idx) => (
                                        <tr key={p.id} className="border-t border-white/[0.03] hover:bg-white/[0.01] transition-colors group">
                                            <td className="py-4 px-6"><div className="cursor-grab active:cursor-grabbing text-slate-700 hover:text-admin-fg-secondary transition-colors" draggable onDragStart={() => onDragStart(idx)} onDragOver={(e) => onDragOver(e, idx)} onDrop={() => onDrop(idx, 'products')}><GripVertical size={16} /></div></td>
                                            <td className="py-4 px-6 text-admin-muted font-black text-xs opacity-50">#{p._idx + 1}</td>
                                            <td className="py-4 px-6"><img src={p.image_url || DEFAULT_IMG} className="w-10 h-10 rounded-lg object-contain bg-admin-elevated/70 shadow-inner" alt="" /></td>
                                            <td className="py-4 px-6 text-admin-fg font-bold text-sm tracking-tight">{p.name}</td>
                                            <td className="py-4 px-6"><span className="bg-sky-500/10 text-sky-700 admin-dark:text-sky-300 text-[10px] font-black uppercase px-2 py-0.5 rounded-full tracking-widest">{p.categories?.name}</span></td>
                                            <td className="hidden lg:table-cell py-4 px-6">
                                                <div className="flex items-center gap-1 group/input">
                                                    <span className="text-admin-muted text-xs font-bold">$</span>
                                                    <CurrencyInput
                                                        key={`qp-${p.product_prices?.[0]?.id}-${p.product_prices?.[0]?.price ?? 0}`}
                                                        defaultValue={p.product_prices?.[0]?.price ?? 0}
                                                        emptyBehavior="zero"
                                                        commitOnEnter
                                                        className={`bg-transparent border-none p-0 w-24 text-admin-fg-secondary text-sm font-medium focus:ring-0 outline-none hover:bg-admin-elevated rounded px-1 transition-all ${savingId === `${p.product_prices?.[0]?.id}-price` ? 'opacity-30' : ''}`}
                                                        onCommit={(val) => p.product_prices?.[0] && handleQuickSave(p.product_prices[0].id, 'price', val)}
                                                    />
                                                    {savingId === `${p.product_prices?.[0]?.id}-price` && <RefreshCw size={10} className="text-admin-accent animate-spin" />}
                                                </div>
                                            </td>
                                            <td className="hidden lg:table-cell py-4 px-6">
                                                <div className="flex items-center gap-1 group/input">
                                                    <span className="text-admin-muted text-xs font-bold">$</span>
                                                    <CurrencyInput
                                                        key={`qo-${p.product_prices?.[0]?.id}-${p.product_prices?.[0]?.offer_price ?? 'null'}`}
                                                        defaultValue={p.product_prices?.[0]?.offer_price ?? null}
                                                        emptyBehavior="null"
                                                        commitOnEnter
                                                        placeholder="-"
                                                        className={`bg-transparent border-none p-0 w-24 text-emerald-700 admin-dark:text-emerald-300 text-sm font-bold focus:ring-0 outline-none hover:bg-admin-elevated rounded px-1 transition-all ${savingId === `${p.product_prices?.[0]?.id}-offer_price` ? 'opacity-30' : ''}`}
                                                        onCommit={(val) => p.product_prices?.[0] && handleQuickSave(p.product_prices[0].id, 'offer_price', val)}
                                                    />
                                                    {savingId === `${p.product_prices?.[0]?.id}-offer_price` && <RefreshCw size={10} className="text-admin-accent animate-spin" />}
                                                </div>
                                            </td>
                                            <td className="py-4 px-6">
                                                <button onClick={() => toggleStatus(p.id, 'prod', p.is_active)} className={`text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-lg transition-all ${p.is_active ? 'bg-emerald-500/10 text-emerald-700 admin-dark:text-emerald-300 hover:bg-emerald-500/20' : 'bg-rose-500/10 text-rose-700 admin-dark:text-rose-300 hover:bg-rose-500/20'}`}>
                                                    {p.is_active ? 'Publicado' : 'Oculto'}
                                                </button>
                                            </td>
                                            <td className="py-4 px-6">
                                                <button
                                                    type="button"
                                                    onClick={() => toggleHideFromRecipes(p.id, !!p.hide_from_recipes)}
                                                    className={`p-2 rounded-lg border-none cursor-pointer ${p.hide_from_recipes ? 'bg-[#E2A049]/15 text-admin-accent' : 'bg-admin-elevated text-admin-fg-secondary'}`}
                                                    title={p.hide_from_recipes ? 'Oculto en recetas' : 'Ocultar de recetas'}
                                                >
                                                    {p.hide_from_recipes ? <EyeOff size={16}/> : <Eye size={16}/>}
                                                </button>
                                            </td>
                                            <td className="py-4 px-6 text-right">
                                                <button onClick={() => openProductModal(p)} className="p-2 text-admin-muted hover:text-admin-accent transition-colors"><Pencil size={16} /></button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}

                {tab === 'categories' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {sortedCategories.map((c, idx) => (
                            <div key={c.id} className="bg-admin-surface rounded-2xl border border-admin-border p-4 flex gap-4 items-center shadow-xl hover:border-[#E2A049]/20 transition-all group">
                                <div className="cursor-grab active:cursor-grabbing text-admin-muted" draggable onDragStart={() => onDragStart(idx)} onDragOver={(e) => onDragOver(e, idx)} onDrop={() => onDrop(idx, 'categories')}><GripVertical size={16}/></div>
                                <div className="flex-1 min-w-0">
                                    <div className="text-admin-fg font-black text-lg truncate mb-1">{c.name}</div>
                                    <div className="text-[10px] text-admin-muted font-bold uppercase tracking-widest">Orden: {c.display_order}</div>
                                </div>
                                <div className="flex gap-2 shrink-0">
                                    <button onClick={() => toggleStatus(c.id, 'cat', c.is_active)} className={`p-2 rounded-lg ${c.is_active ? 'bg-emerald-500/10 text-emerald-700 admin-dark:text-emerald-300 hover:bg-emerald-500/20' : 'bg-rose-500/10 text-rose-700 admin-dark:text-rose-300 hover:bg-rose-500/20'}`}>
                                        {c.is_active ? <Check size={16}/> : <X size={16}/>}
                                    </button>
                                    <button onClick={() => openCategoryModal(c)} className="p-2 bg-admin-elevated text-admin-fg-secondary rounded-lg hover:text-admin-accent hover:bg-admin-elevated"><Pencil size={16} /></button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {tab === 'gallery' && (
                    <div>
                         <div className="bg-admin-surface rounded-2xl border border-admin-border p-8 mb-8 flex flex-col md:flex-row items-center justify-between gap-6 shadow-2xl">
                            <div className="flex items-center gap-6">
                                <div className="p-4 bg-emerald-500/10 rounded-2xl text-emerald-700 admin-dark:text-emerald-300"><ImageIcon size={32} /></div>
                                <div>
                                    <h3 className="text-admin-fg font-black text-lg tracking-tight">Imágenes en Nube</h3>
                                    <p className="text-admin-muted text-sm">Gestiona el banco de imágenes de productos</p>
                                </div>
                            </div>
                            <div className="flex gap-3">
                                <button onClick={() => fetchGallery(true)} className="p-3 bg-admin-elevated text-admin-fg-secondary hover:text-admin-fg rounded-xl transition-all" title="Refrescar"><RefreshCw size={20} className={loadingGallery ? 'animate-spin' : ''}/></button>
                                <label className="bg-emerald-500 text-emerald-950 px-6 py-3 rounded-xl font-black text-sm cursor-pointer active:scale-95 transition-transform flex items-center gap-2 shadow-lg shadow-emerald-500/10">
                                    <PlusCircle size={18}/> Subir Imagen
                                    <input type="file" className="hidden" onChange={(e) => handleUpload(e, false)} />
                                </label>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
                            {galleryImages.map(img => {
                                return (
                                    <div key={img.id} className="bg-admin-surface rounded-xl border border-admin-border overflow-hidden shadow-lg group relative">
                                        <img src={img.publicUrl} className="w-full h-32 object-contain bg-admin-elevated/70" alt="" />
                                        <div className="p-3 flex justify-between items-center bg-admin-elevated/70">
                                            <span className="text-[9px] text-admin-muted font-bold truncate flex-1 pr-2">{img.name}</span>
                                            <button onClick={() => deleteFromGallery(img.name)} className="text-rose-500 p-1 hover:bg-rose-500/10 rounded-lg transition-colors"><Trash2 size={12}/></button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {tab === 'units' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {[...indexedUnits].sort((a,b) => a.display_order - b.display_order).map((u, idx) => (
                            <div key={u.id} className="bg-admin-surface rounded-2xl border border-admin-border p-4 flex gap-4 items-center shadow-xl hover:border-[#E2A049]/20 transition-all group">
                                <div className="cursor-grab active:cursor-grabbing text-admin-muted" draggable onDragStart={() => onDragStart(idx)} onDragOver={(e) => onDragOver(e, idx)} onDrop={() => onDrop(idx, 'measurement_units')}><GripVertical size={16}/></div>
                                <div className="flex-1 min-w-0">
                                    <div className="text-admin-fg font-black text-lg truncate mb-1">{u.name} <span className="text-xs text-admin-accent opacity-70">({u.abbreviation})</span></div>
                                    <div className="text-[10px] text-admin-muted font-bold uppercase tracking-widest">Orden: {u.display_order}</div>
                                </div>
                                <div className="flex gap-2 shrink-0">
                                    <button onClick={() => toggleStatus(u.id, 'unit', u.is_active)} className={`p-2 rounded-lg ${u.is_active ? 'bg-emerald-500/10 text-emerald-700 admin-dark:text-emerald-300 hover:bg-emerald-500/20' : 'bg-rose-500/10 text-rose-700 admin-dark:text-rose-300 hover:bg-rose-500/20'}`}>
                                        {u.is_active ? <Check size={16}/> : <X size={16}/>}
                                    </button>
                                    <button onClick={() => openUnitModal(u)} className="p-2 bg-admin-elevated text-admin-fg-secondary rounded-lg hover:text-admin-accent hover:bg-admin-elevated"><Pencil size={16} /></button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* MODALS REFACTORED */}
            <Modal isOpen={modalCategory.isOpen} onClose={() => setModalCategory({ isOpen: false, data: null })} title={modalCategory.data?.id ? 'Editar Categoría' : 'Nueva Categoría'}>
                <form onSubmit={submitCategory} className="space-y-6 px-1">
                    <div>
                        <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-3">Nombre Público</label>
                        <input className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-3.5 text-admin-fg outline-none focus:border-[#E2A049] transition-colors" value={modalCategory.data?.name || ''} onChange={e => setModalCategory({ ...modalCategory, data: { ...modalCategory.data, name: e.target.value } })} placeholder="Ej: Barriles 5 Litros" required />
                    </div>
                    <button type="submit" disabled={isPending} className="w-full py-4 bg-[#E2A049] text-black rounded-2xl font-black text-sm active:scale-95 transition-transform flex items-center justify-center gap-2">
                        {isPending ? <RefreshCw className="animate-spin" size={18}/> : <Check size={18}/>}
                        {isPending ? 'Guardando...' : 'Guardar Categoría'}
                    </button>
                </form>
            </Modal>

            <Modal isOpen={modalProduct.isOpen} onClose={() => setModalProduct({ isOpen: false, data: null, prices: [] })} title={modalProduct.data?.id ? 'Ficha de Producto' : 'Nuevo Producto'} maxWidth="840px">
                <form onSubmit={submitProduct} className="space-y-6 max-h-[70vh] overflow-y-auto px-1 pr-3 scrollbar-thin scrollbar-thumb-white/10">
                    <div className="grid grid-cols-2 gap-4">
                        <div className="col-span-2 sm:col-span-1">
                            <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-2">Denominación</label>
                            <input className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-3 text-admin-fg text-sm outline-none focus:border-[#E2A049]" value={modalProduct.data?.name || ''} onChange={e => setModalProduct({ ...modalProduct, data: { ...modalProduct.data, name: e.target.value } })} required />
                        </div>
                        <div className="col-span-2 sm:col-span-1">
                            <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-2">Clasificación</label>
                            <select className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-3 text-admin-fg text-sm outline-none focus:border-[#E2A049] appearance-none" value={modalProduct.data?.category_id || ''} onChange={e => setModalProduct({ ...modalProduct, data: { ...modalProduct.data, category_id: e.target.value } })} required>
                                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                            </select>
                        </div>
                    </div>

                    <div className="p-6 bg-admin-elevated/70 border border-admin-border rounded-2xl flex items-center gap-6">
                        <img src={modalProduct.data?.image_url || DEFAULT_IMG} className="w-20 h-20 rounded-2xl object-contain bg-black shadow-2xl border-2 border-admin-border" alt="" />
                        <div className="flex flex-col gap-2">
                             <button type="button" onClick={() => {
                                openImageBank(
                                    (url) => setModalProduct((prev) => ({ ...prev, data: { ...prev.data, image_url: url } })),
                                    'product'
                                );
                             }} className="text-sky-700 admin-dark:text-sky-300 text-xs font-black uppercase flex items-center gap-2 hover:text-admin-fg transition-colors"><Layers size={14}/> Explorar Galería</button>
                             <div className="flex gap-4">
                                <label className="text-admin-accent text-[10px] font-black uppercase cursor-pointer hover:underline"><PlusCircle size={12} className="inline mr-1"/> Subir
                                    <input type="file" className="hidden" onChange={(e) => { setGalleryTarget({ index: 'product' }); handleUpload(e, true); }} />
                                </label>
                                <button type="button" onClick={() => setModalProduct({ ...modalProduct, data: { ...modalProduct.data, image_url: '' } })} className="text-rose-500 text-[10px] font-black uppercase hover:underline">Eliminar</button>
                             </div>
                        </div>
                    </div>

                    <div>
                        <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-2">Descripción Detallada (Ingredientes)</label>
                        <textarea className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-3 text-admin-fg text-sm outline-none focus:border-[#E2A049] resize-none h-24" value={modalProduct.data?.description || ''} onChange={e => setModalProduct({ ...modalProduct, data: { ...modalProduct.data, description: e.target.value } })} />
                    </div>

                    <label className="flex items-start gap-3 cursor-pointer">
                        <input
                            type="checkbox"
                            className="mt-1 accent-[#E2A049]"
                            checked={!!modalProduct.data?.hide_from_recipes}
                            onChange={(e) =>
                                setModalProduct({
                                    ...modalProduct,
                                    data: { ...modalProduct.data, hide_from_recipes: e.target.checked },
                                })
                            }
                        />
                        <span>
                            <span className="block text-sm font-bold text-admin-fg">Ocultar de recetas</span>
                            <span className="block text-xs text-admin-muted mt-0.5">
                                Sigue en el catálogo de venta, pero no pide receta en Recetario.
                            </span>
                        </span>
                    </label>

                    {/* Sección PDP E-commerce / Barril 5L */}
                    <div className="pt-4 border-t border-admin-border">
                        <button
                            type="button"
                            onClick={() => setPdpSectionOpen(prev => !prev)}
                            className="w-full flex items-center justify-between p-3.5 bg-admin-elevated/70 hover:bg-admin-elevated/70 border border-admin-border rounded-xl text-left transition-colors cursor-pointer group"
                        >
                            <div className="flex items-center gap-2.5">
                                <div className="p-1.5 rounded-lg bg-[#E2A049]/10 text-admin-accent">
                                    <Sparkles size={16} />
                                </div>
                                <div>
                                    <span className="text-admin-fg text-xs font-black uppercase tracking-wider block">
                                        Ficha E-commerce / Barriles 5L (Página de Detalle)
                                    </span>
                                    <span className="text-[11px] text-admin-fg-secondary block mt-0.5">
                                        Subtítulo comercial, notas de cata, maridaje y complementos recomendados
                                    </span>
                                </div>
                            </div>
                            <div className="text-admin-fg-secondary group-hover:text-admin-fg transition-colors">
                                {pdpSectionOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                            </div>
                        </button>

                        {pdpSectionOpen && (
                            <div className="mt-4 space-y-4 p-4 bg-admin-elevated/70 rounded-2xl border border-admin-border">
                                {/* Subtítulo / Headline */}
                                <div>
                                    <label className="block text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest mb-1.5">
                                        Subtítulo / Headline Comercial
                                    </label>
                                    <input
                                        type="text"
                                        className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-2.5 text-admin-fg text-xs outline-none focus:border-[#E2A049]"
                                        placeholder="Ej: El cóctel cubano por excelencia con menta fresca, ron blanco y limón sutil."
                                        value={modalProduct.data?.pdp_metadata?.headline || ''}
                                        onChange={e => {
                                            const pdp = { ...(modalProduct.data?.pdp_metadata || {}), headline: e.target.value };
                                            setModalProduct({ ...modalProduct, data: { ...modalProduct.data, pdp_metadata: pdp } });
                                        }}
                                    />
                                </div>

                                {/* Descripción Comercial Extensa */}
                                <div>
                                    <label className="block text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest mb-1.5">
                                        Descripción Comercial y Notas de Cata
                                    </label>
                                    <textarea
                                        className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-2.5 text-admin-fg text-xs outline-none focus:border-[#E2A049] resize-none h-24"
                                        placeholder="Descripción seductora para la ficha técnica del cóctel..."
                                        value={modalProduct.data?.pdp_metadata?.commercial_desc || ''}
                                        onChange={e => {
                                            const pdp = { ...(modalProduct.data?.pdp_metadata || {}), commercial_desc: e.target.value };
                                            setModalProduct({ ...modalProduct, data: { ...modalProduct.data, pdp_metadata: pdp } });
                                        }}
                                    />
                                </div>

                                {/* Grid 4 especificaciones técnicas */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest mb-1">
                                            Graduación Alcohólica (ABV)
                                        </label>
                                        <input
                                            type="text"
                                            className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-2 text-admin-fg text-xs outline-none focus:border-[#E2A049]"
                                            placeholder="Ej: 12.5% Vol."
                                            value={modalProduct.data?.pdp_metadata?.abv || ''}
                                            onChange={e => {
                                                const pdp = { ...(modalProduct.data?.pdp_metadata || {}), abv: e.target.value };
                                                setModalProduct({ ...modalProduct, data: { ...modalProduct.data, pdp_metadata: pdp } });
                                            }}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest mb-1">
                                            Temperatura de Servicio
                                        </label>
                                        <input
                                            type="text"
                                            className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-2 text-admin-fg text-xs outline-none focus:border-[#E2A049]"
                                            placeholder="Ej: 2°C a 4°C"
                                            value={modalProduct.data?.pdp_metadata?.serving_temperature || ''}
                                            onChange={e => {
                                                const pdp = { ...(modalProduct.data?.pdp_metadata || {}), serving_temperature: e.target.value };
                                                setModalProduct({ ...modalProduct, data: { ...modalProduct.data, pdp_metadata: pdp } });
                                            }}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest mb-1">
                                            Vaso & Cristalería Recomendada
                                        </label>
                                        <input
                                            type="text"
                                            className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-2 text-admin-fg text-xs outline-none focus:border-[#E2A049]"
                                            placeholder="Ej: Vaso largo (Highball / Collins)"
                                            value={modalProduct.data?.pdp_metadata?.glassware || ''}
                                            onChange={e => {
                                                const pdp = { ...(modalProduct.data?.pdp_metadata || {}), glassware: e.target.value };
                                                setModalProduct({ ...modalProduct, data: { ...modalProduct.data, pdp_metadata: pdp } });
                                            }}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest mb-1">
                                            Decoración / Garnish Sugerido
                                        </label>
                                        <input
                                            type="text"
                                            className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-2 text-admin-fg text-xs outline-none focus:border-[#E2A049]"
                                            placeholder="Ej: Penacho de menta y rodaja de limón"
                                            value={modalProduct.data?.pdp_metadata?.garnish || ''}
                                            onChange={e => {
                                                const pdp = { ...(modalProduct.data?.pdp_metadata || {}), garnish: e.target.value };
                                                setModalProduct({ ...modalProduct, data: { ...modalProduct.data, pdp_metadata: pdp } });
                                            }}
                                        />
                                    </div>
                                </div>

                                {/* Perfil de Sabor (Sliders 1-5) */}
                                <div className="pt-2">
                                    <label className="block text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest mb-2.5">
                                        Perfil de Sabor (Escala 1 a 5)
                                    </label>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-admin-elevated/70 p-3 rounded-xl border border-admin-border">
                                        {([
                                            { key: 'sweetness', label: 'Dulzor' },
                                            { key: 'acidity', label: 'Acidez / Cítrico' },
                                            { key: 'intensity', label: 'Alcohol / Intensidad' },
                                            { key: 'freshness', label: 'Frescura' },
                                        ] as const).map(({ key, label }) => {
                                            const val = modalProduct.data?.pdp_metadata?.flavor_profile?.[key] ?? 3;
                                            return (
                                                <div key={key} className="space-y-1">
                                                    <div className="flex justify-between items-center text-[10px]">
                                                        <span className="text-admin-fg-secondary font-bold">{label}</span>
                                                        <span className="text-admin-accent font-black">{val}/5</span>
                                                    </div>
                                                    <input
                                                        type="range"
                                                        min="1"
                                                        max="5"
                                                        step="1"
                                                        value={val}
                                                        className="w-full accent-[#E2A049] cursor-pointer"
                                                        onChange={e => {
                                                            const num = parseInt(e.target.value, 10);
                                                            const currentFp = modalProduct.data?.pdp_metadata?.flavor_profile || {};
                                                            const pdp = {
                                                                ...(modalProduct.data?.pdp_metadata || {}),
                                                                flavor_profile: { ...currentFp, [key]: num }
                                                            };
                                                            setModalProduct({ ...modalProduct, data: { ...modalProduct.data, pdp_metadata: pdp } });
                                                        }}
                                                    />
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* Complementos Recomendados (Categoría 'Otros') */}
                                <div className="pt-2">
                                    <label className="block text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest mb-1.5">
                                        Complementos Recomendados (Arma tu experiencia completa)
                                    </label>
                                    <p className="text-[11px] text-admin-muted mb-2.5">
                                        Selecciona los hielos, decoraciones o bombillas que se sugerirán al cliente para este cóctel:
                                    </p>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto p-2 bg-admin-elevated/70 rounded-xl border border-admin-border">
                                        {addonsAvailable.map(addon => {
                                            const currentAddonIds: string[] = modalProduct.data?.pdp_metadata?.recommended_addon_ids || [];
                                            const isChecked = currentAddonIds.includes(addon.id);
                                            return (
                                                <label
                                                    key={addon.id}
                                                    className={`flex items-center gap-2.5 p-2 rounded-lg cursor-pointer text-xs transition-colors ${
                                                        isChecked ? 'bg-admin-accent-soft text-admin-fg font-bold' : 'text-admin-fg-secondary hover:bg-admin-elevated'
                                                    }`}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        className="accent-[#E2A049]"
                                                        checked={isChecked}
                                                        onChange={e => {
                                                            const next = e.target.checked
                                                                ? [...currentAddonIds, addon.id]
                                                                : currentAddonIds.filter((id: string) => id !== addon.id);
                                                            const pdp = { ...(modalProduct.data?.pdp_metadata || {}), recommended_addon_ids: next };
                                                            setModalProduct({ ...modalProduct, data: { ...modalProduct.data, pdp_metadata: pdp } });
                                                        }}
                                                    />
                                                    <span className="truncate">{addon.name}</span>
                                                </label>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* Cócteles Relacionados ('También te podría gustar') */}
                                <div className="pt-2">
                                    <label className="block text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest mb-1.5">
                                        Cócteles Relacionados (También te podría gustar)
                                    </label>
                                    <p className="text-[11px] text-admin-muted mb-2.5">
                                        Elige qué otros cócteles destacar al pie de la página de este producto:
                                    </p>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto p-2 bg-admin-elevated/70 rounded-xl border border-admin-border">
                                        {otherCocktailsAvailable.map(cocktail => {
                                            const currentRelIds: string[] = modalProduct.data?.pdp_metadata?.related_product_ids || [];
                                            const isChecked = currentRelIds.includes(cocktail.id);
                                            return (
                                                <label
                                                    key={cocktail.id}
                                                    className={`flex items-center gap-2.5 p-2 rounded-lg cursor-pointer text-xs transition-colors ${
                                                        isChecked ? 'bg-admin-accent-soft text-admin-fg font-bold' : 'text-admin-fg-secondary hover:bg-admin-elevated'
                                                    }`}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        className="accent-[#E2A049]"
                                                        checked={isChecked}
                                                        onChange={e => {
                                                            const next = e.target.checked
                                                                ? [...currentRelIds, cocktail.id]
                                                                : currentRelIds.filter((id: string) => id !== cocktail.id);
                                                            const pdp = { ...(modalProduct.data?.pdp_metadata || {}), related_product_ids: next };
                                                            setModalProduct({ ...modalProduct, data: { ...modalProduct.data, pdp_metadata: pdp } });
                                                        }}
                                                    />
                                                    <span className="truncate">{cocktail.name}</span>
                                                </label>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="pt-4 border-t border-admin-border space-y-3">
                        <div className="flex items-center justify-between px-1">
                            <div>
                                <h4 className="text-admin-fg text-xs font-black uppercase tracking-widest">Variantes / Mezclador</h4>
                                <p className="text-[10px] text-admin-fg-secondary">Opcional (ej. bebida en combinados o tónica en Gin Tonic)</p>
                            </div>
                            <label className="flex items-center gap-2 text-xs text-admin-fg-secondary cursor-pointer">
                                <input
                                    type="checkbox"
                                    className="accent-[#E2A049] w-4 h-4"
                                    checked={Boolean(modalProduct.data?.variant_config?.options?.length)}
                                    onChange={(e) => {
                                        if (e.target.checked) {
                                            setModalProduct({
                                                ...modalProduct,
                                                data: {
                                                    ...modalProduct.data,
                                                    variant_config: {
                                                        label: 'Elige tu bebida',
                                                        default: 'Coca Original',
                                                        options: ['Coca Original', 'Coca Zero', 'Sprite', 'Sprite Zero'],
                                                    },
                                                },
                                            });
                                        } else {
                                            setModalProduct({
                                                ...modalProduct,
                                                data: { ...modalProduct.data, variant_config: null },
                                            });
                                        }
                                    }}
                                />
                                <span>Habilitar</span>
                            </label>
                        </div>

                        {modalProduct.data?.variant_config && (
                            <div className="bg-admin-elevated/70 p-4 rounded-xl border border-admin-border space-y-3">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-[10px] font-bold uppercase tracking-wider text-admin-fg-secondary mb-1">Etiqueta del selector</label>
                                        <input
                                            type="text"
                                            className="w-full bg-admin-elevated/70 border border-admin-border rounded-lg px-3 py-2 text-xs text-admin-fg outline-none focus:border-[#E2A049]"
                                            value={modalProduct.data.variant_config.label || ''}
                                            onChange={(e) =>
                                                setModalProduct({
                                                    ...modalProduct,
                                                    data: {
                                                        ...modalProduct.data,
                                                        variant_config: { ...modalProduct.data.variant_config, label: e.target.value },
                                                    },
                                                })
                                            }
                                            placeholder="Ej. Elige tu bebida"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-bold uppercase tracking-wider text-admin-fg-secondary mb-1">Opción por defecto</label>
                                        <select
                                            className="w-full bg-admin-elevated/70 border border-admin-border rounded-lg px-3 py-2 text-xs text-admin-fg outline-none focus:border-[#E2A049]"
                                            value={modalProduct.data.variant_config.default || ''}
                                            onChange={(e) =>
                                                setModalProduct({
                                                    ...modalProduct,
                                                    data: {
                                                        ...modalProduct.data,
                                                        variant_config: { ...modalProduct.data.variant_config, default: e.target.value },
                                                    },
                                                })
                                            }
                                        >
                                            {(modalProduct.data.variant_config.options || []).map((opt: string) => (
                                                <option key={opt} value={opt}>{opt}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-[10px] font-bold uppercase tracking-wider text-admin-fg-secondary mb-1">Opciones (separadas por coma)</label>
                                    <input
                                        type="text"
                                        className="w-full bg-admin-elevated/70 border border-admin-border rounded-lg px-3 py-2 text-xs text-admin-fg outline-none focus:border-[#E2A049]"
                                        value={(modalProduct.data.variant_config.options || []).join(', ')}
                                        onChange={(e) => {
                                            const opts = e.target.value
                                                .split(',')
                                                .map((s) => s.trim())
                                                .filter(Boolean);
                                            const currentDef = modalProduct.data.variant_config.default;
                                            setModalProduct({
                                                ...modalProduct,
                                                data: {
                                                    ...modalProduct.data,
                                                    variant_config: {
                                                        ...modalProduct.data.variant_config,
                                                        options: opts,
                                                        default: opts.includes(currentDef) ? currentDef : (opts[0] || ''),
                                                    },
                                                },
                                            });
                                        }}
                                        placeholder="Coca Original, Coca Zero, Sprite, Sprite Zero"
                                    />
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="pt-4 border-t border-admin-border">
                        <div className="flex justify-between items-center mb-4 px-1">
                            <h4 className="text-admin-fg text-xs font-black uppercase tracking-widest">Esquema de Precios</h4>
                            <button type="button" onClick={addPriceRow} className="text-admin-accent text-[10px] font-black uppercase hover:scale-105 transition-transform flex items-center gap-1"><PlusCircle size={12}/> Agregar Formato</button>
                        </div>
                        <div className="space-y-3">
                            {modalProduct.prices.map((p: any, i: number) => (
                                <div 
                                    key={i} 
                                    className={`flex flex-col gap-3 bg-admin-elevated/70 p-4 rounded-xl border border-admin-border relative group transition-opacity ${!p.is_active ? 'opacity-60 grayscale-[0.5]' : ''}`}
                                    onDragOver={(e) => onDragOver(e, i)}
                                    onDrop={() => onDrop(i, 'product_prices')}
                                >
                                    <div className="flex items-center gap-2">
                                        <div 
                                            className="cursor-grab active:cursor-grabbing text-slate-700 hover:text-admin-muted pr-1"
                                            draggable
                                            onDragStart={() => setDragIndex(i)}
                                        >
                                            <GripVertical size={16} />
                                        </div>
                                        <div className="flex-1 flex gap-2">
                                            <NumberInput
                                                mode="decimal"
                                                min={0}
                                                emptyZero
                                                className="w-20 bg-admin-elevated/70 border border-admin-border rounded-lg px-2 py-2 text-xs text-admin-fg outline-none focus:border-[#E2A049]"
                                                value={p.size_value ?? 0}
                                                onValueChange={(v) => {
                                                    const np = [...modalProduct.prices];
                                                    np[i].size_value = v ?? 0;
                                                    setModalProduct({ ...modalProduct, prices: np });
                                                }}
                                                placeholder="Cant."
                                                required
                                            />
                                            <select 
                                                className="flex-1 bg-admin-elevated/70 border border-admin-border rounded-lg px-2 py-2 text-[11px] font-bold text-admin-fg outline-none focus:border-[#E2A049] appearance-none" 
                                                value={p.unit_id} 
                                                onChange={e => { 
                                                    const np = [...modalProduct.prices]; 
                                                    np[i].unit_id = e.target.value; 
                                                    setModalProduct({ ...modalProduct, prices: np }) 
                                                }} 
                                                required
                                            >
                                                {measurementUnits.map(unit => (
                                                    <option key={unit.id} value={unit.id}>{unit.name} ({unit.abbreviation})</option>
                                                ))}
                                            </select>
                                        </div>
                                        <button 
                                            type="button" 
                                            onClick={() => {
                                                const np = [...modalProduct.prices];
                                                np[i].is_disposable = !np[i].is_disposable;
                                                setModalProduct({ ...modalProduct, prices: np });
                                            }}
                                            className={`px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${p.is_disposable ? 'bg-[#E2A049] text-black' : 'bg-admin-elevated text-admin-muted'}`}
                                        >
                                            Desechable
                                        </button>
                                        <div className="flex gap-1 bg-admin-elevated/70 p-1 rounded-lg">
                                            <button 
                                                type="button" 
                                                onClick={() => {
                                                    const np = [...modalProduct.prices];
                                                    np[i].is_active = !np[i].is_active;
                                                    setModalProduct({ ...modalProduct, prices: np });
                                                }}
                                                className={`p-1.5 rounded-md transition-all ${p.is_active ? 'bg-emerald-500/20 text-emerald-700 admin-dark:text-emerald-300' : 'text-admin-muted hover:text-rose-700 admin-dark:text-rose-300'}`}
                                                title={p.is_active ? 'Formato Activo' : 'Formato Inactivo'}
                                            >
                                                {p.is_active ? <Check size={14}/> : <X size={14}/>}
                                            </button>
                                            <button type="button" onClick={() => removePriceRow(i)} className="text-admin-muted hover:text-rose-500 p-1.5 transition-colors"><Trash2 size={14}/></button>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-2 gap-3 pl-7">
                                        <div className="flex items-center gap-3 bg-admin-elevated/70 p-2 rounded-lg border border-admin-border">
                                            <div className="w-10 h-10 rounded-lg bg-black flex-shrink-0 overflow-hidden border border-admin-border group-hover:border-[#E2A049]/30 transition-colors">
                                                {p.image_url ? (
                                                    <img src={p.image_url} className="w-full h-full object-contain" alt="" />
                                                ) : (
                                                    <div className="w-full h-full flex items-center justify-center text-slate-700 bg-admin-elevated">
                                                        <ImageIcon size={14}/>
                                                    </div>
                                                )}
                                            </div>
                                            <div className="flex flex-col gap-1">
                                                <button 
                                                    type="button" 
                                                    onClick={() => {
                                                        openImageBank((url) => {
                                                            const np = [...modalProduct.prices];
                                                            np[i].image_url = url;
                                                            setModalProduct(prev => ({ ...prev, prices: np }));
                                                        }, i);
                                                    }}
                                                    className="text-sky-700 admin-dark:text-sky-300 text-[9px] font-black uppercase hover:text-admin-fg transition-colors flex items-center gap-1"
                                                >
                                                    <Layers size={10}/> Galería
                                                </button>
                                                <div className="flex gap-2">
                                                    <label className="text-admin-accent text-[9px] font-black uppercase cursor-pointer hover:underline">
                                                        <PlusCircle size={10} className="inline mr-1"/> Subir
                                                        <input type="file" className="hidden" onChange={(e) => { setGalleryTarget({ index: i }); handleUpload(e, true); }} />
                                                    </label>
                                                    {p.image_url && (
                                                        <button 
                                                            type="button" 
                                                            onClick={() => {
                                                                const np = [...modalProduct.prices];
                                                                np[i].image_url = null;
                                                                setModalProduct(prev => ({ ...prev, prices: np }));
                                                            }}
                                                            className="text-rose-500 text-[9px] font-black uppercase hover:underline"
                                                        >
                                                            Limpiar
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-2 gap-2">
                                            <div>
                                                <label className="block text-[9px] text-admin-muted font-bold uppercase mb-1">Precio Normal</label>
                                                <CurrencyInput
                                                    className="w-full bg-admin-elevated/70 border border-admin-border rounded-lg px-2 py-2 text-xs text-admin-fg"
                                                    value={p.price ?? 0}
                                                    emptyZero
                                                    emptyBehavior="zero"
                                                    onValueChange={(v) => {
                                                        const np = [...modalProduct.prices];
                                                        np[i].price = v ?? 0;
                                                        setModalProduct({ ...modalProduct, prices: np });
                                                    }}
                                                    placeholder="Precio"
                                                    required
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-[9px] text-admin-muted font-bold uppercase mb-1">Precio Oferta</label>
                                                <CurrencyInput
                                                    className="w-full bg-admin-elevated/70 border border-admin-border rounded-lg px-2 py-2 text-xs text-emerald-700 admin-dark:text-emerald-300"
                                                    value={p.offer_price ?? null}
                                                    emptyBehavior="null"
                                                    onValueChange={(v) => {
                                                        const np = [...modalProduct.prices];
                                                        np[i].offer_price = v;
                                                        setModalProduct({ ...modalProduct, prices: np });
                                                    }}
                                                    placeholder="Oferta"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    <button type="submit" disabled={isPending} className="w-full py-4 mt-6 bg-[#E2A049] text-black rounded-2xl font-black text-sm active:scale-95 transition-transform flex items-center justify-center gap-2">
                        {isPending ? <RefreshCw className="animate-spin" size={18}/> : <Check size={18}/>}
                        {isPending ? 'Procesando...' : 'Guardar Ficha'}
                    </button>
                </form>
            </Modal>
 
            <Modal isOpen={modalUnit.isOpen} onClose={() => setModalUnit({ isOpen: false, data: null })} title={modalUnit.data?.id ? 'Editar Unidad' : 'Nueva Unidad'}>
                <form onSubmit={submitUnit} className="space-y-6 px-1">
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-3">Nombre</label>
                            <input className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-3.5 text-admin-fg outline-none focus:border-[#E2A049] transition-colors" value={modalUnit.data?.name || ''} onChange={e => setModalUnit({ ...modalUnit, data: { ...modalUnit.data, name: e.target.value } })} placeholder="Ej: Litros" required />
                        </div>
                        <div>
                            <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-3">Abreviación</label>
                            <input className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-3.5 text-admin-fg outline-none focus:border-[#E2A049] transition-colors" value={modalUnit.data?.abbreviation || ''} onChange={e => setModalUnit({ ...modalUnit, data: { ...modalUnit.data, abbreviation: e.target.value } })} placeholder="Ej: L" required />
                        </div>
                    </div>
                    <button type="submit" disabled={isPending} className="w-full py-4 bg-[#E2A049] text-black rounded-2xl font-black text-sm active:scale-95 transition-transform flex items-center justify-center gap-2">
                        {isPending ? <RefreshCw className="animate-spin" size={18}/> : <Check size={18}/>}
                        {isPending ? 'Guardando...' : 'Guardar Unidad'}
                    </button>
                </form>
            </Modal>

            <Modal isOpen={modalGallery.isOpen} onClose={() => setModalGallery({ isOpen: false })} title="Banco de Imágenes">
                {loadingGallery && (
                    <p className="text-admin-muted text-sm text-center py-8">Cargando imágenes…</p>
                )}
                {!loadingGallery && galleryError && (
                    <p className="text-rose-700 admin-dark:text-rose-300 text-sm text-center py-8">{galleryError}</p>
                )}
                {!loadingGallery && !galleryError && galleryImages.length === 0 && (
                    <p className="text-admin-muted text-sm text-center py-8">No hay imágenes en el banco. Súbelas desde Galería o con Subir.</p>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 overflow-y-auto max-h-[400px] p-1 pr-3 scrollbar-thin scrollbar-thumb-white/10">
                    {galleryImages.map(img => {
                        return (
                            <div key={img.id} className="relative group cursor-pointer" onClick={() => { if (modalGallery.onSelect) modalGallery.onSelect(img.publicUrl); setModalGallery({ isOpen: false }); }}>
                                <img src={img.publicUrl} className="w-full h-24 object-contain bg-admin-elevated/70 rounded-xl border border-admin-border group-hover:border-sky-500 transition-all" alt="" />
                                <div className="absolute inset-0 bg-sky-500/0 group-hover:bg-sky-500/10 flex items-center justify-center transition-all">
                                    <Check className="text-sky-700 admin-dark:text-sky-300 opacity-0 group-hover:opacity-100" size={24} />
                                </div>
                            </div>
                        );
                    })}
                </div>
            </Modal>
        </div>
    );
}
