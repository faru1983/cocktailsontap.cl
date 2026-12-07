'use client';

import { useState, useTransition } from 'react';
import {
    AlertTriangle,
    BarChart3,
    CheckCircle2,
    FileText,
    ListChecks,
    Loader2,
    Lock,
    Mail,
    Megaphone,
    RefreshCw,
    Send,
    ShieldCheck,
    Users,
} from 'lucide-react';
import { WhatsappIcon } from '@/components/shared/icons';
import type {
    MailrelayCampaign,
    MailrelayGroup,
    MailrelayPackageInfo,
    MailrelaySender,
    MailrelaySentCampaign,
} from '@/lib/services/mailrelayService';
import type {
    AudienceSegmentOverview,
    MarketingSegmentKey,
} from '@/lib/services/marketingAudienceService';
import type {
    MarketingTemplate,
    MarketingWaCampaign,
    MarketingWaSafetyConfig,
} from '@/lib/services/marketingWhatsappService';
import {
    refreshMarketingDashboardAction,
    refreshWhatsappMarketingAction,
    syncMarketingAudienceAction,
} from '@/app/actions/admin/marketingActions';
import CampaignComposer from './CampaignComposer';
import CampaignMetricsTab from './CampaignMetricsTab';
import TemplatesTab from './TemplatesTab';
import WhatsappCampaignTab from './WhatsappCampaignTab';
import WhatsappSafetyTab from './WhatsappSafetyTab';

type MarketingChannel = 'email' | 'whatsapp';
type EmailTab = 'resumen' | 'audiencias' | 'campanas' | 'plantillas' | 'metricas';
type WhatsappTab = 'campanas' | 'cola' | 'plantillas' | 'seguridad';

interface Props {
    initialConnected: boolean;
    initialError: string | null;
    initialPackage: MailrelayPackageInfo | null;
    initialSenders: MailrelaySender[];
    initialSegments: AudienceSegmentOverview[];
    initialProtectedGroups: MailrelayGroup[];
    initialSuppressedCount: number;
    initialTotalUniqueWithEmail: number;
    initialDraftCampaigns: MailrelayCampaign[];
    initialSentCampaigns: MailrelaySentCampaign[];
    initialTemplates: MarketingTemplate[];
    initialWaSafetyConfig: MarketingWaSafetyConfig;
    initialWaCampaigns: MarketingWaCampaign[];
    initialWaCounts: Record<MarketingSegmentKey, number>;
    initialSuppressedPhonesCount: number;
    defaultReplyTo: string;
    siteUrl: string;
}

