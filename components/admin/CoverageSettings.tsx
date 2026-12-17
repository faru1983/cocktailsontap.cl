'use client';

import { useMemo, useState, Fragment } from 'react';
import Link from 'next/link';
import {
    updateQuickComunaField,
    updateQuickRegionField,
    updateComunasCarrier,
} from '@/app/actions/admin/coverageAdminActions';
import ShippingMethodsCards from './ShippingMethodsCards';
import {
    adminTabHref,
    isUnmodifiedLeftClick,
    parseAdminTab,
} from '@/lib/adminTabUrl';
import type { ShippingMethodsSettings } from '@/lib/shippingMethods';
import {
    Beer,
    CalendarDays,
    MapPin,
    RefreshCw,
    Search,
    ToggleLeft,
    ToggleRight,
    Truck,
} from 'lucide-react';
import { formatCurrency, matchesSearchTerms } from '@/lib/utils';
import CurrencyInput from '@/components/admin/ui/CurrencyInput';
import NumberInput from '@/components/admin/ui/NumberInput';
import { formatClpInput } from '@/lib/numberInput';
import {
    BLUE_EXPRESS_ZONE_OPTIONS,
    formatBlueExpressPacks,
    isBlueExpressZone,
    parseBlueExpressRates,
    quoteBlueExpressHome,
    type BlueExpressHomeRates,
    type BlueExpressTransitTimes,
    type BlueExpressZone,
    type ShippingCarrier,
} from '@/lib/blueExpress';

export interface AdminRegionRow {
    id: string;
    name: string;
    short_name: string;
    code: string;
    display_order: number;
    is_active: boolean;
    available_for_events: boolean;
    available_for_direct: boolean;
    cost: number | null;
    direct_sale_delivery_cost: number | null;
    free_from: number | null;
    event_min_portatil_liters?: number | null;
    event_min_muro_liters?: number | null;
    shipping_carrier?: ShippingCarrier | null;
    blue_express_zone?: BlueExpressZone | null;
}

export interface AdminComunaRow {
    id: string;
    name: string;
    region_id: string;
    display_order?: number;
    is_active: boolean;
    cost: number | null;
    direct_sale_delivery_cost: number | null;
    free_from: number | null;
    province_name?: string | null;
    shipping_carrier?: ShippingCarrier | null;
    blue_express_zone?: BlueExpressZone | null;
}

type RateField = 'cost' | 'direct_sale_delivery_cost' | 'free_from';
type RegionRateField = RateField | 'event_min_portatil_liters' | 'event_min_muro_liters';

const PROVINCE_ORDER: Record<string, string[]> = {
    XV: ['Arica', 'Parinacota'],
    I: ['Iquique', 'Tamarugal'],
    II: ['Antofagasta', 'El Loa', 'Tocopilla'],
    III: ['Copiapó', 'Chañaral', 'Huasco'],
    IV: ['Elqui', 'Limarí', 'Choapa'],
    V: ['Valparaíso', 'Marga Marga', 'Quillota', 'San Antonio', 'Petorca', 'Los Andes', 'San Felipe', 'Isla de Pascua'],
    RM: ['Santiago', 'Cordillera', 'Chacabuco', 'Maipo', 'Melipilla', 'Talagante'],
    VI: ['Cachapoal', 'Colchagua', 'Cardenal Caro'],
    VII: ['Talca', 'Curicó', 'Linares', 'Cauquenes'],
    XVI: ['Diguillín', 'Punilla', 'Itata'],
    VIII: ['Concepción', 'Biobío', 'Arauco'],
    IX: ['Cautín', 'Malleco'],
    XIV: ['Valdivia', 'Ranco'],
    X: ['Llanquihue', 'Osorno', 'Chiloé', 'Palena'],
    XI: ['Coyhaique', 'Aysén', 'General Carrera', 'Capitán Prat'],
    XII: ['Magallanes', 'Última Esperanza', 'Tierra del Fuego', 'Antártica Chilena'],
};

function provinceKey(comuna: AdminComunaRow): string {
    if (comuna.province_name) return comuna.province_name;
    return 'Sin provincia';
}

function effectiveCarrier(region: AdminRegionRow, comuna: AdminComunaRow): ShippingCarrier {
    return comuna.shipping_carrier || region.shipping_carrier || 'own';
}

interface Props {
    regions: AdminRegionRow[];
    comunas: AdminComunaRow[];
    blueExpressRates?: BlueExpressHomeRates | string | null;
    blueExpressTransitDays?: BlueExpressTransitTimes | string | null;
    shippingMethodsConfig?: ShippingMethodsSettings | string | null;
    initialTab?: string;
    initialEditMethod?: string;
}

type CoverageTab = 'regiones' | 'metodos';
type EditMethodSlug = 'reparto-propio' | 'blue-express' | 'eventos';
const COVERAGE_TAB_IDS = ['regiones', 'metodos'] as const;
const DEFAULT_COVERAGE_TAB: CoverageTab = 'regiones';
const EDIT_METHOD_MAP: Record<EditMethodSlug, 'own_direct' | 'blue_express' | 'own_events'> = {
    'reparto-propio': 'own_direct',
    'blue-express': 'blue_express',
    eventos: 'own_events',
};

