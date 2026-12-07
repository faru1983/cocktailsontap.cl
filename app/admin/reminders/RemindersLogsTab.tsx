'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { PROJECT_TIMEZONE } from '@/lib/config';
import { WhatsappIcon } from '@/components/shared/icons';
import type { NotificationLogRow } from '@/lib/services/notificationLogService';
import { formatDateTimeCL, matchesSearchTerms } from '@/lib/utils';
import {
    Calendar,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    ExternalLink,
    Mail,
    PauseCircle,
    RefreshCw,
    Search,
    Send,
    Trash2,
    XCircle,
} from 'lucide-react';
import { EVENT_TYPE_BADGES, shiftYmd } from './remindersShared';

type PeriodFilter = 'this_month' | '7d' | 'last_month' | 'all';

const PAGE_SIZE = 25;

function toSantiagoYmd(iso: string): string {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: PROJECT_TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(dt);
}

interface Props {
    logs: NotificationLogRow[];
    todayChileYmd: string;
    cronLastRunAt: string;
    cronLastRunSummary: {
        sent?: number;
        failed?: number;
        skipped?: number;
        processed?: number;
        cancelledExpired?: number;
        reason?: string;
        ran?: boolean;
    } | null;
    isPending: boolean;
    resendingId: string | null;
    onRefresh: () => void;
    onClearLogs: () => void;
    onResendRow: (log: NotificationLogRow) => Promise<void>;
}

