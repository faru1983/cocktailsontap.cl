'use client';

import { useState, useTransition } from 'react';
import {
    AlertTriangle,
    BarChart3,
    CheckCircle2,
    Clock,
    MailCheck,
    MousePointerClick,
    RefreshCw,
    ShieldAlert,
} from 'lucide-react';
import type { MailrelayCampaign, MailrelaySentCampaign } from '@/lib/services/mailrelayService';
import { refreshSentCampaignMetricsAction } from '@/app/actions/admin/marketingActions';

interface Props {
    sentCampaigns: MailrelaySentCampaign[];
    draftCampaigns: MailrelayCampaign[];
    onRefresh: (data: {
        sentCampaigns: MailrelaySentCampaign[];
        draftCampaigns: MailrelayCampaign[];
    }) => void;
}

function pct(part: number, total: number): string {
    if (!total || total <= 0) return '0.0%';
    return `${((part / total) * 100).toFixed(1)}%`;
}

function formatDateTimeCL(iso: string | null | undefined): string {
    if (!iso) return '—';
    try {
        return new Intl.DateTimeFormat('es-CL', {
            timeZone: 'America/Santiago',
            dateStyle: 'short',
            timeStyle: 'short',
        }).format(new Date(iso));
    } catch {
        return iso;
    }
}