function parseEditMethodSlug(value: string | undefined): EditMethodSlug | null {
    if (value === 'reparto-propio' || value === 'blue-express' || value === 'eventos') {
        return value;
    }
    return null;
}

function replaceCoverageUrl(tab: CoverageTab, editSlug: EditMethodSlug | null) {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (tab === DEFAULT_COVERAGE_TAB) {
        url.searchParams.delete('tab');
        url.searchParams.delete('editar');
    } else {
        url.searchParams.set('tab', tab);
        if (editSlug) url.searchParams.set('editar', editSlug);
        else url.searchParams.delete('editar');
    }
    window.history.replaceState({}, '', `${url.pathname}${url.search}`);
}

/**
 * Celda de tarifa por comuna: si no hay override, el input vacío muestra
 * el valor de la región (o "—") con placeholder legible. Así no hace falta
 * el texto "Usa región", que se cortaba y no contrastaba en el fondo oscuro.
 */
function ComunaRateCell({
    comunaId,
    field,
    value,
    inherited,
    prefix,
    suffix,
    colorClass,
    saving,
    onCommit,
}: {
    comunaId: string;
    field: RateField;
    value: number | null;
    inherited: number | null;
    prefix?: string;
    suffix?: string;
    colorClass: string;
    saving: boolean;
    onCommit: (nextValue: number | null) => void;
}) {
    const isClp = prefix === '$';
    const inherits = value === null || value === undefined;
    const formattedInherited =
        inherited == null ? null : isClp ? formatClpInput(inherited) : String(inherited);
    const placeholder = formattedInherited ?? '—';
    const hint = inherits
        ? formattedInherited == null
            ? 'Sin tarifa de región'
            : `Usa región: ${isClp ? '$' : ''}${formattedInherited}${suffix ? ` ${suffix}` : ''}`
        : undefined;
    const sharedClass = `bg-transparent border-none p-0 min-w-[3.25rem] w-full max-w-[6rem] ${colorClass} text-sm font-black focus:ring-0 outline-none hover:bg-admin-elevated rounded px-1 placeholder:text-admin-fg-secondary placeholder:font-bold placeholder:opacity-100 ${
        saving ? 'opacity-40' : ''
    }`;

    return (
        <div className="flex items-center gap-1 min-w-0" title={hint}>
            {prefix && <span className="text-admin-muted text-xs font-bold shrink-0">{prefix}</span>}
            {isClp ? (
                <CurrencyInput
                    key={`c-${field}-${comunaId}-${value}`}
                    defaultValue={value}
                    emptyBehavior="null"
                    commitOnEnter
                    placeholder={placeholder}
                    aria-label={hint ?? field}
                    className={sharedClass}
                    onCommit={onCommit}
                />
            ) : (
                <NumberInput
                    mode="integer"
                    min={0}
                    key={`c-${field}-${comunaId}-${value}`}
                    defaultValue={value}
                    emptyBehavior="null"
                    commitOnEnter
                    placeholder={placeholder}
                    aria-label={hint ?? field}
                    className={sharedClass}
                    onCommit={onCommit}
                />
            )}
            {suffix && <span className="text-admin-fg-secondary text-[10px] font-bold shrink-0">{suffix}</span>}
            {saving && <RefreshCw size={12} className="text-admin-accent animate-spin shrink-0" />}
        </div>
    );
}

