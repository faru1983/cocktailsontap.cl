'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
    Activity,
    ArrowLeft,
    ArrowRight,
    Award,
    CalendarDays,
    ChevronRight,
    DollarSign,
    Filter,
    GlassWater,
    PieChart,
    Repeat,
    TrendingDown,
    Wallet,
} from 'lucide-react';
import { Panel } from '@/components/admin/ui/Panel';
import { StatCard } from '@/components/admin/ui/StatCard';
import { SegmentedControl } from '@/components/admin/ui/SegmentedControl';
import { SplitBar } from '@/components/admin/ui/SplitBar';
import { EmptyState } from '@/components/admin/ui/EmptyState';
import { RevenueTrendChart } from '@/components/admin/charts/RevenueTrendChart';
import { SimpleDonut } from '@/components/admin/charts/LaneDonut';
import { CategoryBars } from '@/components/admin/charts/CategoryBars';
import {
    MONTH_OPTIONS,
    formatCLP,
    formatLiters,
    formatPctDelta,
    pctDelta,
    type LaneFilter,
} from '@/lib/adminStats';
import type { StatsPeriodBundle } from '@/lib/adminStatsServer';

type StatsClientProps = {
    bundles: Record<LaneFilter, StatsPeriodBundle>;
    laneComparison: {
        event: number;
        direct: number;
        eventCount: number;
        directCount: number;
        yoyEvent: number;
        yoyDirect: number;
        eventLiters: number;
        directLiters: number;
        yoyEventLiters: number;
        yoyDirectLiters: number;
    };
    operations: {
        service: { event: number; direct: number };
        liters: { event: number; direct: number; total: number };
        dispenser: { muro: number; portatil: number };
        comunas: { name: string; value: number }[];
        sizes: { name: string; value: number; liters: number }[];
    };
    selectedMonth: string;
    currentMonth: string;
    monthLabel: string;
    previousMonth: string;
    nextMonth: string;
    initialTab: string;
    initialLane: LaneFilter;
    lastYear: number;
};

const LANE_OPTIONS: { value: LaneFilter; label: string }[] = [
    { value: 'all', label: 'Todos' },
    { value: 'event', label: 'Eventos' },
    { value: 'direct', label: 'Directas' },
];

