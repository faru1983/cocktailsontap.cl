'use client';

import { useMemo, useState, useTransition } from 'react';
import {
    AlertTriangle,
    CheckCircle2,
    Filter,
    Loader2,
    Lock,
    Pause,
    Play,
    RefreshCw,
    Save,
    Send,
    ShieldCheck,
    Upload,
    X,
    XCircle,
} from 'lucide-react';
import { WhatsappIcon } from '@/components/shared/icons';
import {
    MARKETING_SEGMENTS,
    type MarketingSegmentKey,
} from '@/lib/services/marketingAudienceService';
import type { MailrelaySentCampaign } from '@/lib/services/mailrelayService';
import type {
    MarketingTemplate,
    MarketingWaCampaign,
    MarketingWaSafetyConfig,
} from '@/lib/services/marketingWhatsappService';
import {
    enqueueWhatsappCampaignAction,
    previewWhatsappExclusionsAction,
    refreshWhatsappMarketingAction,
    saveMarketingTemplateAction,
    sendWhatsappMarketingTestAction,
    updateWhatsappCampaignStatusAction,
    uploadMarketingImageAction,
} from '@/app/actions/admin/marketingActions';

interface Props {
    mode: 'composer' | 'queue';
    waCounts: Record<MarketingSegmentKey, number>;
    suppressedPhonesCount: number;
    safetyConfig: MarketingWaSafetyConfig;
    campaigns: MarketingWaCampaign[];
    sentEmailCampaigns?: MailrelaySentCampaign[];
    templates: MarketingTemplate[];
    selectedTemplate: MarketingTemplate | null;
    onClearSelectedTemplate: () => void;
    onCampaignsChange: (next: MarketingWaCampaign[]) => void;
    onTemplatesChange: (next: MarketingTemplate[]) => void;
    onGoToSafety: () => void;
    onCampaignStarted: () => void;
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
    running: { label: 'En curso (goteo)', cls: 'bg-emerald-500/15 text-emerald-700 admin-dark:text-emerald-300' },
    paused: { label: 'Pausada', cls: 'bg-amber-500/15 text-amber-700 admin-dark:text-amber-300' },
    completed: { label: 'Completada', cls: 'bg-sky-500/15 text-sky-700 admin-dark:text-sky-300' },
    cancelled: { label: 'Cancelada', cls: 'bg-red-500/15 text-rose-700 admin-dark:text-rose-300' },
};

