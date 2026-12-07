'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
    ArrowUpRight,
    BarChart3,
    CalendarDays,
    Clock,
    FileText,
    Gem,
    Plus,
    Receipt,
    Wallet,
} from 'lucide-react';
import { buildEmptyDaySummary, type DayCapacitySummary, type EventCapacityConfig } from '@/lib/eventCapacity';
import { Panel } from '@/components/admin/ui/Panel';
import { StatCard } from '@/components/admin/ui/StatCard';
import { EmptyState } from '@/components/admin/ui/EmptyState';
import { SplitBar } from '@/components/admin/ui/SplitBar';
import { SegmentedControl } from '@/components/admin/ui/SegmentedControl';
import { RevenueTrendChart } from '@/components/admin/charts/RevenueTrendChart';
import { formatCLP, formatLiters, formatListDate, formatPctDelta, type TrendPoint } from '@/lib/adminStats';
import { DashboardRow } from '@/app/admin/DashboardRow';

export type DashboardListQuote = {
    id: string;
    client_name: string;
    client_lastname: string | null;
    event_date: string;
    comuna_name: string | null;
    comuna_other: string | null;
};

type DashboardClientProps = {
    monthLabel: string;
    nextMonthLabel: string;
    lastYear: number;
    kpis: {
        monthlyRevenue: number;
        monthlyEventRevenue: number;
        monthlyDirectRevenue: number;
        monthlyEventCount: number;
        monthlyDirectCount: number;
        monthlyExpenses: number;
        monthlyProfit: number;
        monthlyMargin: number;
        monthlyOrderCount: number;
        lastYearMonthlyRevenue: number;
        lastYearMonthlyExpenses: number;
        lastYearMonthlyProfit: number;
        lastYearMonthlyEventRevenue: number;
        lastYearMonthlyDirectRevenue: number;
        yoyRevenueDelta: number;
        yoyEventDelta: number;
        yoyDirectDelta: number;
        yoyExpensesDelta: number;
        yoyProfitDelta: number;
        projectedRevenue: number;
        ytdEventRevenue: number;
        ytdDirectRevenue: number;
        ytdEventCount: number;
        ytdDirectCount: number;
        ytdRevenue: number;
        ytdOrderCount: number;
        ytdPrevRevenue: number;
        ytdRevenueDelta: number;
        ytdEventPrev: number;
        ytdDirectPrev: number;
        ytdEventDelta: number;
        ytdDirectDelta: number;
        monthlyLiters: number;
        monthlyEventLiters: number;
        monthlyDirectLiters: number;
        lastYearMonthlyLiters: number;
        lastYearMonthlyEventLiters: number;
        lastYearMonthlyDirectLiters: number;
        yoyLitersDelta: number;
        ytdLiters: number;
        ytdEventLiters: number;
        ytdDirectLiters: number;
        ytdPrevLiters: number;
        ytdEventPrevLiters: number;
        ytdDirectPrevLiters: number;
        ytdLitersDelta: number;
    };
    actionPulse: {
        pendingBalanceTotal: number;
        pendingBalanceCount: number;
        openDraftsCount: number;
        openDraftsTotal: number;
        next7DaysCount: number;
        next7DaysLiters: number;
    };
    trendSeries: TrendPoint[];
    upcomingEvents: DashboardListQuote[];
    upcomingDirectSales: DashboardListQuote[];
    nextMonthEvents: DashboardListQuote[];
    nextMonthDirectSales: DashboardListQuote[];
    recentQuotes: {
        id: string;
        client_name: string;
        client_lastname: string | null;
        created_at: string;
        status: string;
        total_price: number;
    }[];
    capacityConfig: EventCapacityConfig;
    upcomingCapacityDays: DayCapacitySummary[];
};

const statusBadge: Record<string, { label: string; tone: string }> = {
    draft: { label: 'Borrador', tone: 'bg-admin-elevated text-admin-fg-secondary' },
    confirmed: { label: 'Confirmada', tone: 'bg-emerald-500/12 text-emerald-700 admin-dark:text-emerald-300' },
    in_delivery: { label: 'En reparto', tone: 'bg-sky-500/12 text-sky-700 admin-dark:text-sky-300' },
    completed: { label: 'Completada', tone: 'bg-violet-500/12 text-violet-700 admin-dark:text-violet-300' },
    cancelled: { label: 'Cancelada', tone: 'bg-rose-500/12 text-rose-700 admin-dark:text-rose-300' },
};

