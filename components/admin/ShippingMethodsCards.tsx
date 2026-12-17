'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
    ArrowLeft,
    Beer,
    Calendar,
    CalendarCheck,
    Check,
    Clock,
    Copy,
    DollarSign,
    Edit2,
    Info,
    Lock,
    Package,
    RefreshCw,
    Sparkles,
    Truck,
    X,
} from 'lucide-react';
import {
    bulkApplyRegionComunaRate,
    saveBlueExpressRates,
    saveBlueExpressTransitDays,
    saveShippingMethodsSettings,
    updateQuickRegionField,
} from '@/app/actions/admin/coverageAdminActions';
import { formatCurrency } from '@/lib/utils';
import {
    WEEKDAY_LABELS,
    formatOffsetUnit,
    getFirstAvailableDate,
    getMinSelectableDate,
    parseShippingMethodsConfig,
    resolveOffsetMode,
    type OffsetDaysMode,
    type ShippingMethodConfig,
    type ShippingMethodsSettings,
} from '@/lib/shippingMethods';
import {
    calculateDirectSaleSchedule,
    formatShortDateCL,
    getChileDateTimeParts,
    parseCutoffMinutes,
} from '@/lib/businessDays';
import {
    type BlueExpressDeliveryDaysMode,
    type BlueExpressHomeRates,
    type BlueExpressTransitTimes,
    type BlueExpressZone,
    getBlueExpressDeliveryDaysMode,
    parseBlueExpressRates,
    parseBlueExpressTransitDays,
} from '@/lib/blueExpress';
import CurrencyInput from '@/components/admin/ui/CurrencyInput';
import NumberInput from '@/components/admin/ui/NumberInput';
import { isUnmodifiedLeftClick } from '@/lib/adminTabUrl';
import type { AdminRegionRow } from './CoverageSettings';

export type ShippingMethodSlug = 'reparto-propio' | 'blue-express' | 'eventos';

interface Props {
    mode?: 'summary' | 'own_direct' | 'blue_express' | 'own_events';
    regions: AdminRegionRow[];
    initialConfig?: ShippingMethodsSettings | string | null;
    initialBeRates?: BlueExpressHomeRates | string | null;
    initialBeTransitDays?: BlueExpressTransitTimes | string | null;
    onSelectMethod?: (slug: ShippingMethodSlug | null) => void;
}

function formatBlockedDateReadable(dateStr: string): string {
    try {
        const [year, month, day] = dateStr.split('-').map(Number);
        const d = new Date(year, month - 1, day, 12, 0, 0);
        const raw = d.toLocaleDateString('es-CL', {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            year: 'numeric',
        });
        return raw.charAt(0).toUpperCase() + raw.slice(1);
    } catch {
        return dateStr;
    }
}

function formatChileClockLabel(): { todayShort: string; timeLabel: string; currentMinutes: number } {
    const parts = getChileDateTimeParts();
    const todayDate = new Date(parts.year, parts.month - 1, parts.day, 12, 0, 0, 0);
    const hh = String(parts.hour).padStart(2, '0');
    const mm = String(parts.minute).padStart(2, '0');
    return {
        todayShort: formatShortDateCL(todayDate),
        timeLabel: `${hh}:${mm}`,
        currentMinutes: parts.hour * 60 + parts.minute,
    };
}

interface AnticipationEditorProps {
    methodKey: 'own_direct' | 'own_events' | 'blue_express';
    title: string;
    method: ShippingMethodConfig;
    maxDays: number;
    accent: 'sky' | 'amber' | 'violet';
    previewPrefix: string;
    helperNote?: string;
    onUpdate: (updates: Partial<ShippingMethodConfig>) => void;
}

