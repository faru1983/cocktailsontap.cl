'use client';

import { useMemo, useState } from 'react';
import {
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    Settings2,
} from 'lucide-react';
import {
    aggregateDayTotals,
    buildOrderChecklists,
    calculateOrderBreakdown,
    DEFAULT_AGENDA_FILTER_LANES,
    resolveOrderLane,
    type AgendaChecklistConfig,
    type AgendaFilterLane,
    type AgendaOrderBreakdown,
    type AgendaProductCatalogItem,
    type AgendaQuoteInput,
} from '@/lib/agendaChecklist';
import {
    fetchAgendaRangeAction,
    saveAgendaChecklistStateAction,
    saveAgendaConfigAction,
} from '@/app/actions/admin/agendaActions';
import type { AgendaRangePayload } from '@/lib/services/agendaService';
import AgendaDayDetail from './AgendaDayDetail';
import AgendaConfigModal from './AgendaConfigModal';

type CalendarView = 'day' | 'week' | 'month';

const WEEKDAYS_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const WEEKDAYS_COMPACT = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

function parseYmd(ymd: string): Date {
    const [y, m, d] = ymd.split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}

function formatYmd(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function addDaysYmd(ymd: string, delta: number): string {
    const dt = parseYmd(ymd);
    dt.setDate(dt.getDate() + delta);
    return formatYmd(dt);
}

function getMondayOfWeek(ymd: string): string {
    const dt = parseYmd(ymd);
    const day = dt.getDay(); // 0=Dom..6=Sab
    const diff = day === 0 ? -6 : 1 - day;
    dt.setDate(dt.getDate() + diff);
    return formatYmd(dt);
}

function getMonthRange(ymd: string): { start: string; end: string; gridStart: string; gridDays: string[] } {
    const dt = parseYmd(ymd);
    const firstOfMonth = new Date(dt.getFullYear(), dt.getMonth(), 1, 12, 0, 0);
    const lastOfMonth = new Date(dt.getFullYear(), dt.getMonth() + 1, 0, 12, 0, 0);
    const start = formatYmd(firstOfMonth);
    const end = formatYmd(lastOfMonth);

    const gridStart = getMondayOfWeek(start);
    const gridDays: string[] = [];
    for (let i = 0; i < 42; i++) {
        const day = addDaysYmd(gridStart, i);
        gridDays.push(day);
        if (i >= 27 && day >= end && (i + 1) % 7 === 0) {
            break;
        }
    }
    return { start, end, gridStart, gridDays };
}

function formatHumanDate(ymd: string): string {
    return parseYmd(ymd).toLocaleDateString('es-CL', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
    });
}

function formatMonthTitle(ymd: string): string {
    return parseYmd(ymd).toLocaleDateString('es-CL', {
        month: 'long',
        year: 'numeric',
    });
}

function getNextWeekendYmd(todayYmd: string): string {
    const dt = parseYmd(todayYmd);
    const day = dt.getDay(); // 0=Dom, 6=Sab
    if (day === 6 || day === 0) return todayYmd;
    return addDaysYmd(todayYmd, 6 - day);
}

interface AgendaClientProps {
    initialToday: string;
    initialPayload: AgendaRangePayload;
    isReadOnly?: boolean;
}