function QuoteTable({
    items,
    empty,
    dateClassName,
}: {
    items: DashboardListQuote[];
    empty: string;
    dateClassName: string;
}) {
    if (!items.length) return <EmptyState message={empty} />;

    return (
        <table className="w-full border-collapse">
            <tbody>
                {items.map((q) => (
                    <DashboardRow key={q.id} href={`/admin/quotes/${q.id}`} className="border-b border-admin-border last:border-b-0">
                        <td className={`py-3 px-4 @md:px-6 ${dateClassName} font-semibold text-xs whitespace-nowrap tabular-nums`}>
                            {formatListDate(q.event_date)}
                        </td>
                        <td className="py-3 px-4 @md:px-6 text-admin-fg text-xs font-semibold">
                            {q.client_name} {q.client_lastname}
                        </td>
                        <td className="py-3 px-4 @md:px-6 text-admin-muted text-xs truncate max-w-[110px] @md:max-w-none text-right">
                            {q.comuna_name === 'Otra' ? q.comuna_other : q.comuna_name}
                        </td>
                    </DashboardRow>
                ))}
            </tbody>
        </table>
    );
}

export function DashboardClient({
    monthLabel,
    nextMonthLabel,
    lastYear,
    kpis,
    actionPulse,
    trendSeries,
    upcomingEvents,
    upcomingDirectSales,
    nextMonthEvents,
    nextMonthDirectSales,
    recentQuotes,
    capacityConfig,
    upcomingCapacityDays,
}: DashboardClientProps) {
    const [lookupDate, setLookupDate] = useState('');
    const [lookupDay, setLookupDay] = useState<DayCapacitySummary | null>(null);
    const [lookupLoading, setLookupLoading] = useState(false);
    const [opsTab, setOpsTab] = useState<'current' | 'next' | 'recent'>('current');

    const handleLookupDate = async (dateStr: string) => {
        setLookupDate(dateStr);
        if (!dateStr) {
            setLookupDay(null);
            return;
        }
        const existing = upcomingCapacityDays.find((d) => d.date === dateStr);
        if (existing) {
            setLookupDay(existing);
            return;
        }
        setLookupLoading(true);
        try {
            const res = await fetch(`/api/events/availability?start=${dateStr}&end=${dateStr}`);
            if (res.ok) {
                const json = await res.json();
                setLookupDay(json.days?.[dateStr] || buildEmptyDaySummary(dateStr, json.config || capacityConfig));
            }
        } catch {
            setLookupDay(buildEmptyDaySummary(dateStr, capacityConfig));
        } finally {
            setLookupLoading(false);
        }
    };

    const todayLabel = new Date().toLocaleDateString('es-CL', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: 'America/Santiago',
    });

    return (
        <div className="space-y-6">
            {/* Header + Acciones rápidas */}
            <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                    <h1 className="text-admin-fg text-2xl md:text-3xl font-bold tracking-tight">Panel de control</h1>
                    <p className="text-admin-muted text-sm capitalize mt-0.5">{todayLabel}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Link
                        href="/admin/agenda"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-admin-border bg-admin-surface hover:border-admin-border-strong text-admin-fg text-xs font-semibold no-underline transition-colors"
                    >
                        <CalendarDays size={15} aria-hidden="true" />
                        <span>Agenda</span>
                    </Link>
                    <Link
                        href="/admin/estadisticas"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-admin-border bg-admin-surface hover:border-admin-border-strong text-admin-fg text-xs font-semibold no-underline transition-colors"
                    >
                        <BarChart3 size={15} aria-hidden="true" />
                        <span>Estadísticas</span>
                    </Link>
                    <button
                        type="button"
                        onClick={() => window.dispatchEvent(new CustomEvent('cot:open-quick-expense'))}
                        className="hidden lg:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-admin-border bg-admin-surface hover:border-admin-border-strong text-admin-fg text-xs font-semibold cursor-pointer transition-colors"
                    >
                        <Receipt size={15} aria-hidden="true" />
                        <span>+ Gasto</span>
                    </button>
                    <Link
                        href="/admin/quotes/new"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary text-slate-950 text-xs font-bold no-underline hover:opacity-95 transition-opacity"
                    >
                        <Plus size={15} aria-hidden="true" />
                        <span>Nueva cotización</span>
                    </Link>
                </div>
            </header>

            {/* Hero Financiero del Mes + 3 KPIs clave (sin duplicación) */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-6 bg-admin-surface border border-admin-border rounded-2xl p-5 md:p-6 flex flex-col justify-between gap-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                            <div className="text-admin-muted text-xs font-medium capitalize">Ventas de {monthLabel}</div>
                            <div className="text-admin-fg text-3xl md:text-4xl font-bold tracking-tight tabular-nums mt-1">
                                {formatCLP(kpis.monthlyRevenue)}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs">
                                <span className="text-admin-fg-secondary font-medium tabular-nums">
                                    {kpis.monthlyOrderCount} pedidos · {formatLiters(kpis.monthlyLiters)}
                                </span>
                                <span
                                    className={`font-semibold tabular-nums ${
                                        kpis.yoyRevenueDelta >= 0
                                            ? 'text-emerald-700 admin-dark:text-emerald-400'
                                            : 'text-rose-700 admin-dark:text-rose-400'
                                    }`}
                                >
                                    {formatPctDelta(kpis.yoyRevenueDelta)} vs {lastYear}
                                </span>
                            </div>
                        </div>
                        <div className="text-left sm:text-right bg-admin-elevated rounded-xl px-3.5 py-2.5">
                            <div className="text-admin-muted text-[11px] font-medium">Volumen del mes</div>
                            <div className="text-admin-fg text-lg font-bold tabular-nums">{formatLiters(kpis.monthlyLiters)}</div>
                            <div
                                className={`text-[11px] font-semibold tabular-nums ${
                                    kpis.yoyLitersDelta >= 0
                                        ? 'text-emerald-700 admin-dark:text-emerald-400'
                                        : 'text-rose-700 admin-dark:text-rose-400'
                                }`}
                            >
                                {formatPctDelta(kpis.yoyLitersDelta)} vs {lastYear}
                            </div>
                        </div>
                    </div>

                    <div className="space-y-3 pt-4 border-t border-admin-border">
                        <SplitBar event={kpis.monthlyEventRevenue} direct={kpis.monthlyDirectRevenue} />
                        <div className="grid grid-cols-2 gap-3 text-xs">
                            <div className="rounded-xl bg-admin-elevated/70 px-3 py-2.5">
                                <div className="text-emerald-700 admin-dark:text-emerald-400 font-semibold">Eventos</div>
                                <div className="text-admin-fg font-bold text-sm tabular-nums mt-0.5">
                                    {formatCLP(kpis.monthlyEventRevenue)}
                                </div>
                                <div className="text-admin-muted text-[11px] tabular-nums">
                                    {kpis.monthlyEventCount} ped. · {formatLiters(kpis.monthlyEventLiters)}
                                </div>
                            </div>
                            <div className="rounded-xl bg-admin-elevated/70 px-3 py-2.5">
                                <div className="text-orange-700 admin-dark:text-orange-400 font-semibold">Ventas directas</div>
                                <div className="text-admin-fg font-bold text-sm tabular-nums mt-0.5">
                                    {formatCLP(kpis.monthlyDirectRevenue)}
                                </div>
                                <div className="text-admin-muted text-[11px] tabular-nums">
                                    {kpis.monthlyDirectCount} ped. · {formatLiters(kpis.monthlyDirectLiters)}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <StatCard
                        label="Utilidad del mes"
                        value={formatCLP(kpis.monthlyProfit)}
                        icon={<Gem size={17} aria-hidden="true" />}
                        sub={`Margen ${kpis.monthlyMargin.toFixed(1)}%`}
                        accent="sky"
                        yoyDelta={{
                            label: `vs ${lastYear}`,
                            delta: kpis.yoyProfitDelta,
                            amount: kpis.lastYearMonthlyProfit,
                            positiveClass: 'text-sky-700 admin-dark:text-sky-400',
                        }}
                    />
                    <StatCard
                        label="Gastos del mes"
                        value={formatCLP(kpis.monthlyExpenses)}
                        icon={<Receipt size={17} aria-hidden="true" />}
                        sub="Egresos registrados"
                        accent="rose"
                        yoyDelta={{
                            label: `vs ${lastYear}`,
                            delta: kpis.yoyExpensesDelta,
                            amount: kpis.lastYearMonthlyExpenses,
                            invert: true,
                        }}
                    />
                    <StatCard
                        label="Por cobrar (activos)"
                        value={formatCLP(actionPulse.pendingBalanceTotal)}
                        icon={<Wallet size={17} aria-hidden="true" />}
                        sub={
                            actionPulse.pendingBalanceCount > 0
                                ? `${actionPulse.pendingBalanceCount} pedidos con saldo`
                                : 'Todo al día'
                        }
                        accent="amber"
                    />
                    <StatCard
                        label="Borradores vigentes"
                        value={formatCLP(actionPulse.openDraftsTotal)}
                        icon={<FileText size={17} aria-hidden="true" />}
                        sub={`${actionPulse.openDraftsCount} cotizaciones por cerrar`}
                        accent="primary"
                    />
                </div>
            </section>

            {/* Pulso operativo de los próximos 7 días */}
            <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Link
                    href="/admin/agenda"
                    className="flex items-center justify-between gap-3 rounded-2xl border border-admin-border bg-admin-surface hover:border-admin-border-strong px-4 py-3.5 no-underline transition-colors"
                >
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-admin-accent-soft text-admin-accent flex items-center justify-center shrink-0">
                            <Clock size={17} aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                            <div className="text-admin-muted text-xs">Próximos 7 días</div>
                            <div className="text-admin-fg font-bold text-sm tabular-nums truncate">
                                {actionPulse.next7DaysCount} entregas · {formatLiters(actionPulse.next7DaysLiters)}
                            </div>
                        </div>
                    </div>
                    <ArrowUpRight size={16} className="text-admin-muted shrink-0" aria-hidden="true" />
                </Link>
                <Link
                    href="/admin/quotes?status=confirmed"
                    className="flex items-center justify-between gap-3 rounded-2xl border border-admin-border bg-admin-surface hover:border-admin-border-strong px-4 py-3.5 no-underline transition-colors"
                >
                    <div className="min-w-0">
                        <div className="text-admin-muted text-xs">Proyección mes (borradores)</div>
                        <div className="text-admin-fg font-bold text-sm tabular-nums truncate">
                            {formatCLP(kpis.projectedRevenue)}
                        </div>
                    </div>
                    <ArrowUpRight size={16} className="text-admin-muted shrink-0" aria-hidden="true" />
                </Link>
                <Link
                    href="/admin/quotes?status=draft"
                    className="flex items-center justify-between gap-3 rounded-2xl border border-admin-border bg-admin-surface hover:border-admin-border-strong px-4 py-3.5 no-underline transition-colors"
                >
                    <div className="min-w-0">
                        <div className="text-admin-muted text-xs">Seguimiento comercial</div>
                        <div className="text-admin-fg font-bold text-sm truncate">
                            Ver {actionPulse.openDraftsCount} borradores abiertos
                        </div>
                    </div>
                    <ArrowUpRight size={16} className="text-admin-muted shrink-0" aria-hidden="true" />
                </Link>
            </section>

            {/* Tendencia 12 meses + Acumulado Anual (YTD) */}
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 md:gap-5">
                <Panel
                    title="Tendencia 12 meses"
                    subtitle="Alterna entre ventas, carriles, año anterior y litros"
                    className="xl:col-span-2"
                    bodyClassName="p-4 @md:p-6"
                >
                    <RevenueTrendChart data={trendSeries} height={290} />
                </Panel>

                <Panel
                    title="Año a la fecha (YTD)"
                    subtitle={`Comparativa acumulada vs ${lastYear}`}
                    bodyClassName="p-4 @md:p-6 space-y-4"
                >
                    <div className="rounded-xl bg-admin-elevated/70 p-4">
                        <div className="text-admin-muted text-xs font-medium">Facturación acumulada</div>
                        <div className="text-admin-fg text-2xl font-bold tabular-nums mt-1">
                            {formatCLP(kpis.ytdRevenue)}
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-1.5 text-xs">
                            <span className="text-admin-fg-secondary tabular-nums">{kpis.ytdOrderCount} pedidos</span>
                            <span
                                className={`font-semibold tabular-nums ${
                                    kpis.ytdRevenueDelta >= 0
                                        ? 'text-emerald-700 admin-dark:text-emerald-400'
                                        : 'text-rose-700 admin-dark:text-rose-400'
                                }`}
                            >
                                {formatPctDelta(kpis.ytdRevenueDelta)} vs {lastYear}
                            </span>
                        </div>
                        <SplitBar event={kpis.ytdEventRevenue} direct={kpis.ytdDirectRevenue} className="mt-3" />
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                        <div className="rounded-xl border border-admin-border p-3">
                            <div className="text-emerald-700 admin-dark:text-emerald-400 font-semibold">Eventos YTD</div>
                            <div className="text-admin-fg font-bold text-sm tabular-nums mt-0.5">
                                {formatCLP(kpis.ytdEventRevenue)}
                            </div>
                            <div className="text-admin-muted text-[11px] tabular-nums mt-0.5">
                                {kpis.ytdEventCount} ped. · {formatLiters(kpis.ytdEventLiters)}
                            </div>
                        </div>
                        <div className="rounded-xl border border-admin-border p-3">
                            <div className="text-orange-700 admin-dark:text-orange-400 font-semibold">Directas YTD</div>
                            <div className="text-admin-fg font-bold text-sm tabular-nums mt-0.5">
                                {formatCLP(kpis.ytdDirectRevenue)}
                            </div>
                            <div className="text-admin-muted text-[11px] tabular-nums mt-0.5">
                                {kpis.ytdDirectCount} ped. · {formatLiters(kpis.ytdDirectLiters)}
                            </div>
                        </div>
                    </div>

                    <div className="rounded-xl border border-admin-border p-3.5 flex items-center justify-between gap-2">
                        <div>
                            <div className="text-admin-muted text-[11px] font-medium">Litros acumulados YTD</div>
                            <div className="text-admin-fg text-base font-bold tabular-nums">
                                {formatLiters(kpis.ytdLiters)}
                            </div>
                        </div>
                        <div
                            className={`text-xs font-semibold tabular-nums text-right ${
                                kpis.ytdLitersDelta >= 0
                                    ? 'text-emerald-700 admin-dark:text-emerald-400'
                                    : 'text-rose-700 admin-dark:text-rose-400'
                            }`}
                        >
                            {formatPctDelta(kpis.ytdLitersDelta)}
                            <div className="text-[11px] text-admin-muted font-normal">
                                vs {formatLiters(kpis.ytdPrevLiters)}
                            </div>
                        </div>
                    </div>
                </Panel>
            </div>

            {/* Capacidad diaria */}
            <Panel
                title={`Capacidad diaria · ${capacityConfig.portableDispensers} Portátiles / ${capacityConfig.muroDispensers} Muro`}
                actions={
                    <Link
                        href="/admin/settings?tab=events"
                        className="text-xs font-semibold text-admin-accent hover:underline no-underline"
                    >
                        Configurar cupos →
                    </Link>
                }
                bodyClassName="p-4 @md:p-6 space-y-4"
            >
                <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-admin-elevated/70 border border-admin-border rounded-xl p-3">
                    <div className="flex items-center gap-2 shrink-0">
                        <CalendarDays size={15} className="text-admin-accent" aria-hidden="true" />
                        <span className="text-xs font-semibold text-admin-fg">Consultar fecha:</span>
                    </div>
                    <input
                        type="date"
                        value={lookupDate}
                        onChange={(e) => handleLookupDate(e.target.value)}
                        aria-label="Consultar capacidad por fecha"
                        className="px-3 py-1.5 bg-admin-surface border border-admin-border rounded-lg text-xs font-semibold text-admin-fg focus:outline-none focus:border-primary"
                    />
                    {lookupLoading ? (
                        <span className="text-xs text-admin-muted">Consultando…</span>
                    ) : lookupDay ? (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span
                                className={`px-2.5 py-1 rounded-full font-semibold tabular-nums ${
                                    lookupDay.portableAvailable === 0
                                        ? 'bg-rose-500/12 text-rose-700 admin-dark:text-rose-300'
                                        : lookupDay.portableAvailable <= 2
                                          ? 'bg-amber-500/12 text-amber-700 admin-dark:text-amber-300'
                                          : 'bg-emerald-500/12 text-emerald-700 admin-dark:text-emerald-300'
                                }`}
                            >
                                Portátiles: {lookupDay.portableUsed}/{lookupDay.portableTotal} ({lookupDay.portableAvailable} libres · máx. {lookupDay.maxPortableKegsAvailable} barriles)
                            </span>
                            <span
                                className={`px-2.5 py-1 rounded-full font-semibold tabular-nums ${
                                    lookupDay.muroAvailable === 0
                                        ? 'bg-rose-500/12 text-rose-700 admin-dark:text-rose-300'
                                        : 'bg-emerald-500/12 text-emerald-700 admin-dark:text-emerald-300'
                                }`}
                            >
                                Muro: {lookupDay.muroUsed}/{lookupDay.muroTotal}
                            </span>
                        </div>
                    ) : (
                        <span className="text-xs text-admin-muted">Elige cualquier día para ver equipos libres.</span>
                    )}
                </div>

                {upcomingCapacityDays.length === 0 ? (
                    <EmptyState message="Sin reservas de eventos próximas. Toda la capacidad está disponible." />
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                        {upcomingCapacityDays.map((day) => {
                            const pct =
                                day.portableTotal > 0
                                    ? Math.min(100, Math.round((day.portableUsed / day.portableTotal) * 100))
                                    : 0;
                            const isFull = day.portableAvailable === 0;
                            const isLow = !isFull && day.portableAvailable <= 2;
                            return (
                                <div key={day.date} className="rounded-xl border border-admin-border bg-admin-elevated/40 p-3.5 space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-bold text-admin-fg">{formatListDate(day.date)}</span>
                                        <span className="text-[11px] font-medium text-admin-muted">
                                            {day.eventsCount} {day.eventsCount === 1 ? 'evento' : 'eventos'}
                                        </span>
                                    </div>
                                    <div>
                                        <div className="flex items-center justify-between text-[11px] mb-1 tabular-nums">
                                            <span className="text-admin-fg-secondary font-medium">Portátiles</span>
                                            <span
                                                className={`font-semibold ${
                                                    isFull
                                                        ? 'text-rose-700 admin-dark:text-rose-400'
                                                        : isLow
                                                          ? 'text-amber-700 admin-dark:text-amber-300'
                                                          : 'text-emerald-700 admin-dark:text-emerald-400'
                                                }`}
                                            >
                                                {day.portableUsed}/{day.portableTotal} ·{' '}
                                                {isFull
                                                    ? 'Lleno'
                                                    : `${day.portableAvailable} libre${day.portableAvailable === 1 ? '' : 's'} (máx. ${day.maxPortableKegsAvailable} barr.)`}
                                            </span>
                                        </div>
                                        <div className="w-full h-1.5 rounded-full bg-admin-border overflow-hidden">
                                            <div
                                                className={`h-full rounded-full ${
                                                    isFull ? 'bg-rose-500' : isLow ? 'bg-amber-400' : 'bg-emerald-500'
                                                }`}
                                                style={{ width: `${pct}%` }}
                                            />
                                        </div>
                                    </div>
                                    <div className="flex items-center justify-between text-[11px] pt-0.5 tabular-nums">
                                        <span className="text-admin-fg-secondary font-medium">Muro</span>
                                        <span
                                            className={`font-semibold ${
                                                day.muroAvailable === 0
                                                    ? 'text-rose-700 admin-dark:text-rose-400'
                                                    : 'text-admin-fg-secondary'
                                            }`}
                                        >
                                            {day.muroUsed}/{day.muroTotal} {day.muroAvailable === 0 ? '(Reservado)' : '(Disponible)'}
                                        </span>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </Panel>

            {/* Próxima operación y actividad reciente (con pestañas compactas) */}
            <Panel
                title="Operación y actividad"
                subtitle="Próximos despachos y últimas cotizaciones"
                actions={
                    <SegmentedControl
                        value={opsTab}
                        onChange={(v) => setOpsTab(v)}
                        ariaLabel="Filtro de operación"
                        size="sm"
                        options={[
                            { value: 'current', label: monthLabel },
                            { value: 'next', label: nextMonthLabel },
                            { value: 'recent', label: 'Recientes' },
                        ]}
                    />
                }
                bodyClassName="p-0"
            >
                {opsTab === 'current' && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-admin-border">
                        <div>
                            <div className="px-4 py-2.5 bg-admin-elevated/50 border-b border-admin-border text-xs font-semibold text-emerald-700 admin-dark:text-emerald-400">
                                Eventos · {monthLabel}
                            </div>
                            <QuoteTable
                                items={upcomingEvents}
                                empty="Sin eventos próximos este mes."
                                dateClassName="text-emerald-700 admin-dark:text-emerald-400"
                            />
                        </div>
                        <div>
                            <div className="px-4 py-2.5 bg-admin-elevated/50 border-b border-admin-border text-xs font-semibold text-orange-700 admin-dark:text-orange-400">
                                Ventas directas · {monthLabel}
                            </div>
                            <QuoteTable
                                items={upcomingDirectSales}
                                empty="Sin entregas de barriles desechables este mes."
                                dateClassName="text-orange-700 admin-dark:text-orange-400"
                            />
                        </div>
                    </div>
                )}

                {opsTab === 'next' && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-admin-border">
                        <div>
                            <div className="px-4 py-2.5 bg-admin-elevated/50 border-b border-admin-border text-xs font-semibold text-sky-700 admin-dark:text-sky-400">
                                Eventos · {nextMonthLabel}
                            </div>
                            <QuoteTable
                                items={nextMonthEvents}
                                empty={`Sin reservas aún para ${nextMonthLabel}.`}
                                dateClassName="text-sky-700 admin-dark:text-sky-400"
                            />
                        </div>
                        <div>
                            <div className="px-4 py-2.5 bg-admin-elevated/50 border-b border-admin-border text-xs font-semibold text-orange-700 admin-dark:text-orange-400">
                                Ventas directas · {nextMonthLabel}
                            </div>
                            <QuoteTable
                                items={nextMonthDirectSales}
                                empty={`Sin ventas directas aún para ${nextMonthLabel}.`}
                                dateClassName="text-orange-700 admin-dark:text-orange-400"
                            />
                        </div>
                    </div>
                )}

                {opsTab === 'recent' && (
                    <div>
                        <div className="px-4 py-2.5 bg-admin-elevated/50 border-b border-admin-border flex items-center justify-between">
                            <span className="text-xs font-semibold text-admin-fg-secondary">Últimas cotizaciones creadas</span>
                            <Link href="/admin/quotes" className="text-xs font-semibold text-admin-accent hover:underline no-underline">
                                Ver todas →
                            </Link>
                        </div>
                        {recentQuotes.length === 0 ? (
                            <EmptyState message="Sin cotizaciones recientes." />
                        ) : (
                            <table className="w-full border-collapse">
                                <tbody>
                                    {recentQuotes.map((q) => {
                                        const st = statusBadge[q.status] || statusBadge.draft;
                                        return (
                                            <DashboardRow
                                                key={q.id}
                                                href={`/admin/quotes/${q.id}`}
                                                className="border-b border-admin-border last:border-b-0"
                                            >
                                                <td className="py-3 px-4 @md:px-6 text-xs font-semibold text-admin-fg">
                                                    {q.client_name} {q.client_lastname}
                                                </td>
                                                <td className="py-3 px-4 @md:px-6">
                                                    <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${st.tone}`}>
                                                        {st.label}
                                                    </span>
                                                </td>
                                                <td className="py-3 px-4 @md:px-6 text-xs font-bold text-admin-fg tabular-nums text-right">
                                                    {formatCLP(Number(q.total_price) || 0)}
                                                </td>
                                            </DashboardRow>
                                        );
                                    })}
                                </tbody>
                            </table>
                        )}
                    </div>
                )}
            </Panel>
        </div>
    );
}
