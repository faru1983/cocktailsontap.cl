'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
    Beer,
    CheckSquare,
    Clock,
    ExternalLink,
    GlassWater,
    Leaf,
    MapPin,
    MessageCircle,
    Navigation,
    Package,
    Phone,
    RotateCcw,
    Snowflake,
    Square,
    AlertCircle,
    Wrench,
} from 'lucide-react';
import { EmptyState } from '@/components/admin/ui/EmptyState';
import { formatCLP } from '@/lib/adminStats';
import { toWhatsAppDigits } from '@/lib/phone';
import { formatQuoteAddress } from '@/lib/geo';
import type {
    AgendaDayTotals,
    AgendaOrderBreakdown,
    AgendaOrderChecklist,
    AgendaQuoteInput,
} from '@/lib/agendaChecklist';

export type AgendaDetailTab = 'resumen' | 'pedidos' | 'checklist';

interface AgendaDayDetailProps {
    dateStr: string;
    dateLabel: string;
    orders: { quote: AgendaQuoteInput; breakdown: AgendaOrderBreakdown }[];
    totals: AgendaDayTotals;
    orderChecklists: AgendaOrderChecklist[];
    checkedKeys: string[];
    savingChecklist: boolean;
    onToggleChecklistKey: (key: string) => void;
    onToggleManyChecklistKeys: (keys: string[], checkAll: boolean) => void;
    onResetChecklist: () => void;
    isReadOnly?: boolean;
}