export default function AgendaClient({ initialToday, initialPayload, isReadOnly = false }: AgendaClientProps) {
    const [payload, setPayload] = useState<AgendaRangePayload>(initialPayload);
    const [view, setView] = useState<CalendarView>('week');
    const [selectedDate, setSelectedDate] = useState<string>(initialToday);
    const [activeLanes, setActiveLanes] = useState<AgendaFilterLane[]>(DEFAULT_AGENDA_FILTER_LANES);
    const [loadingRange, setLoadingRange] = useState(false);
    const [savingChecklist, setSavingChecklist] = useState(false);
    const [showConfig, setShowConfig] = useState(false);

    const catalogById = useMemo(() => {
        const map = new Map<string, AgendaProductCatalogItem>();
        for (const p of payload.catalog) map.set(p.id, p);
        return map;
    }, [payload.catalog]);

    const ensureDateLoaded = async (targetYmd: string) => {
        if (targetYmd >= payload.startDate && targetYmd <= payload.endDate) return;
        const { start, end } = getMonthRange(targetYmd);
        // Ampliamos unos días antes y después para cubrir semanas cruzadas de mes
        const fetchStart = addDaysYmd(start, -7);
        const fetchEnd = addDaysYmd(end, 7);
        setLoadingRange(true);
        try {
            const next = await fetchAgendaRangeAction(fetchStart, fetchEnd);
            setPayload(next);
        } finally {
            setLoadingRange(false);
        }
    };

    const handleSelectDate = async (ymd: string) => {
        setSelectedDate(ymd);
        await ensureDateLoaded(ymd);
    };

    const handleNavigate = async (direction: -1 | 1) => {
        let next = selectedDate;
        if (view === 'day') next = addDaysYmd(selectedDate, direction);
        else if (view === 'week') next = addDaysYmd(selectedDate, direction * 7);
        else {
            const dt = parseYmd(selectedDate);
            dt.setMonth(dt.getMonth() + direction);
            next = formatYmd(dt);
        }
        await handleSelectDate(next);
    };

    const toggleLane = (lane: AgendaFilterLane) => {
        setActiveLanes((prev) => {
            if (prev.includes(lane)) {
                const next = prev.filter((l) => l !== lane);
                return next.length > 0 ? next : [lane];
            }
            return [...prev, lane];
        });
    };

    const allLanesSelected = activeLanes.length === 3;
    const toggleAllLanes = () => {
        setActiveLanes(allLanesSelected ? [...DEFAULT_AGENDA_FILTER_LANES] : ['portatil', 'muro', 'direct']);
    };

    // Agrupación de pedidos filtrados por día
    const ordersByDate = useMemo(() => {
        const map = new Map<string, { quote: AgendaQuoteInput; breakdown: AgendaOrderBreakdown }[]>();
        const laneSet = new Set(activeLanes);

        for (const q of payload.quotes) {
            if (!q.event_date) continue;
            const lane = resolveOrderLane(q);
            if (!laneSet.has(lane)) continue;
            const dateKey = String(q.event_date).slice(0, 10);
            const breakdown = calculateOrderBreakdown(q, payload.config, catalogById);
            const list = map.get(dateKey) || [];
            list.push({ quote: q, breakdown });
            map.set(dateKey, list);
        }
        return map;
    }, [payload.quotes, payload.config, catalogById, activeLanes]);

    const selectedOrders = useMemo(
        () => ordersByDate.get(selectedDate) || [],
        [ordersByDate, selectedDate],
    );

    const selectedTotals = useMemo(
        () => aggregateDayTotals(selectedOrders.map((o) => o.breakdown)),
        [selectedOrders],
    );

    const orderChecklists = useMemo(
        () => buildOrderChecklists(selectedOrders),
        [selectedOrders],
    );

    const selectedCheckedKeys = payload.checklistStates[selectedDate] || [];

    const handleToggleChecklistKey = async (key: string) => {
        const current = payload.checklistStates[selectedDate] || [];
        const exists = current.includes(key);
        const nextKeys = exists ? current.filter((k) => k !== key) : [...current, key];

        setPayload((prev) => ({
            ...prev,
            checklistStates: {
                ...prev.checklistStates,
                [selectedDate]: nextKeys,
            },
        }));

        setSavingChecklist(true);
        try {
            await saveAgendaChecklistStateAction(selectedDate, nextKeys);
        } finally {
            setSavingChecklist(false);
        }
    };

    const handleToggleManyChecklistKeys = async (keys: string[], checkAll: boolean) => {
        const current = payload.checklistStates[selectedDate] || [];
        const currentSet = new Set(current);
        if (checkAll) {
            for (const k of keys) currentSet.add(k);
        } else {
            for (const k of keys) currentSet.delete(k);
        }
        const nextKeys = Array.from(currentSet);

        setPayload((prev) => ({
            ...prev,
            checklistStates: {
                ...prev.checklistStates,
                [selectedDate]: nextKeys,
            },
        }));

        setSavingChecklist(true);
        try {
            await saveAgendaChecklistStateAction(selectedDate, nextKeys);
        } finally {
            setSavingChecklist(false);
        }
    };

    const handleResetChecklist = async () => {
        setPayload((prev) => ({
            ...prev,
            checklistStates: {
                ...prev.checklistStates,
                [selectedDate]: [],
            },
        }));
        setSavingChecklist(true);
        try {
            await saveAgendaChecklistStateAction(selectedDate, []);
        } finally {
            setSavingChecklist(false);
        }
    };

    const handleSaveConfig = async (nextConfig: AgendaChecklistConfig) => {
        const res = await saveAgendaConfigAction(nextConfig);
        if (res.ok && res.config) {
            setPayload((prev) => ({ ...prev, config: res.config! }));
        }
    };

    const weekDays = useMemo(() => {
        const mon = getMondayOfWeek(selectedDate);
        return Array.from({ length: 7 }, (_, i) => addDaysYmd(mon, i));
    }, [selectedDate]);

    const monthInfo = useMemo(() => getMonthRange(selectedDate), [selectedDate]);
    const currentMonthPrefix = selectedDate.slice(0, 7);

    return (
        <div className="space-y-5">
            {/* Header */}
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
                        <CalendarDays size={24} />
                    </div>
                    <div>
                        <h1 className="text-2xl md:text-3xl font-black text-admin-fg">Agenda Operativa</h1>
                        <p className="text-sm text-admin-fg-secondary">
                            Armado diario de barriles, hielo, vasos, equipos y ruta en terreno.
                        </p>
                    </div>
                </div>

                {!isReadOnly && (
                    <button
                        type="button"
                        onClick={() => setShowConfig(true)}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-admin-surface border border-admin-border hover:border-admin-border-strong text-sm font-bold text-admin-fg shadow-lg shadow-black/20"
                    >
                        <Settings2 size={16} className="text-primary" />
                        Configurar reglas
                    </button>
                )}
            </header>

            {/* Controles: Vistas + Atajos + Filtros */}
            <div className="bg-admin-surface border border-admin-border rounded-2xl p-4 space-y-3.5 shadow-xl shadow-black/20">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    {/* Selector Día / Semana / Mes */}
                    <div className="inline-flex bg-admin-elevated/70 border border-admin-border rounded-xl p-1 gap-1">
                        {([
                            { id: 'day', label: 'Día' },
                            { id: 'week', label: 'Semana' },
                            { id: 'month', label: 'Mes' },
                        ] as const).map((v) => (
                            <button
                                key={v.id}
                                type="button"
                                onClick={() => setView(v.id)}
                                className={`px-3.5 py-2 rounded-lg text-sm font-black transition-colors ${
                                    view === v.id
                                        ? 'bg-primary text-black'
                                        : 'text-admin-fg-secondary hover:text-admin-fg'
                                }`}
                            >
                                {v.label}
                            </button>
                        ))}
                    </div>

                    {/* Navegación de fecha */}
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => handleNavigate(-1)}
                            className="p-2.5 rounded-xl bg-admin-elevated/70 border border-admin-border text-admin-fg-secondary hover:text-admin-fg"
                            aria-label="Anterior"
                        >
                            <ChevronLeft size={18} />
                        </button>
                        <span className="text-sm font-black text-admin-fg capitalize min-w-[150px] text-center">
                            {view === 'month' ? formatMonthTitle(selectedDate) : formatHumanDate(selectedDate)}
                        </span>
                        <button
                            type="button"
                            onClick={() => handleNavigate(1)}
                            className="p-2.5 rounded-xl bg-admin-elevated/70 border border-admin-border text-admin-fg-secondary hover:text-admin-fg"
                            aria-label="Siguiente"
                        >
                            <ChevronRight size={18} />
                        </button>
                    </div>

                    {/* Atajos rápidos */}
                    <div className="flex items-center gap-1.5">
                        {[
                            { label: 'Hoy', ymd: initialToday },
                            { label: 'Mañana', ymd: addDaysYmd(initialToday, 1) },
                            { label: 'Fin de semana', ymd: getNextWeekendYmd(initialToday) },
                        ].map((s) => (
                            <button
                                key={s.label}
                                type="button"
                                onClick={() => handleSelectDate(s.ymd)}
                                className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors ${
                                    selectedDate === s.ymd
                                        ? 'bg-primary/15 border-primary/40 text-primary'
                                        : 'bg-admin-elevated/70 border-admin-border text-admin-fg-secondary hover:text-admin-fg'
                                }`}
                            >
                                {s.label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Filtros tipo check */}
                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-admin-border/60">
                    <span className="text-xs font-bold text-admin-fg-secondary mr-1">Mostrar:</span>
                    <button
                        type="button"
                        onClick={toggleAllLanes}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                            allLanesSelected
                                ? 'bg-admin-elevated border-white/30 text-admin-fg'
                                : 'bg-admin-elevated/70 border-admin-border text-admin-fg-secondary hover:text-admin-fg'
                        }`}
                    >
                        Todos
                    </button>
                    {([
                        { id: 'portatil', label: 'Dispensador', activeClass: 'bg-primary/15 border-primary/40 text-primary', accent: 'accent-primary' },
                        { id: 'muro', label: 'Muro', activeClass: 'bg-primary/15 border-primary/40 text-primary', accent: 'accent-primary' },
                        { id: 'direct', label: 'Desechables 5L', activeClass: 'bg-sky-500/15 border-sky-500/40 text-sky-700 admin-dark:text-sky-300', accent: 'accent-sky-400' },
                    ] as const).map((lane) => {
                        const active = activeLanes.includes(lane.id);
                        return (
                            <label
                                key={lane.id}
                                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                                    active
                                        ? lane.activeClass
                                        : 'bg-admin-elevated/70 border-admin-border text-admin-fg-secondary hover:text-admin-fg'
                                }`}
                            >
                                <input
                                    type="checkbox"
                                    checked={active}
                                    onChange={() => toggleLane(lane.id)}
                                    className={lane.accent}
                                />
                                {lane.label}
                            </label>
                        );
                    })}
                    {loadingRange && (
                        <span className="text-xs text-admin-fg-secondary ml-auto">Cargando fechas...</span>
                    )}
                </div>
            </div>

            {/* VISTA SEMANA */}
            {view === 'week' && (
                <div className="grid grid-cols-7 gap-1 sm:gap-2">
                    {weekDays.map((ymd, idx) => {
                        const dayOrders = ordersByDate.get(ymd) || [];
                        const isSelected = ymd === selectedDate;
                        const isToday = ymd === initialToday;
                        const dayNum = Number(ymd.slice(8, 10));
                        const eventCount = dayOrders.filter((o) => o.breakdown.lane !== 'direct').length;
                        const directCount = dayOrders.filter((o) => o.breakdown.lane === 'direct').length;
                        const totalLiters = dayOrders.reduce((s, o) => s + o.breakdown.totalLiters, 0);

                        return (
                            <button
                                key={ymd}
                                type="button"
                                onClick={() => handleSelectDate(ymd)}
                                className={`px-1 py-2 sm:p-3.5 rounded-xl border transition-all flex flex-col items-center sm:items-stretch justify-between min-h-[78px] sm:min-h-[100px] ${
                                    isSelected
                                        ? 'bg-admin-accent-soft border-primary text-admin-fg shadow-xs'
                                        : 'bg-admin-surface border-admin-border hover:border-admin-border-strong text-admin-fg-secondary'
                                }`}
                            >
                                <div className="flex flex-col sm:flex-row items-center sm:justify-between w-full gap-1">
                                    <span className="sm:hidden text-[10px] font-bold uppercase text-admin-fg-secondary">
                                        {WEEKDAYS_COMPACT[idx]}
                                    </span>
                                    <span className="hidden sm:inline text-[11px] font-bold uppercase text-admin-fg-secondary">
                                        {WEEKDAYS_SHORT[idx]}
                                    </span>
                                    <span
                                        className={`w-7 h-7 sm:w-auto sm:h-auto flex items-center justify-center sm:px-1.5 sm:py-0.5 rounded-full sm:rounded-md text-xs sm:text-sm font-black ${
                                            isToday ? 'bg-primary text-black' : ''
                                        }`}
                                    >
                                        {dayNum}
                                    </span>
                                </div>

                                {dayOrders.length > 0 ? (
                                    <div className="mt-1.5 flex flex-col items-center sm:items-start gap-0.5 w-full">
                                        {eventCount > 0 && (
                                            <div className="text-[10px] sm:text-xs font-black text-primary leading-tight">
                                                <span className="sm:hidden">{eventCount} Ev.</span>
                                                <span className="hidden sm:inline">
                                                    {eventCount} {eventCount === 1 ? 'evento' : 'eventos'}
                                                </span>
                                            </div>
                                        )}
                                        {directCount > 0 && (
                                            <div className="text-[10px] sm:text-xs font-black text-sky-700 admin-dark:text-sky-300 leading-tight">
                                                <span className="sm:hidden">{directCount} Des.</span>
                                                <span className="hidden sm:inline">
                                                    {directCount} {directCount === 1 ? 'desech.' : 'desech.'}
                                                </span>
                                            </div>
                                        )}
                                        <div className="hidden sm:block text-[11px] text-admin-fg-secondary">
                                            {totalLiters} L
                                        </div>
                                    </div>
                                ) : (
                                    <div className="text-xs text-admin-muted mt-1.5">—</div>
                                )}
                            </button>
                        );
                    })}
                </div>
            )}

            {/* VISTA MES */}
            {view === 'month' && (
                <div className="bg-admin-surface border border-admin-border rounded-2xl p-3 sm:p-5 shadow-xl shadow-black/20">
                    <div className="grid grid-cols-7 gap-1 mb-2">
                        {WEEKDAYS_SHORT.map((d, i) => (
                            <div key={d} className="text-center text-xs font-black uppercase text-admin-muted py-1">
                                <span className="sm:hidden">{WEEKDAYS_COMPACT[i]}</span>
                                <span className="hidden sm:inline">{d}</span>
                            </div>
                        ))}
                    </div>
                    <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
                        {monthInfo.gridDays.map((ymd) => {
                            const inMonth = ymd.slice(0, 7) === currentMonthPrefix;
                            const dayOrders = ordersByDate.get(ymd) || [];
                            const isSelected = ymd === selectedDate;
                            const isToday = ymd === initialToday;
                            const dayNum = Number(ymd.slice(8, 10));
                            const eventCount = dayOrders.filter((o) => o.breakdown.lane !== 'direct').length;
                            const directCount = dayOrders.filter((o) => o.breakdown.lane === 'direct').length;
                            const portCount = dayOrders.reduce((s, o) => s + o.breakdown.equipment.dispensers, 0);
                            const muroCount = dayOrders.reduce((s, o) => s + o.breakdown.equipment.muros, 0);

                            return (
                                <button
                                    key={ymd}
                                    type="button"
                                    onClick={() => handleSelectDate(ymd)}
                                    className={`p-1.5 sm:p-2 rounded-xl border text-center sm:text-left transition-all min-h-[52px] sm:min-h-[86px] flex flex-col items-center sm:items-stretch justify-between ${
                                        isSelected
                                            ? 'bg-primary/15 border-primary'
                                            : inMonth
                                              ? 'bg-admin-elevated/70 border-admin-border/70 hover:border-admin-border-strong'
                                              : 'bg-admin-elevated/70 border-transparent opacity-40'
                                    }`}
                                >
                                    <div className="flex flex-col sm:flex-row items-center sm:justify-between w-full gap-1">
                                        <span
                                            className={`w-6 h-6 sm:w-auto sm:h-auto flex items-center justify-center sm:px-1.5 sm:py-0.5 rounded-full sm:rounded text-xs font-black ${
                                                isToday ? 'bg-primary text-black' : 'text-admin-fg'
                                            }`}
                                        >
                                            {dayNum}
                                        </span>
                                        {dayOrders.length > 0 && (
                                            <span className="sm:hidden flex items-center gap-1">
                                                {eventCount > 0 && <span className="w-1.5 h-1.5 rounded-full bg-primary" />}
                                                {directCount > 0 && <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />}
                                            </span>
                                        )}
                                    </div>

                                    {dayOrders.length > 0 && (
                                        <div className="hidden sm:block space-y-0.5 mt-1">
                                            {eventCount > 0 && (
                                                <div className="text-[11px] font-black text-primary truncate">
                                                    {eventCount} {eventCount === 1 ? 'evento' : 'eventos'}
                                                </div>
                                            )}
                                            {directCount > 0 && (
                                                <div className="text-[11px] font-black text-sky-700 admin-dark:text-sky-300 truncate">
                                                    {directCount} {directCount === 1 ? 'desechable' : 'desechables'}
                                                </div>
                                            )}
                                            {(portCount > 0 || muroCount > 0) && (
                                                <div className="text-[10px] text-admin-fg-secondary truncate">
                                                    {portCount > 0 && `${portCount}/${payload.capacityConfig.portableDispensers}P`}
                                                    {portCount > 0 && muroCount > 0 && ' · '}
                                                    {muroCount > 0 && `${muroCount}/${payload.capacityConfig.muroDispensers}M`}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* DETALLE DEL DÍA SELECCIONADO (Siempre visible en Día, Semana y Mes) */}
            <AgendaDayDetail
                dateStr={selectedDate}
                dateLabel={formatHumanDate(selectedDate)}
                orders={selectedOrders}
                totals={selectedTotals}
                orderChecklists={orderChecklists}
                checkedKeys={selectedCheckedKeys}
                savingChecklist={savingChecklist}
                onToggleChecklistKey={handleToggleChecklistKey}
                onToggleManyChecklistKeys={handleToggleManyChecklistKeys}
                onResetChecklist={handleResetChecklist}
                isReadOnly={isReadOnly}
            />

            {!isReadOnly && showConfig && (
                <AgendaConfigModal
                    initialConfig={payload.config}
                    catalog={payload.catalog}
                    onClose={() => setShowConfig(false)}
                    onSave={handleSaveConfig}
                />
            )}
        </div>
    );
}