export default function CampaignMetricsTab({ sentCampaigns, draftCampaigns, onRefresh }: Props) {
    const [isPending, startTransition] = useTransition();
    const [error, setError] = useState<string | null>(null);

    const handleRefresh = () => {
        setError(null);
        startTransition(async () => {
            const res = await refreshSentCampaignMetricsAction();
            if (!res.ok) {
                setError(res.error);
                return;
            }
            if (res.sentCampaigns && res.draftCampaigns) {
                onRefresh({
                    sentCampaigns: res.sentCampaigns,
                    draftCampaigns: res.draftCampaigns,
                });
            }
        });
    };

    const totals = sentCampaigns.reduce(
        (acc, c) => {
            acc.sent += c.sent_emails_count || 0;
            acc.delivered += c.delivered_emails_count || 0;
            acc.opens += c.unique_impressions_count || 0;
            acc.clicks += c.unique_clicks_count || 0;
            acc.bounces += (c.bounced_emails_count || 0) + (c.soft_bounced_emails_count || 0);
            acc.unsubscribes += c.unsubscribe_events_count || 0;
            return acc;
        },
        { sent: 0, delivered: 0, opens: 0, clicks: 0, bounces: 0, unsubscribes: 0 }
    );

    const avgBounceRate = totals.sent > 0 ? (totals.bounces / totals.sent) * 100 : 0;
    const avgUnsubRate = totals.delivered > 0 ? (totals.unsubscribes / totals.delivered) * 100 : 0;

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-base font-bold text-admin-fg">
                        Rendimiento de Campañas (Mailrelay)
                    </h2>
                    <p className="text-xs text-admin-fg-secondary">
                        Entregas, aperturas únicas, clics y salud de reputación del dominio.
                    </p>
                </div>
                <button
                    type="button"
                    disabled={isPending}
                    onClick={handleRefresh}
                    className="px-3.5 py-2 rounded-xl bg-admin-elevated hover:bg-admin-elevated border border-admin-border text-admin-fg text-xs font-bold cursor-pointer flex items-center gap-2 disabled:opacity-50"
                >
                    <RefreshCw size={14} className={isPending ? 'animate-spin' : ''} />
                    Actualizar métricas
                </button>
            </div>

            {error && (
                <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-rose-700 admin-dark:text-rose-300 flex items-center gap-2">
                    <AlertTriangle size={16} /> {error}
                </div>
            )}

            {/* Tarjetas resumen */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-admin-surface border border-admin-border rounded-2xl p-4">
                    <div className="text-xs text-admin-fg-secondary flex items-center gap-1.5 mb-1">
                        <MailCheck size={14} className="text-emerald-700 admin-dark:text-emerald-300" /> Entregados
                    </div>
                    <div className="text-2xl font-black text-admin-fg">
                        {totals.delivered.toLocaleString('es-CL')}
                    </div>
                    <div className="text-[11px] text-admin-muted">
                        de {totals.sent.toLocaleString('es-CL')} enviados ({pct(totals.delivered, totals.sent)})
                    </div>
                </div>

                <div className="bg-admin-surface border border-admin-border rounded-2xl p-4">
                    <div className="text-xs text-admin-fg-secondary flex items-center gap-1.5 mb-1">
                        <BarChart3 size={14} className="text-sky-700 admin-dark:text-sky-300" /> Aperturas únicas
                    </div>
                    <div className="text-2xl font-black text-admin-fg">
                        {pct(totals.opens, totals.delivered)}
                    </div>
                    <div className="text-[11px] text-admin-muted">
                        {totals.opens.toLocaleString('es-CL')} aperturas únicas
                    </div>
                </div>

                <div className="bg-admin-surface border border-admin-border rounded-2xl p-4">
                    <div className="text-xs text-admin-fg-secondary flex items-center gap-1.5 mb-1">
                        <MousePointerClick size={14} className="text-primary" /> Clics únicos (CTR)
                    </div>
                    <div className="text-2xl font-black text-admin-fg">
                        {pct(totals.clicks, totals.delivered)}
                    </div>
                    <div className="text-[11px] text-admin-muted">
                        {totals.clicks.toLocaleString('es-CL')} clics únicos
                    </div>
                </div>

                <div className="bg-admin-surface border border-admin-border rounded-2xl p-4">
                    <div className="text-xs text-admin-fg-secondary flex items-center gap-1.5 mb-1">
                        <ShieldAlert
                            size={14}
                            className={avgBounceRate > 2 || avgUnsubRate > 0.5 ? 'text-amber-700 admin-dark:text-amber-300' : 'text-emerald-700 admin-dark:text-emerald-300'}
                        />{' '}
                        Salud de dominio
                    </div>
                    <div className="text-lg font-black text-admin-fg">
                        {avgBounceRate.toFixed(1)}% rebotes
                    </div>
                    <div className="text-[11px] text-admin-muted">
                        {totals.unsubscribes} bajas ({avgUnsubRate.toFixed(2)}%)
                    </div>
                </div>
            </div>

            {/* Tabla de campañas enviadas / programadas */}
            <div className="bg-admin-surface border border-admin-border rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-admin-border flex items-center justify-between">
                    <h3 className="text-sm font-bold text-admin-fg">
                        Campañas enviadas y programadas ({sentCampaigns.length})
                    </h3>
                </div>

                {sentCampaigns.length === 0 ? (
                    <div className="p-8 text-center text-sm text-admin-muted">
                        Aún no hay campañas enviadas registradas en Mailrelay.
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-white/[0.02] text-[11px] uppercase tracking-wider text-admin-muted">
                                    <th className="py-3 px-4 font-bold">Campaña</th>
                                    <th className="py-3 px-3 font-bold">Estado</th>
                                    <th className="py-3 px-3 font-bold text-right">Entregados</th>
                                    <th className="py-3 px-3 font-bold text-right">Aperturas</th>
                                    <th className="py-3 px-3 font-bold text-right">Clics</th>
                                    <th className="py-3 px-3 font-bold text-right">Rebotes</th>
                                    <th className="py-3 px-3 font-bold text-right">Bajas</th>
                                    <th className="py-3 px-4 font-bold">Fecha</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-white/[0.05] text-sm">
                                {sentCampaigns.map((c) => {
                                    const bounces =
                                        (c.bounced_emails_count || 0) +
                                        (c.soft_bounced_emails_count || 0);
                                    const bounceRate =
                                        c.sent_emails_count > 0
                                            ? (bounces / c.sent_emails_count) * 100
                                            : 0;
                                    const isWarning = bounceRate > 2;
                                    return (
                                        <tr key={c.id} className="hover:bg-white/[0.02]">
                                            <td className="py-3 px-4">
                                                <div className="font-bold text-admin-fg">
                                                    {c.subject}
                                                </div>
                                                {c.preview_text && (
                                                    <div className="text-xs text-admin-muted truncate max-w-xs">
                                                        {c.preview_text}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="py-3 px-3">
                                                <span
                                                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                                        c.status === 'finished'
                                                            ? 'bg-emerald-500/15 text-emerald-700 admin-dark:text-emerald-300'
                                                            : 'bg-sky-500/15 text-sky-700 admin-dark:text-sky-300'
                                                    }`}
                                                >
                                                    {c.status === 'finished' ? (
                                                        <CheckCircle2 size={11} />
                                                    ) : (
                                                        <Clock size={11} />
                                                    )}
                                                    {c.status === 'finished' ? 'Finalizada' : c.status}
                                                </span>
                                            </td>
                                            <td className="py-3 px-3 text-right text-admin-fg tabular-nums">
                                                {c.delivered_emails_count.toLocaleString('es-CL')}
                                                <span className="block text-[11px] text-admin-muted">
                                                    de {c.sent_emails_count.toLocaleString('es-CL')}
                                                </span>
                                            </td>
                                            <td className="py-3 px-3 text-right text-admin-fg tabular-nums">
                                                {pct(c.unique_impressions_count, c.delivered_emails_count)}
                                                <span className="block text-[11px] text-admin-muted">
                                                    {c.unique_impressions_count} únicas
                                                </span>
                                            </td>
                                            <td className="py-3 px-3 text-right text-admin-fg tabular-nums">
                                                {pct(c.unique_clicks_count, c.delivered_emails_count)}
                                                <span className="block text-[11px] text-admin-muted">
                                                    {c.unique_clicks_count} únicos
                                                </span>
                                            </td>
                                            <td
                                                className={`py-3 px-3 text-right tabular-nums font-semibold ${
                                                    isWarning ? 'text-amber-700 admin-dark:text-amber-300' : 'text-admin-fg-secondary'
                                                }`}
                                            >
                                                {bounces}
                                                <span className="block text-[11px] text-admin-muted font-normal">
                                                    {bounceRate.toFixed(1)}%
                                                </span>
                                            </td>
                                            <td className="py-3 px-3 text-right text-admin-fg-secondary tabular-nums">
                                                {c.unsubscribe_events_count}
                                            </td>
                                            <td className="py-3 px-4 text-xs text-admin-fg-secondary whitespace-nowrap">
                                                {formatDateTimeCL(c.finished_at || c.scheduled_at || c.created_at)}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {draftCampaigns.length > 0 && (
                <div className="bg-admin-surface border border-admin-border rounded-2xl p-4">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-admin-fg-secondary mb-2">
                        Borradores guardados ({draftCampaigns.length})
                    </h4>
                    <div className="flex flex-wrap gap-2">
                        {draftCampaigns.map((d) => (
                            <span
                                key={d.id}
                                className="px-3 py-1.5 rounded-xl bg-admin-elevated border border-admin-border text-xs text-admin-fg-secondary"
                            >
                                #{d.id} · {d.subject}
                            </span>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