export default function CoverageSettings({
    regions: initialRegions,
    comunas: initialComunas,
    blueExpressRates: initialBlueExpressRates,
    blueExpressTransitDays,
    shippingMethodsConfig,
    initialTab,
    initialEditMethod,
}: Props) {
    const initialEditSlug = parseEditMethodSlug(initialEditMethod);
    const [tab, setTabState] = useState<CoverageTab>(() =>
        initialEditSlug ? 'metodos' : parseAdminTab(initialTab, COVERAGE_TAB_IDS, DEFAULT_COVERAGE_TAB)
    );
    const [editSlug, setEditSlugState] = useState<EditMethodSlug | null>(initialEditSlug);

    const setTab = (next: CoverageTab) => {
        setTabState(next);
        setEditSlugState(null);
        replaceCoverageUrl(next, null);
    };

    const setEditMethod = (next: EditMethodSlug | null) => {
        setTabState('metodos');
        setEditSlugState(next);
        replaceCoverageUrl('metodos', next);
    };
    const [regions, setRegions] = useState(initialRegions);
    const [comunas, setComunas] = useState(initialComunas);
    const beRates = useMemo(
        () => parseBlueExpressRates(initialBlueExpressRates),
        [initialBlueExpressRates]
    );
    const [selectedRegionId, setSelectedRegionId] = useState(
        () => initialRegions.find((r) => r.code === 'RM')?.id ?? initialRegions[0]?.id ?? ''
    );
    const [searchQuery, setSearchQuery] = useState('');
    const [highlightComunaId, setHighlightComunaId] = useState<string | null>(null);
    const [savingId, setSavingId] = useState<string | null>(null);

    const sortedRegions = useMemo(
        () => [...regions].sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)),
        [regions]
    );

    const selectedRegion = regions.find((r) => r.id === selectedRegionId);

    const regionComunas = useMemo(() => {
        if (!selectedRegionId) return [];
        return comunas
            .filter((c) => c.region_id === selectedRegionId && c.name !== 'Otra')
            .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0) || a.name.localeCompare(b.name, 'es'));
    }, [comunas, selectedRegionId]);

    const groupedComunas = useMemo(() => {
        const map = new Map<string, AdminComunaRow[]>();
        for (const comuna of regionComunas) {
            const key = provinceKey(comuna);
            const list = map.get(key) || [];
            list.push(comuna);
            map.set(key, list);
        }
        const order = selectedRegion ? PROVINCE_ORDER[selectedRegion.code] || [] : [];
        const keys = [...map.keys()].sort((a, b) => {
            const ia = order.indexOf(a);
            const ib = order.indexOf(b);
            if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
            return a.localeCompare(b, 'es');
        });
        return keys.map((province) => ({ province, comunas: map.get(province) || [] }));
    }, [regionComunas, selectedRegion]);

    const handleSearch = (query: string) => {
        setSearchQuery(query);
        if (!query.trim()) {
            setHighlightComunaId(null);
            return;
        }
        const match = comunas.find((c) => matchesSearchTerms(query, c.name));
        if (match) {
            setSelectedRegionId(match.region_id);
            setHighlightComunaId(match.id);
        }
    };

    const handleRegionToggle = async (
        field: 'is_active' | 'available_for_events' | 'available_for_direct',
        value: boolean
    ) => {
        if (!selectedRegion) return;
        setSavingId(`${selectedRegion.id}-${field}`);
        try {
            await updateQuickRegionField(selectedRegion.id, { [field]: value });
            setRegions((prev) =>
                prev.map((r) => (r.id === selectedRegion.id ? { ...r, [field]: value } : r))
            );
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Error desconocido';
            alert('Error al guardar: ' + message);
        } finally {
            setSavingId(null);
        }
    };

    const handleRegionRateCommit = async (field: RegionRateField, numValue: number | null) => {
        if (!selectedRegion) return;
        if ((selectedRegion[field] ?? null) === numValue) return;

        setSavingId(`${selectedRegion.id}-${field}`);
        try {
            await updateQuickRegionField(selectedRegion.id, { [field]: numValue });
            setRegions((prev) =>
                prev.map((r) => (r.id === selectedRegion.id ? { ...r, [field]: numValue } : r))
            );
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Error desconocido';
            alert('Error al guardar: ' + message);
        } finally {
            setSavingId(null);
        }
    };

    const handleRegionCarrier = async (
        carrier: ShippingCarrier,
        zone: BlueExpressZone | null
    ) => {
        if (!selectedRegion) return;
        setSavingId(`${selectedRegion.id}-carrier`);
        try {
            const nextZone = carrier === 'own' ? null : zone || 'centro';
            await updateQuickRegionField(selectedRegion.id, {
                shipping_carrier: carrier,
                blue_express_zone: nextZone,
            });
            setRegions((prev) =>
                prev.map((r) =>
                    r.id === selectedRegion.id
                        ? { ...r, shipping_carrier: carrier, blue_express_zone: nextZone }
                        : r
                )
            );
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Error desconocido';
            alert('Error al guardar: ' + message);
        } finally {
            setSavingId(null);
        }
    };

    const applyComunaCarrier = async (
        ids: string[],
        shipping_carrier: ShippingCarrier | null,
        blue_express_zone: BlueExpressZone | null
    ) => {
        if (!ids.length) return;
        setSavingId(`carrier-${ids[0]}`);
        try {
            await updateComunasCarrier(ids, shipping_carrier, blue_express_zone);
            const idSet = new Set(ids);
            setComunas((prev) =>
                prev.map((c) =>
                    idSet.has(c.id) ? { ...c, shipping_carrier, blue_express_zone } : c
                )
            );
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Error desconocido';
            alert('Error al guardar transporte: ' + message);
        } finally {
            setSavingId(null);
        }
    };

    const handleComunaToggle = async (comuna: AdminComunaRow) => {
        const next = !comuna.is_active;
        setSavingId(`${comuna.id}-is_active`);
        try {
            await updateQuickComunaField(comuna.id, { is_active: next });
            setComunas((prev) =>
                prev.map((c) => (c.id === comuna.id ? { ...c, is_active: next } : c))
            );
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Error desconocido';
            alert('Error al guardar: ' + message);
        } finally {
            setSavingId(null);
        }
    };

    const handleComunaRateCommit = async (comuna: AdminComunaRow, field: RateField, numValue: number | null) => {
        if (comuna[field] === numValue) return;

        setSavingId(`${comuna.id}-${field}`);
        try {
            await updateQuickComunaField(comuna.id, { [field]: numValue });
            setComunas((prev) =>
                prev.map((c) => (c.id === comuna.id ? { ...c, [field]: numValue } : c))
            );
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Error desconocido';
            alert('Error al guardar: ' + message);
        } finally {
            setSavingId(null);
        }
    };

    const ToggleButton = ({
        label,
        icon: Icon,
        checked,
        onChange,
        saving,
        accent = 'text-admin-accent',
    }: {
        label: string;
        icon: typeof CalendarDays;
        checked: boolean;
        onChange: (v: boolean) => void;
        saving: boolean;
        accent?: string;
    }) => (
        <button
            type="button"
            onClick={() => onChange(!checked)}
            disabled={saving}
            className={`flex items-center gap-2 px-3 py-2 rounded-xl border transition-all text-left ${
                checked
                    ? 'bg-admin-accent-soft border-[#E2A049]/30 text-admin-fg'
                    : 'bg-admin-elevated/70 border-admin-border text-admin-muted hover:border-admin-border'
            } disabled:opacity-50`}
        >
            <Icon size={14} className={checked ? accent : 'text-admin-muted'} />
            <span className="text-xs font-bold flex-1">{label}</span>
            {saving ? (
                <RefreshCw size={14} className="animate-spin text-admin-accent" />
            ) : checked ? (
                <ToggleRight size={18} className={accent} />
            ) : (
                <ToggleLeft size={18} className="text-admin-muted" />
            )}
        </button>
    );

    const RateInput = ({
        label,
        value,
        placeholder,
        colorClass,
        saving,
        onCommit,
        unit = 'clp',
    }: {
        label: string;
        value: number | null;
        placeholder?: string;
        colorClass: string;
        saving: boolean;
        onCommit: (nextValue: number | null) => void;
        unit?: 'clp' | 'liters';
    }) => (
        <div>
            <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-2">
                {label}
            </label>
            <div className="flex items-center gap-1 bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-2.5">
                {unit === 'clp' && (
                    <span className="text-admin-muted text-xs font-bold">$</span>
                )}
                {unit === 'clp' ? (
                    <CurrencyInput
                        key={`${selectedRegion?.id ?? 'r'}-${label}-${value}`}
                        defaultValue={value}
                        emptyBehavior="null"
                        commitOnEnter
                        placeholder={placeholder}
                        className={`bg-transparent border-none p-0 w-full ${colorClass} text-sm font-black focus:ring-0 outline-none ${saving ? 'opacity-40' : ''}`}
                        onCommit={onCommit}
                    />
                ) : (
                    <NumberInput
                        mode="integer"
                        min={0}
                        key={`${selectedRegion?.id ?? 'r'}-${label}-${value}`}
                        defaultValue={value}
                        emptyBehavior="null"
                        commitOnEnter
                        placeholder={placeholder}
                        className={`bg-transparent border-none p-0 w-full ${colorClass} text-sm font-black focus:ring-0 outline-none ${saving ? 'opacity-40' : ''}`}
                        onCommit={onCommit}
                    />
                )}
                {unit === 'liters' && (
                    <span className="text-admin-fg-secondary text-[10px] font-bold shrink-0">L</span>
                )}
                {saving && <RefreshCw size={12} className="text-admin-accent animate-spin shrink-0" />}
            </div>
        </div>
    );

    return (
        <div className="flex flex-col">
            <div className="flex justify-between items-start sm:items-center mb-8 gap-4">
                <div>
                    <h1 className="text-admin-fg text-2xl font-black mb-1">Cobertura</h1>
                    <p className="text-admin-muted text-sm">Regiones, comunas y métodos de envío</p>
                </div>
            </div>

            {/* Tabs matching the admin standard */}
            <div
                role="tablist"
                aria-label="Secciones de cobertura"
                className="flex gap-1.5 border-b border-admin-border mb-8 pb-3 overflow-x-auto scrollbar-none"
            >
                {[
                    { id: 'regiones' as const, label: 'Regiones y Comunas' },
                    { id: 'metodos' as const, label: 'Métodos de Envío' },
                ].map((t) => (
                    <Link
                        key={t.id}
                        href={adminTabHref('/admin/cobertura', t.id, DEFAULT_COVERAGE_TAB)}
                        scroll={false}
                        role="tab"
                        aria-selected={tab === t.id}
                        aria-current={tab === t.id ? 'page' : undefined}
                        onClick={(e) => {
                            if (!isUnmodifiedLeftClick(e)) return;
                            e.preventDefault();
                            setTab(t.id);
                        }}
                        className={`px-4 py-2 rounded-lg text-sm font-bold transition-all whitespace-nowrap cursor-pointer no-underline ${
                            tab === t.id
                                ? 'bg-[#E2A049]/10 text-admin-accent'
                                : 'text-admin-muted hover:text-admin-fg-secondary'
                        }`}
                    >
                        {t.label}
                    </Link>
                ))}
            </div>

            {tab === 'metodos' && (
                <ShippingMethodsCards
                    mode={editSlug ? EDIT_METHOD_MAP[editSlug] : 'summary'}
                    regions={regions}
                    initialConfig={shippingMethodsConfig}
                    initialBeRates={initialBlueExpressRates}
                    initialBeTransitDays={blueExpressTransitDays}
                    onSelectMethod={setEditMethod}
                />
            )}

            {tab === 'regiones' && (
            <div className="space-y-6 animate-in fade-in duration-300">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-admin-surface border border-admin-border">
                        <div>
                            <h3 className="text-admin-fg text-sm font-black flex items-center gap-2">
                                <MapPin size={16} className="text-admin-accent" />
                                Matriz Geográfica por Comuna
                            </h3>
                            <p className="text-admin-fg-secondary text-xs mt-0.5">
                                Consulta o personaliza el transporte asignado y las tarifas particulares de cada comuna.
                            </p>
                        </div>
                        <div className="relative w-full sm:w-72">
                            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-admin-muted" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => handleSearch(e.target.value)}
                                placeholder="Buscar comuna..."
                                className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl pl-9 pr-4 py-2.5 text-admin-fg text-sm outline-none focus:border-[#E2A049] transition-colors"
                            />
                        </div>
                    </div>

                    <div className="flex flex-col lg:flex-row lg:items-start gap-5 min-h-[520px]">
                {/* Region list */}
                <div className="lg:w-56 w-full shrink-0 bg-admin-surface rounded-2xl border border-admin-border overflow-hidden shadow-xl">
                    <div className="px-4 py-3 border-b border-admin-border">
                        <span className="text-admin-muted text-[10px] font-black uppercase tracking-widest">
                            Regiones
                        </span>
                    </div>
                    <div>
                        {sortedRegions.map((region) => {
                            const isSelected = region.id === selectedRegionId;
                            return (
                                <button
                                    key={region.id}
                                    type="button"
                                    onClick={() => {
                                        setSelectedRegionId(region.id);
                                        setHighlightComunaId(null);
                                    }}
                                    className={`w-full text-left px-4 py-3 border-b border-white/[0.03] transition-colors ${
                                        isSelected
                                            ? 'bg-[#E2A049]/10 border-l-2 border-l-[#E2A049]'
                                            : 'hover:bg-white/[0.02] border-l-2 border-l-transparent'
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span
                                            className={`text-sm font-black ${
                                                isSelected ? 'text-admin-accent' : 'text-admin-fg'
                                            }`}
                                        >
                                            {region.short_name}
                                        </span>
                                        {!region.is_active && (
                                            <span className="text-[8px] bg-rose-500/20 text-rose-700 admin-dark:text-rose-300 px-1.5 py-0.5 rounded font-black uppercase">
                                                Off
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex flex-wrap gap-1 mt-1.5">
                                        {region.available_for_events && (
                                            <span className="text-[8px] bg-emerald-500/15 text-emerald-700 admin-dark:text-emerald-300 px-1.5 py-0.5 rounded font-black uppercase flex items-center gap-0.5">
                                                <CalendarDays size={8} />
                                                Eventos
                                                {region.event_min_portatil_liters
                                                    ? ` · ≥${region.event_min_portatil_liters}L`
                                                    : ''}
                                            </span>
                                        )}
                                        {region.available_for_direct && (
                                            <span className="text-[8px] bg-sky-500/15 text-sky-700 admin-dark:text-sky-300 px-1.5 py-0.5 rounded font-black uppercase flex items-center gap-0.5">
                                                <Beer size={8} />
                                                Barriles
                                            </span>
                                        )}
                                        {region.shipping_carrier === 'blue_express' && (
                                            <span className="text-[8px] bg-violet-500/15 text-violet-700 admin-dark:text-violet-300 px-1.5 py-0.5 rounded font-black uppercase">
                                                BE{' '}
                                                {region.blue_express_zone === 'extremo'
                                                    ? 'Extremo'
                                                    : region.blue_express_zone === 'misma_zona'
                                                      ? 'Misma zona'
                                                      : 'Centro'}
                                            </span>
                                        )}
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Region detail */}
                <div className="flex-1 min-w-0 bg-admin-surface rounded-2xl border border-admin-border overflow-hidden shadow-xl">
                    {!selectedRegion ? (
                        <div className="flex items-center justify-center h-full text-admin-muted text-sm p-8">
                            Selecciona una región
                        </div>
                    ) : (
                        <div className="flex flex-col h-full">
                            <div className="px-6 py-4 border-b border-admin-border">
                                <h3 className="text-admin-fg font-black text-base">{selectedRegion.name}</h3>
                                <p className="text-admin-muted text-xs mt-0.5">
                                    Código {selectedRegion.code} · {regionComunas.length} comunas
                                </p>
                            </div>

                            <div className="px-6 py-5 border-b border-admin-border space-y-4">
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                    <ToggleButton
                                        label="Región activa"
                                        icon={MapPin}
                                        checked={selectedRegion.is_active}
                                        saving={savingId === `${selectedRegion.id}-is_active`}
                                        onChange={(v) => handleRegionToggle('is_active', v)}
                                    />
                                    <ToggleButton
                                        label="Disponible eventos"
                                        icon={CalendarDays}
                                        checked={selectedRegion.available_for_events}
                                        saving={savingId === `${selectedRegion.id}-available_for_events`}
                                        onChange={(v) => handleRegionToggle('available_for_events', v)}
                                        accent="text-emerald-700 admin-dark:text-emerald-300"
                                    />
                                    <ToggleButton
                                        label="Disponible barriles"
                                        icon={Beer}
                                        checked={selectedRegion.available_for_direct}
                                        saving={savingId === `${selectedRegion.id}-available_for_direct`}
                                        onChange={(v) => handleRegionToggle('available_for_direct', v)}
                                        accent="text-sky-700 admin-dark:text-sky-300"
                                    />
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-2">
                                            Transporte desechable
                                        </label>
                                        <div className="flex items-center gap-2 bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-2.5">
                                            <Truck size={14} className="text-admin-muted shrink-0" />
                                            <select
                                                value={selectedRegion.shipping_carrier === 'blue_express' ? 'blue_express' : 'own'}
                                                disabled={savingId === `${selectedRegion.id}-carrier`}
                                                onChange={(e) => {
                                                    const carrier = e.target.value as ShippingCarrier;
                                                    const zone =
                                                        carrier === 'blue_express'
                                                            ? selectedRegion.blue_express_zone || 'centro'
                                                            : null;
                                                    void handleRegionCarrier(carrier, zone);
                                                }}
                                                className="bg-transparent border-none p-0 w-full text-admin-fg text-sm font-bold focus:ring-0 outline-none"
                                            >
                                                <option value="own" className="bg-admin-surface text-admin-fg">
                                                    Traslado propio
                                                </option>
                                                <option value="blue_express" className="bg-admin-surface text-admin-fg">
                                                    Blue Express
                                                </option>
                                            </select>
                                        </div>
                                    </div>
                                    {selectedRegion.shipping_carrier === 'blue_express' && (
                                        <div>
                                            <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-2">
                                                Zona Blue Express
                                            </label>
                                            <select
                                                value={selectedRegion.blue_express_zone || 'centro'}
                                                disabled={savingId === `${selectedRegion.id}-carrier`}
                                                onChange={(e) =>
                                                    void handleRegionCarrier(
                                                        'blue_express',
                                                        e.target.value as BlueExpressZone
                                                    )
                                                }
                                                className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-2.5 text-admin-fg text-sm font-bold focus:ring-0 outline-none"
                                            >
                                                {BLUE_EXPRESS_ZONE_OPTIONS.map((opt) => (
                                                    <option key={opt.value} value={opt.value} className="bg-admin-surface">
                                                        {opt.label}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    )}
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                    {selectedRegion.shipping_carrier === 'blue_express' &&
                                    isBlueExpressZone(selectedRegion.blue_express_zone) ? (
                                        <div className="grid grid-cols-3 gap-2">
                                            {([1, 4, 5] as const).map((n) => {
                                                const quoted = quoteBlueExpressHome(
                                                    n,
                                                    selectedRegion.blue_express_zone as BlueExpressZone,
                                                    beRates
                                                );
                                                return (
                                                    <div
                                                        key={n}
                                                        className="bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-2.5"
                                                    >
                                                        <p className="text-admin-muted text-[10px] font-black uppercase tracking-widest mb-1">
                                                            {n} barril{n > 1 ? 'es' : ''}
                                                        </p>
                                                        <p className="text-sky-700 admin-dark:text-sky-300 text-sm font-black">
                                                            {formatCurrency(quoted.cost)}
                                                        </p>
                                                        <p className="text-admin-muted text-[10px] font-bold mt-0.5">
                                                            {formatBlueExpressPacks(quoted)}
                                                        </p>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    ) : (
                                        <RateInput
                                            label="Desechable"
                                            value={selectedRegion.direct_sale_delivery_cost}
                                            colorClass="text-sky-700 admin-dark:text-sky-300"
                                            saving={savingId === `${selectedRegion.id}-direct_sale_delivery_cost`}
                                            onCommit={(v) =>
                                                handleRegionRateCommit('direct_sale_delivery_cost', v)
                                            }
                                        />
                                    )}
                                    <RateInput
                                        label="Evento"
                                        value={selectedRegion.cost}
                                        colorClass="text-admin-accent"
                                        saving={savingId === `${selectedRegion.id}-cost`}
                                        onCommit={(v) => handleRegionRateCommit('cost', v)}
                                    />
                                    <RateInput
                                        label="Evento Gratis (L)"
                                        value={selectedRegion.free_from}
                                        colorClass="text-emerald-700 admin-dark:text-emerald-300"
                                        saving={savingId === `${selectedRegion.id}-free_from`}
                                        onCommit={(v) => handleRegionRateCommit('free_from', v)}
                                        unit="liters"
                                    />
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                                    <RateInput
                                        label="Pedido Mín. Portátil (L) · Vacío = 10L"
                                        value={selectedRegion.event_min_portatil_liters ?? null}
                                        placeholder="10 (default)"
                                        colorClass="text-amber-700 admin-dark:text-amber-300"
                                        saving={savingId === `${selectedRegion.id}-event_min_portatil_liters`}
                                        onCommit={(v) =>
                                            handleRegionRateCommit('event_min_portatil_liters', v)
                                        }
                                        unit="liters"
                                    />
                                    <RateInput
                                        label="Pedido Mín. Muro (L) · Vacío = 60L"
                                        value={selectedRegion.event_min_muro_liters ?? null}
                                        placeholder="60 (default)"
                                        colorClass="text-amber-700 admin-dark:text-amber-300"
                                        saving={savingId === `${selectedRegion.id}-event_min_muro_liters`}
                                        onCommit={(v) =>
                                            handleRegionRateCommit('event_min_muro_liters', v)
                                        }
                                        unit="liters"
                                    />
                                </div>
                            </div>

                            {(() => {
                                const showComunaTransport =
                                    selectedRegion.code === 'RM' ||
                                    regionComunas.some((c) => c.shipping_carrier != null);
                                const regionDefaultZone: BlueExpressZone =
                                    selectedRegion.blue_express_zone ||
                                    (selectedRegion.code === 'RM' ? 'misma_zona' : 'centro');

                                return (
                                    <div className="flex-1 overflow-auto">
                                        <table className="w-full border-collapse text-left min-w-[600px]">
                                            <thead className="sticky top-0 bg-admin-surface z-10">
                                                <tr className="bg-white/[0.02]">
                                                    <th className="px-6 py-3 text-admin-muted text-[10px] font-black uppercase tracking-widest border-b border-admin-border">
                                                        Comuna
                                                    </th>
                                                    {showComunaTransport && (
                                                        <th className="px-4 py-3 text-admin-muted text-[10px] font-black uppercase tracking-widest border-b border-admin-border">
                                                            Envío 5L
                                                        </th>
                                                    )}
                                                    <th className="px-4 py-3 text-admin-muted text-[10px] font-black uppercase tracking-widest border-b border-admin-border">
                                                        Desechable
                                                    </th>
                                                    <th className="px-4 py-3 text-admin-muted text-[10px] font-black uppercase tracking-widest border-b border-admin-border">
                                                        Evento
                                                    </th>
                                                    <th className="px-4 py-3 text-admin-muted text-[10px] font-black uppercase tracking-widest border-b border-admin-border">
                                                        Evento Gratis
                                                    </th>
                                                    <th className="px-4 py-3 text-admin-muted text-[10px] font-black uppercase tracking-widest border-b border-admin-border text-center">
                                                        Activa
                                                    </th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {groupedComunas.map((group) => (
                                                    <Fragment key={group.province}>
                                                        {groupedComunas.length > 1 && (
                                                            <tr className="bg-white/[0.04]">
                                                                <td
                                                                    colSpan={showComunaTransport ? 6 : 5}
                                                                    className="px-6 py-2 text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest"
                                                                >
                                                                    <div className="flex items-center justify-between gap-3">
                                                                        <span>Provincia {group.province}</span>
                                                                        {showComunaTransport && group.province !== 'Sin provincia' && (
                                                                            <span className="flex gap-3 normal-case tracking-normal">
                                                                                <button
                                                                                    type="button"
                                                                                    className="text-[10px] font-black uppercase text-violet-700 admin-dark:text-violet-300 hover:underline cursor-pointer"
                                                                                    onClick={() =>
                                                                                        void applyComunaCarrier(
                                                                                            group.comunas.map((c) => c.id),
                                                                                            'blue_express',
                                                                                            regionDefaultZone
                                                                                        )
                                                                                    }
                                                                                >
                                                                                    Toda la provincia → Blue Express
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    className="text-[10px] font-black uppercase text-admin-muted hover:text-admin-fg cursor-pointer"
                                                                                    onClick={() =>
                                                                                        void applyComunaCarrier(
                                                                                            group.comunas.map((c) => c.id),
                                                                                            selectedRegion.shipping_carrier === 'blue_express'
                                                                                                ? 'own'
                                                                                                : null,
                                                                                            null
                                                                                        )
                                                                                    }
                                                                                >
                                                                                    Toda la provincia → Propio
                                                                                </button>
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                </td>
                                                            </tr>
                                                        )}
                                                        {group.comunas.map((comuna) => {
                                                            const highlighted = comuna.id === highlightComunaId;
                                                            const usesBlueExpress =
                                                                effectiveCarrier(selectedRegion, comuna) === 'blue_express';
                                                            return (
                                                                <tr
                                                                    key={comuna.id}
                                                                    className={`border-t border-white/[0.03] transition-colors ${
                                                                        highlighted
                                                                            ? 'bg-[#E2A049]/10'
                                                                            : 'hover:bg-white/[0.01]'
                                                                    } ${!comuna.is_active ? 'opacity-50' : ''}`}
                                                                >
                                                                    <td className="px-6 py-3 text-admin-fg font-bold text-sm">
                                                                        {comuna.name}
                                                                    </td>
                                                                    {showComunaTransport && (
                                                                        <td className="px-4 py-3">
                                                                            <button
                                                                                type="button"
                                                                                disabled={savingId?.startsWith('carrier-')}
                                                                                onClick={() => {
                                                                                    if (usesBlueExpress) {
                                                                                        void applyComunaCarrier(
                                                                                            [comuna.id],
                                                                                            selectedRegion.shipping_carrier === 'blue_express'
                                                                                                ? 'own'
                                                                                                : null,
                                                                                            null
                                                                                        );
                                                                                    } else {
                                                                                        void applyComunaCarrier(
                                                                                            [comuna.id],
                                                                                            'blue_express',
                                                                                            regionDefaultZone
                                                                                        );
                                                                                    }
                                                                                }}
                                                                                title={
                                                                                    usesBlueExpress
                                                                                        ? 'Envío por Blue Express (clic para cambiar a Reparto propio)'
                                                                                        : 'Envío por Reparto propio (clic para cambiar a Blue Express)'
                                                                                }
                                                                                className={`px-2.5 py-1 rounded-lg text-[11px] font-black border transition-colors cursor-pointer disabled:opacity-50 ${
                                                                                    usesBlueExpress
                                                                                        ? 'bg-violet-500/15 text-violet-700 admin-dark:text-violet-300 border-violet-500/30 hover:bg-violet-500/25'
                                                                                        : 'bg-admin-elevated text-admin-fg-secondary border-admin-border hover:border-admin-fg-secondary'
                                                                                }`}
                                                                            >
                                                                                {usesBlueExpress ? 'Blue Express' : 'Propio'}
                                                                            </button>
                                                                        </td>
                                                                    )}
                                                                    <td className="px-4 py-3">
                                                                        {usesBlueExpress &&
                                                                        comuna.direct_sale_delivery_cost == null ? (
                                                                            <span
                                                                                className="text-admin-fg-secondary text-xs font-bold"
                                                                                title="Tarifa Blue Express según cantidad de barriles"
                                                                            >
                                                                                Según barriles
                                                                            </span>
                                                                        ) : (
                                                                            <ComunaRateCell
                                                                                comunaId={comuna.id}
                                                                                field="direct_sale_delivery_cost"
                                                                                value={comuna.direct_sale_delivery_cost}
                                                                                inherited={
                                                                                    usesBlueExpress
                                                                                        ? null
                                                                                        : selectedRegion.direct_sale_delivery_cost
                                                                                }
                                                                                prefix="$"
                                                                                colorClass="text-sky-700 admin-dark:text-sky-300"
                                                                                saving={
                                                                                    savingId ===
                                                                                    `${comuna.id}-direct_sale_delivery_cost`
                                                                                }
                                                                                onCommit={(v) =>
                                                                                    handleComunaRateCommit(
                                                                                        comuna,
                                                                                        'direct_sale_delivery_cost',
                                                                                        v
                                                                                    )
                                                                                }
                                                                            />
                                                                        )}
                                                                    </td>
                                                                    <td className="px-4 py-3">
                                                                        <ComunaRateCell
                                                                            comunaId={comuna.id}
                                                                            field="cost"
                                                                            value={comuna.cost}
                                                                            inherited={selectedRegion.cost}
                                                                            prefix="$"
                                                                            colorClass="text-admin-accent"
                                                                            saving={savingId === `${comuna.id}-cost`}
                                                                            onCommit={(v) =>
                                                                                handleComunaRateCommit(comuna, 'cost', v)
                                                                            }
                                                                        />
                                                                    </td>
                                                                    <td className="px-4 py-3">
                                                                        <ComunaRateCell
                                                                            comunaId={comuna.id}
                                                                            field="free_from"
                                                                            value={comuna.free_from}
                                                                            inherited={selectedRegion.free_from}
                                                                            suffix="L"
                                                                            colorClass="text-emerald-700 admin-dark:text-emerald-300"
                                                                            saving={savingId === `${comuna.id}-free_from`}
                                                                            onCommit={(v) =>
                                                                                handleComunaRateCommit(comuna, 'free_from', v)
                                                                            }
                                                                        />
                                                                    </td>
                                                                    <td className="px-4 py-3 text-center">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleComunaToggle(comuna)}
                                                                            disabled={savingId === `${comuna.id}-is_active`}
                                                                            className="inline-flex items-center justify-center p-1 rounded-lg hover:bg-admin-elevated transition-colors disabled:opacity-50"
                                                                            title={comuna.is_active ? 'Desactivar comuna' : 'Activar comuna'}
                                                                        >
                                                                            {savingId === `${comuna.id}-is_active` ? (
                                                                                <RefreshCw size={18} className="animate-spin text-admin-accent" />
                                                                            ) : comuna.is_active ? (
                                                                                <ToggleRight size={20} className="text-emerald-700 admin-dark:text-emerald-300" />
                                                                            ) : (
                                                                                <ToggleLeft size={20} className="text-admin-muted" />
                                                                            )}
                                                                        </button>
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })}
                                                    </Fragment>
                                                ))}
                                            </tbody>
                                        </table>
                                        {regionComunas.length === 0 && (
                                            <p className="text-admin-muted text-sm text-center py-12">
                                                No hay comunas en esta región
                                            </p>
                                        )}
                                    </div>
                                );
                            })()}
                        </div>
                    )}
                </div>
            </div>
        </div>
        )}
    </div>
    );
}