export default function StatsClient({
    bundles,
    laneComparison,
    operations,
    selectedMonth,
    currentMonth,
    monthLabel,
    previousMonth,
    nextMonth,
    initialTab,
    initialLane,
    lastYear,
}: StatsClientProps) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const [tab, setTab] = useState<'mensual' | 'anual' | 'operaciones'>(
        initialTab === 'anual' ? 'anual' : initialTab === 'operaciones' ? 'operaciones' : 'mensual'
    );
    const [lane, setLane] = useState<LaneFilter>(initialLane);
    const [catalogMetric, setCatalogMetric] = useState<'revenue' | 'liters' | 'margin'>('revenue');

    useEffect(() => {
        const currentTab = searchParams.get('tab') || 'mensual';
        if (currentTab !== tab && (currentTab === 'mensual' || currentTab === 'anual' || currentTab === 'operaciones')) {
            setTab(currentTab as 'mensual' | 'anual' | 'operaciones');
        }
        const currentLane = searchParams.get('lane') as LaneFilter;
        if (currentLane && currentLane !== lane && LANE_OPTIONS.some((o) => o.value === currentLane)) {
            setLane(currentLane);
        }
    }, [searchParams, tab, lane]);

    const [selectedYear, selectedMonthNum] = selectedMonth.split('-');
    const currentYear = Number(currentMonth.split('-')[0]);
    const yearOptions = Array.from({ length: 7 }, (_, i) => String(currentYear - 3 + i));

    const bundle = bundles[lane];
    const {
        metrics,
        prevMetrics,
        yoyMetrics,
        trend,
        expenseCategories,
        topProducts,
        topProductsByLiters,
        productProfitability,
        channelFunnel,
        cashflow,
        retention,
        topClients,
        topComunas,
        alerts,
    } = bundle;

    const expensesDelta = pctDelta(metrics.expenses, prevMetrics.expenses);
    const profitDelta = pctDelta(metrics.profit, prevMetrics.profit);
    const revenueDelta = pctDelta(metrics.revenue, prevMetrics.revenue);
    const yoyRevenueDelta = pctDelta(metrics.revenue, yoyMetrics.revenue);
    const yoyExpensesDelta = pctDelta(metrics.expenses, yoyMetrics.expenses);
    const yoyProfitDelta = pctDelta(metrics.profit, yoyMetrics.profit);
    const yoyLitersDelta = pctDelta(metrics.liters, yoyMetrics.liters);
    const costRatio = metrics.revenue > 0 ? (metrics.expenses / metrics.revenue) * 100 : 0;
    const avgLitersPerOrder = metrics.orderCount > 0 ? metrics.liters / metrics.orderCount : 0;

    const prevPeriodLabel = tab === 'anual' ? 'año anterior' : 'periodo anterior';
    const yoyLabel = tab === 'anual' ? `vs ${lastYear}` : `vs ${lastYear} mismo mes`;

    const navigate = (patch: { month?: string; tab?: string; lane?: LaneFilter }) => {
        const params = new URLSearchParams(searchParams);
        if (patch.month) params.set('month', patch.month);
        if (patch.tab) params.set('tab', patch.tab);
        if (patch.lane) params.set('lane', patch.lane);
        router.replace(`/admin/estadisticas?${params.toString()}`, { scroll: false });
    };

    const handleTabChange = (newTab: 'mensual' | 'anual' | 'operaciones') => {
        setTab(newTab);
        navigate({ tab: newTab });
    };

    const handleLaneChange = (newLane: LaneFilter) => {
        setLane(newLane);
        navigate({ lane: newLane });
    };

    const totalLiters = laneComparison.eventLiters + laneComparison.directLiters;
    const yoyTotalLiters = laneComparison.yoyEventLiters + laneComparison.yoyDirectLiters;
    const totalLitersYoY = pctDelta(totalLiters, yoyTotalLiters);

    const expenseChartItems = useMemo(
        () =>
            expenseCategories.map((c, i) => ({
                name: c.name,
                value: c.value,
                color: ['#f43f5e', '#fb7185', '#f97316', '#8b5cf6', '#0ea5e9'][i % 5],
            })),
        [expenseCategories]
    );

    const totalChannelQuotes = channelFunnel.reduce((s, c) => s + c.quotesCount, 0);
    const totalChannelWon = channelFunnel.reduce((s, c) => s + c.wonCount, 0);
    const overallConversion = totalChannelQuotes > 0 ? (totalChannelWon / totalChannelQuotes) * 100 : 0;

    return (
        <div className="w-full space-y-6">
            <header className="space-y-1">
                <h1 className="text-admin-fg text-2xl md:text-3xl font-bold tracking-tight">Estadísticas</h1>
                <p className="text-admin-muted text-sm">
                    Inteligencia financiera, conversión por canal, rentabilidad y operación
                </p>
            </header>

            {/* Barra de controles unificada */}
            <section className="bg-admin-surface border border-admin-border rounded-2xl p-4 md:p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-admin-accent-soft rounded-xl text-admin-accent flex items-center justify-center shrink-0">
                            <CalendarDays size={19} aria-hidden="true" />
                        </div>
                        <div>
                            <div className="text-xs text-admin-muted font-medium">Periodo activo</div>
                            <div className="text-admin-fg font-bold text-lg capitalize">
                                {tab === 'operaciones' ? 'Histórico completo' : tab === 'anual' ? selectedYear : monthLabel}
                            </div>
                        </div>
                    </div>

                    {tab !== 'operaciones' && (
                        <div className="flex flex-col sm:flex-row gap-2">
                            <div className="grid grid-cols-3 gap-1.5">
                                <button
                                    type="button"
                                    aria-label="Periodo anterior"
                                    onClick={() =>
                                        navigate({
                                            month:
                                                tab === 'anual'
                                                    ? `${Number(selectedYear) - 1}-${selectedMonthNum}`
                                                    : previousMonth,
                                        })
                                    }
                                    className="px-3 py-2 bg-admin-elevated border border-admin-border rounded-xl text-admin-fg-secondary hover:text-admin-fg hover:border-admin-border-strong transition-colors flex items-center justify-center cursor-pointer"
                                >
                                    <ArrowLeft size={16} aria-hidden="true" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => navigate({ month: currentMonth })}
                                    className="px-3 py-2 bg-admin-elevated border border-admin-border rounded-xl text-admin-fg hover:border-admin-border-strong transition-colors text-xs font-semibold cursor-pointer"
                                >
                                    {tab === 'anual' ? 'Este año' : 'Este mes'}
                                </button>
                                <button
                                    type="button"
                                    aria-label="Periodo siguiente"
                                    onClick={() =>
                                        navigate({
                                            month:
                                                tab === 'anual'
                                                    ? `${Number(selectedYear) + 1}-${selectedMonthNum}`
                                                    : nextMonth,
                                        })
                                    }
                                    className="px-3 py-2 bg-admin-elevated border border-admin-border rounded-xl text-admin-fg-secondary hover:text-admin-fg hover:border-admin-border-strong transition-colors flex items-center justify-center cursor-pointer"
                                >
                                    <ArrowRight size={16} aria-hidden="true" />
                                </button>
                            </div>
                            <div className={`grid gap-1.5 ${tab === 'anual' ? 'grid-cols-1' : 'grid-cols-2'}`}>
                                <select
                                    aria-label="Año"
                                    value={selectedYear}
                                    onChange={(e) => navigate({ month: `${e.target.value}-${selectedMonthNum}` })}
                                    className="bg-admin-elevated border border-admin-border rounded-xl px-3 py-2 text-admin-fg outline-none focus:border-primary transition-colors text-sm font-medium"
                                >
                                    {yearOptions.map((year) => (
                                        <option key={year} value={year}>
                                            {year}
                                        </option>
                                    ))}
                                </select>
                                {tab === 'mensual' && (
                                    <select
                                        aria-label="Mes"
                                        value={selectedMonthNum}
                                        onChange={(e) => navigate({ month: `${selectedYear}-${e.target.value}` })}
                                        className="bg-admin-elevated border border-admin-border rounded-xl px-3 py-2 text-admin-fg outline-none focus:border-primary transition-colors text-sm font-medium"
                                    >
                                        {MONTH_OPTIONS.map((month) => (
                                            <option key={month.value} value={month.value}>
                                                {month.label}
                                            </option>
                                        ))}
                                    </select>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-admin-border">
                    <SegmentedControl
                        value={tab}
                        options={[
                            { value: 'mensual', label: 'Mensual' },
                            { value: 'anual', label: 'Anual' },
                            { value: 'operaciones', label: 'Operaciones' },
                        ]}
                        onChange={(v) => handleTabChange(v as 'mensual' | 'anual' | 'operaciones')}
                        ariaLabel="Tipo de estadística"
                    />
                    {tab !== 'operaciones' && (
                        <SegmentedControl
                            value={lane}
                            options={LANE_OPTIONS}
                            onChange={handleLaneChange}
                            ariaLabel="Filtro de carril"
                            size="sm"
                        />
                    )}
                </div>
            </section>

            {tab !== 'operaciones' && (
                <>
                    {/* Hero de Ventas del Periodo */}
                    <section className="bg-admin-surface border border-admin-border rounded-2xl p-5 md:p-6 space-y-5">
                        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                            <div>
                                <div className="text-admin-muted text-xs font-medium">
                                    {lane === 'all' ? 'Ingresos del periodo' : lane === 'event' ? 'Ingresos · Eventos' : 'Ingresos · Ventas directas'}
                                </div>
                                <div className="text-admin-fg text-3xl md:text-4xl font-bold tracking-tight tabular-nums mt-1">
                                    {formatCLP(metrics.revenue)}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs tabular-nums">
                                    <span className="text-admin-fg-secondary font-medium">
                                        {metrics.orderCount} pedidos · {formatLiters(metrics.liters)} (prom. {formatLiters(avgLitersPerOrder)}/ped.)
                                    </span>
                                    <span
                                        className={`font-semibold ${
                                            revenueDelta >= 0
                                                ? 'text-emerald-700 admin-dark:text-emerald-400'
                                                : 'text-rose-700 admin-dark:text-rose-400'
                                        }`}
                                    >
                                        {formatPctDelta(revenueDelta)} vs {prevPeriodLabel}
                                    </span>
                                    <span
                                        className={`font-semibold ${
                                            yoyRevenueDelta >= 0
                                                ? 'text-emerald-700 admin-dark:text-emerald-400'
                                                : 'text-rose-700 admin-dark:text-rose-400'
                                        }`}
                                    >
                                        {formatPctDelta(yoyRevenueDelta)} {yoyLabel}
                                    </span>
                                </div>
                            </div>
                            <div className="bg-admin-elevated rounded-xl px-3.5 py-2.5 sm:text-right">
                                <div className="text-admin-muted text-[11px] font-medium">Litros {yoyLabel}</div>
                                <div className="text-admin-fg font-bold text-base tabular-nums">{formatLiters(metrics.liters)}</div>
                                <div
                                    className={`text-[11px] font-semibold tabular-nums ${
                                        yoyLitersDelta >= 0
                                            ? 'text-emerald-700 admin-dark:text-emerald-400'
                                            : 'text-rose-700 admin-dark:text-rose-400'
                                    }`}
                                >
                                    {formatPctDelta(yoyLitersDelta)} ({formatLiters(yoyMetrics.liters)})
                                </div>
                            </div>
                        </div>

                        {lane === 'all' && (
                            <div className="space-y-3 pt-4 border-t border-admin-border">
                                <SplitBar event={laneComparison.event} direct={laneComparison.direct} />
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                    <div className="rounded-xl bg-admin-elevated/60 px-3.5 py-2.5 flex items-center justify-between gap-2">
                                        <div>
                                            <div className="text-emerald-700 admin-dark:text-emerald-400 font-semibold">Eventos</div>
                                            <div className="text-admin-muted text-[11px] tabular-nums">
                                                {laneComparison.eventCount} pedidos · {formatLiters(laneComparison.eventLiters)}
                                            </div>
                                        </div>
                                        <div className="text-admin-fg font-bold text-sm tabular-nums">
                                            {formatCLP(laneComparison.event)}
                                        </div>
                                    </div>
                                    <div className="rounded-xl bg-admin-elevated/60 px-3.5 py-2.5 flex items-center justify-between gap-2">
                                        <div>
                                            <div className="text-orange-700 admin-dark:text-orange-400 font-semibold">Ventas directas</div>
                                            <div className="text-admin-muted text-[11px] tabular-nums">
                                                {laneComparison.directCount} pedidos · {formatLiters(laneComparison.directLiters)}
                                            </div>
                                        </div>
                                        <div className="text-admin-fg font-bold text-sm tabular-nums">
                                            {formatCLP(laneComparison.direct)}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}
                    </section>

                    {/* 4 KPIs clave (concisos) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 md:gap-4">
                        <StatCard
                            label="Utilidad neta"
                            value={formatCLP(metrics.profit)}
                            icon={<Activity size={17} aria-hidden="true" />}
                            sub={`Margen ${metrics.margin.toFixed(1)}%`}
                            accent="sky"
                            prevDelta={{
                                label: `vs ${prevPeriodLabel}`,
                                delta: profitDelta,
                                amount: prevMetrics.profit,
                                positiveClass: 'text-sky-700 admin-dark:text-sky-400',
                            }}
                            yoyDelta={{
                                label: yoyLabel,
                                delta: yoyProfitDelta,
                                amount: yoyMetrics.profit,
                                positiveClass: 'text-sky-700 admin-dark:text-sky-400',
                            }}
                        />
                        <StatCard
                            label="Egresos"
                            value={formatCLP(metrics.expenses)}
                            icon={<TrendingDown size={17} aria-hidden="true" />}
                            sub={`Costo / ingreso: ${costRatio.toFixed(1)}%`}
                            accent="rose"
                            prevDelta={{
                                label: `vs ${prevPeriodLabel}`,
                                delta: expensesDelta,
                                amount: prevMetrics.expenses,
                                invert: true,
                            }}
                            yoyDelta={{
                                label: yoyLabel,
                                delta: yoyExpensesDelta,
                                amount: yoyMetrics.expenses,
                                invert: true,
                            }}
                        />
                        <StatCard
                            label="Recaudado real"
                            value={formatCLP(cashflow.collected)}
                            icon={<Wallet size={17} aria-hidden="true" />}
                            sub={`${cashflow.collectionRate.toFixed(0)}% cobrado · Saldo ${formatCLP(cashflow.pending)}`}
                            accent="emerald"
                        />
                        <StatCard
                            label="Ticket promedio"
                            value={formatCLP(metrics.ticketAvg)}
                            icon={<DollarSign size={17} aria-hidden="true" />}
                            sub={`${metrics.orderCount} pedidos · ${formatLiters(totalLitersYoY ? metrics.liters : metrics.liters)}`}
                            accent="primary"
                        />
                    </div>

                    {alerts.length > 0 && (
                        <div className="rounded-2xl border border-rose-500/25 bg-rose-500/8 p-4 md:p-5">
                            <div className="text-rose-700 admin-dark:text-rose-400 text-xs font-bold uppercase tracking-wider mb-1.5">
                                Alertas del periodo
                            </div>
                            <div className="space-y-1">
                                {alerts.map((alert) => (
                                    <p key={alert} className="text-admin-fg-secondary text-sm">
                                        {alert}
                                    </p>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Tendencia */}
                    <Panel
                        title={tab === 'anual' ? 'Tendencia mensual' : 'Tendencia semanal'}
                        subtitle="Alterna vistas entre ventas, carriles, comparativa y litros"
                        bodyClassName="p-4 @md:p-6"
                    >
                        <RevenueTrendChart data={trend} height={310} />
                    </Panel>

                    {/* Nuevo Bloque Pro: Conversión por Canal + Caja / Recurrencia */}
                    <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 md:gap-6">
                        <Panel
                            title="Conversión por canal"
                            subtitle={`Cierre global ${overallConversion.toFixed(1)}% (${totalChannelWon}/${totalChannelQuotes} cotizaciones)`}
                            className="xl:col-span-2"
                            bodyClassName="p-4 @md:p-6 space-y-4"
                        >
                            {totalChannelQuotes === 0 ? (
                                <EmptyState message="Sin cotizaciones registradas en este periodo." icon={Filter} />
                            ) : (
                                <div className="space-y-3">
                                    {channelFunnel.map((ch) => (
                                        <div
                                            key={ch.channel}
                                            className="rounded-xl border border-admin-border bg-admin-elevated/40 p-3.5 space-y-2"
                                        >
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex items-center gap-2">
                                                    <span className="text-sm font-bold text-admin-fg">{ch.label}</span>
                                                    <span className="text-xs text-admin-muted tabular-nums">
                                                        {ch.wonCount}/{ch.quotesCount} cerradas
                                                    </span>
                                                </div>
                                                <div className="flex items-center gap-3 text-xs tabular-nums">
                                                    <span className="text-admin-fg-secondary">
                                                        Ticket: <strong className="text-admin-fg">{formatCLP(ch.ticketAvg)}</strong>
                                                    </span>
                                                    <span className="text-admin-fg font-bold">{formatCLP(ch.revenue)}</span>
                                                    <span className="px-2 py-0.5 rounded-full bg-admin-accent-soft text-admin-accent font-bold">
                                                        {ch.conversionRate.toFixed(1)}%
                                                    </span>
                                                </div>
                                            </div>
                                            <div className="h-1.5 w-full rounded-full bg-admin-border overflow-hidden">
                                                <div
                                                    className="h-full rounded-full bg-primary transition-all duration-300"
                                                    style={{ width: `${Math.min(100, ch.conversionRate)}%` }}
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </Panel>

                        <Panel
                            title="Recurrencia de clientes"
                            subtitle="Nuevos vs. clientes que ya habían comprado"
                            bodyClassName="p-4 @md:p-6 space-y-4"
                        >
                            <div className="rounded-xl bg-admin-elevated/60 p-4 flex items-center justify-between">
                                <div className="flex items-center gap-2.5">
                                    <div className="w-9 h-9 rounded-xl bg-admin-accent-soft text-admin-accent flex items-center justify-center">
                                        <Repeat size={17} aria-hidden="true" />
                                    </div>
                                    <div>
                                        <div className="text-xs text-admin-muted">Ingresos por recompra</div>
                                        <div className="text-xl font-bold text-admin-fg tabular-nums">
                                            {retention.returningSharePct.toFixed(1)}%
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-3 text-xs">
                                <div className="rounded-xl border border-admin-border p-3">
                                    <div className="text-admin-muted font-medium">Clientes nuevos</div>
                                    <div className="text-admin-fg font-bold text-base tabular-nums mt-0.5">
                                        {retention.newCustomersCount}
                                    </div>
                                    <div className="text-admin-fg-secondary text-[11px] tabular-nums mt-0.5">
                                        {formatCLP(retention.newRevenue)}
                                    </div>
                                </div>
                                <div className="rounded-xl border border-admin-border p-3">
                                    <div className="text-emerald-700 admin-dark:text-emerald-400 font-semibold">Recurrentes</div>
                                    <div className="text-admin-fg font-bold text-base tabular-nums mt-0.5">
                                        {retention.returningCustomersCount}
                                    </div>
                                    <div className="text-admin-fg-secondary text-[11px] tabular-nums mt-0.5">
                                        {formatCLP(retention.returningRevenue)}
                                    </div>
                                </div>
                            </div>
                        </Panel>
                    </div>

                    {/* Gastos + Catálogo destacado (Ingresos | Litros | Margen) */}
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 md:gap-6">
                        <Panel title="Desglose de gastos" bodyClassName="p-4 @md:p-6">
                            {expenseChartItems.length === 0 ? (
                                <EmptyState message="Sin movimientos registrados." icon={PieChart} />
                            ) : (
                                <CategoryBars items={expenseChartItems} defaultColor="#f43f5e" />
                            )}
                        </Panel>
                        <Panel
                            title="Catálogo destacado"
                            bodyClassName="p-4 @md:p-6"
                            actions={
                                <SegmentedControl
                                    value={catalogMetric}
                                    options={[
                                        { value: 'revenue', label: 'Ingresos ($)' },
                                        { value: 'liters', label: 'Litros (L)' },
                                        { value: 'margin', label: 'Margen (%)' },
                                    ]}
                                    onChange={(v) => setCatalogMetric(v as 'revenue' | 'liters' | 'margin')}
                                    ariaLabel="Métrica de catálogo"
                                    size="sm"
                                />
                            }
                        >
                            {catalogMetric === 'margin' ? (
                                productProfitability.length === 0 ? (
                                    <EmptyState
                                        message="Sin recetas vinculadas para estimar margen de insumos en este periodo."
                                        icon={GlassWater}
                                    />
                                ) : (
                                    <div className="space-y-2.5">
                                        {productProfitability.map((item) => (
                                            <div
                                                key={item.name}
                                                className="flex items-center justify-between gap-3 rounded-xl border border-admin-border bg-admin-elevated/40 px-3.5 py-2.5 text-xs"
                                            >
                                                <div className="min-w-0">
                                                    <div className="text-admin-fg font-semibold truncate">{item.name}</div>
                                                    <div className="text-admin-muted text-[11px] tabular-nums">
                                                        {formatLiters(item.liters)} · Costo ins. {formatCLP(item.estimatedCost)}
                                                    </div>
                                                </div>
                                                <div className="text-right shrink-0 tabular-nums">
                                                    <div className="text-emerald-700 admin-dark:text-emerald-400 font-bold">
                                                        {item.marginPct.toFixed(1)}%
                                                    </div>
                                                    <div className="text-admin-fg-secondary text-[11px]">
                                                        {formatCLP(item.grossProfit)}
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )
                            ) : (catalogMetric === 'liters' ? topProductsByLiters : topProducts).length === 0 ? (
                                <EmptyState message="Sin datos de venta suficientes." icon={GlassWater} />
                            ) : (
                                <CategoryBars
                                    items={(catalogMetric === 'liters' ? topProductsByLiters : topProducts).map((p, i) => ({
                                        name: p.name,
                                        value: catalogMetric === 'liters' ? p.liters : p.value,
                                        color: ['#8b5cf6', '#6366f1', '#0ea5e9', '#10b981', '#E2A049'][i % 5],
                                    }))}
                                    formatValue={catalogMetric === 'liters' ? formatLiters : undefined}
                                    defaultColor="#8b5cf6"
                                />
                            )}
                        </Panel>
                    </div>

                    {/* Ranking clientes y comunas */}
                    <Panel title="Ranking clientes y comunas" bodyClassName="p-4 @md:p-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                            <div>
                                <h3 className="text-admin-accent text-xs font-bold uppercase tracking-wider mb-3.5 flex items-center gap-1.5">
                                    <Award size={14} aria-hidden="true" /> Top compradores
                                </h3>
                                {topClients.length === 0 ? (
                                    <EmptyState message="Sin registros de clientes." />
                                ) : (
                                    <div className="space-y-2.5">
                                        {topClients.map((c) => (
                                            <div
                                                key={c.name}
                                                className="flex justify-between items-center gap-3 py-2 border-b border-admin-border last:border-b-0"
                                            >
                                                <div className="min-w-0">
                                                    <div className="text-admin-fg text-xs font-semibold truncate">{c.name}</div>
                                                    <div className="text-admin-muted text-[11px]">{c.count} servicios</div>
                                                </div>
                                                <span className="text-admin-accent text-xs font-bold tabular-nums shrink-0">
                                                    {formatCLP(c.value)}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                            <div>
                                <h3 className="text-sky-700 admin-dark:text-sky-400 text-xs font-bold uppercase tracking-wider mb-3.5 flex items-center gap-1.5">
                                    <ChevronRight size={14} aria-hidden="true" /> Top comunas
                                </h3>
                                {topComunas.length === 0 ? (
                                    <EmptyState message="Sin registros de comunas." />
                                ) : (
                                    <CategoryBars
                                        items={topComunas.map((c) => ({ name: c.name, value: c.value, color: '#6366f1' }))}
                                        formatValue={(v) => `${v} pedidos`}
                                        defaultColor="#6366f1"
                                    />
                                )}
                            </div>
                        </div>
                    </Panel>
                </>
            )}

            {tab === 'operaciones' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
                    <Panel title="Tipos de servicio" bodyClassName="p-4 @md:p-6">
                        <SimpleDonut
                            data={[
                                { name: 'Eventos', value: operations.service.event, color: '#10b981' },
                                { name: 'Directas', value: operations.service.direct, color: '#f97316' },
                            ]}
                            height={220}
                            centerLabel="Total"
                            centerValue={String(operations.service.event + operations.service.direct)}
                        />
                    </Panel>
                    <Panel title="Equipamiento" bodyClassName="p-4 @md:p-6">
                        <SimpleDonut
                            data={[
                                { name: 'Portátil', value: operations.dispenser.portatil, color: '#E2A049' },
                                { name: 'Muro', value: operations.dispenser.muro, color: '#8b5cf6' },
                            ]}
                            height={220}
                            centerLabel="Total"
                            centerValue={String(operations.dispenser.portatil + operations.dispenser.muro)}
                        />
                    </Panel>
                    <Panel title="Top comunas (histórico)" bodyClassName="p-4 @md:p-6">
                        <CategoryBars
                            items={operations.comunas.map((c) => ({ name: c.name, value: c.value, color: '#6366f1' }))}
                            formatValue={(v) => `${v} pedidos`}
                        />
                    </Panel>
                    <Panel title="Volumen histórico (litros)" bodyClassName="p-4 @md:p-6">
                        <SimpleDonut
                            data={[
                                { name: 'Eventos', value: operations.liters.event, color: '#10b981' },
                                { name: 'Directas', value: operations.liters.direct, color: '#f97316' },
                            ]}
                            height={220}
                            centerLabel="Litros"
                            centerValue={formatLiters(operations.liters.total)}
                            formatValue={formatLiters}
                        />
                    </Panel>
                    <Panel title="Rotación de formatos" bodyClassName="p-4 @md:p-6">
                        <CategoryBars
                            items={operations.sizes.map((s) => ({
                                name: s.liters > 0 ? `${s.name} (${formatLiters(s.liters)})` : s.name,
                                value: s.value,
                                color: '#f97316',
                            }))}
                            formatValue={(v) => `${v} unid`}
                        />
                    </Panel>
                </div>
            )}
        </div>
    );
}