export default function RemindersLogsTab({
    logs,
    todayChileYmd,
    cronLastRunAt,
    cronLastRunSummary,
    isPending,
    resendingId,
    onRefresh,
    onClearLogs,
    onResendRow,
}: Props) {
    const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('this_month');
    const [channelFilter, setChannelFilter] = useState<'all' | 'email' | 'whatsapp'>('all');
    const [statusFilter, setStatusFilter] = useState<'all' | 'sent' | 'failed' | 'skipped'>('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [page, setPage] = useState(1);
    const [expandedId, setExpandedId] = useState<string | null>(null);

    const periodLogs = useMemo(() => {
        if (periodFilter === 'all') return logs;
        const currentYm = todayChileYmd.slice(0, 7);
        const [ty, tm] = currentYm.split('-').map(Number);
        const prevMonth = tm === 1 ? 12 : tm - 1;
        const prevYear = tm === 1 ? ty - 1 : ty;
        const lastYm = `${prevYear}-${String(prevMonth).padStart(2, '0')}`;
        const min7d = shiftYmd(todayChileYmd, -6);

        return logs.filter((l) => {
            const ymd = toSantiagoYmd(l.sent_at);
            if (!ymd) return false;
            if (periodFilter === 'this_month') return ymd.slice(0, 7) === currentYm;
            if (periodFilter === 'last_month') return ymd.slice(0, 7) === lastYm;
            if (periodFilter === '7d') return ymd >= min7d;
            return true;
        });
    }, [logs, periodFilter, todayChileYmd]);

    const channelLogs = useMemo(() => {
        if (channelFilter === 'all') return periodLogs;
        return periodLogs.filter((l) => l.channel === channelFilter);
    }, [periodLogs, channelFilter]);

    const stats = useMemo(() => {
        let sent = 0;
        let failed = 0;
        let skipped = 0;
        for (const l of channelLogs) {
            if (l.status === 'sent') sent += 1;
            else if (l.status === 'failed') failed += 1;
            else skipped += 1;
        }
        return { sent, failed, skipped };
    }, [channelLogs]);

    const filteredLogs = useMemo(() => {
        const hasQuery = searchQuery.trim().length > 0;
        return channelLogs.filter((l) => {
            if (statusFilter !== 'all' && l.status !== statusFilter) return false;
            if (!hasQuery) return true;
            const name =
                l.recipient_name ||
                [l.quotes?.client_name, l.quotes?.client_lastname].filter(Boolean).join(' ');
            return matchesSearchTerms(
                searchQuery,
                name,
                l.recipient_email,
                l.recipient_phone,
                l.message_preview,
                l.template_name,
                l.error
            );
        });
    }, [channelLogs, statusFilter, searchQuery]);

    const totalPages = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));
    const safePage = Math.min(page, totalPages);
    const pagedLogs = useMemo(() => {
        const start = (safePage - 1) * PAGE_SIZE;
        return filteredLogs.slice(start, start + PAGE_SIZE);
    }, [filteredLogs, safePage]);

    const canResend = (log: NotificationLogRow): boolean => {
        if (!log.quote_id) return false;
        if (log.channel === 'whatsapp') return true;
        if (log.channel === 'email') {
            return log.event_type !== 'review_email' && log.event_type !== 'manual_email';
        }
        return false;
    };

    const startIdx = filteredLogs.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
    const endIdx = Math.min(safePage * PAGE_SIZE, filteredLogs.length);

    return (
        <div className="space-y-5">
            {/* Top summary & filters */}
            <div className="bg-admin-surface rounded-2xl border border-admin-border p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div>
                        <h2 className="text-base sm:text-lg font-extrabold text-admin-fg">
                            Últimos envíos (Correo + WhatsApp)
                        </h2>
                        <p className="text-xs text-admin-fg-secondary mt-0.5">
                            Mostrando {filteredLogs.length} envíos en el período seleccionado.
                            {cronLastRunSummary && (
                                <span className="ml-2 text-admin-muted">
                                    · Último cron: {cronLastRunAt ? formatDateTimeCL(cronLastRunAt) : '—'} (
                                    {cronLastRunSummary.ran === false
                                        ? cronLastRunSummary.reason || 'sin ejecución'
                                        : `${cronLastRunSummary.sent ?? 0} env / ${cronLastRunSummary.failed ?? 0} err / ${cronLastRunSummary.skipped ?? 0} omit`}
                                    )
                                </span>
                            )}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="relative">
                            <Calendar
                                size={13}
                                className="absolute left-3 top-1/2 -translate-y-1/2 text-admin-fg-secondary pointer-events-none"
                            />
                            <select
                                value={periodFilter}
                                onChange={(e) => {
                                    setPeriodFilter(e.target.value as PeriodFilter);
                                    setPage(1);
                                }}
                                className="bg-admin-elevated/70 border border-admin-border rounded-xl pl-8 pr-3 py-2 text-xs font-bold text-admin-fg outline-none focus:border-[#E2A049]"
                            >
                                <option value="this_month">Este mes</option>
                                <option value="7d">Últimos 7 días</option>
                                <option value="last_month">Mes pasado</option>
                                <option value="all">Todo el historial</option>
                            </select>
                        </div>

                        <button
                            type="button"
                            onClick={onRefresh}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-admin-elevated hover:bg-admin-elevated border border-admin-border text-admin-fg-secondary text-xs font-bold cursor-pointer"
                            title="Actualizar"
                        >
                            <RefreshCw size={13} /> Actualizar
                        </button>
                        {logs.length > 0 && (
                            <button
                                type="button"
                                onClick={onClearLogs}
                                disabled={isPending}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-700 admin-dark:text-rose-300 text-xs font-bold cursor-pointer disabled:opacity-40"
                            >
                                <Trash2 size={13} /> Limpiar
                            </button>
                        )}
                    </div>
                </div>

                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t border-admin-border">
                    <div className="flex flex-wrap items-center gap-2">
                        {/* Channel pills */}
                        <div className="inline-flex rounded-xl bg-admin-elevated/70 p-1 border border-admin-border">
                            {(
                                [
                                    ['all', 'Todos'],
                                    ['email', 'Email'],
                                    ['whatsapp', 'WhatsApp'],
                                ] as const
                            ).map(([id, label]) => (
                                <button
                                    key={id}
                                    type="button"
                                    onClick={() => {
                                        setChannelFilter(id);
                                        setPage(1);
                                    }}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer border-none transition-colors ${
                                        channelFilter === id
                                            ? 'bg-[#E2A049] text-slate-950'
                                            : 'bg-transparent text-admin-fg-secondary hover:text-admin-fg'
                                    }`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>

                        {/* Status pills */}
                        {(
                            [
                                ['all', `Todos (${channelLogs.length})`],
                                ['sent', `Enviados (${stats.sent})`],
                                ['failed', `Fallidos (${stats.failed})`],
                                ['skipped', `Omitidos (${stats.skipped})`],
                            ] as const
                        ).map(([id, label]) => (
                            <button
                                key={id}
                                type="button"
                                onClick={() => {
                                    setStatusFilter(id);
                                    setPage(1);
                                }}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer border ${
                                    statusFilter === id
                                        ? 'bg-admin-elevated text-admin-fg border-admin-border'
                                        : 'bg-admin-elevated text-admin-fg-secondary border-admin-border hover:bg-admin-elevated'
                                }`}
                            >
                                {label}
                            </button>
                        ))}
                    </div>

                    <div className="relative min-w-[220px]">
                        <Search
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-admin-muted"
                            size={14}
                        />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => {
                                setSearchQuery(e.target.value);
                                setPage(1);
                            }}
                            placeholder="Buscar cliente, contacto o texto..."
                            className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl pl-9 pr-3 py-2 text-admin-fg text-xs outline-none focus:border-[#E2A049]"
                        />
                    </div>
                </div>
            </div>

            {/* Table */}
            <div className="bg-admin-surface rounded-2xl border border-admin-border overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[920px]">
                    <thead>
                        <tr className="bg-white/[0.02] border-b border-admin-border text-[11px] uppercase tracking-wider text-admin-fg-secondary">
                            <th className="py-3.5 px-4">Fecha</th>
                            <th className="py-3.5 px-4">Canal</th>
                            <th className="py-3.5 px-4">Cliente</th>
                            <th className="py-3.5 px-4">Aviso</th>
                            <th className="py-3.5 px-4">Estado</th>
                            <th className="py-3.5 px-4">Detalle / Mensaje</th>
                            <th className="py-3.5 px-4 text-right">Acciones</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-admin-border text-xs">
                        {pagedLogs.length === 0 ? (
                            <tr>
                                <td colSpan={7} className="py-14 text-center text-admin-muted text-sm">
                                    Sin registros para este filtro.
                                </td>
                            </tr>
                        ) : (
                            pagedLogs.map((log) => {
                                const eventBadge = EVENT_TYPE_BADGES[log.event_type || ''] || {
                                    label: log.event_type || 'Notificación',
                                    color: 'bg-admin-elevated text-admin-fg-secondary',
                                };
                                const tplName =
                                    log.template_name || log.reminder_templates?.name || null;
                                const clientLabel =
                                    log.recipient_name ||
                                    [log.quotes?.client_name, log.quotes?.client_lastname]
                                        .filter(Boolean)
                                        .join(' ') ||
                                    'Cliente';
                                const contactLabel =
                                    log.channel === 'whatsapp'
                                        ? log.recipient_phone || log.quotes?.client_phone || 'Sin teléfono'
                                        : log.recipient_email || log.quotes?.client_email || 'Sin correo';
                                const previewText =
                                    log.message_preview ||
                                    (tplName ? `Plantilla: ${tplName}` : '—');
                                const isExpanded = expandedId === log.id;

                                return (
                                    <tr key={log.id} className="hover:bg-white/[0.02]">
                                        <td className="py-3 px-4 whitespace-nowrap text-admin-fg-secondary">
                                            <div>{formatDateTimeCL(log.sent_at)}</div>
                                            <div className="text-[10px] text-admin-muted uppercase">
                                                {log.source === 'cron'
                                                    ? 'Cron'
                                                    : log.source === 'auto'
                                                      ? 'Automático'
                                                      : 'Manual'}
                                            </div>
                                        </td>
                                        <td className="py-3 px-4 whitespace-nowrap">
                                            {log.channel === 'whatsapp' ? (
                                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 admin-dark:text-emerald-300 text-[11px] font-bold">
                                                    <WhatsappIcon className="w-3 h-3" /> WhatsApp
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-700 admin-dark:text-sky-300 text-[11px] font-bold">
                                                    <Mail size={11} /> Email
                                                </span>
                                            )}
                                        </td>
                                        <td className="py-3 px-4">
                                            <div className="font-bold text-admin-fg">{clientLabel}</div>
                                            <div className="text-[11px] text-admin-fg-secondary">{contactLabel}</div>
                                        </td>
                                        <td className="py-3 px-4">
                                            <span
                                                className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${eventBadge.color}`}
                                            >
                                                {eventBadge.label}
                                            </span>
                                            {tplName && (
                                                <div className="text-[10px] text-admin-fg-secondary mt-1 truncate max-w-[160px]">
                                                    {tplName}
                                                </div>
                                            )}
                                        </td>
                                        <td className="py-3 px-4 whitespace-nowrap">
                                            {log.status === 'sent' ? (
                                                <span className="inline-flex items-center gap-1 text-emerald-700 admin-dark:text-emerald-300 font-bold">
                                                    <CheckCircle2 size={14} /> Enviado
                                                </span>
                                            ) : log.status === 'failed' ? (
                                                <span className="inline-flex items-center gap-1 text-rose-700 admin-dark:text-rose-300 font-bold">
                                                    <XCircle size={14} /> Falló
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 text-admin-fg-secondary font-bold">
                                                    <PauseCircle size={14} /> Omitido
                                                </span>
                                            )}
                                        </td>
                                        <td className="py-3 px-4 max-w-xs">
                                            {log.error ? (
                                                <div className="text-rose-700 admin-dark:text-rose-300/90 line-clamp-2">{log.error}</div>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setExpandedId(isExpanded ? null : log.id)
                                                    }
                                                    className={`text-left text-admin-fg-secondary bg-transparent border-none p-0 cursor-pointer hover:text-admin-fg ${
                                                        isExpanded ? 'whitespace-pre-wrap' : 'line-clamp-2'
                                                    }`}
                                                    title="Clic para ver completo"
                                                >
                                                    {previewText}
                                                </button>
                                            )}
                                        </td>
                                        <td className="py-3 px-4 text-right whitespace-nowrap">
                                            <div className="inline-flex items-center gap-2">
                                                {canResend(log) && (
                                                    <button
                                                        type="button"
                                                        disabled={resendingId === log.id}
                                                        onClick={() => onResendRow(log)}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-700 admin-dark:text-emerald-300 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                                    >
                                                        <Send size={11} />
                                                        {resendingId === log.id ? 'Enviando...' : 'Reenviar'}
                                                    </button>
                                                )}
                                                {log.quote_id && (
                                                    <Link
                                                        href={`/admin/quotes/${log.quote_id}`}
                                                        className="p-1.5 rounded-lg bg-admin-elevated hover:bg-admin-elevated text-admin-fg-secondary"
                                                        title="Ver cotización"
                                                    >
                                                        <ExternalLink size={12} />
                                                    </Link>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>

            {/* Pagination */}
            {filteredLogs.length > PAGE_SIZE && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-admin-surface rounded-2xl border border-admin-border px-5 py-3.5 text-xs">
                    <span className="text-admin-fg-secondary">
                        Mostrando <strong className="text-admin-fg">{startIdx}–{endIdx}</strong> de{' '}
                        <strong className="text-admin-fg">{filteredLogs.length}</strong> envíos
                    </span>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            disabled={safePage <= 1}
                            onClick={() => setPage((p) => Math.max(1, p - 1))}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-admin-elevated hover:bg-admin-elevated border border-admin-border text-admin-fg-secondary font-bold cursor-pointer disabled:opacity-30"
                        >
                            <ChevronLeft size={14} /> Anterior
                        </button>
                        <span className="text-admin-fg-secondary font-bold px-2">
                            Página {safePage} de {totalPages}
                        </span>
                        <button
                            type="button"
                            disabled={safePage >= totalPages}
                            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-admin-elevated hover:bg-admin-elevated border border-admin-border text-admin-fg-secondary font-bold cursor-pointer disabled:opacity-30"
                        >
                            Siguiente <ChevronRight size={14} />
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