function formatDateTimeCL(iso: string | null): string {
    if (!iso) return 'Sin sincronizar';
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

export default function MarketingClient({
    initialConnected,
    initialError,
    initialPackage,
    initialSenders,
    initialSegments,
    initialProtectedGroups,
    initialSuppressedCount,
    initialTotalUniqueWithEmail,
    initialDraftCampaigns,
    initialSentCampaigns,
    initialTemplates,
    initialWaSafetyConfig,
    initialWaCampaigns,
    initialWaCounts,
    initialSuppressedPhonesCount,
    defaultReplyTo,
    siteUrl,
}: Props) {
    const [activeChannel, setActiveChannel] = useState<MarketingChannel>('email');
    const [emailTab, setEmailTab] = useState<EmailTab>('resumen');
    const [waTab, setWaTab] = useState<WhatsappTab>('campanas');

    // Estado Email (Mailrelay)
    const [connected, setConnected] = useState(initialConnected);
    const [connectionError, setConnectionError] = useState(initialError);
    const [packageInfo, setPackageInfo] = useState(initialPackage);
    const [senders, setSenders] = useState(initialSenders);
    const [segments, setSegments] = useState(initialSegments);
    const [protectedGroups, setProtectedGroups] = useState(initialProtectedGroups);
    const [suppressedCount, setSuppressedCount] = useState(initialSuppressedCount);
    const [totalUniqueWithEmail, setTotalUniqueWithEmail] = useState(initialTotalUniqueWithEmail);
    const [draftCampaigns, setDraftCampaigns] = useState(initialDraftCampaigns);
    const [sentCampaigns, setSentCampaigns] = useState(initialSentCampaigns);

    // Estado Plantillas y WhatsApp (DeskcommCRM)
    const [templates, setTemplates] = useState(initialTemplates);
    const [selectedEmailTemplate, setSelectedEmailTemplate] = useState<MarketingTemplate | null>(
        null
    );
    const [selectedWaTemplate, setSelectedWaTemplate] = useState<MarketingTemplate | null>(null);
    const [waSafetyConfig, setWaSafetyConfig] = useState(initialWaSafetyConfig);
    const [waCampaigns, setWaCampaigns] = useState(initialWaCampaigns);
    const [waCounts, setWaCounts] = useState(initialWaCounts);
    const [suppressedPhonesCount, setSuppressedPhonesCount] = useState(
        initialSuppressedPhonesCount
    );

    const [syncingKey, setSyncingKey] = useState<MarketingSegmentKey | 'all' | null>(null);
    const [bannerMsg, setBannerMsg] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
    const [isPending, startTransition] = useTransition();

    const reloadAll = () => {
        startTransition(async () => {
            if (activeChannel === 'email') {
                const res = await refreshMarketingDashboardAction();
                setConnected(res.ok);
                setConnectionError(res.ok ? null : res.error);
                setPackageInfo(res.packageInfo);
                setSenders(res.senders);
                setSegments(res.audience.segments);
                setProtectedGroups(res.audience.protectedGroups);
                setSuppressedCount(res.audience.suppressedCount);
                setTotalUniqueWithEmail(res.audience.totalUniqueWithEmail);
                setDraftCampaigns(res.draftCampaigns);
                setSentCampaigns(res.sentCampaigns);
            } else {
                const res = await refreshWhatsappMarketingAction();
                if (res.ok) {
                    setWaSafetyConfig(res.safetyConfig);
                    setWaCampaigns(res.campaigns);
                    setTemplates(res.templates);
                    setWaCounts(res.waCounts);
                    setSuppressedPhonesCount(res.suppressedPhonesCount);
                }
            }
        });
    };

    const handleSync = (key?: MarketingSegmentKey) => {
        setBannerMsg(null);
        setSyncingKey(key ?? 'all');
        startTransition(async () => {
            const res = await syncMarketingAudienceAction(key ? [key] : undefined);
            if (!res.ok) {
                setSyncingKey(null);
                setBannerMsg({ type: 'error', text: res.error });
                return;
            }
            const summary = res.results
                .map(
                    (r) =>
                        `${r.groupName}: ${r.supabaseCount} enviados` +
                        (r.removedFromGroupCount > 0
                            ? ` (${r.removedFromGroupCount} movidos)`
                            : '')
                )
                .join(' · ');

            const refreshed = await refreshMarketingDashboardAction();
            setConnected(refreshed.ok);
            setConnectionError(refreshed.ok ? null : refreshed.error);
            setPackageInfo(refreshed.packageInfo);
            setSenders(refreshed.senders);
            setSegments(refreshed.audience.segments);
            setProtectedGroups(refreshed.audience.protectedGroups);
            setSuppressedCount(refreshed.audience.suppressedCount);
            setTotalUniqueWithEmail(refreshed.audience.totalUniqueWithEmail);
            setDraftCampaigns(refreshed.draftCampaigns);
            setSentCampaigns(refreshed.sentCampaigns);
            setSyncingKey(null);

            setBannerMsg({
                type: 'ok',
                text: `Sincronización enviada a Mailrelay: ${summary}.`,
            });
        });
    };

    const defaultSender = senders.find((s) => s.confirmed && s.default) || senders[0];
    const quotaPercent =
        packageInfo && packageInfo.limit > 0
            ? Math.min(100, Math.round((packageInfo.usage / packageInfo.limit) * 100))
            : 0;

    const emailTabs: { id: EmailTab; label: string; icon: typeof Megaphone }[] = [
        { id: 'resumen', label: 'Resumen', icon: Megaphone },
        { id: 'audiencias', label: 'Audiencias', icon: Users },
        { id: 'campanas', label: 'Campañas', icon: Send },
        { id: 'plantillas', label: 'Plantillas', icon: FileText },
        { id: 'metricas', label: 'Métricas', icon: BarChart3 },
    ];

    const waTabs: { id: WhatsappTab; label: string; icon: typeof Megaphone }[] = [
        { id: 'campanas', label: 'Campañas WA', icon: Send },
        { id: 'cola', label: 'Cola y Métricas', icon: ListChecks },
        { id: 'plantillas', label: 'Plantillas', icon: FileText },
        { id: 'seguridad', label: 'Seguridad WA', icon: ShieldCheck },
    ];

    const runningWaCount = waCampaigns.filter((c) => c.status === 'running').length;

    return (
        <div className="space-y-6">
            {/* Header + Selector de Canal Independiente (Opción 1) */}
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-black text-admin-fg flex items-center gap-2.5">
                        <Megaphone size={24} className="text-primary" />
                        Marketing &amp; Boletines
                    </h1>
                    <p className="text-sm text-admin-fg-secondary mt-1">
                        Dos canales independientes: Email masivo vía Mailrelay y WhatsApp por goteo
                        seguro vía DeskcommCRM.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center p-1 rounded-xl bg-admin-surface border border-admin-border gap-1">
                        <button
                            type="button"
                            onClick={() => setActiveChannel('email')}
                            className={`px-3.5 py-2 rounded-lg text-xs font-black border-none cursor-pointer flex items-center gap-2 transition-all ${
                                activeChannel === 'email'
                                    ? 'bg-primary text-slate-950 shadow'
                                    : 'bg-transparent text-admin-fg-secondary hover:text-admin-fg'
                            }`}
                        >
                            <Mail size={14} /> Email
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveChannel('whatsapp')}
                            className={`px-3.5 py-2 rounded-lg text-xs font-black border-none cursor-pointer flex items-center gap-2 transition-all ${
                                activeChannel === 'whatsapp'
                                    ? 'bg-emerald-500 text-slate-950 shadow'
                                    : 'bg-transparent text-admin-fg-secondary hover:text-admin-fg'
                            }`}
                        >
                            <WhatsappIcon className="w-3.5 h-3.5" /> WhatsApp
                            {runningWaCount > 0 && (
                                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-admin-elevated font-black">
                                    {runningWaCount}
                                </span>
                            )}
                        </button>
                    </div>

                    <button
                        type="button"
                        disabled={isPending}
                        onClick={reloadAll}
                        className="px-3.5 py-2 rounded-xl bg-admin-surface border border-admin-border text-admin-fg text-xs font-bold hover:border-admin-border-strong cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                    >
                        <RefreshCw size={13} className={isPending && !syncingKey ? 'animate-spin' : ''} />
                        Recargar
                    </button>
                </div>
            </div>

            {/* ============================================================== */}
            {/* CANAL 1: EMAIL (MAILRELAY)                                      */}
            {/* ============================================================== */}
            {activeChannel === 'email' && (
                <div className="space-y-5">
                    {connectionError && (
                        <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-rose-700 admin-dark:text-rose-300 flex items-start gap-2.5">
                            <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                            <div>
                                <div className="font-bold">Problema de conexión con Mailrelay</div>
                                <div className="text-xs opacity-90">{connectionError}</div>
                            </div>
                        </div>
                    )}

                    {bannerMsg && (
                        <div
                            className={`rounded-xl border px-4 py-3 text-sm flex items-start gap-2.5 ${
                                bannerMsg.type === 'ok'
                                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 admin-dark:text-emerald-300'
                                    : 'bg-red-500/10 border-red-500/30 text-rose-700 admin-dark:text-rose-300'
                            }`}
                        >
                            {bannerMsg.type === 'ok' ? (
                                <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
                            ) : (
                                <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                            )}
                            <span>{bannerMsg.text}</span>
                        </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-admin-border pb-3">
                        <div className="flex flex-wrap gap-2">
                            {emailTabs.map((tab) => {
                                const Icon = tab.icon;
                                const isActive = emailTab === tab.id;
                                return (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() => setEmailTab(tab.id)}
                                        className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer border transition-all ${
                                            isActive
                                                ? 'bg-primary/15 border-primary text-primary'
                                                : 'bg-admin-surface border-admin-border text-admin-fg-secondary hover:text-admin-fg'
                                        }`}
                                    >
                                        <Icon size={15} />
                                        {tab.label}
                                    </button>
                                );
                            })}
                        </div>

                        <span
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border ${
                                connected
                                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 admin-dark:text-emerald-300'
                                    : 'bg-red-500/10 border-red-500/30 text-rose-700 admin-dark:text-rose-300'
                            }`}
                        >
                            {connected ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                            {connected ? 'Mailrelay conectado' : 'Sin conexión'}
                        </span>
                    </div>

                    {emailTab === 'resumen' && (
                        <div className="space-y-5">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-2">
                                    <div className="text-xs font-semibold text-admin-fg-secondary flex items-center gap-1.5">
                                        <Mail size={14} className="text-primary" /> Cupo mensual Mailrelay
                                    </div>
                                    <div className="text-2xl font-black text-admin-fg tabular-nums">
                                        {packageInfo
                                            ? `${packageInfo.usage.toLocaleString('es-CL')} / ${packageInfo.limit.toLocaleString('es-CL')}`
                                            : '—'}
                                    </div>
                                    <div className="w-full h-2 rounded-full bg-admin-elevated overflow-hidden">
                                        <div
                                            className="h-full bg-primary transition-all"
                                            style={{ width: `${quotaPercent}%` }}
                                        />
                                    </div>
                                    <div className="text-[11px] text-admin-muted">
                                        Plan {packageInfo?.package_type || '—'} ·{' '}
                                        {packageInfo
                                            ? `${packageInfo.subscribers_usage.toLocaleString('es-CL')} / ${packageInfo.subscribers_limit.toLocaleString('es-CL')} suscriptores`
                                            : 'Sin datos'}
                                    </div>
                                </div>

                                <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-2">
                                    <div className="text-xs font-semibold text-admin-fg-secondary flex items-center gap-1.5">
                                        <Users size={14} className="text-emerald-700 admin-dark:text-emerald-300" /> Contactos propios (Supabase)
                                    </div>
                                    <div className="text-2xl font-black text-admin-fg tabular-nums">
                                        {totalUniqueWithEmail.toLocaleString('es-CL')}
                                    </div>
                                    <div className="text-xs text-admin-fg-secondary">
                                        Correos válidos activos en CRM ({suppressedCount} en omitidos)
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setEmailTab('audiencias')}
                                        className="text-xs font-bold text-primary hover:underline bg-transparent border-none p-0 cursor-pointer"
                                    >
                                        Gestionar los 5 grupos COT &rarr;
                                    </button>
                                </div>

                                <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-2">
                                    <div className="text-xs font-semibold text-admin-fg-secondary flex items-center gap-1.5">
                                        <ShieldCheck size={14} className="text-sky-700 admin-dark:text-sky-300" /> Remitente verificado
                                    </div>
                                    <div className="text-sm font-bold text-admin-fg truncate">
                                        {defaultSender
                                            ? `${defaultSender.from_name} <${defaultSender.email}>`
                                            : 'No encontrado'}
                                    </div>
                                    <div className="text-xs text-admin-fg-secondary">
                                        {defaultSender?.confirmed
                                            ? 'Dominio confirmado y listo para enviar.'
                                            : 'Pendiente de confirmación en Mailrelay.'}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setEmailTab('campanas')}
                                        className="text-xs font-bold text-primary hover:underline bg-transparent border-none p-0 cursor-pointer"
                                    >
                                        Crear nueva campaña &rarr;
                                    </button>
                                </div>
                            </div>

                            <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <div className="flex items-start gap-3">
                                    <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-700 admin-dark:text-emerald-300 shrink-0">
                                        <Lock size={18} />
                                    </div>
                                    <div>
                                        <div className="text-sm font-bold text-admin-fg">
                                            Protección activa del dominio cocktailsontap.cl
                                        </div>
                                        <p className="text-xs text-admin-fg-secondary mt-0.5">
                                            Las {protectedGroups.length} listas antiguas/externas de
                                            Mailrelay quedan bloqueadas en este módulo para evitar
                                            envíos fríos. Solo se trabaja con los 5 grupos COT
                                            sincronizados manualmente desde Supabase.
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() => handleSync()}
                                    className="px-4 py-2.5 rounded-xl bg-primary text-slate-950 font-black text-xs border-none cursor-pointer hover:opacity-90 flex items-center gap-2 shrink-0 disabled:opacity-50"
                                >
                                    {syncingKey === 'all' ? (
                                        <Loader2 size={14} className="animate-spin" />
                                    ) : (
                                        <RefreshCw size={14} />
                                    )}
                                    Sincronizar los 5 grupos ahora
                                </button>
                            </div>
                        </div>
                    )}

                    {emailTab === 'audiencias' && (
                        <div className="space-y-6">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <h2 className="text-base font-bold text-admin-fg">
                                        5 Grupos Oficiales COT (sincronización manual bajo demanda)
                                    </h2>
                                    <p className="text-xs text-admin-fg-secondary">
                                        Actualiza altas, mueve contactos que cambiaron de etapa y
                                        respeta bajas/rebotes previos.
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() => handleSync()}
                                    className="px-4 py-2.5 rounded-xl bg-primary text-slate-950 font-black text-xs border-none cursor-pointer hover:opacity-90 flex items-center gap-2 disabled:opacity-50"
                                >
                                    {syncingKey === 'all' ? (
                                        <Loader2 size={14} className="animate-spin" />
                                    ) : (
                                        <RefreshCw size={14} />
                                    )}
                                    Sincronizar todos (5)
                                </button>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                                {segments.map((seg) => {
                                    const isSyncing =
                                        syncingKey === seg.key || syncingKey === 'all';
                                    return (
                                        <div
                                            key={seg.key}
                                            className="bg-admin-surface border border-admin-border rounded-2xl p-5 flex flex-col justify-between gap-4"
                                        >
                                            <div className="space-y-2">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-primary/15 text-primary">
                                                        {seg.badgeLabel}
                                                    </span>
                                                    <span className="text-[11px] text-admin-muted">
                                                        {seg.mailrelayGroupId
                                                            ? `Grupo #${seg.mailrelayGroupId}`
                                                            : 'Se creará al sincronizar'}
                                                    </span>
                                                </div>

                                                <h3 className="text-base font-bold text-admin-fg">
                                                    {seg.groupName}
                                                </h3>
                                                <p className="text-xs text-admin-fg-secondary leading-relaxed">
                                                    {seg.helperText}
                                                </p>
                                            </div>

                                            <div className="space-y-3">
                                                <div className="grid grid-cols-2 gap-2 bg-admin-elevated border border-admin-border rounded-xl p-3">
                                                    <div>
                                                        <div className="text-[10px] uppercase text-admin-muted font-bold">
                                                            Supabase hoy
                                                        </div>
                                                        <div className="text-lg font-black text-admin-fg tabular-nums">
                                                            {seg.supabaseCount}
                                                        </div>
                                                    </div>
                                                    <div>
                                                        <div className="text-[10px] uppercase text-admin-muted font-bold">
                                                            En Mailrelay
                                                        </div>
                                                        <div className="text-lg font-black text-emerald-700 admin-dark:text-emerald-300 tabular-nums">
                                                            {seg.mailrelayCount !== null
                                                                ? seg.mailrelayCount
                                                                : '—'}
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="flex items-center justify-between gap-2 text-[11px] text-admin-muted">
                                                    <span>
                                                        Última sync:{' '}
                                                        {formatDateTimeCL(seg.lastSyncedAt)}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        disabled={isPending}
                                                        onClick={() => handleSync(seg.key)}
                                                        className="px-3 py-1.5 rounded-lg bg-admin-elevated hover:bg-admin-elevated text-admin-fg font-bold text-xs border border-admin-border cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                                                    >
                                                        {isSyncing ? (
                                                            <Loader2
                                                                size={12}
                                                                className="animate-spin"
                                                            />
                                                        ) : (
                                                            <RefreshCw size={12} />
                                                        )}
                                                        Sincronizar
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {protectedGroups.length > 0 && (
                                <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-3">
                                    <div className="flex items-center gap-2 text-sm font-bold text-admin-fg">
                                        <Lock size={15} className="text-admin-fg-secondary" />
                                        Grupos existentes protegidos en Mailrelay (solo lectura,
                                        bloqueados para envío)
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                                        {protectedGroups.map((g) => (
                                            <div
                                                key={g.id}
                                                className="px-3.5 py-2.5 rounded-xl bg-admin-elevated border border-admin-border flex items-center justify-between gap-2"
                                            >
                                                <span className="text-xs font-semibold text-admin-fg-secondary truncate">
                                                    {g.name}
                                                </span>
                                                <span className="text-xs font-bold text-admin-muted tabular-nums shrink-0">
                                                    {g.subscribers_count.toLocaleString('es-CL')}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {emailTab === 'campanas' && (
                        <CampaignComposer
                            segments={segments}
                            senders={senders}
                            draftCampaigns={draftCampaigns}
                            templates={templates}
                            selectedTemplate={selectedEmailTemplate}
                            onClearSelectedTemplate={() => setSelectedEmailTemplate(null)}
                            onTemplatesChange={setTemplates}
                            defaultReplyTo={defaultReplyTo}
                            siteUrl={siteUrl}
                            onCampaignSaved={reloadAll}
                            onCampaignSent={() => {
                                reloadAll();
                                setEmailTab('metricas');
                            }}
                            onGoToAudiences={() => setEmailTab('audiencias')}
                        />
                    )}

                    {emailTab === 'plantillas' && (
                        <TemplatesTab
                            templates={templates}
                            channelFilter="email"
                            siteUrl={siteUrl}
                            onTemplatesChange={setTemplates}
                            onUseTemplate={(tpl) => {
                                setSelectedEmailTemplate(tpl);
                                setEmailTab('campanas');
                            }}
                        />
                    )}

                    {emailTab === 'metricas' && (
                        <CampaignMetricsTab
                            sentCampaigns={sentCampaigns}
                            draftCampaigns={draftCampaigns}
                            onRefresh={(data) => {
                                setSentCampaigns(data.sentCampaigns);
                                setDraftCampaigns(data.draftCampaigns);
                            }}
                        />
                    )}
                </div>
            )}

            {/* ============================================================== */}
            {/* CANAL 2: WHATSAPP (DESKCOMMCRM - GOTEO SEGURO)                 */}
            {/* ============================================================== */}
            {activeChannel === 'whatsapp' && (
                <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-admin-border pb-3">
                        <div className="flex flex-wrap gap-2">
                            {waTabs.map((tab) => {
                                const Icon = tab.icon;
                                const isActive = waTab === tab.id;
                                return (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() => setWaTab(tab.id)}
                                        className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer border transition-all ${
                                            isActive
                                                ? 'bg-emerald-500/15 border-emerald-400 text-emerald-700 admin-dark:text-emerald-300'
                                                : 'bg-admin-surface border-admin-border text-admin-fg-secondary hover:text-admin-fg'
                                        }`}
                                    >
                                        <Icon size={15} />
                                        {tab.label}
                                    </button>
                                );
                            })}
                        </div>

                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border bg-emerald-500/10 border-emerald-500/30 text-emerald-700 admin-dark:text-emerald-300">
                            <ShieldCheck size={12} /> Goteo máx. {waSafetyConfig.dailyCampaignLimit}
                            /día
                        </span>
                    </div>

                    {(waTab === 'campanas' || waTab === 'cola') && (
                        <WhatsappCampaignTab
                            mode={waTab === 'cola' ? 'queue' : 'composer'}
                            waCounts={waCounts}
                            suppressedPhonesCount={suppressedPhonesCount}
                            safetyConfig={waSafetyConfig}
                            campaigns={waCampaigns}
                            sentEmailCampaigns={sentCampaigns}
                            templates={templates}
                            selectedTemplate={selectedWaTemplate}
                            onClearSelectedTemplate={() => setSelectedWaTemplate(null)}
                            onCampaignsChange={setWaCampaigns}
                            onTemplatesChange={setTemplates}
                            onGoToSafety={() => setWaTab('seguridad')}
                            onCampaignStarted={() => setWaTab('cola')}
                        />
                    )}

                    {waTab === 'plantillas' && (
                        <TemplatesTab
                            templates={templates}
                            channelFilter="whatsapp"
                            siteUrl={siteUrl}
                            onTemplatesChange={setTemplates}
                            onUseTemplate={(tpl) => {
                                setSelectedWaTemplate(tpl);
                                setWaTab('campanas');
                            }}
                        />
                    )}

                    {waTab === 'seguridad' && (
                        <WhatsappSafetyTab
                            initialConfig={waSafetyConfig}
                            onSaved={setWaSafetyConfig}
                        />
                    )}
                </div>
            )}
        </div>
    );
}