export default function WhatsappCampaignTab({
    mode,
    waCounts,
    suppressedPhonesCount,
    safetyConfig,
    campaigns,
    sentEmailCampaigns = [],
    templates,
    selectedTemplate,
    onClearSelectedTemplate,
    onCampaignsChange,
    onTemplatesChange,
    onGoToSafety,
    onCampaignStarted,
}: Props) {
    const waTemplates = useMemo(
        () => templates.filter((t) => t.channel === 'whatsapp' || t.channel === 'both'),
        [templates]
    );

    const [campaignName, setCampaignName] = useState('');
    const [selectedKeys, setSelectedKeys] = useState<MarketingSegmentKey[]>(['event_customers']);
    const [messageTemplate, setMessageTemplate] = useState(
        'Hola {{nombre}}, ¡qué gusto saludarte! Te escribimos de Cocktails on Tap para contarte nuestras novedades para celebraciones y barriles de 5L.'
    );
    const [mediaUrl, setMediaUrl] = useState('');
    const [uploadingImg, setUploadingImg] = useState(false);
    const [testPhone, setTestPhone] = useState('+56966755025');
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [saveTplModalOpen, setSaveTplModalOpen] = useState(false);
    const [newTplName, setNewTplName] = useState('');

    // Exclusiones inteligentes (Email anterior + respuesta manual)
    const [exclusionsOpen, setExclusionsOpen] = useState(false);
    const [emailCampaignId, setEmailCampaignId] = useState<number | null>(null);
    const [excludeEmailClicks, setExcludeEmailClicks] = useState(true);
    const [excludeEmailOpens, setExcludeEmailOpens] = useState(false);
    const [excludeRecentQuotes, setExcludeRecentQuotes] = useState(true);
    const [manualExcludeText, setManualExcludeText] = useState('');
    const [exclusionPreview, setExclusionPreview] = useState<{
        includedCount: number;
        totalBeforeExclusions: number;
        excludedCount: number;
    } | null>(null);

    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
    const [isPending, startTransition] = useTransition();

    // Aplicar plantilla seleccionada desde la pestaña Plantillas
    if (selectedTemplate && selectedTemplate.wa_body) {
        if (messageTemplate !== selectedTemplate.wa_body) {
            setMessageTemplate(selectedTemplate.wa_body);
        }
        if (selectedTemplate.wa_media_url && mediaUrl !== selectedTemplate.wa_media_url) {
            setMediaUrl(selectedTemplate.wa_media_url);
        }
        if (!campaignName) {
            setCampaignName(selectedTemplate.name);
        }
        onClearSelectedTemplate();
    }

    const handleUploadImage = async (file: File | undefined) => {
        if (!file) return;
        setFeedback(null);
        setUploadingImg(true);
        try {
            const fd = new FormData();
            fd.append('file', file);
            const res = await uploadMarketingImageAction(fd);
            if (!res.ok) {
                setFeedback({ type: 'error', text: res.error });
            } else {
                setMediaUrl(res.url);
                setFeedback({ type: 'ok', text: 'Imagen subida correctamente.' });
            }
        } finally {
            setUploadingImg(false);
        }
    };

    const toggleSegment = (key: MarketingSegmentKey) => {
        if (key === 'lost' && !safetyConfig.allowLostAudience) return;
        setSelectedKeys((prev) =>
            prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
        );
    };

    const estimatedRecipients = selectedKeys.reduce((acc, k) => acc + (waCounts[k] || 0), 0);
    const estimatedDays = Math.max(
        1,
        Math.ceil(estimatedRecipients / Math.max(1, safetyConfig.dailyCampaignLimit))
    );

    const previewBubble = messageTemplate
        .replace(/\{\{\s*nombre\s*\}\}/gi, 'Camila')
        .replace(/\{\{\s*primer_nombre\s*\}\}/gi, 'Camila')
        .replace(/\{\{\s*nombre_completo\s*\}\}/gi, 'Camila Pérez');

    const handleSendTest = () => {
        setFeedback(null);
        startTransition(async () => {
            const res = await sendWhatsappMarketingTestAction({
                phone: testPhone,
                messageTemplate,
                mediaUrl: mediaUrl || null,
                sampleName: 'Felipe',
            });
            if (!res.ok) {
                setFeedback({ type: 'error', text: res.error });
                return;
            }
            setFeedback({
                type: 'ok',
                text: `WhatsApp de prueba enviado a ${testPhone}. Revisa cómo llegó antes de iniciar la cola.`,
            });
        });
    };

    const buildExclusionsPayload = () => {
        const selectedSent = sentEmailCampaigns.find((c) => c.id === emailCampaignId);
        const hasAny =
            Boolean(emailCampaignId) || Boolean(manualExcludeText.trim());
        if (!hasAny) return undefined;
        return {
            emailCampaignId: emailCampaignId ?? null,
            excludeEmailClicks: Boolean(emailCampaignId && excludeEmailClicks),
            excludeEmailOpens: Boolean(emailCampaignId && excludeEmailOpens),
            excludeQuotedOrBoughtSince:
                emailCampaignId && excludeRecentQuotes && selectedSent?.created_at
                    ? selectedSent.created_at
                    : null,
            manualExcludeText: manualExcludeText.trim() || null,
        };
    };

    const handlePreviewAndOpenConfirm = () => {
        setFeedback(null);
        const exclusions = buildExclusionsPayload();
        if (!exclusions) {
            setExclusionPreview(null);
            setConfirmOpen(true);
            return;
        }
        startTransition(async () => {
            const res = await previewWhatsappExclusionsAction({
                segmentKeys: selectedKeys,
                exclusions,
            });
            if (!res.ok) {
                setFeedback({ type: 'error', text: res.error });
                return;
            }
            setExclusionPreview({
                includedCount: res.includedCount,
                totalBeforeExclusions: res.totalBeforeExclusions,
                excludedCount: res.excludedCount,
            });
            setConfirmOpen(true);
        });
    };

    const handlePreviewExclusionsOnly = () => {
        setFeedback(null);
        const exclusions = buildExclusionsPayload();
        startTransition(async () => {
            const res = await previewWhatsappExclusionsAction({
                segmentKeys: selectedKeys,
                exclusions,
            });
            if (!res.ok) {
                setFeedback({ type: 'error', text: res.error });
                return;
            }
            setExclusionPreview({
                includedCount: res.includedCount,
                totalBeforeExclusions: res.totalBeforeExclusions,
                excludedCount: res.excludedCount,
            });
        });
    };

    const handleStartCampaign = () => {
        setFeedback(null);
        startTransition(async () => {
            const res = await enqueueWhatsappCampaignAction({
                name: campaignName,
                segmentKeys: selectedKeys,
                messageTemplate,
                mediaUrl: mediaUrl || null,
                exclusions: buildExclusionsPayload(),
            });
            setConfirmOpen(false);
            if (!res.ok) {
                setFeedback({ type: 'error', text: res.error });
                return;
            }
            onCampaignsChange(res.campaigns);
            setCampaignName('');
            setExclusionPreview(null);
            setFeedback({
                type: 'ok',
                text: `Campaña "${res.campaign.name}" encolada (${res.campaign.total_count} destinatarios${
                    res.excludedCount > 0 ? `, ${res.excludedCount} excluidos` : ''
                }). Se enviará por goteo seguro.`,
            });
            onCampaignStarted();
        });
    };

    const handleSaveAsTemplate = () => {
        setFeedback(null);
        startTransition(async () => {
            const res = await saveMarketingTemplateAction({
                name: newTplName,
                channel: 'whatsapp',
                wa_body: messageTemplate,
                wa_media_url: mediaUrl || null,
            });
            setSaveTplModalOpen(false);
            if (!res.ok) {
                setFeedback({ type: 'error', text: res.error });
                return;
            }
            onTemplatesChange(res.templates);
            setNewTplName('');
            setFeedback({ type: 'ok', text: `Plantilla "${res.template.name}" guardada.` });
        });
    };

    const handleStatusChange = (
        campaignId: string,
        status: 'running' | 'paused' | 'cancelled'
    ) => {
        setFeedback(null);
        startTransition(async () => {
            const res = await updateWhatsappCampaignStatusAction({ campaignId, status });
            if (!res.ok) {
                setFeedback({ type: 'error', text: res.error });
                return;
            }
            onCampaignsChange(res.campaigns);
        });
    };

    const handleRefreshQueue = () => {
        setFeedback(null);
        startTransition(async () => {
            const res = await refreshWhatsappMarketingAction();
            if (!res.ok) {
                setFeedback({ type: 'error', text: res.error });
                return;
            }
            onCampaignsChange(res.campaigns);
        });
    };

    if (mode === 'queue') {
        return (
            <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="text-base font-bold text-admin-fg">
                            Cola y Métricas WhatsApp ({campaigns.length})
                        </h2>
                        <p className="text-xs text-admin-fg-secondary">
                            Avance en vivo del goteo seguro (lotes cada 5 minutos dentro de horario
                            Chile).
                        </p>
                    </div>
                    <button
                        type="button"
                        disabled={isPending}
                        onClick={handleRefreshQueue}
                        className="px-3.5 py-2 rounded-xl bg-admin-elevated hover:bg-admin-elevated border border-admin-border text-admin-fg text-xs font-bold cursor-pointer flex items-center gap-2"
                    >
                        <RefreshCw size={14} className={isPending ? 'animate-spin' : ''} />
                        Actualizar cola
                    </button>
                </div>

                {campaigns.length === 0 ? (
                    <div className="bg-admin-surface border border-admin-border rounded-2xl p-8 text-center text-sm text-admin-muted">
                        Aún no has lanzado campañas por WhatsApp.
                    </div>
                ) : (
                    <div className="space-y-3">
                        {campaigns.map((c) => {
                            const badge = STATUS_BADGE[c.status] || STATUS_BADGE.running;
                            const processed = c.sent_count + c.failed_count + c.skipped_count;
                            const pending = Math.max(0, c.total_count - processed);
                            const pct =
                                c.total_count > 0
                                    ? Math.min(100, Math.round((processed / c.total_count) * 100))
                                    : 0;

                            return (
                                <div
                                    key={c.id}
                                    className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-3"
                                >
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <h3 className="text-sm font-bold text-admin-fg">
                                                    {c.name}
                                                </h3>
                                                <span
                                                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${badge.cls}`}
                                                >
                                                    {badge.label}
                                                </span>
                                            </div>
                                            <p className="text-xs text-admin-fg-secondary mt-1 line-clamp-2">
                                                {c.message_template}
                                            </p>
                                        </div>

                                        <div className="flex items-center gap-2">
                                            {c.status === 'running' && (
                                                <button
                                                    type="button"
                                                    disabled={isPending}
                                                    onClick={() => handleStatusChange(c.id, 'paused')}
                                                    className="px-3 py-1.5 rounded-lg bg-amber-500/15 text-amber-700 admin-dark:text-amber-300 text-xs font-bold border border-amber-500/30 cursor-pointer flex items-center gap-1"
                                                >
                                                    <Pause size={12} /> Pausar
                                                </button>
                                            )}
                                            {c.status === 'paused' && (
                                                <button
                                                    type="button"
                                                    disabled={isPending}
                                                    onClick={() => handleStatusChange(c.id, 'running')}
                                                    className="px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-700 admin-dark:text-emerald-300 text-xs font-bold border border-emerald-500/30 cursor-pointer flex items-center gap-1"
                                                >
                                                    <Play size={12} /> Reanudar
                                                </button>
                                            )}
                                            {(c.status === 'running' || c.status === 'paused') && (
                                                <button
                                                    type="button"
                                                    disabled={isPending}
                                                    onClick={() =>
                                                        handleStatusChange(c.id, 'cancelled')
                                                    }
                                                    className="px-3 py-1.5 rounded-lg bg-red-500/10 text-rose-700 admin-dark:text-rose-300 text-xs font-bold border border-red-500/20 cursor-pointer flex items-center gap-1"
                                                >
                                                    <XCircle size={12} /> Cancelar
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    <div className="w-full h-2 rounded-full bg-admin-elevated overflow-hidden">
                                        <div
                                            className="h-full bg-emerald-400 transition-all"
                                            style={{ width: `${pct}%` }}
                                        />
                                    </div>

                                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                                        <div className="bg-admin-elevated rounded-lg px-3 py-2">
                                            <span className="text-admin-muted block text-[10px]">
                                                Total
                                            </span>
                                            <strong className="text-admin-fg">{c.total_count}</strong>
                                        </div>
                                        <div className="bg-admin-elevated rounded-lg px-3 py-2">
                                            <span className="text-admin-muted block text-[10px]">
                                                Enviados
                                            </span>
                                            <strong className="text-emerald-700 admin-dark:text-emerald-300">
                                                {c.sent_count}
                                            </strong>
                                        </div>
                                        <div className="bg-admin-elevated rounded-lg px-3 py-2">
                                            <span className="text-admin-muted block text-[10px]">
                                                Pendientes
                                            </span>
                                            <strong className="text-sky-700 admin-dark:text-sky-300">{pending}</strong>
                                        </div>
                                        <div className="bg-admin-elevated rounded-lg px-3 py-2">
                                            <span className="text-admin-muted block text-[10px]">
                                                Omitidos
                                            </span>
                                            <strong className="text-admin-fg-secondary">
                                                {c.skipped_count}
                                            </strong>
                                        </div>
                                        <div className="bg-admin-elevated rounded-lg px-3 py-2">
                                            <span className="text-admin-muted block text-[10px]">
                                                Fallidos
                                            </span>
                                            <strong className="text-rose-700 admin-dark:text-rose-300">{c.failed_count}</strong>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {/* Barra visible de Seguridad WA */}
            <div className="bg-admin-surface border border-admin-border rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs text-admin-fg-secondary">
                    <ShieldCheck size={17} className="text-emerald-700 admin-dark:text-emerald-300 shrink-0" />
                    <span>
                        <strong>Seguridad activa:</strong> máx.{' '}
                        <strong className="text-admin-fg">{safetyConfig.dailyCampaignLimit}/día</strong>{' '}
                        · Horario{' '}
                        <strong className="text-admin-fg">
                            {safetyConfig.windowStartHour}:00–{safetyConfig.windowEndHour}:00
                        </strong>{' '}
                        · Lotes de{' '}
                        <strong className="text-admin-fg">{safetyConfig.messagesPerBatch}</strong> c/5
                        min ·{' '}
                        {safetyConfig.allowLostAudience
                            ? 'Perdidos habilitados'
                            : 'Perdidos bloqueados'}
                    </span>
                </div>
                <button
                    type="button"
                    onClick={onGoToSafety}
                    className="px-3 py-1.5 rounded-lg bg-admin-elevated hover:bg-admin-elevated text-xs font-bold text-admin-fg border border-admin-border cursor-pointer"
                >
                    Configurar seguridad
                </button>
            </div>

            {feedback && (
                <div
                    className={`rounded-xl border px-4 py-3 text-sm flex items-start gap-2.5 ${
                        feedback.type === 'ok'
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 admin-dark:text-emerald-300'
                            : 'bg-red-500/10 border-red-500/30 text-rose-700 admin-dark:text-rose-300'
                    }`}
                >
                    {feedback.type === 'ok' ? (
                        <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
                    ) : (
                        <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                    )}
                    <span>{feedback.text}</span>
                </div>
            )}

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                {/* Izquierda: Configuración de campaña WA */}
                <div className="xl:col-span-7 space-y-4">
                    <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-bold text-admin-fg flex items-center gap-2">
                                <WhatsappIcon className="w-4 h-4 text-emerald-700 admin-dark:text-emerald-300" />
                                1. Nombre, Plantilla y Audiencia
                            </h3>
                            {waTemplates.length > 0 && (
                                <select
                                    defaultValue=""
                                    onChange={(e) => {
                                        const found = waTemplates.find(
                                            (t) => t.id === e.target.value
                                        );
                                        if (found?.wa_body) {
                                            setMessageTemplate(found.wa_body);
                                            setMediaUrl(found.wa_media_url || '');
                                            if (!campaignName) setCampaignName(found.name);
                                        }
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-admin-elevated border border-admin-border text-xs text-admin-fg outline-none"
                                >
                                    <option value="">Cargar plantilla WhatsApp...</option>
                                    {waTemplates.map((t) => (
                                        <option key={t.id} value={t.id}>
                                            {t.name} ({t.channel === 'both' ? 'Email+WA' : 'WA'})
                                        </option>
                                    ))}
                                </select>
                            )}
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-admin-fg-secondary mb-1">
                                Nombre interno de la campaña *
                            </label>
                            <input
                                type="text"
                                value={campaignName}
                                onChange={(e) => setCampaignName(e.target.value)}
                                placeholder="Ej: Aviso Barriles 5L Navidad (Clientes)"
                                className="w-full px-3.5 py-2.5 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none"
                            />
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-admin-fg-secondary mb-2">
                                Audiencias desde Supabase ({suppressedPhonesCount} teléfonos en
                                Omitidos excluidos)
                            </label>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {MARKETING_SEGMENTS.map((seg) => {
                                    const isLostLocked =
                                        seg.key === 'lost' && !safetyConfig.allowLostAudience;
                                    const checked = selectedKeys.includes(seg.key) && !isLostLocked;
                                    const count = waCounts[seg.key] || 0;
                                    return (
                                        <button
                                            key={seg.key}
                                            type="button"
                                            disabled={isLostLocked}
                                            onClick={() => toggleSegment(seg.key)}
                                            className={`text-left px-3 py-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                                                isLostLocked
                                                    ? 'bg-admin-elevated border-admin-border text-admin-muted opacity-60 cursor-not-allowed'
                                                    : checked
                                                    ? 'bg-emerald-500/15 border-emerald-500/40 text-admin-fg cursor-pointer'
                                                    : 'bg-admin-elevated border-admin-border text-admin-fg-secondary hover:border-admin-border cursor-pointer'
                                            }`}
                                        >
                                            <div className="min-w-0">
                                                <div className="text-xs font-bold truncate flex items-center gap-1.5">
                                                    {isLostLocked && <Lock size={11} />}
                                                    {seg.groupName.replace('COT - ', '')}
                                                </div>
                                                <div className="text-[11px] text-admin-fg-secondary">
                                                    {count} con WhatsApp válido
                                                </div>
                                            </div>
                                            {checked && (
                                                <CheckCircle2
                                                    size={15}
                                                    className="text-emerald-700 admin-dark:text-emerald-300 shrink-0"
                                                />
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div>
                            <div className="flex items-center justify-between mb-1">
                                <label className="text-xs font-semibold text-admin-fg-secondary">
                                    Mensaje (usa <code>{'{{nombre}}'}</code> para personalizar) *
                                </label>
                                <button
                                    type="button"
                                    onClick={() => setSaveTplModalOpen(true)}
                                    className="text-[11px] font-bold text-primary hover:underline bg-transparent border-none cursor-pointer flex items-center gap-1"
                                >
                                    <Save size={12} /> Guardar como plantilla
                                </button>
                            </div>
                            <textarea
                                rows={6}
                                value={messageTemplate}
                                onChange={(e) => setMessageTemplate(e.target.value)}
                                className="w-full px-3.5 py-2.5 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none"
                            />
                        </div>

                        <div className="space-y-2 pt-1">
                            <label className="block text-xs font-semibold text-admin-fg-secondary">
                                Imagen adjunta opcional (JPG/PNG/WebP máx. 4 MB o URL)
                            </label>
                            <div className="flex flex-wrap items-center gap-2">
                                <input
                                    type="url"
                                    value={mediaUrl}
                                    onChange={(e) => setMediaUrl(e.target.value)}
                                    placeholder="https://..."
                                    className="flex-1 min-w-[180px] px-3.5 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-xs outline-none"
                                />
                                <label className="px-3.5 py-2 rounded-xl bg-admin-elevated hover:bg-admin-elevated text-admin-fg text-xs font-bold border border-admin-border cursor-pointer flex items-center gap-1.5">
                                    {uploadingImg ? (
                                        <Loader2 size={13} className="animate-spin" />
                                    ) : (
                                        <Upload size={13} />
                                    )}
                                    Subir imagen
                                    <input
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp"
                                        className="hidden"
                                        disabled={uploadingImg}
                                        onChange={(e) => {
                                            handleUploadImage(e.target.files?.[0]);
                                            e.target.value = '';
                                        }}
                                    />
                                </label>
                                {mediaUrl && (
                                    <button
                                        type="button"
                                        onClick={() => setMediaUrl('')}
                                        className="p-2 rounded-xl bg-red-500/10 text-rose-700 admin-dark:text-rose-300 border-none cursor-pointer"
                                        title="Quitar imagen"
                                    >
                                        <X size={13} />
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Exclusiones inteligentes */}
                    <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-3">
                        <button
                            type="button"
                            onClick={() => setExclusionsOpen((p) => !p)}
                            className="w-full flex items-center justify-between text-left bg-transparent border-none p-0 cursor-pointer"
                        >
                            <span className="text-sm font-bold text-admin-fg flex items-center gap-2">
                                <Filter size={15} className="text-emerald-700 admin-dark:text-emerald-300" />
                                Exclusiones inteligentes (opcional)
                            </span>
                            <span className="text-xs text-admin-fg-secondary">
                                {exclusionsOpen ? 'Ocultar' : 'Descartar quienes respondieron Email'}
                            </span>
                        </button>

                        {exclusionsOpen && (
                            <div className="space-y-3 pt-2 border-t border-admin-border">
                                <div>
                                    <label className="block text-xs font-semibold text-admin-fg-secondary mb-1">
                                        Cruzar con campaña Email anterior (Mailrelay)
                                    </label>
                                    <select
                                        value={emailCampaignId ?? ''}
                                        onChange={(e) => {
                                            const val = e.target.value ? Number(e.target.value) : null;
                                            setEmailCampaignId(val);
                                            setExclusionPreview(null);
                                        }}
                                        className="w-full px-3 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-xs outline-none"
                                    >
                                        <option value="">Ninguna (no filtrar por Email)</option>
                                        {sentEmailCampaigns.map((c) => (
                                            <option key={c.id} value={c.id}>
                                                #{c.id} · {c.subject} ({c.sent_emails_count} env.)
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                {emailCampaignId && (
                                    <div className="space-y-2 bg-admin-elevated border border-admin-border rounded-xl p-3">
                                        <label className="flex items-center gap-2 text-xs text-admin-fg-secondary cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={excludeEmailClicks}
                                                onChange={(e) => {
                                                    setExcludeEmailClicks(e.target.checked);
                                                    setExclusionPreview(null);
                                                }}
                                            />
                                            Excluir a quienes hicieron clic en el correo
                                        </label>
                                        <label className="flex items-center gap-2 text-xs text-admin-fg-secondary cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={excludeEmailOpens}
                                                onChange={(e) => {
                                                    setExcludeEmailOpens(e.target.checked);
                                                    setExclusionPreview(null);
                                                }}
                                            />
                                            Excluir a quienes abrieron el correo
                                        </label>
                                        <label className="flex items-center gap-2 text-xs text-admin-fg-secondary cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={excludeRecentQuotes}
                                                onChange={(e) => {
                                                    setExcludeRecentQuotes(e.target.checked);
                                                    setExclusionPreview(null);
                                                }}
                                            />
                                            Excluir a quienes cotizaron o compraron después de ese envío
                                        </label>
                                    </div>
                                )}

                                <div>
                                    <label className="block text-xs font-semibold text-admin-fg-secondary mb-1">
                                        Excluir correos o teléfonos manualmente (quienes te respondieron)
                                    </label>
                                    <textarea
                                        rows={2}
                                        value={manualExcludeText}
                                        onChange={(e) => {
                                            setManualExcludeText(e.target.value);
                                            setExclusionPreview(null);
                                        }}
                                        placeholder="Ej: cliente@correo.cl, +56912345678 (separados por coma o salto de línea)"
                                        className="w-full px-3 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-xs outline-none"
                                    />
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <button
                                        type="button"
                                        disabled={isPending || selectedKeys.length === 0}
                                        onClick={handlePreviewExclusionsOnly}
                                        className="px-3 py-1.5 rounded-lg bg-admin-elevated hover:bg-admin-elevated text-xs font-bold text-admin-fg border border-admin-border cursor-pointer"
                                    >
                                        Calcular exclusiones ahora
                                    </button>
                                    {exclusionPreview && (
                                        <span className="text-xs text-emerald-700 admin-dark:text-emerald-300 font-semibold">
                                            Quedan {exclusionPreview.includedCount} de{' '}
                                            {exclusionPreview.totalBeforeExclusions} ({exclusionPreview.excludedCount}{' '}
                                            excluidos)
                                        </span>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Prueba y Lanzamiento */}
                    <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-4">
                        <h3 className="text-sm font-bold text-admin-fg">
                            2. Prueba y Lanzamiento en Cola
                        </h3>

                        <div className="flex flex-col sm:flex-row gap-2">
                            <input
                                type="text"
                                value={testPhone}
                                onChange={(e) => setTestPhone(e.target.value)}
                                placeholder="+569..."
                                className="flex-1 px-3.5 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none"
                            />
                            <button
                                type="button"
                                disabled={isPending}
                                onClick={handleSendTest}
                                className="px-4 py-2 rounded-xl bg-admin-elevated hover:bg-admin-elevated text-admin-fg text-xs font-bold border border-admin-border cursor-pointer flex items-center justify-center gap-2 shrink-0"
                            >
                                {isPending ? (
                                    <Loader2 size={14} className="animate-spin" />
                                ) : (
                                    <WhatsappIcon className="w-3.5 h-3.5" />
                                )}
                                Enviar WhatsApp de prueba
                            </button>
                        </div>

                        <div className="pt-2 border-t border-admin-border flex flex-wrap items-center justify-between gap-3">
                            <div className="text-xs text-admin-fg-secondary">
                                Destinatarios aprox.:{' '}
                                <strong className="text-admin-fg">{estimatedRecipients}</strong> ·
                                Duración estimada:{' '}
                                <strong className="text-emerald-700 admin-dark:text-emerald-300">~{estimatedDays} días</strong>
                            </div>
                            <button
                                type="button"
                                disabled={
                                    isPending ||
                                    !campaignName.trim() ||
                                    selectedKeys.length === 0 ||
                                    messageTemplate.trim().length < 10
                                }
                                onClick={handlePreviewAndOpenConfirm}
                                className="px-4 py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs border-none cursor-pointer hover:opacity-90 flex items-center gap-2 disabled:opacity-40"
                            >
                                <Send size={14} /> Iniciar envío por goteo
                            </button>
                        </div>
                    </div>
                </div>

                {/* Derecha: Vista previa burbuja WhatsApp */}
                <div className="xl:col-span-5">
                    <div className="bg-admin-surface border border-admin-border rounded-2xl overflow-hidden sticky top-6">
                        <div className="px-4 py-3 border-b border-admin-border text-xs font-bold text-admin-fg flex items-center gap-2">
                            <WhatsappIcon className="w-4 h-4 text-emerald-700 admin-dark:text-emerald-300" />
                            Vista previa en WhatsApp (ejemplo: Camila)
                        </div>
                        <div className="p-5 bg-admin-elevated min-h-[340px] flex flex-col justify-end">
                            <div className="bg-[#005c4b] text-admin-fg rounded-2xl rounded-tr-sm p-2.5 text-sm shadow-lg max-w-sm ml-auto space-y-2">
                                {mediaUrl && (
                                    <img
                                        src={mediaUrl}
                                        alt="Adjunto WhatsApp"
                                        className="w-full max-h-60 object-cover rounded-xl"
                                    />
                                )}
                                <div className="px-1.5 pb-0.5 whitespace-pre-wrap leading-relaxed">
                                    {previewBubble}
                                    <div className="text-[10px] text-emerald-200/70 text-right mt-1.5">
                                        12:30 ✓✓
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Modal Confirmar Lanzamiento WA */}
            {confirmOpen && (
                <div className="fixed inset-0 z-70 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-admin-surface border border-admin-border rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
                        <div className="flex items-start justify-between gap-2">
                            <h4 className="text-base font-black text-admin-fg">
                                Confirmar campaña WhatsApp
                            </h4>
                            <button
                                type="button"
                                onClick={() => setConfirmOpen(false)}
                                className="text-admin-muted hover:text-admin-fg bg-transparent border-none cursor-pointer"
                            >
                                <X size={18} />
                            </button>
                        </div>
                        <div className="space-y-2 text-xs text-admin-fg-secondary bg-admin-elevated border border-admin-border rounded-xl p-4">
                            <div>
                                <span className="text-admin-muted">Campaña:</span>{' '}
                                <strong className="text-admin-fg">{campaignName}</strong>
                            </div>
                            <div>
                                <span className="text-admin-muted">Destinatarios a encolar:</span>{' '}
                                <strong className="text-emerald-700 admin-dark:text-emerald-300">
                                    {exclusionPreview
                                        ? exclusionPreview.includedCount
                                        : estimatedRecipients}
                                </strong>
                                {exclusionPreview && exclusionPreview.excludedCount > 0 && (
                                    <span className="text-admin-fg-secondary ml-1">
                                        ({exclusionPreview.excludedCount} excluidos)
                                    </span>
                                )}
                            </div>
                            <div>
                                <span className="text-admin-muted">Ritmo seguro:</span>{' '}
                                <strong className="text-admin-fg">
                                    Máx. {safetyConfig.dailyCampaignLimit}/día (
                                    {safetyConfig.windowStartHour}:00–{safetyConfig.windowEndHour}
                                    :00 Chile)
                                </strong>
                            </div>
                        </div>
                        <div className="flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setConfirmOpen(false)}
                                className="px-4 py-2 rounded-xl bg-admin-elevated text-admin-fg-secondary text-xs font-bold border border-admin-border cursor-pointer"
                            >
                                Cancelar
                            </button>
                            <button
                                type="button"
                                disabled={isPending}
                                onClick={handleStartCampaign}
                                className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-black border-none cursor-pointer flex items-center gap-2"
                            >
                                {isPending && <Loader2 size={14} className="animate-spin" />}
                                Confirmar y encolar
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal Guardar como Plantilla */}
            {saveTplModalOpen && (
                <div className="fixed inset-0 z-70 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-admin-surface border border-admin-border rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
                        <h4 className="text-sm font-black text-admin-fg">
                            Guardar mensaje como plantilla WhatsApp
                        </h4>
                        <input
                            type="text"
                            value={newTplName}
                            onChange={(e) => setNewTplName(e.target.value)}
                            placeholder="Nombre de la plantilla..."
                            className="w-full px-3.5 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none"
                        />
                        <div className="flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setSaveTplModalOpen(false)}
                                className="px-3 py-1.5 rounded-lg bg-admin-elevated text-admin-fg-secondary text-xs font-bold border border-admin-border cursor-pointer"
                            >
                                Cancelar
                            </button>
                            <button
                                type="button"
                                disabled={isPending || !newTplName.trim()}
                                onClick={handleSaveAsTemplate}
                                className="px-3 py-1.5 rounded-lg bg-primary text-slate-950 text-xs font-black border-none cursor-pointer"
                            >
                                Guardar
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