function buildMapsUrl(address: string): string {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

function buildWazeUrl(address: string): string {
    return `https://waze.com/ul?q=${encodeURIComponent(address)}&navigate=yes`;
}

export default function AgendaDayDetail({
    dateLabel,
    orders,
    totals,
    orderChecklists,
    checkedKeys,
    savingChecklist,
    onToggleChecklistKey,
    onToggleManyChecklistKeys,
    onResetChecklist,
    isReadOnly = false,
}: AgendaDayDetailProps) {
    const [tab, setTab] = useState<AgendaDetailTab>('resumen');

    const checkedSet = new Set(checkedKeys);
    const totalChecklistItems = orderChecklists.reduce((sum, g) => sum + g.items.length, 0);
    const checkedCount = orderChecklists.reduce(
        (sum, g) => sum + g.items.filter((it) => checkedSet.has(it.key)).length,
        0,
    );
    const progressPct = totalChecklistItems > 0 ? Math.round((checkedCount / totalChecklistItems) * 100) : 0;

    if (orders.length === 0) {
        return (
            <div className="bg-admin-surface border border-admin-border rounded-2xl p-6 shadow-xl shadow-black/20">
                <div className="mb-2 text-sm font-black uppercase tracking-wider text-admin-fg-secondary">
                    {dateLabel}
                </div>
                <EmptyState message="No hay instalaciones ni despachos activos para este día con los filtros seleccionados." />
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {/* Cabecera del día + pestañas móviles */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h2 className="text-lg md:text-xl font-black text-admin-fg capitalize">{dateLabel}</h2>
                    <p className="text-sm text-admin-fg-secondary">
                        {[
                            totals.eventCount > 0 && `${totals.eventCount} ${totals.eventCount === 1 ? 'evento' : 'eventos'}`,
                            totals.directCount > 0 && `${totals.directCount} ${totals.directCount === 1 ? 'desechable' : 'desechables'}`,
                            `${totals.totalLiters} L totales`,
                            totals.dispensers > 0 && `${totals.dispensers} portátiles`,
                            totals.muros > 0 && `${totals.muros} muro`,
                        ]
                            .filter(Boolean)
                            .join(' · ')}
                    </p>
                </div>

                <div className="grid grid-cols-3 bg-admin-surface border border-admin-border rounded-xl p-1 gap-1 shadow-lg shadow-black/20">
                    {[
                        { id: 'resumen', label: 'Resumen' },
                        { id: 'pedidos', label: `Pedidos (${orders.length})` },
                        { id: 'checklist', label: `Checklist (${checkedCount}/${totalChecklistItems})` },
                    ].map((t) => {
                        const active = tab === t.id;
                        return (
                            <button
                                key={t.id}
                                type="button"
                                onClick={() => setTab(t.id as AgendaDetailTab)}
                                className={`px-3 py-2.5 rounded-lg text-xs sm:text-sm font-black transition-colors ${
                                    active
                                        ? 'bg-primary text-black'
                                        : 'text-admin-fg-secondary hover:text-admin-fg hover:bg-admin-elevated'
                                }`}
                            >
                                {t.label}
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* PESTAÑA 1: RESUMEN TOTAL */}
            {tab === 'resumen' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Barriles de Eventos */}
                    {totals.eventKegs.length > 0 && (
                        <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-3 shadow-xl shadow-black/20">
                            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-primary">
                                <Beer size={15} />
                                Barriles Eventos
                            </div>
                            <ul className="divide-y divide-admin-border/60">
                                {totals.eventKegs.map((k) => (
                                    <li key={k.key} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                                        <span className="font-semibold text-admin-fg">
                                            {k.productName}
                                            {k.variant && (
                                                <span className="text-admin-fg-secondary font-normal"> ({k.variant})</span>
                                            )}
                                            {k.isDisposable && (
                                                <span className="ml-2 inline-block px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-[10px] font-black text-sky-700 admin-dark:text-sky-300 uppercase align-middle">
                                                    Desechable
                                                </span>
                                            )}
                                        </span>
                                        <span className="font-black text-admin-fg whitespace-nowrap">
                                            {k.quantity} × {k.sizeLabel}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {/* Barriles Desechables (si filtro activo) */}
                    {totals.directKegs.length > 0 && (
                        <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-3 shadow-xl shadow-black/20">
                            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-700 admin-dark:text-amber-300">
                                <Package size={15} />
                                Barriles Desechables 5L
                            </div>
                            <ul className="divide-y divide-admin-border/60">
                                {totals.directKegs.map((k) => (
                                    <li key={k.key} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                                        <span className="font-semibold text-admin-fg">
                                            {k.productName}
                                            {k.variant && (
                                                <span className="text-admin-fg-secondary font-normal"> ({k.variant})</span>
                                            )}
                                        </span>
                                        <span className="font-black text-admin-fg whitespace-nowrap">
                                            {k.quantity} × {k.sizeLabel}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {/* Hielo */}
                    {(totals.iceCuboKg > 0 || totals.iceFrappeKg > 0 || totals.iceDispenserKg > 0 || totals.iceBins > 0) && (
                        <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-3 shadow-xl shadow-black/20">
                            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-sky-700 admin-dark:text-sky-300">
                                <Snowflake size={15} />
                                Hielo y Frío
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                                <div className="bg-admin-elevated/70 border border-admin-border rounded-xl p-3">
                                    <div className="text-[11px] font-bold text-admin-fg-secondary">Hielo Cubo</div>
                                    <div className="text-lg font-black text-admin-fg">{totals.iceCuboKg} kg</div>
                                </div>
                                <div className="bg-admin-elevated/70 border border-admin-border rounded-xl p-3">
                                    <div className="text-[11px] font-bold text-admin-fg-secondary">Hielo Frappé</div>
                                    <div className="text-lg font-black text-admin-fg">{totals.iceFrappeKg} kg</div>
                                </div>
                                <div className="bg-admin-elevated/70 border border-sky-500/30 rounded-xl p-3 col-span-2 sm:col-span-1">
                                    <div className="text-[11px] font-bold text-sky-700 admin-dark:text-sky-300">Hielo Dispensador</div>
                                    <div className="text-lg font-black text-admin-fg">{totals.iceDispenserKg} kg</div>
                                </div>
                            </div>
                            <div className="flex items-center justify-between text-sm pt-1 text-admin-fg-secondary">
                                <span>Depósitos de hielo</span>
                                <span className="font-black text-admin-fg">{totals.iceBins} u</span>
                            </div>
                            <div className="flex items-center justify-between text-sm text-admin-fg-secondary">
                                <span>Palas de hielo</span>
                                <span className="font-black text-admin-fg">{totals.shovels} u</span>
                            </div>
                        </div>
                    )}

                    {/* Vasos y Copas */}
                    {(totals.pet360 > 0 || totals.vaso450 > 0 || totals.copa480 > 0 || totals.sour200 > 0) && (
                        <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-3 shadow-xl shadow-black/20">
                            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-emerald-700 admin-dark:text-emerald-300">
                                <GlassWater size={15} />
                                Vasos, Copas y Bombillas
                            </div>
                            <ul className="space-y-2.5 text-sm">
                                {totals.pet360 > 0 && (
                                    <li className="flex justify-between">
                                        <span className="text-admin-fg-secondary">Vasos PET 360 ml (desechables)</span>
                                        <span className="font-black text-admin-fg">{totals.pet360} u</span>
                                    </li>
                                )}
                                {totals.vaso450 > 0 && (
                                    <li className="flex justify-between">
                                        <span className="text-admin-fg-secondary">Vasos Reutilizables 450 ml</span>
                                        <span className="font-black text-admin-fg">{totals.vaso450} u</span>
                                    </li>
                                )}
                                {totals.copa480 > 0 && (
                                    <li className="flex justify-between">
                                        <span className="text-admin-fg-secondary">Copas Reutilizables 480 ml</span>
                                        <span className="font-black text-admin-fg">{totals.copa480} u</span>
                                    </li>
                                )}
                                {totals.sour200 > 0 && (
                                    <li className="flex justify-between">
                                        <span className="text-admin-fg-secondary">Vasos Pisco Sour 200 ml</span>
                                        <span className="font-black text-admin-fg">{totals.sour200} u</span>
                                    </li>
                                )}
                                {totals.straws > 0 && (
                                    <li className="flex justify-between pt-2 border-t border-admin-border/60">
                                        <span className="text-admin-fg-secondary">Bombillas</span>
                                        <span className="font-black text-admin-fg">{totals.straws} u</span>
                                    </li>
                                )}
                            </ul>
                        </div>
                    )}

                    {/* Equipos y Mobiliario */}
                    {(totals.dispensers > 0 || totals.muros > 0 || totals.tables > 0) && (
                        <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-3 shadow-xl shadow-black/20">
                            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-purple-700 admin-dark:text-purple-300">
                                <Wrench size={15} />
                                Equipos y Mobiliario
                            </div>
                            <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                                {totals.dispensers > 0 && (
                                    <li className="flex justify-between">
                                        <span className="text-admin-fg-secondary">Dispensadores</span>
                                        <span className="font-black text-admin-fg">{totals.dispensers}</span>
                                    </li>
                                )}
                                {totals.muros > 0 && (
                                    <li className="flex justify-between">
                                        <span className="text-admin-fg-secondary">Muros</span>
                                        <span className="font-black text-admin-fg">{totals.muros}</span>
                                    </li>
                                )}
                                {totals.inoxTrays > 0 && (
                                    <li className="flex justify-between">
                                        <span className="text-admin-fg-secondary">Bandejas Inox</span>
                                        <span className="font-black text-admin-fg">{totals.inoxTrays}</span>
                                    </li>
                                )}
                                {totals.co2Tanks > 0 && (
                                    <li className="flex justify-between">
                                        <span className="text-admin-fg-secondary">Regulador + CO₂</span>
                                        <span className="font-black text-admin-fg">{totals.co2Tanks}</span>
                                    </li>
                                )}
                                {totals.acrylics > 0 && (
                                    <li className="flex justify-between">
                                        <span className="text-admin-fg-secondary">Acrílicos</span>
                                        <span className="font-black text-admin-fg">{totals.acrylics}</span>
                                    </li>
                                )}
                                {totals.tables > 0 && (
                                    <li className="flex justify-between">
                                        <span className="text-admin-fg-secondary">Mesas</span>
                                        <span className="font-black text-admin-fg">{totals.tables}</span>
                                    </li>
                                )}
                                {totals.tablecloths > 0 && (
                                    <li className="flex justify-between">
                                        <span className="text-admin-fg-secondary">Manteles</span>
                                        <span className="font-black text-admin-fg">{totals.tablecloths}</span>
                                    </li>
                                )}
                                {totals.pineapplePlates > 0 && (
                                    <li className="flex justify-between">
                                        <span className="text-admin-fg-secondary">Platos Piña</span>
                                        <span className="font-black text-admin-fg">{totals.pineapplePlates}</span>
                                    </li>
                                )}
                                {totals.tongs > 0 && (
                                    <li className="flex justify-between">
                                        <span className="text-admin-fg-secondary">Pinzas</span>
                                        <span className="font-black text-admin-fg">{totals.tongs}</span>
                                    </li>
                                )}
                            </ul>
                        </div>
                    )}

                    {/* Garnish y Menta */}
                    {(totals.garnishNaranjaPacks > 0 || totals.garnishLimonPacks > 0 || totals.mintPacks > 0) && (
                        <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-3 shadow-xl shadow-black/20">
                            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-lime-400">
                                <Leaf size={15} />
                                Garnish y Menta (packs 25u)
                            </div>
                            <ul className="space-y-2.5 text-sm">
                                {totals.garnishNaranjaPacks > 0 && (
                                    <li className="flex justify-between">
                                        <span className="text-admin-fg-secondary">Naranja deshidratada</span>
                                        <span className="font-black text-admin-fg">{totals.garnishNaranjaPacks} packs</span>
                                    </li>
                                )}
                                {totals.garnishLimonPacks > 0 && (
                                    <li className="flex justify-between">
                                        <span className="text-admin-fg-secondary">Limón deshidratado</span>
                                        <span className="font-black text-admin-fg">{totals.garnishLimonPacks} packs</span>
                                    </li>
                                )}
                                {totals.mintPacks > 0 && (
                                    <li className="flex justify-between">
                                        <span className="text-admin-fg-secondary">Menta fresca</span>
                                        <span className="font-black text-admin-fg">{totals.mintPacks} packs</span>
                                    </li>
                                )}
                            </ul>
                        </div>
                    )}

                    {/* Ítems personalizados */}
                    {totals.customItems.length > 0 && (
                        <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-3 shadow-xl shadow-black/20">
                            <div className="text-xs font-black uppercase tracking-wider text-admin-fg-secondary">
                                Ítems Adicionales / Personalizados
                            </div>
                            <ul className="space-y-1.5 text-xs">
                                {totals.customItems.map((c) => (
                                    <li key={c.label} className="flex justify-between">
                                        <span className="text-admin-fg-secondary">{c.label}</span>
                                        <span className="font-black text-admin-fg">{c.quantity} u</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            )}

            {/* PESTAÑA 2: POR PEDIDO */}
            {tab === 'pedidos' && (
                <div className="space-y-4">
                    {orders.map(({ quote, breakdown }) => {
                        const comuna = quote.comuna_name === 'Otra' ? quote.comuna_other : quote.comuna_name;
                        const fullAddress = formatQuoteAddress({
                            client_address: quote.client_address,
                            comuna_name: comuna,
                            region_name: quote.region_name,
                        });
                        const waDigits = quote.client_phone ? toWhatsAppDigits(quote.client_phone) : '';
                        const laneLabel =
                            breakdown.lane === 'muro'
                                ? 'Muro'
                                : breakdown.lane === 'direct'
                                  ? 'Desechables 5L'
                                  : 'Dispensador';
                        const laneBadgeClass =
                            breakdown.lane === 'muro'
                                ? 'bg-purple-500/15 text-purple-700 admin-dark:text-purple-300 border-purple-500/30'
                                : breakdown.lane === 'direct'
                                  ? 'bg-amber-500/15 text-amber-700 admin-dark:text-amber-300 border-amber-500/30'
                                  : 'bg-primary/15 text-primary border-primary/30';

                        return (
                            <div key={quote.id} className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-3 shadow-xl shadow-black/20">
                                {/* Cabecera */}
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className={`px-2 py-0.5 rounded-md border text-[10px] font-black uppercase ${laneBadgeClass}`}>
                                                {laneLabel}
                                            </span>
                                            {quote.start_time && (
                                                <span className="inline-flex items-center gap-1 text-xs font-black text-admin-fg">
                                                    <Clock size={13} className="text-primary" />
                                                    {quote.start_time}
                                                </span>
                                            )}
                                            {breakdown.lane !== 'direct' && (
                                                <span className="px-2 py-0.5 rounded-md bg-admin-elevated text-[10px] font-bold text-admin-fg-secondary">
                                                    {breakdown.glasses.mode === 'reusable' ? 'Reutilizables' : 'Vasos PET'}
                                                    {breakdown.glasses.guestsUsed > 0 &&
                                                        ` · ${breakdown.glasses.guestsUsed}${breakdown.glasses.guestsEstimated ? ' est.' : ''} inv.`}
                                                </span>
                                            )}
                                        </div>
                                        <h3 className="text-base font-black text-admin-fg mt-1.5">
                                            {quote.client_name} {quote.client_lastname}
                                        </h3>
                                    </div>

                                    {!isReadOnly && (
                                        <Link
                                            href={`/admin/quotes/${quote.id}`}
                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-admin-elevated hover:bg-admin-elevated text-[11px] font-bold text-admin-fg"
                                        >
                                            Ver ficha
                                            <ExternalLink size={12} />
                                        </Link>
                                    )}
                                </div>

                                {/* Alerta saldo pendiente */}
                                {breakdown.pendingBalance > 0 && (
                                    <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 admin-dark:text-rose-300 font-bold">
                                        <AlertCircle size={14} className="shrink-0" />
                                        Saldo pendiente por cobrar: {formatCLP(breakdown.pendingBalance)}
                                    </div>
                                )}

                                {/* Dirección y acciones de contacto rápido */}
                                <div className="bg-admin-elevated/70 border border-admin-border rounded-xl p-3 space-y-2.5">
                                    <div className="flex items-start gap-2 text-xs text-admin-fg">
                                        <MapPin size={14} className="text-primary shrink-0 mt-0.5" />
                                        <span>{fullAddress || comuna || 'Dirección por confirmar'}</span>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {(fullAddress || comuna) && (
                                            <>
                                                <a
                                                    href={buildMapsUrl(fullAddress || comuna || '')}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-admin-elevated hover:bg-admin-elevated text-[11px] font-bold text-admin-fg"
                                                >
                                                    <Navigation size={12} />
                                                    Maps
                                                </a>
                                                <a
                                                    href={buildWazeUrl(fullAddress || comuna || '')}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-admin-elevated hover:bg-admin-elevated text-[11px] font-bold text-admin-fg"
                                                >
                                                    <Navigation size={12} />
                                                    Waze
                                                </a>
                                            </>
                                        )}
                                        {quote.client_phone && (
                                            <a
                                                href={`tel:${quote.client_phone}`}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-admin-elevated hover:bg-admin-elevated text-[11px] font-bold text-admin-fg"
                                            >
                                                <Phone size={12} />
                                                Llamar
                                            </a>
                                        )}
                                        {waDigits && (
                                            <a
                                                href={`https://wa.me/${waDigits}`}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-[11px] font-bold text-emerald-700 admin-dark:text-emerald-300"
                                            >
                                                <MessageCircle size={12} />
                                                WhatsApp
                                            </a>
                                        )}
                                    </div>
                                </div>

                                {quote.comments && (
                                    <div className="text-xs text-amber-200/90 bg-amber-500/10 border border-amber-500/20 rounded-xl px-3 py-2">
                                        <span className="font-bold">Nota: </span>
                                        {quote.comments}
                                    </div>
                                )}

                                {/* Barriles del pedido */}
                                {breakdown.kegs.length > 0 && (
                                    <div className="space-y-1.5">
                                        <div className="text-[10px] font-black uppercase tracking-wider text-admin-fg-secondary">
                                            Barriles ({breakdown.totalLiters} L)
                                        </div>
                                        <div className="flex flex-wrap gap-1.5">
                                            {breakdown.kegs.map((k) => (
                                                <span
                                                    key={k.key}
                                                    className={`px-2.5 py-1 rounded-lg border text-xs font-bold ${
                                                        k.isDisposable
                                                            ? 'bg-sky-500/10 border-sky-500/35 text-sky-700 admin-dark:text-sky-300'
                                                            : 'bg-admin-elevated border-admin-border text-admin-fg'
                                                    }`}
                                                >
                                                    {k.quantity} × {k.sizeLabel} {k.productName}
                                                    {k.variant ? ` (${k.variant})` : ''}
                                                    {k.isDisposable ? ' (Desechable)' : ''}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* Extras / adicionales del pedido (ej. vasos, bombillas o ítems personalizados) */}
                                {breakdown.customItems.length > 0 && (
                                    <div className="space-y-1.5">
                                        <div className="text-[10px] font-black uppercase tracking-wider text-admin-fg-secondary">
                                            Extras del pedido
                                        </div>
                                        <div className="flex flex-wrap gap-1.5">
                                            {breakdown.customItems.map((c) => (
                                                <span
                                                    key={c.id}
                                                    className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs font-bold text-amber-200"
                                                >
                                                    {c.quantity} × {c.product_name}
                                                    {c.variant ? ` (${c.variant})` : ''}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* Despacho en pedidos desechables */}
                                {breakdown.lane === 'direct' && (
                                    <div className="text-[11px] text-admin-fg-secondary pt-1 border-t border-admin-border/60 flex flex-wrap items-center gap-2">
                                        <span>
                                            Entrega:{' '}
                                            <strong className="text-admin-fg">
                                                {quote.dispatch_mode === 'blue_express'
                                                    ? 'Blue Express'
                                                    : quote.dispatch_carrier_name || 'Reparto propio'}
                                            </strong>
                                        </span>
                                        {quote.dispatch_tracking_number && (
                                            <span>· Tracking: {quote.dispatch_tracking_number}</span>
                                        )}
                                    </div>
                                )}

                                {/* Desglose rápido del pedido (solo eventos) */}
                                {breakdown.lane !== 'direct' && (
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-admin-border/60 text-[11px]">
                                        <div>
                                            <span className="text-admin-fg-secondary block">Hielo</span>
                                            <span className="font-bold text-admin-fg">
                                                {[
                                                    breakdown.iceCuboKg > 0 && `${breakdown.iceCuboKg}kg Cubo`,
                                                    breakdown.iceFrappeKg > 0 && `${breakdown.iceFrappeKg}kg Frappé`,
                                                    breakdown.iceDispenserKg > 0 && `${breakdown.iceDispenserKg}kg Disp.`,
                                                ]
                                                    .filter(Boolean)
                                                    .join(' · ') || '—'}
                                            </span>
                                        </div>
                                        <div>
                                            <span className="text-admin-fg-secondary block">Vasos / Copas</span>
                                            <span className="font-bold text-admin-fg">
                                                {[
                                                    breakdown.glasses.pet360 > 0 && `${breakdown.glasses.pet360} PET`,
                                                    breakdown.glasses.vaso450 > 0 && `${breakdown.glasses.vaso450} Vaso 450`,
                                                    breakdown.glasses.copa480 > 0 && `${breakdown.glasses.copa480} Copa 480`,
                                                    breakdown.glasses.sour200 > 0 && `${breakdown.glasses.sour200} Sour 200`,
                                                ]
                                                    .filter(Boolean)
                                                    .join(' · ') || '—'}
                                            </span>
                                        </div>
                                        <div>
                                            <span className="text-admin-fg-secondary block">Equipos</span>
                                            <span className="font-bold text-admin-fg">
                                                {breakdown.equipment.muros > 0
                                                    ? `1 Muro · ${breakdown.equipment.tables} mesa`
                                                    : `${breakdown.equipment.dispensers} disp. · ${breakdown.equipment.tables} mesa`}
                                                {` · ${breakdown.equipment.iceBins} dep.`}
                                            </span>
                                        </div>
                                        <div>
                                            <span className="text-admin-fg-secondary block">Garnish / Bomb.</span>
                                            <span className="font-bold text-admin-fg">
                                                {[
                                                    breakdown.garnishNaranjaPacks > 0 && `${breakdown.garnishNaranjaPacks} Nar.`,
                                                    breakdown.garnishLimonPacks > 0 && `${breakdown.garnishLimonPacks} Lim.`,
                                                    breakdown.mintPacks > 0 && `${breakdown.mintPacks} Menta`,
                                                    breakdown.straws > 0 && `${breakdown.straws} bomb.`,
                                                ]
                                                    .filter(Boolean)
                                                    .join(' · ') || '—'}
                                            </span>
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {/* PESTAÑA 3: CHECKLIST INTERACTIVO */}
            {tab === 'checklist' && (
                <div className="space-y-4">
                    <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-3 shadow-xl shadow-black/20">
                        <div className="flex items-center justify-between gap-2">
                            <div className="text-xs font-bold text-admin-fg">
                                Progreso de carga: <span className="text-primary font-black">{checkedCount} de {totalChecklistItems}</span> ({progressPct}%)
                                {savingChecklist && <span className="ml-2 text-[10px] text-admin-fg-secondary">Guardando...</span>}
                            </div>
                            {checkedCount > 0 && (
                                <button
                                    type="button"
                                    onClick={onResetChecklist}
                                    className="inline-flex items-center gap-1 text-[11px] font-bold text-admin-fg-secondary hover:text-admin-fg"
                                >
                                    <RotateCcw size={12} />
                                    Reiniciar
                                </button>
                            )}
                        </div>
                        <div className="w-full h-2.5 rounded-full bg-admin-elevated/70 overflow-hidden">
                            <div
                                className="h-full bg-primary transition-all duration-300"
                                style={{ width: `${progressPct}%` }}
                            />
                        </div>
                    </div>

                    {orderChecklists.map((orderGroup) => {
                        const groupKeys = orderGroup.items.map((it) => it.key);
                        const groupChecked = orderGroup.items.filter((it) => checkedSet.has(it.key)).length;
                        const allDone = orderGroup.items.length > 0 && groupChecked === orderGroup.items.length;
                        const laneLabel =
                            orderGroup.lane === 'muro'
                                ? 'Muro'
                                : orderGroup.lane === 'direct'
                                  ? 'Desechables 5L'
                                  : 'Dispensador';
                        const laneBadgeClass =
                            orderGroup.lane === 'muro'
                                ? 'bg-purple-500/15 text-purple-700 admin-dark:text-purple-300 border-purple-500/30'
                                : orderGroup.lane === 'direct'
                                  ? 'bg-sky-500/15 text-sky-700 admin-dark:text-sky-300 border-sky-500/30'
                                  : 'bg-primary/15 text-primary border-primary/30';

                        return (
                            <div key={orderGroup.quoteId} className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-3 shadow-xl shadow-black/20">
                                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-admin-border/60">
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <span className={`px-2 py-0.5 rounded-md border text-[10px] font-black uppercase ${laneBadgeClass}`}>
                                                {laneLabel}
                                            </span>
                                            <h3 className="text-base font-black text-admin-fg">{orderGroup.title}</h3>
                                        </div>
                                        {orderGroup.subtitle && (
                                            <p className="text-xs text-admin-fg-secondary mt-0.5">{orderGroup.subtitle}</p>
                                        )}
                                    </div>

                                    <div className="flex items-center gap-2">
                                        <span className={`text-xs font-black ${allDone ? 'text-emerald-700 admin-dark:text-emerald-300' : 'text-admin-fg-secondary'}`}>
                                            {groupChecked}/{orderGroup.items.length}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => onToggleManyChecklistKeys(groupKeys, !allDone)}
                                            className="px-2.5 py-1 rounded-lg bg-admin-elevated hover:bg-admin-elevated text-[11px] font-bold text-admin-fg"
                                        >
                                            {allDone ? 'Desmarcar' : 'Marcar todo'}
                                        </button>
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    {orderGroup.items.map((item) => {
                                        const checked = checkedSet.has(item.key);
                                        return (
                                            <button
                                                key={item.key}
                                                type="button"
                                                onClick={() => onToggleChecklistKey(item.key)}
                                                className={`w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border text-left transition-colors ${
                                                    checked
                                                        ? 'bg-emerald-500/10 border-emerald-500/30 text-admin-fg-secondary'
                                                        : 'bg-admin-elevated/70 border-admin-border hover:border-admin-border-strong text-admin-fg'
                                                }`}
                                            >
                                                <div className="flex items-center gap-3 min-w-0">
                                                    {checked ? (
                                                        <CheckSquare size={18} className="text-emerald-700 admin-dark:text-emerald-300 shrink-0" />
                                                    ) : (
                                                        <Square size={18} className="text-admin-muted shrink-0" />
                                                    )}
                                                    <span className={`text-sm font-bold truncate ${checked ? 'line-through' : ''}`}>
                                                        {item.label}
                                                    </span>
                                                </div>
                                                <span className={`text-sm font-black whitespace-nowrap ${checked ? 'text-emerald-700 admin-dark:text-emerald-300/80' : 'text-primary'}`}>
                                                    {item.detail}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