function AnticipationRuleEditor({
    methodKey,
    title,
    method,
    maxDays,
    accent,
    previewPrefix,
    helperNote,
    onUpdate,
}: AnticipationEditorProps) {
    const offsetMode = resolveOffsetMode(method);
    const cutoffEnabled = Boolean(method.cutoffEnabled);
    const cutoffTime = method.cutoffTime || '18:00';
    const minOffsetDays = typeof method.minOffsetDays === 'number' ? method.minOffsetDays : 0;

    const preview = useMemo(() => {
        const clock = formatChileClockLabel();
        const minDate = getMinSelectableDate(method, minOffsetDays);
        const firstAvailable = getFirstAvailableDate(method, minOffsetDays);
        const cutoffMins = cutoffEnabled ? parseCutoffMinutes(cutoffTime) : null;
        const pastCutoff = cutoffMins !== null && clock.currentMinutes >= cutoffMins;
        return {
            todayShort: clock.todayShort,
            timeLabel: clock.timeLabel,
            minDate,
            firstAvailable,
            minDateShort: formatShortDateCL(minDate),
            firstAvailableShort: formatShortDateCL(firstAvailable),
            skippedUnavailable: firstAvailable !== minDate,
            pastCutoff,
        };
    }, [method, minOffsetDays, cutoffEnabled, cutoffTime]);

    const accentStyles = {
        sky: {
            radioActive: 'bg-sky-500/15 border-sky-500/40 text-sky-700 admin-dark:text-sky-300',
            previewBox: 'bg-sky-500/10 border-sky-500/20 text-sky-200',
            previewIcon: 'text-sky-700 admin-dark:text-sky-300',
            badge: 'text-sky-700 admin-dark:text-sky-300',
        },
        amber: {
            radioActive: 'bg-amber-500/15 border-amber-500/40 text-amber-700 admin-dark:text-amber-300',
            previewBox: 'bg-amber-500/10 border-amber-500/20 text-amber-200',
            previewIcon: 'text-amber-700 admin-dark:text-amber-300',
            badge: 'text-amber-700 admin-dark:text-amber-300',
        },
        violet: {
            radioActive: 'bg-violet-500/15 border-violet-500/40 text-violet-200',
            previewBox: 'bg-violet-500/10 border-violet-500/20 text-violet-200',
            previewIcon: 'text-violet-700 admin-dark:text-violet-300',
            badge: 'text-violet-700 admin-dark:text-violet-300',
        },
    }[accent];

    const radioGroupName = `offset-mode-${methodKey}`;

    return (
        <div className="space-y-3">
            <label className="block text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest">
                {title}
            </label>

            {/* Radio: Días hábiles vs Días corridos */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="radiogroup" aria-label={`Tipo de días para ${method.name}`}>
                {(
                    [
                        {
                            value: 'business' as OffsetDaysMode,
                            label: 'Días hábiles',
                            sub: 'Lunes a Viernes',
                        },
                        {
                            value: 'calendar' as OffsetDaysMode,
                            label: 'Días corridos',
                            sub: 'Lunes a Domingo',
                        },
                    ] as const
                ).map((option) => {
                    const selected = offsetMode === option.value;
                    return (
                        <label
                            key={option.value}
                            className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border transition-all cursor-pointer select-none ${
                                selected
                                    ? accentStyles.radioActive
                                    : 'bg-admin-elevated/70 border-admin-border text-admin-fg-secondary hover:border-admin-border hover:text-admin-fg'
                            }`}
                        >
                            <input
                                type="radio"
                                name={radioGroupName}
                                value={option.value}
                                checked={selected}
                                onChange={() => onUpdate({ offsetMode: option.value })}
                                className="w-3.5 h-3.5 accent-[#E2A049] cursor-pointer shrink-0"
                            />
                            <div className="min-w-0">
                                <span className="block text-xs font-black leading-tight">{option.label}</span>
                                <span className="block text-[10px] opacity-75">{option.sub}</span>
                            </div>
                        </label>
                    );
                })}
            </div>

            {/* Cantidad de días + Hora de corte opcional */}
            <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                    <NumberInput
                        mode="integer"
                        min={0}
                        max={maxDays}
                        value={minOffsetDays}
                        emptyBehavior="zero"
                        onValueChange={(v) => {
                            const nextVal = v === null ? 0 : Math.min(maxDays, Math.max(0, v));
                            onUpdate({ minOffsetDays: nextVal });
                        }}
                        className="w-20 bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-2 text-admin-fg text-sm font-black text-center focus:border-[#E2A049] outline-none"
                    />
                    <span className="text-admin-fg-secondary text-xs font-bold">
                        {formatOffsetUnit(minOffsetDays, offsetMode)}
                    </span>
                </div>

                <div className="flex items-center gap-2 bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-1.5">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={cutoffEnabled}
                            onChange={(e) =>
                                onUpdate({
                                    cutoffEnabled: e.target.checked,
                                    cutoffTime: cutoffTime || '18:00',
                                })
                            }
                            className="w-3.5 h-3.5 accent-[#E2A049] cursor-pointer"
                        />
                        <Clock size={13} className={cutoffEnabled ? accentStyles.previewIcon : 'text-admin-muted'} />
                        <span className="text-[11px] font-bold text-admin-fg-secondary">Hora de corte</span>
                    </label>
                    {cutoffEnabled && (
                        <input
                            type="time"
                            value={cutoffTime}
                            onChange={(e) => onUpdate({ cutoffTime: e.target.value || '18:00' })}
                            aria-label={`Hora de corte para ${method.name}`}
                            className="bg-admin-elevated/70 border border-admin-border rounded-lg px-2 py-1 text-admin-fg text-xs font-black outline-none focus:border-[#E2A049]"
                        />
                    )}
                </div>
            </div>

            {cutoffEnabled && (
                <p className="text-admin-fg-secondary text-[11px] leading-snug">
                    Compras desde las <strong className="text-admin-fg">{cutoffTime} hrs</strong> (hora Chile) pasan a contar desde el día siguiente.
                </p>
            )}

            {/* Vista previa en vivo */}
            <div className={`rounded-xl px-3 py-2 border text-[11px] flex items-start gap-2 ${accentStyles.previewBox}`}>
                <CalendarCheck size={14} className={`${accentStyles.previewIcon} shrink-0 mt-0.5`} />
                <div className="leading-snug">
                    <span className="opacity-85">
                        Hoy <strong>{preview.todayShort}</strong> ({preview.timeLabel} hrs)
                        {preview.pastCutoff ? ' · pasó hora de corte' : ''}:
                    </span>{' '}
                    <span>{previewPrefix} </span>
                    <strong className="text-admin-fg">{preview.firstAvailableShort}</strong>
                    {preview.skippedUnavailable && (
                        <span className="block text-[10px] opacity-80 mt-0.5">
                            El mínimo por anticipación era {preview.minDateShort}, pero se ajustó por día no habilitado o fecha bloqueada.
                        </span>
                    )}
                </div>
            </div>

            {helperNote && (
                <p className="text-admin-fg-secondary text-[11px] leading-snug flex items-start gap-1.5">
                    <Info size={13} className={`${accentStyles.badge} shrink-0 mt-0.5`} />
                    <span>{helperNote}</span>
                </p>
            )}
        </div>
    );
}

export default function ShippingMethodsCards({
    mode = 'summary',
    regions: initialRegions,
    initialConfig,
    initialBeRates,
    initialBeTransitDays,
    onSelectMethod,
}: Props) {
    const [regions, setRegions] = useState<AdminRegionRow[]>(initialRegions);
    const [config, setConfig] = useState<ShippingMethodsSettings>(() =>
        parseShippingMethodsConfig(initialConfig)
    );
    const [isSavingConfig, setIsSavingConfig] = useState(false);
    const [hasSavedConfig, setHasSavedConfig] = useState(false);

    const [beRates, setBeRates] = useState<BlueExpressHomeRates>(() =>
        parseBlueExpressRates(initialBeRates)
    );
    const [isSavingBeRates, setIsSavingBeRates] = useState(false);

    const [beTransitDays, setBeTransitDays] = useState<BlueExpressTransitTimes>(() =>
        parseBlueExpressTransitDays(initialBeTransitDays)
    );
    const [isSavingBeTransitDays, setIsSavingBeTransitDays] = useState(false);
    const [hasSavedBeTransitDays, setHasSavedBeTransitDays] = useState(false);

    // ── Bulk Pricing State ───────────────────────────────────────────────────
    const [selectedBulkRegionId, setSelectedBulkRegionId] = useState<string>(() => {
        return initialRegions.find((r) => r.code === 'RM')?.id || initialRegions[0]?.id || '';
    });
    const [bulkDirectRate, setBulkDirectRate] = useState<number>(4990);
    const [bulkEventRate, setBulkEventRate] = useState<number>(15000);
    const [isApplyingBulk, setIsApplyingBulk] = useState(false);
    const [bulkNotice, setBulkNotice] = useState<string | null>(null);

    // ── Date inputs for blackout dates ───────────────────────────────────────
    const [directNewBlockedDate, setDirectNewBlockedDate] = useState('');
    const [eventsNewBlockedDate, setEventsNewBlockedDate] = useState('');
    const [beNewBlockedDate, setBeNewBlockedDate] = useState('');

    const onChangeConfig = setConfig;
    const onChangeBeRates = setBeRates;
    const onChangeBeTransitDays = setBeTransitDays;

    const onSaveConfig = async () => {
        setIsSavingConfig(true);
        try {
            await saveShippingMethodsSettings(config);
            setHasSavedConfig(true);
            setTimeout(() => setHasSavedConfig(false), 3000);
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Error desconocido';
            alert('Error al guardar métodos de envío: ' + message);
        } finally {
            setIsSavingConfig(false);
        }
    };

    const onSaveBeRates = async () => {
        setIsSavingBeRates(true);
        try {
            await saveBlueExpressRates(parseBlueExpressRates(beRates));
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Error desconocido';
            alert('Error al guardar tarifas Blue Express: ' + message);
        } finally {
            setIsSavingBeRates(false);
        }
    };

    const onSaveBeTransitDays = async () => {
        setIsSavingBeTransitDays(true);
        try {
            await saveBlueExpressTransitDays(beTransitDays);
            setHasSavedBeTransitDays(true);
            setTimeout(() => setHasSavedBeTransitDays(false), 2500);
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Error desconocido';
            alert('Error al guardar plazos de tránsito Blue Express: ' + message);
        } finally {
            setIsSavingBeTransitDays(false);
        }
    };

    const onBulkApplyRate = async (regionId: string, target: 'direct' | 'event', rate: number) => {
        await bulkApplyRegionComunaRate({ regionId, target, rate });
    };

    const onToggleRegionCarrier = async (regionId: string, carrier: 'own' | 'blue_express') => {
        const region = regions.find((r) => r.id === regionId);
        if (!region) return;
        const zone: BlueExpressZone | null =
            carrier === 'blue_express'
                ? region.blue_express_zone || (region.code === 'RM' ? 'misma_zona' : 'centro')
                : null;
        await updateQuickRegionField(regionId, {
            shipping_carrier: carrier,
            blue_express_zone: zone,
        });
        setRegions((prev) =>
            prev.map((r) =>
                r.id === regionId
                    ? { ...r, shipping_carrier: carrier, blue_express_zone: zone }
                    : r
            )
        );
    };

    const updateMethod = (key: 'own_direct' | 'own_events' | 'blue_express', updates: Partial<ShippingMethodConfig>) => {
        onChangeConfig({
            ...config,
            [key]: {
                ...config[key],
                ...updates,
            },
        });
    };

    const toggleWeekday = (key: 'own_direct' | 'own_events' | 'blue_express', day: number) => {
        const current = config[key].availableWeekdays;
        const next = current.includes(day) ? current.filter((d) => d !== day) : [...current, day].sort();
        updateMethod(key, { availableWeekdays: next });
    };

    const addBlockedDate = (key: 'own_direct' | 'own_events' | 'blue_express', dateStr: string) => {
        if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
        const current = config[key].blockedDates || [];
        if (current.includes(dateStr)) return;
        const next = [...current, dateStr].sort();
        updateMethod(key, { blockedDates: next });
    };

    const removeBlockedDate = (key: 'own_direct' | 'own_events' | 'blue_express', dateStr: string) => {
        const current = config[key].blockedDates || [];
        const next = current.filter((d) => d !== dateStr);
        updateMethod(key, { blockedDates: next });
    };

    const handleApplyBulkDirect = async () => {
        if (!selectedBulkRegionId) return;
        const region = regions.find((r) => r.id === selectedBulkRegionId);
        const name = region?.short_name || 'la región';
        if (!confirm(`¿Estás seguro de fijar $${bulkDirectRate.toLocaleString('es-CL')} a todas las comunas de ${name}?`)) {
            return;
        }

        setIsApplyingBulk(true);
        try {
            await onBulkApplyRate(selectedBulkRegionId, 'direct', bulkDirectRate);
            setBulkNotice(`Tarifa de $${bulkDirectRate.toLocaleString('es-CL')} aplicada a todas las comunas de ${name}.`);
            setTimeout(() => setBulkNotice(null), 4000);
        } catch (err: any) {
            alert('Error al aplicar tarifa: ' + err.message);
        } finally {
            setIsApplyingBulk(false);
        }
    };

    const handleApplyBulkEvent = async () => {
        const rmRegion = regions.find((r) => r.code === 'RM') || regions[0];
        if (!rmRegion) return;
        if (!confirm(`¿Estás seguro de fijar $${bulkEventRate.toLocaleString('es-CL')} a todas las comunas de Eventos de ${rmRegion.short_name}?`)) {
            return;
        }

        setIsApplyingBulk(true);
        try {
            await onBulkApplyRate(rmRegion.id, 'event', bulkEventRate);
            setBulkNotice(`Tarifa de eventos de $${bulkEventRate.toLocaleString('es-CL')} aplicada exitosamente.`);
            setTimeout(() => setBulkNotice(null), 4000);
        } catch (err: any) {
            alert('Error al aplicar tarifa de eventos: ' + err.message);
        } finally {
            setIsApplyingBulk(false);
        }
    };

    const bulkRegion = regions.find((r) => r.id === selectedBulkRegionId);
    const beDeliveryDaysMode = getBlueExpressDeliveryDaysMode(beTransitDays);

    const beZonesPreview = useMemo(() => {
        const beMethod = config.blue_express;
        const buildForZone = (zone: 'misma_zona' | 'centro' | 'extremo') => {
            const z = beTransitDays[zone];
            return calculateDirectSaleSchedule({
                productionBusinessDays: beMethod.minOffsetDays,
                productionOffsetMode: resolveOffsetMode(beMethod, 'business'),
                cutoffEnabled: Boolean(beMethod.cutoffEnabled),
                cutoffTime: beMethod.cutoffTime,
                availableWeekdays: beMethod.availableWeekdays,
                blockedDates: beMethod.blockedDates,
                transitMinDays: z?.minDays ?? 1,
                transitMaxDays: z?.maxDays ?? 2,
                deliveryDaysMode: beDeliveryDaysMode,
            });
        };
        return {
            misma_zona: buildForZone('misma_zona'),
            centro: buildForZone('centro'),
            extremo: buildForZone('extremo'),
        };
    }, [config.blue_express, beTransitDays, beDeliveryDaysMode]);

    const formatWeekdaysSummary = (days: number[]) => {
        if (!days.length) return 'Sin días activos';
        const order = [1, 2, 3, 4, 5, 6, 0];
        const sorted = order.filter((d) => days.includes(d));
        if (sorted.length === 7) return 'Todos los días';
        if (sorted.length === 6 && !sorted.includes(0)) return 'Lun a Sáb';
        if (sorted.length === 5 && !sorted.includes(6) && !sorted.includes(0)) return 'Lun a Vie';
        return sorted.map((d) => WEEKDAY_LABELS[d]).join(', ');
    };

    const formatRuleSummary = (method: ShippingMethodConfig, defaultMode: OffsetDaysMode) => {
        const mode = resolveOffsetMode(method, defaultMode);
        const daysText = formatOffsetUnit(method.minOffsetDays, mode);
        if (method.cutoffEnabled && method.cutoffTime) {
            return `${daysText} · Corte ${method.cutoffTime} hrs`;
        }
        return daysText;
    };

    const ownDirectRegions = regions.filter(
        (r) => r.is_active && r.available_for_direct && r.shipping_carrier !== 'blue_express'
    );
    const blueExpressRegions = regions.filter(
        (r) => r.is_active && r.available_for_direct && r.shipping_carrier === 'blue_express'
    );
    const eventRegions = regions.filter((r) => r.is_active && r.available_for_events);

    const editingTitle =
        mode === 'own_direct'
            ? config.own_direct.name
            : mode === 'blue_express'
              ? config.blue_express.name
              : mode === 'own_events'
                ? config.own_events.name
                : '';

    const editingMethod = mode === 'summary' ? null : mode;

    return (
        <div className="space-y-8 animate-in fade-in duration-300">
            {bulkNotice && (
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 admin-dark:text-emerald-300 text-xs font-bold flex items-center gap-2 animate-fade-in">
                    <Check size={16} /> {bulkNotice}
                </div>
            )}

            {mode === 'summary' ? (
            <>
            {/* ═══════════════════════════════════════════════════════════════════ */}
            {/* BLOQUE 1: VENTA DIRECTA — BARRILES 5L                              */}
            {/* ═══════════════════════════════════════════════════════════════════ */}
            <section aria-labelledby="direct-shipping-heading" className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-admin-border">
                    <div className="flex items-center gap-2.5">
                        <span className="w-8 h-8 rounded-xl bg-sky-500/10 text-sky-700 admin-dark:text-sky-300 flex items-center justify-center">
                            <Beer size={16} />
                        </span>
                        <div>
                            <h3 id="direct-shipping-heading" className="text-admin-fg text-base font-black">
                                Despacho Venta Directa (Barriles 5L)
                            </h3>
                            <p className="text-admin-fg-secondary text-xs">
                                Fletes a domicilio para compra online de barriles desechables.
                            </p>
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    {/* Resumen: Reparto Propio 5L */}
                    <div className="bg-admin-surface rounded-2xl border border-admin-border p-5 shadow-lg flex flex-col justify-between gap-5">
                        <div className="space-y-4">
                            <div className="flex items-start justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-700 admin-dark:text-sky-300 flex items-center justify-center shrink-0">
                                        <Truck size={19} />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <h4 className="text-admin-fg font-black text-base truncate">
                                                {config.own_direct.name}
                                            </h4>
                                            <span
                                                className={`text-[10px] px-2 py-0.5 rounded-md font-black uppercase tracking-wider ${
                                                    config.own_direct.isActive
                                                        ? 'bg-emerald-500/15 text-emerald-700 admin-dark:text-emerald-300'
                                                        : 'bg-rose-500/15 text-rose-700 admin-dark:text-rose-300'
                                                }`}
                                            >
                                                {config.own_direct.isActive ? 'Activo' : 'Inactivo'}
                                            </span>
                                        </div>
                                        <p className="text-admin-fg-secondary text-xs mt-0.5 line-clamp-1">
                                            {config.own_direct.description}
                                        </p>
                                    </div>
                                </div>
                                <Link
                                    href="/admin/cobertura?tab=metodos&editar=reparto-propio"
                                    scroll={false}
                                    onClick={(e) => {
                                        if (!onSelectMethod || !isUnmodifiedLeftClick(e)) return;
                                        e.preventDefault();
                                        onSelectMethod('reparto-propio');
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-admin-elevated hover:bg-[#E2A049] hover:text-black text-admin-fg border border-admin-border text-xs font-black transition-colors shrink-0 no-underline"
                                >
                                    <Edit2 size={13} />
                                    Editar
                                </Link>
                            </div>

                            <div className="grid grid-cols-2 gap-3 text-xs">
                                <div className="bg-admin-elevated/60 rounded-xl p-3 border border-admin-border">
                                    <span className="block text-[10px] font-black uppercase tracking-wider text-admin-muted">
                                        Días de reparto
                                    </span>
                                    <span className="block text-admin-fg font-bold mt-1">
                                        {formatWeekdaysSummary(config.own_direct.availableWeekdays)}
                                    </span>
                                </div>
                                <div className="bg-admin-elevated/60 rounded-xl p-3 border border-admin-border">
                                    <span className="block text-[10px] font-black uppercase tracking-wider text-admin-muted">
                                        Anticipación
                                    </span>
                                    <span className="block text-admin-fg font-bold mt-1">
                                        {formatRuleSummary(config.own_direct, 'calendar')}
                                    </span>
                                </div>
                                <div className="bg-admin-elevated/60 rounded-xl p-3 border border-admin-border">
                                    <span className="block text-[10px] font-black uppercase tracking-wider text-admin-muted">
                                        Envío gratis
                                    </span>
                                    <span className="block text-admin-fg font-bold mt-1">
                                        {config.own_direct.freeShippingEnabled &&
                                        config.own_direct.freeShippingThreshold &&
                                        config.own_direct.freeShippingThreshold > 0
                                            ? config.own_direct.freeShippingThresholdType === 'liters'
                                                ? `Desde ${config.own_direct.freeShippingThreshold} L`
                                                : `Desde ${formatCurrency(config.own_direct.freeShippingThreshold)}`
                                            : 'Desactivado'}
                                    </span>
                                </div>
                                <div className="bg-admin-elevated/60 rounded-xl p-3 border border-admin-border">
                                    <span className="block text-[10px] font-black uppercase tracking-wider text-admin-muted">
                                        Cobertura y bloqueos
                                    </span>
                                    <span className="block text-admin-fg font-bold mt-1">
                                        {ownDirectRegions.length} región{ownDirectRegions.length === 1 ? '' : 'es'} ·{' '}
                                        {config.own_direct.blockedDates?.length || 0} bloqueo
                                        {(config.own_direct.blockedDates?.length || 0) === 1 ? '' : 's'}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Resumen: Blue Express */}
                    <div className="bg-admin-surface rounded-2xl border border-admin-border p-5 shadow-lg flex flex-col justify-between gap-5">
                        <div className="space-y-4">
                            <div className="flex items-start justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="w-10 h-10 rounded-xl bg-violet-500/10 text-violet-700 admin-dark:text-violet-300 flex items-center justify-center shrink-0">
                                        <Package size={19} />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <h4 className="text-admin-fg font-black text-base truncate">
                                                {config.blue_express.name}
                                            </h4>
                                            <span
                                                className={`text-[10px] px-2 py-0.5 rounded-md font-black uppercase tracking-wider ${
                                                    config.blue_express.isActive
                                                        ? 'bg-emerald-500/15 text-emerald-700 admin-dark:text-emerald-300'
                                                        : 'bg-rose-500/15 text-rose-700 admin-dark:text-rose-300'
                                                }`}
                                            >
                                                {config.blue_express.isActive ? 'Activo' : 'Inactivo'}
                                            </span>
                                        </div>
                                        <p className="text-admin-fg-secondary text-xs mt-0.5 line-clamp-1">
                                            {config.blue_express.description}
                                        </p>
                                    </div>
                                </div>
                                <Link
                                    href="/admin/cobertura?tab=metodos&editar=blue-express"
                                    scroll={false}
                                    onClick={(e) => {
                                        if (!onSelectMethod || !isUnmodifiedLeftClick(e)) return;
                                        e.preventDefault();
                                        onSelectMethod('blue-express');
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-admin-elevated hover:bg-[#E2A049] hover:text-black text-admin-fg border border-admin-border text-xs font-black transition-colors shrink-0 no-underline"
                                >
                                    <Edit2 size={13} />
                                    Editar y Tarifas
                                </Link>
                            </div>

                            <div className="grid grid-cols-2 gap-3 text-xs">
                                <div className="bg-admin-elevated/60 rounded-xl p-3 border border-admin-border">
                                    <span className="block text-[10px] font-black uppercase tracking-wider text-admin-muted">
                                        Entrega en sucursal
                                    </span>
                                    <span className="block text-admin-fg font-bold mt-1">
                                        {formatWeekdaysSummary(config.blue_express.availableWeekdays)}
                                    </span>
                                </div>
                                <div className="bg-admin-elevated/60 rounded-xl p-3 border border-admin-border">
                                    <span className="block text-[10px] font-black uppercase tracking-wider text-admin-muted">
                                        Preparación
                                    </span>
                                    <span className="block text-admin-fg font-bold mt-1">
                                        {formatRuleSummary(config.blue_express, 'business')}
                                    </span>
                                </div>
                                <div className="col-span-2 bg-admin-elevated/60 rounded-xl p-3 border border-admin-border">
                                    <span className="block text-[10px] font-black uppercase tracking-wider text-admin-muted mb-1.5">
                                        Tarifas vigentes (M 1 barril / L 2–4 barriles) · {blueExpressRegions.length} regiones
                                    </span>
                                    <div className="grid grid-cols-3 gap-2 text-[11px]">
                                        <div>
                                            <span className="text-admin-muted block">Misma zona</span>
                                            <span className="text-violet-700 admin-dark:text-violet-300 font-black">
                                                {formatCurrency(beRates.misma_zona.M)} / {formatCurrency(beRates.misma_zona.L)}
                                            </span>
                                        </div>
                                        <div>
                                            <span className="text-admin-muted block">Centro</span>
                                            <span className="text-violet-700 admin-dark:text-violet-300 font-black">
                                                {formatCurrency(beRates.centro.M)} / {formatCurrency(beRates.centro.L)}
                                            </span>
                                        </div>
                                        <div>
                                            <span className="text-admin-muted block">Extremo</span>
                                            <span className="text-violet-700 admin-dark:text-violet-300 font-black">
                                                {formatCurrency(beRates.extremo.M)} / {formatCurrency(beRates.extremo.L)}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* ═══════════════════════════════════════════════════════════════════ */}
            {/* BLOQUE 2: EVENTOS — MUROS Y DISPENSADORES                          */}
            {/* ═══════════════════════════════════════════════════════════════════ */}
            <section aria-labelledby="events-shipping-heading" className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-admin-border">
                    <div className="flex items-center gap-2.5">
                        <span className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-700 admin-dark:text-amber-300 flex items-center justify-center">
                            <Calendar size={16} />
                        </span>
                        <div>
                            <h3 id="events-shipping-heading" className="text-admin-fg text-base font-black">
                                Traslado y Montaje de Eventos
                            </h3>
                            <p className="text-admin-fg-secondary text-xs">
                                Fletes, instalación y retiro de dispensadores portátiles y muros de coctelería.
                            </p>
                        </div>
                    </div>
                </div>

                <div className="bg-admin-surface rounded-2xl border border-admin-border p-5 shadow-lg space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-700 admin-dark:text-amber-300 flex items-center justify-center shrink-0">
                                <Calendar size={19} />
                            </div>
                            <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <h4 className="text-admin-fg font-black text-base truncate">
                                        {config.own_events.name}
                                    </h4>
                                    <span
                                        className={`text-[10px] px-2 py-0.5 rounded-md font-black uppercase tracking-wider ${
                                            config.own_events.isActive
                                                ? 'bg-emerald-500/15 text-emerald-700 admin-dark:text-emerald-300'
                                                : 'bg-rose-500/15 text-rose-700 admin-dark:text-rose-300'
                                        }`}
                                    >
                                        {config.own_events.isActive ? 'Activo' : 'Inactivo'}
                                    </span>
                                </div>
                                <p className="text-admin-fg-secondary text-xs mt-0.5">
                                    {config.own_events.description}
                                </p>
                            </div>
                        </div>
                        <Link
                            href="/admin/cobertura?tab=metodos&editar=eventos"
                            scroll={false}
                            onClick={(e) => {
                                if (!onSelectMethod || !isUnmodifiedLeftClick(e)) return;
                                e.preventDefault();
                                onSelectMethod('eventos');
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-admin-elevated hover:bg-[#E2A049] hover:text-black text-admin-fg border border-admin-border text-xs font-black transition-colors shrink-0 self-start sm:self-auto no-underline"
                        >
                            <Edit2 size={13} />
                            Editar
                        </Link>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <div className="bg-admin-elevated/60 rounded-xl p-3 border border-admin-border">
                            <span className="block text-[10px] font-black uppercase tracking-wider text-admin-muted">
                                Días operativos
                            </span>
                            <span className="block text-admin-fg font-bold mt-1">
                                {formatWeekdaysSummary(config.own_events.availableWeekdays)}
                            </span>
                        </div>
                        <div className="bg-admin-elevated/60 rounded-xl p-3 border border-admin-border">
                            <span className="block text-[10px] font-black uppercase tracking-wider text-admin-muted">
                                Anticipación mínima
                            </span>
                            <span className="block text-admin-fg font-bold mt-1">
                                {formatRuleSummary(config.own_events, 'business')}
                            </span>
                        </div>
                        <div className="bg-admin-elevated/60 rounded-xl p-3 border border-admin-border">
                            <span className="block text-[10px] font-black uppercase tracking-wider text-admin-muted">
                                Cobertura y bloqueos
                            </span>
                            <span className="block text-admin-fg font-bold mt-1">
                                {eventRegions.length} región{eventRegions.length === 1 ? '' : 'es'} ·{' '}
                                {config.own_events.blockedDates?.length || 0} bloqueo
                                {(config.own_events.blockedDates?.length || 0) === 1 ? '' : 's'}
                            </span>
                        </div>
                    </div>
                </div>
            </section>
            </>
            ) : (
            <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-admin-border">
                    <div className="space-y-1.5">
                        <Link
                            href="/admin/cobertura?tab=metodos"
                            scroll={false}
                            onClick={(e) => {
                                if (!onSelectMethod || !isUnmodifiedLeftClick(e)) return;
                                e.preventDefault();
                                onSelectMethod(null);
                            }}
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-admin-muted hover:text-admin-accent transition-colors no-underline"
                        >
                            <ArrowLeft size={14} />
                            Volver a Métodos de Envío
                        </Link>
                        <h2 className="text-admin-fg text-xl font-black">{editingTitle}</h2>
                    </div>
                    <div className="flex items-center gap-2.5 self-start sm:self-auto">
                        {hasSavedConfig && (
                            <span className="text-xs font-bold text-emerald-700 admin-dark:text-emerald-300 bg-emerald-500/10 px-3 py-1.5 rounded-xl border border-emerald-500/20 flex items-center gap-1">
                                <Check size={14} /> Guardado
                            </span>
                        )}
                        <button
                            type="button"
                            onClick={() => void onSaveConfig()}
                            disabled={isSavingConfig}
                            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#E2A049] text-black text-xs font-black uppercase tracking-wider hover:bg-[#d4933d] active:scale-95 transition-all shadow-lg shadow-[#E2A049]/15 disabled:opacity-50 cursor-pointer"
                        >
                            {isSavingConfig ? <RefreshCw size={13} className="animate-spin" /> : <Check size={13} />}
                            {isSavingConfig ? 'Guardando...' : 'Guardar Cambios'}
                        </button>
                    </div>
                </div>

                <div className="bg-admin-surface rounded-2xl border border-admin-border p-6 shadow-xl space-y-6">

            {/* ═══════════════════════════════════════════════════════════════════ */}
            {/* TARJETA 1: TRANSPORTE PROPIO (BARRILES DESECHABLES)               */}
            {/* ═══════════════════════════════════════════════════════════════════ */}
            {editingMethod === 'own_direct' && (
            <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-admin-border">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-700 admin-dark:text-sky-300 flex items-center justify-center font-black">
                            <Truck size={20} />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <h4 className="text-admin-fg font-black text-base">
                                    {config.own_direct.name}
                                </h4>
                                <span className="text-[9px] bg-sky-500/20 text-sky-700 admin-dark:text-sky-300 px-2 py-0.5 rounded-md font-black tracking-widest uppercase">
                                    Venta Directa
                                </span>
                            </div>
                            <p className="text-admin-fg-secondary text-xs mt-0.5">
                                {config.own_direct.description}
                            </p>
                        </div>
                    </div>
                    <label className="flex items-center gap-3 cursor-pointer self-start sm:self-auto">
                        <input
                            type="checkbox"
                            checked={config.own_direct.isActive}
                            onChange={(e) => updateMethod('own_direct', { isActive: e.target.checked })}
                            className="w-5 h-5 accent-[#E2A049] cursor-pointer rounded-md bg-admin-elevated/70"
                        />
                        <span className="text-xs font-black text-admin-fg-secondary uppercase tracking-wider">
                            {config.own_direct.isActive ? 'Habilitado' : 'Inactivo'}
                        </span>
                    </label>
                </div>

                {/* Reglas de Entrega */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Días habituales */}
                    <div>
                        <label className="block text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest mb-2.5">
                            Días de entrega habilitados
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                            {[1, 2, 3, 4, 5, 6, 0].map((day) => {
                                const active = config.own_direct.availableWeekdays.includes(day);
                                return (
                                    <button
                                        key={day}
                                        type="button"
                                        onClick={() => toggleWeekday('own_direct', day)}
                                        className={`px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                                            active
                                                ? 'bg-sky-500/20 text-sky-700 admin-dark:text-sky-300 border border-sky-500/40 shadow-sm'
                                                : 'bg-admin-elevated/70 text-admin-muted border border-admin-border hover:text-admin-fg-secondary'
                                        }`}
                                    >
                                        {WEEKDAY_LABELS[day]}
                                    </button>
                                );
                            })}
                        </div>
                        <p className="text-admin-muted text-[11px] mt-2">
                            Los días desmarcados se bloquearán automáticamente en el calendario del cliente.
                        </p>
                    </div>

                    {/* Anticipación mínima */}
                    <AnticipationRuleEditor
                        methodKey="own_direct"
                        title="Anticipación mínima de compra"
                        method={config.own_direct}
                        maxDays={30}
                        accent="sky"
                        previewPrefix="primera entrega disponible"
                        onUpdate={(updates) => updateMethod('own_direct', updates)}
                    />
                </div>

                {/* Franja de entrega */}
                <div>
                    <label className="block text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest mb-2">
                        Indicación de horario para el cliente
                    </label>
                    <input
                        type="text"
                        value={config.own_direct.deliveryWindow || ''}
                        onChange={(e) => updateMethod('own_direct', { deliveryWindow: e.target.value })}
                        placeholder="Durante todo el día (09:00 a 20:00 hrs)"
                        className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-2.5 text-admin-fg text-xs font-bold focus:border-[#E2A049] outline-none"
                    />
                </div>

                {/* Fechas Bloqueadas (Blackout Dates) */}
                <div className="bg-admin-elevated/70 rounded-xl p-4 border border-admin-border space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                            <span className="text-admin-fg text-xs font-black flex items-center gap-1.5">
                                <Lock size={14} className="text-rose-700 admin-dark:text-rose-300" />
                                Fechas Bloqueadas / Sin Reparto
                            </span>
                            <p className="text-admin-muted text-[11px] mt-0.5">
                                Días puntuales (feriados, mantenciones o cupos llenos) donde no se podrán agendar entregas.
                            </p>
                        </div>
                        <div className="flex items-center gap-2">
                            <input
                                type="date"
                                value={directNewBlockedDate}
                                onChange={(e) => setDirectNewBlockedDate(e.target.value)}
                                className="bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-1.5 text-admin-fg text-xs font-bold outline-none focus:border-rose-400"
                            />
                            <button
                                type="button"
                                onClick={() => {
                                    addBlockedDate('own_direct', directNewBlockedDate);
                                    setDirectNewBlockedDate('');
                                }}
                                disabled={!directNewBlockedDate}
                                className="px-3 py-1.5 rounded-xl bg-rose-500/20 text-rose-700 admin-dark:text-rose-300 border border-rose-500/30 text-xs font-black uppercase hover:bg-rose-500/30 disabled:opacity-30 cursor-pointer"
                            >
                                + Bloquear
                            </button>
                        </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-2">
                        {(!config.own_direct.blockedDates || config.own_direct.blockedDates.length === 0) ? (
                            <span className="text-admin-muted text-xs italic">
                                No hay fechas bloqueadas actualmente. Todas las fechas según los días operativos están disponibles.
                            </span>
                        ) : (
                            config.own_direct.blockedDates.map((dateStr) => (
                                <span
                                    key={dateStr}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-700 admin-dark:text-rose-300 text-xs font-bold"
                                >
                                    <Lock size={12} />
                                    {formatBlockedDateReadable(dateStr)}
                                    <button
                                        type="button"
                                        onClick={() => removeBlockedDate('own_direct', dateStr)}
                                        className="text-rose-700 admin-dark:text-rose-300 hover:text-rose-200 ml-1 p-0.5 rounded cursor-pointer"
                                        title="Desbloquear fecha"
                                    >
                                        <X size={12} />
                                    </button>
                                </span>
                            ))
                        )}
                    </div>
                </div>

                {/* Envío Gratis */}
                <div className="bg-admin-elevated/70 rounded-xl p-4 border border-admin-border space-y-3">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Sparkles size={16} className="text-amber-700 admin-dark:text-amber-300" />
                            <span className="text-admin-fg text-xs font-black">
                                Envío Gratis en Venta Directa (Opcional)
                            </span>
                        </div>
                        <label className="flex items-center gap-2 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={config.own_direct.freeShippingEnabled}
                                onChange={(e) =>
                                    updateMethod('own_direct', { freeShippingEnabled: e.target.checked })
                                }
                                className="w-4 h-4 accent-[#E2A049] cursor-pointer"
                            />
                            <span className="text-xs font-bold text-admin-fg-secondary">Activar regla</span>
                        </label>
                    </div>

                    {config.own_direct.freeShippingEnabled && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-admin-border">
                            <div>
                                <label className="block text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest mb-1.5">
                                    Tipo de umbral
                                </label>
                                <select
                                    value={config.own_direct.freeShippingThresholdType || 'amount'}
                                    onChange={(e) =>
                                        updateMethod('own_direct', {
                                            freeShippingThresholdType: e.target.value as 'amount' | 'liters',
                                        })
                                    }
                                    className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-2 text-admin-fg text-xs font-bold outline-none"
                                >
                                    <option value="amount">Por monto total del pedido ($ CLP)</option>
                                    <option value="liters">Por cantidad de litros (ej: ≥ 15L)</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest mb-1.5">
                                    {config.own_direct.freeShippingThresholdType === 'liters'
                                        ? 'Litros mínimos para envío gratis'
                                        : 'Monto mínimo para envío gratis ($)'}
                                </label>
                                <div className="flex items-center gap-1 bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-2">
                                    {config.own_direct.freeShippingThresholdType !== 'liters' && (
                                        <span className="text-admin-muted text-xs font-bold">$</span>
                                    )}
                                    {config.own_direct.freeShippingThresholdType === 'liters' ? (
                                        <NumberInput
                                            mode="integer"
                                            min={0}
                                            value={config.own_direct.freeShippingThreshold || 0}
                                            emptyBehavior="zero"
                                            onValueChange={(v) =>
                                                updateMethod('own_direct', {
                                                    freeShippingThreshold: Math.max(0, v ?? 0),
                                                })
                                            }
                                            className="w-full bg-transparent border-none text-emerald-700 admin-dark:text-emerald-300 text-xs font-black outline-none"
                                        />
                                    ) : (
                                        <CurrencyInput
                                            min={0}
                                            value={config.own_direct.freeShippingThreshold || 0}
                                            emptyBehavior="zero"
                                            onValueChange={(v) =>
                                                updateMethod('own_direct', {
                                                    freeShippingThreshold: Math.max(0, v ?? 0),
                                                })
                                            }
                                            className="w-full bg-transparent border-none text-emerald-700 admin-dark:text-emerald-300 text-xs font-black outline-none"
                                        />
                                    )}
                                    {config.own_direct.freeShippingThresholdType === 'liters' && (
                                        <span className="text-admin-fg-secondary text-xs font-bold">L</span>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* ── Herramienta Masiva: Copiar tarifa a todas las comunas ── */}
                <div className="bg-sky-500/5 rounded-xl p-4 border border-sky-500/15 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                            <span className="text-sky-700 admin-dark:text-sky-300 text-xs font-black flex items-center gap-1.5">
                                <Copy size={14} />
                                Asignación Rápida de Tarifa por Región
                            </span>
                            <p className="text-admin-fg-secondary text-[11px] mt-0.5">
                                Escribe un valor base y aplícalo de golpe a todas las comunas de una región. Luego podrás modificar comunas puntuales en la matriz.
                            </p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                        <div>
                            <label className="block text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest mb-1.5">
                                Región destino
                            </label>
                            <select
                                value={selectedBulkRegionId}
                                onChange={(e) => setSelectedBulkRegionId(e.target.value)}
                                className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-2.5 text-admin-fg text-xs font-bold outline-none"
                            >
                                {regions.map((r) => (
                                    <option key={r.id} value={r.id} className="bg-admin-surface">
                                        {r.name} ({r.short_name})
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest mb-1.5">
                                Tarifa de despacho a aplicar
                            </label>
                            <div className="flex items-center gap-1 bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-2">
                                <span className="text-admin-muted text-xs font-bold">$</span>
                                <CurrencyInput
                                    min={0}
                                    value={bulkDirectRate}
                                    emptyBehavior="zero"
                                    onValueChange={(v) => setBulkDirectRate(Math.max(0, v ?? 0))}
                                    className="w-full bg-transparent border-none text-sky-700 admin-dark:text-sky-300 text-sm font-black outline-none"
                                />
                            </div>
                        </div>
                        <div>
                            <button
                                type="button"
                                onClick={() => void handleApplyBulkDirect()}
                                disabled={isApplyingBulk}
                                className="w-full px-4 py-2.5 rounded-xl bg-sky-500/20 text-sky-700 admin-dark:text-sky-300 border border-sky-500/30 text-xs font-black uppercase tracking-wider hover:bg-sky-500/30 active:scale-95 transition-all disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                            >
                                {isApplyingBulk ? <RefreshCw size={14} className="animate-spin" /> : <Copy size={14} />}
                                Copiar a {bulkRegion?.short_name || 'Región'}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
            )}

            {/* ═══════════════════════════════════════════════════════════════════ */}
            {/* TARJETA 2: TRANSPORTE Y MONTAJE (EVENTOS)                         */}
            {/* ═══════════════════════════════════════════════════════════════════ */}
            {editingMethod === 'own_events' && (
            <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-admin-border">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-700 admin-dark:text-amber-300 flex items-center justify-center font-black">
                            <Calendar size={20} />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <h4 className="text-admin-fg font-black text-base">
                                    {config.own_events.name}
                                </h4>
                                <span className="text-[9px] bg-amber-500/20 text-amber-700 admin-dark:text-amber-300 px-2 py-0.5 rounded-md font-black tracking-widest uppercase">
                                    Eventos y Barras
                                </span>
                            </div>
                            <p className="text-admin-fg-secondary text-xs mt-0.5">
                                {config.own_events.description}
                            </p>
                        </div>
                    </div>
                    <label className="flex items-center gap-3 cursor-pointer self-start sm:self-auto">
                        <input
                            type="checkbox"
                            checked={config.own_events.isActive}
                            onChange={(e) => updateMethod('own_events', { isActive: e.target.checked })}
                            className="w-5 h-5 accent-[#E2A049] cursor-pointer rounded-md bg-admin-elevated/70"
                        />
                        <span className="text-xs font-black text-admin-fg-secondary uppercase tracking-wider">
                            {config.own_events.isActive ? 'Habilitado' : 'Inactivo'}
                        </span>
                    </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Días habituales */}
                    <div>
                        <label className="block text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest mb-2.5">
                            Días de servicio de eventos
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                            {[1, 2, 3, 4, 5, 6, 0].map((day) => {
                                const active = config.own_events.availableWeekdays.includes(day);
                                return (
                                    <button
                                        key={day}
                                        type="button"
                                        onClick={() => toggleWeekday('own_events', day)}
                                        className={`px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                                            active
                                                ? 'bg-amber-500/20 text-amber-700 admin-dark:text-amber-300 border border-amber-500/40 shadow-sm'
                                                : 'bg-admin-elevated/70 text-admin-muted border border-admin-border hover:text-admin-fg-secondary'
                                        }`}
                                    >
                                        {WEEKDAY_LABELS[day]}
                                    </button>
                                );
                            })}
                        </div>
                        <p className="text-admin-muted text-[11px] mt-2">
                            Permite asegurar personal y coordinación de barriles y dispensadores para cada fecha.
                        </p>
                    </div>

                    {/* Anticipación eventos */}
                    <AnticipationRuleEditor
                        methodKey="own_events"
                        title="Anticipación mínima para eventos"
                        method={config.own_events}
                        maxDays={60}
                        accent="amber"
                        previewPrefix="primera fecha agendable"
                        onUpdate={(updates) => updateMethod('own_events', updates)}
                    />
                </div>

                <div className="bg-admin-elevated/70 rounded-xl p-4 border border-admin-border text-admin-fg-secondary text-xs flex items-start gap-2">
                    <Info size={15} className="text-amber-700 admin-dark:text-amber-300 shrink-0 mt-0.5" />
                    <span>
                        <strong className="text-admin-fg">Horarios de Reserva y Retiro:</strong> El cliente selecciona el horario de inicio y elige retiro el mismo día o día siguiente (12:00 a 14:00 hrs) en su reserva.
                    </span>
                </div>

                {/* Fechas Bloqueadas Eventos */}
                <div className="bg-admin-elevated/70 rounded-xl p-4 border border-admin-border space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                            <span className="text-admin-fg text-xs font-black flex items-center gap-1.5">
                                <Lock size={14} className="text-rose-700 admin-dark:text-rose-300" />
                                Fechas Bloqueadas para Eventos (Sobredemanda)
                            </span>
                            <p className="text-admin-muted text-[11px] mt-0.5">
                                Si un fin de semana tienes la capacidad completa de dispensadores, bloquea la fecha aquí para que nadie más agende.
                            </p>
                        </div>
                        <div className="flex items-center gap-2">
                            <input
                                type="date"
                                value={eventsNewBlockedDate}
                                onChange={(e) => setEventsNewBlockedDate(e.target.value)}
                                className="bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-1.5 text-admin-fg text-xs font-bold outline-none focus:border-rose-400"
                            />
                            <button
                                type="button"
                                onClick={() => {
                                    addBlockedDate('own_events', eventsNewBlockedDate);
                                    setEventsNewBlockedDate('');
                                }}
                                disabled={!eventsNewBlockedDate}
                                className="px-3 py-1.5 rounded-xl bg-rose-500/20 text-rose-700 admin-dark:text-rose-300 border border-rose-500/30 text-xs font-black uppercase hover:bg-rose-500/30 disabled:opacity-30 cursor-pointer"
                            >
                                + Bloquear
                            </button>
                        </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-2">
                        {(!config.own_events.blockedDates || config.own_events.blockedDates.length === 0) ? (
                            <span className="text-admin-muted text-xs italic">
                                No hay fechas bloqueadas para eventos. Todos los días están disponibles.
                            </span>
                        ) : (
                            config.own_events.blockedDates.map((dateStr) => (
                                <span
                                    key={dateStr}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-700 admin-dark:text-rose-300 text-xs font-bold"
                                >
                                    <Lock size={12} />
                                    {formatBlockedDateReadable(dateStr)}
                                    <button
                                        type="button"
                                        onClick={() => removeBlockedDate('own_events', dateStr)}
                                        className="text-rose-700 admin-dark:text-rose-300 hover:text-rose-200 ml-1 p-0.5 rounded cursor-pointer"
                                        title="Desbloquear fecha"
                                    >
                                        <X size={12} />
                                    </button>
                                </span>
                            ))
                        )}
                    </div>
                </div>

                {/* Envío Gratis Eventos */}
                <div className="bg-admin-elevated/70 rounded-xl p-4 border border-admin-border space-y-3">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Sparkles size={16} className="text-emerald-700 admin-dark:text-emerald-300" />
                            <span className="text-admin-fg text-xs font-black">
                                Regla de Traslado Gratis en Eventos
                            </span>
                        </div>
                        <label className="flex items-center gap-2 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={config.own_events.freeShippingEnabled}
                                onChange={(e) =>
                                    updateMethod('own_events', { freeShippingEnabled: e.target.checked })
                                }
                                className="w-4 h-4 accent-[#E2A049] cursor-pointer"
                            />
                            <span className="text-xs font-bold text-admin-fg-secondary">Activar regla</span>
                        </label>
                    </div>

                    {config.own_events.freeShippingEnabled && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-admin-border">
                            <div>
                                <label className="block text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest mb-1.5">
                                    Tipo de umbral
                                </label>
                                <select
                                    value={config.own_events.freeShippingThresholdType || 'liters'}
                                    onChange={(e) =>
                                        updateMethod('own_events', {
                                            freeShippingThresholdType: e.target.value as 'amount' | 'liters',
                                        })
                                    }
                                    className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-2 text-admin-fg text-xs font-bold outline-none"
                                >
                                    <option value="liters">Por cantidad de Litros (ej: ≥ 50L gratis)</option>
                                    <option value="amount">Por monto total del evento ($ CLP)</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest mb-1.5">
                                    {config.own_events.freeShippingThresholdType === 'amount'
                                        ? 'Monto mínimo para traslado gratis ($)'
                                        : 'Litros mínimos para traslado gratis (L)'}
                                </label>
                                <div className="flex items-center gap-1 bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-2">
                                    {config.own_events.freeShippingThresholdType === 'amount' && (
                                        <span className="text-admin-muted text-xs font-bold">$</span>
                                    )}
                                    {config.own_events.freeShippingThresholdType === 'amount' ? (
                                        <CurrencyInput
                                            min={0}
                                            value={config.own_events.freeShippingThreshold || 0}
                                            emptyBehavior="zero"
                                            onValueChange={(v) =>
                                                updateMethod('own_events', {
                                                    freeShippingThreshold: Math.max(0, v ?? 0),
                                                })
                                            }
                                            className="w-full bg-transparent border-none text-emerald-700 admin-dark:text-emerald-300 text-xs font-black outline-none"
                                        />
                                    ) : (
                                        <NumberInput
                                            mode="integer"
                                            min={0}
                                            value={config.own_events.freeShippingThreshold || 0}
                                            emptyBehavior="zero"
                                            onValueChange={(v) =>
                                                updateMethod('own_events', {
                                                    freeShippingThreshold: Math.max(0, v ?? 0),
                                                })
                                            }
                                            className="w-full bg-transparent border-none text-emerald-700 admin-dark:text-emerald-300 text-xs font-black outline-none"
                                        />
                                    )}
                                    {config.own_events.freeShippingThresholdType === 'liters' && (
                                        <span className="text-admin-fg-secondary text-xs font-bold">L</span>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* Copia Masiva Eventos */}
                <div className="bg-amber-500/5 rounded-xl p-4 border border-amber-500/15 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                            <span className="text-amber-700 admin-dark:text-amber-300 text-xs font-black flex items-center gap-1.5">
                                <Copy size={14} />
                                Tarifa Base de Traslado para RM
                            </span>
                            <p className="text-admin-fg-secondary text-[11px] mt-0.5">
                                Fija la misma tarifa de traslado para todas las comunas de eventos en la Región Metropolitana.
                            </p>
                        </div>
                        <div className="flex items-center gap-2">
                            <div className="flex items-center gap-1 bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-2">
                                <span className="text-admin-muted text-xs font-bold">$</span>
                                <CurrencyInput
                                    min={0}
                                    value={bulkEventRate}
                                    emptyBehavior="zero"
                                    onValueChange={(v) => setBulkEventRate(Math.max(0, v ?? 0))}
                                    className="w-28 bg-transparent border-none text-amber-700 admin-dark:text-amber-300 text-sm font-black outline-none"
                                />
                            </div>
                            <button
                                type="button"
                                onClick={() => void handleApplyBulkEvent()}
                                disabled={isApplyingBulk}
                                className="px-4 py-2.5 rounded-xl bg-amber-500/20 text-amber-700 admin-dark:text-amber-300 border border-amber-500/30 text-xs font-black uppercase hover:bg-amber-500/30 active:scale-95 transition-all disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                            >
                                {isApplyingBulk ? <RefreshCw size={14} className="animate-spin" /> : <Copy size={14} />}
                                Aplicar a Eventos RM
                            </button>
                        </div>
                    </div>
                </div>
            </div>
            )}

            {/* ═══════════════════════════════════════════════════════════════════ */}
            {/* TARJETA 3: BLUE EXPRESS (COURIER NACIONAL)                        */}
            {/* ═══════════════════════════════════════════════════════════════════ */}
            {editingMethod === 'blue_express' && (
            <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-admin-border">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-violet-500/10 text-violet-700 admin-dark:text-violet-300 flex items-center justify-center font-black">
                            <Package size={20} />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <h4 className="text-admin-fg font-black text-base">
                                    {config.blue_express.name}
                                </h4>
                                <span className="text-[9px] bg-violet-500/20 text-violet-700 admin-dark:text-violet-300 px-2 py-0.5 rounded-md font-black tracking-widest uppercase">
                                    Courier Encomiendas
                                </span>
                            </div>
                            <p className="text-admin-fg-secondary text-xs mt-0.5">
                                {config.blue_express.description}
                            </p>
                        </div>
                    </div>
                    <label className="flex items-center gap-3 cursor-pointer self-start sm:self-auto">
                        <input
                            type="checkbox"
                            checked={config.blue_express.isActive}
                            onChange={(e) => updateMethod('blue_express', { isActive: e.target.checked })}
                            className="w-5 h-5 accent-[#E2A049] cursor-pointer rounded-md bg-admin-elevated/70"
                        />
                        <span className="text-xs font-black text-admin-fg-secondary uppercase tracking-wider">
                            {config.blue_express.isActive ? 'Habilitado' : 'Inactivo'}
                        </span>
                    </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Días entrega a BE */}
                    <div>
                        <label className="block text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest mb-2.5">
                            Días de entrega en oficina Blue Express
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                            {[1, 2, 3, 4, 5, 6, 0].map((day) => {
                                const active = config.blue_express.availableWeekdays.includes(day);
                                return (
                                    <button
                                        key={day}
                                        type="button"
                                        onClick={() => toggleWeekday('blue_express', day)}
                                        className={`px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                                            active
                                                ? 'bg-violet-500/20 text-violet-700 admin-dark:text-violet-300 border border-violet-500/40 shadow-sm'
                                                : 'bg-admin-elevated/70 text-admin-muted border border-admin-border hover:text-admin-fg-secondary'
                                        }`}
                                    >
                                        {WEEKDAY_LABELS[day]}
                                    </button>
                                );
                            })}
                        </div>
                        <p className="text-admin-muted text-[11px] mt-2">
                            Días en que llevas los paquetes a la sucursal de Blue Express (también agenda ese día en Google Calendar).
                        </p>
                    </div>

                    {/* Anticipación preparación */}
                    <AnticipationRuleEditor
                        methodKey="blue_express"
                        title="Preparación hasta entregar en sucursal Blue Express"
                        method={config.blue_express}
                        maxDays={15}
                        accent="violet"
                        previewPrefix="entrega en sucursal Blue Express"
                        helperNote="A esta fecha se le suman automáticamente los días de tránsito configurados abajo para mostrar el rango estimado al comprador."
                        onUpdate={(updates) => updateMethod('blue_express', updates)}
                    />
                </div>

                {/* Fechas bloqueadas Blue Express */}
                <div className="bg-admin-elevated/70 rounded-xl p-4 border border-admin-border space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                            <span className="text-admin-fg text-xs font-black flex items-center gap-1.5">
                                <Lock size={14} className="text-rose-700 admin-dark:text-rose-300" />
                                Fechas Bloqueadas para Blue Express
                            </span>
                            <p className="text-admin-muted text-[11px] mt-0.5">
                                Días en que la sucursal de Blue Express esté cerrada o no puedas despachar bultos.
                            </p>
                        </div>
                        <div className="flex items-center gap-2">
                            <input
                                type="date"
                                value={beNewBlockedDate}
                                onChange={(e) => setBeNewBlockedDate(e.target.value)}
                                className="bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-1.5 text-admin-fg text-xs font-bold outline-none focus:border-rose-400"
                            />
                            <button
                                type="button"
                                onClick={() => {
                                    addBlockedDate('blue_express', beNewBlockedDate);
                                    setBeNewBlockedDate('');
                                }}
                                disabled={!beNewBlockedDate}
                                className="px-3 py-1.5 rounded-xl bg-rose-500/20 text-rose-700 admin-dark:text-rose-300 border border-rose-500/30 text-xs font-black uppercase hover:bg-rose-500/30 disabled:opacity-30 cursor-pointer"
                            >
                                + Bloquear
                            </button>
                        </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-2">
                        {(!config.blue_express.blockedDates || config.blue_express.blockedDates.length === 0) ? (
                            <span className="text-admin-muted text-xs italic">
                                No hay fechas bloqueadas para Blue Express.
                            </span>
                        ) : (
                            config.blue_express.blockedDates.map((dateStr) => (
                                <span
                                    key={dateStr}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-700 admin-dark:text-rose-300 text-xs font-bold"
                                >
                                    <Lock size={12} />
                                    {formatBlockedDateReadable(dateStr)}
                                    <button
                                        type="button"
                                        onClick={() => removeBlockedDate('blue_express', dateStr)}
                                        className="text-rose-700 admin-dark:text-rose-300 hover:text-rose-200 ml-1 p-0.5 rounded cursor-pointer"
                                        title="Desbloquear fecha"
                                    >
                                        <X size={12} />
                                    </button>
                                </span>
                            ))
                        )}
                    </div>
                </div>

                {onToggleRegionCarrier && (
                    <div className="bg-admin-elevated/70 rounded-xl p-4 border border-admin-border space-y-2.5">
                        <div>
                            <span className="text-admin-fg text-xs font-black flex items-center gap-1.5">
                                <Truck size={14} className="text-violet-700 admin-dark:text-violet-300" />
                                Regiones que usan Blue Express (Barriles 5L)
                            </span>
                            <p className="text-admin-muted text-[11px] mt-0.5">
                                Haz clic en una región para alternar entre <strong className="text-admin-fg">Blue Express</strong> y <strong className="text-admin-fg">Reparto propio</strong>. La zona (Misma zona / Centro / Extremo) y las excepciones por comuna en RM se ajustan en <em>Regiones y Comunas</em>.
                            </p>
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                            {[...regions]
                                .sort((a, b) => a.display_order - b.display_order)
                                .map((region) => {
                                    const isBe = region.shipping_carrier === 'blue_express';
                                    return (
                                        <button
                                            key={region.id}
                                            type="button"
                                            onClick={() =>
                                                void onToggleRegionCarrier(
                                                    region.id,
                                                    isBe ? 'own' : 'blue_express'
                                                )
                                            }
                                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                                                isBe
                                                    ? 'bg-violet-500/20 text-violet-700 admin-dark:text-violet-300 border-violet-500/40'
                                                    : 'bg-admin-surface text-admin-muted border-admin-border hover:text-admin-fg'
                                            }`}
                                            title={
                                                isBe
                                                    ? `${region.name}: Blue Express (clic para cambiar a Reparto propio)`
                                                    : `${region.name}: Reparto propio (clic para cambiar a Blue Express)`
                                            }
                                        >
                                            {region.short_name}
                                            {isBe ? ' · BE' : ''}
                                        </button>
                                    );
                                })}
                        </div>
                    </div>
                )}

                {/* Tarifas Oficiales Blue Express (Domicilio) */}
                <div className="bg-admin-elevated/70 rounded-xl p-5 border border-admin-border space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                            <span className="text-admin-fg text-xs font-black flex items-center gap-1.5">
                                <DollarSign size={14} className="text-violet-700 admin-dark:text-violet-300" />
                                Tarifario de Encomiendas Blue Express (A Domicilio)
                            </span>
                            <p className="text-admin-fg-secondary text-[11px] mt-0.5">
                                Paquete M (1 barril, hasta 6 kg) · Paquete L (2 a 4 barriles, hasta 20 kg).
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => void onSaveBeRates()}
                            disabled={isSavingBeRates}
                            className="px-4 py-2 rounded-xl bg-violet-500/20 text-violet-700 admin-dark:text-violet-300 border border-violet-500/30 text-xs font-black uppercase hover:bg-violet-500/30 disabled:opacity-50 flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
                        >
                            {isSavingBeRates ? <RefreshCw size={12} className="animate-spin" /> : <Check size={12} />}
                            Guardar Tarifas BE
                        </button>
                    </div>

                    <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 pt-2">
                        {(
                            [
                                ['misma_zona', 'M', 'Misma zona · M'],
                                ['misma_zona', 'L', 'Misma zona · L'],
                                ['centro', 'M', 'Centro · M'],
                                ['centro', 'L', 'Centro · L'],
                                ['extremo', 'M', 'Extremo · M'],
                                ['extremo', 'L', 'Extremo · L'],
                            ] as const
                        ).map(([zone, size, label]) => (
                            <div key={`${zone}-${size}`}>
                                <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-1.5">
                                    {label}
                                </label>
                                <div className="flex items-center gap-1 bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-2">
                                    <span className="text-admin-muted text-xs font-bold">$</span>
                                    <CurrencyInput
                                        min={0}
                                        value={beRates[zone][size]}
                                        emptyBehavior="zero"
                                        onValueChange={(v) => {
                                            const val = Math.max(0, v ?? 0);
                                            onChangeBeRates({
                                                ...beRates,
                                                [zone]: { ...beRates[zone], [size]: val },
                                            });
                                        }}
                                        className="w-full bg-transparent border-none text-violet-700 admin-dark:text-violet-300 text-sm font-black outline-none"
                                    />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Plazos de Tránsito Blue Express por Zona + Días de reparto del courier */}
                <div className="bg-admin-elevated/70 rounded-xl p-5 border border-admin-border space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                            <span className="text-admin-fg text-xs font-black flex items-center gap-1.5">
                                <Truck size={14} className="text-violet-700 admin-dark:text-violet-300" />
                                Tiempos de Tránsito Courier Blue Express
                            </span>
                            <p className="text-admin-fg-secondary text-[11px] mt-0.5">
                                Tiempo estimado que demora el courier desde que dejas el paquete en sucursal hasta el domicilio del cliente.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => void onSaveBeTransitDays()}
                            disabled={isSavingBeTransitDays}
                            className="px-4 py-2 rounded-xl bg-violet-500/20 text-violet-700 admin-dark:text-violet-300 border border-violet-500/30 text-xs font-black uppercase hover:bg-violet-500/30 disabled:opacity-50 flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
                        >
                            {isSavingBeTransitDays ? (
                                <RefreshCw size={12} className="animate-spin" />
                            ) : hasSavedBeTransitDays ? (
                                <Check size={12} className="text-emerald-700 admin-dark:text-emerald-300" />
                            ) : (
                                <Check size={12} />
                            )}
                            {hasSavedBeTransitDays ? 'Guardado' : 'Guardar Plazos BE'}
                        </button>
                    </div>

                    {/* Radio: días en que Blue Express reparte */}
                    <div className="space-y-2 pt-1">
                        <label className="block text-admin-fg-secondary text-[10px] font-black uppercase tracking-widest">
                            Días de reparto considerados para el tránsito Blue Express
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="radiogroup" aria-label="Días de reparto de Blue Express">
                            {(
                                [
                                    {
                                        value: 'mon_fri' as BlueExpressDeliveryDaysMode,
                                        label: 'Lunes a Viernes (días hábiles)',
                                        sub: 'Estándar oficial de Blue Express · promesa más segura',
                                    },
                                    {
                                        value: 'mon_sat' as BlueExpressDeliveryDaysMode,
                                        label: 'Lunes a Sábado (incluye sábados)',
                                        sub: 'Refleja entregas de sábado donde opera reparto',
                                    },
                                ] as const
                            ).map((option) => {
                                const selected = beDeliveryDaysMode === option.value;
                                return (
                                    <label
                                        key={option.value}
                                        className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border transition-all cursor-pointer select-none ${
                                            selected
                                                ? 'bg-violet-500/15 border-violet-500/40 text-violet-200'
                                                : 'bg-admin-elevated/70 border-admin-border text-admin-fg-secondary hover:border-admin-border hover:text-admin-fg'
                                        }`}
                                    >
                                        <input
                                            type="radio"
                                            name="be-delivery-days-mode"
                                            value={option.value}
                                            checked={selected}
                                            onChange={() =>
                                                onChangeBeTransitDays({
                                                    ...beTransitDays,
                                                    deliveryDaysMode: option.value,
                                                })
                                            }
                                            className="w-3.5 h-3.5 accent-[#E2A049] cursor-pointer shrink-0"
                                        />
                                        <div className="min-w-0">
                                            <span className="block text-xs font-black leading-tight">{option.label}</span>
                                            <span className="block text-[10px] opacity-75">{option.sub}</span>
                                        </div>
                                    </label>
                                );
                            })}
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                        {(
                            [
                                ['misma_zona', 'Misma Zona', 'RM periférica'],
                                ['centro', 'Zona Centro', "Valparaíso, O'Higgins, etc."],
                                ['extremo', 'Zona Extrema', 'Norte grande y Sur austral'],
                            ] as const
                        ).map(([zone, label, hint]) => {
                            const zonePreview = beZonesPreview[zone];
                            return (
                                <div key={zone} className="bg-admin-elevated/70 border border-admin-border rounded-xl p-3.5 space-y-2.5">
                                    <div className="flex items-center justify-between">
                                        <span className="text-admin-fg text-xs font-black">{label}</span>
                                        <span className="text-admin-fg-secondary text-[10px]">{hint}</span>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <div>
                                            <label className="block text-admin-muted text-[9px] font-black uppercase tracking-wider mb-1">
                                                Mínimo
                                            </label>
                                            <div className="flex items-center gap-1 bg-admin-elevated/70 border border-admin-border rounded-lg px-2.5 py-1.5">
                                                <NumberInput
                                                    mode="integer"
                                                    min={1}
                                                    max={30}
                                                    emptyBehavior="min"
                                                    value={beTransitDays[zone]?.minDays ?? 1}
                                                    onValueChange={(v) => {
                                                        if (v === null) return;
                                                        const minVal = Math.min(30, Math.max(1, v));
                                                        const currentMax = beTransitDays[zone]?.maxDays ?? minVal;
                                                        onChangeBeTransitDays({
                                                            ...beTransitDays,
                                                            [zone]: { minDays: minVal, maxDays: Math.max(minVal, currentMax) },
                                                        });
                                                    }}
                                                    className="w-full bg-transparent border-none text-violet-700 admin-dark:text-violet-300 text-sm font-black outline-none"
                                                />
                                                <span className="text-admin-muted text-[10px] font-bold">días</span>
                                            </div>
                                        </div>
                                        <div>
                                            <label className="block text-admin-muted text-[9px] font-black uppercase tracking-wider mb-1">
                                                Máximo
                                            </label>
                                            <div className="flex items-center gap-1 bg-admin-elevated/70 border border-admin-border rounded-lg px-2.5 py-1.5">
                                                <NumberInput
                                                    mode="integer"
                                                    min={beTransitDays[zone]?.minDays ?? 1}
                                                    max={30}
                                                    emptyBehavior="min"
                                                    value={beTransitDays[zone]?.maxDays ?? 2}
                                                    onValueChange={(v) => {
                                                        if (v === null) return;
                                                        const maxVal = Math.min(30, Math.max(1, v));
                                                        const currentMin = beTransitDays[zone]?.minDays ?? 1;
                                                        onChangeBeTransitDays({
                                                            ...beTransitDays,
                                                            [zone]: { minDays: Math.min(currentMin, maxVal), maxDays: maxVal },
                                                        });
                                                    }}
                                                    className="w-full bg-transparent border-none text-violet-700 admin-dark:text-violet-300 text-sm font-black outline-none"
                                                />
                                                <span className="text-admin-muted text-[10px] font-bold">días</span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="pt-1.5 border-t border-admin-border text-[10px] text-admin-fg-secondary leading-snug">
                                        <span className="text-admin-fg-secondary">Comprando hoy: </span>
                                        <strong className="text-violet-200">{zonePreview.dateRangeLabel}</strong>
                                        <span className="block text-admin-muted">
                                            Sucursal {formatShortDateCL(zonePreview.dispatchDate)} · {zonePreview.estimatedDaysLabel}
                                        </span>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>
            )}
                </div>
            </div>
            )}
        </div>
    );
}
