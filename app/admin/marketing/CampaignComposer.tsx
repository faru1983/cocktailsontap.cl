'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import {
    AlertTriangle,
    CalendarClock,
    CheckCircle2,
    Eye,
    Loader2,
    Mail,
    Monitor,
    Save,
    Send,
    Smartphone,
    Sparkles,
    Users,
    X,
} from 'lucide-react';
import type { MailrelayCampaign, MailrelaySender } from '@/lib/services/mailrelayService';
import type { AudienceSegmentOverview } from '@/lib/services/marketingAudienceService';
import type { MarketingTemplate } from '@/lib/services/marketingWhatsappService';
import {
    previewCampaignHtmlAction,
    saveCampaignDraftAction,
    saveMarketingTemplateAction,
    sendCampaignTestAction,
    sendOrScheduleCampaignAction,
} from '@/app/actions/admin/marketingActions';

interface Props {
    segments: AudienceSegmentOverview[];
    senders: MailrelaySender[];
    draftCampaigns: MailrelayCampaign[];
    templates?: MarketingTemplate[];
    selectedTemplate?: MarketingTemplate | null;
    onClearSelectedTemplate?: () => void;
    onTemplatesChange?: (next: MarketingTemplate[]) => void;
    defaultReplyTo: string;
    siteUrl: string;
    onCampaignSaved: () => void;
    onCampaignSent: () => void;
    onGoToAudiences: () => void;
}

export default function CampaignComposer({
    segments,
    senders,
    draftCampaigns,
    templates = [],
    selectedTemplate = null,
    onClearSelectedTemplate,
    onTemplatesChange,
    defaultReplyTo,
    siteUrl,
    onCampaignSaved,
    onCampaignSent,
    onGoToAudiences,
}: Props) {
    const emailTemplates = useMemo(
        () => templates.filter((t) => t.channel === 'email' || t.channel === 'both'),
        [templates]
    );
    const availableGroups = useMemo(
        () => segments.filter((s) => s.mailrelayGroupId !== null),
        [segments]
    );
    const defaultSenderId = useMemo(() => {
        const confirmedDefault = senders.find((s) => s.confirmed && s.default) || senders[0];
        return confirmedDefault?.id ?? 1;
    }, [senders]);

    const [campaignId, setCampaignId] = useState<number | null>(null);
    const [subject, setSubject] = useState('');
    const [previewText, setPreviewText] = useState('');
    const [senderId, setSenderId] = useState<number>(defaultSenderId);
    const [replyTo, setReplyTo] = useState(defaultReplyTo);
    const [selectedGroupIds, setSelectedGroupIds] = useState<number[]>(() =>
        availableGroups.length > 0 && availableGroups[0].mailrelayGroupId
            ? [availableGroups[0].mailrelayGroupId]
            : []
    );

    const [title, setTitle] = useState('¡Prepara tu próxima celebración con Cocktails on Tap!');
    const [subtitle, setSubtitle] = useState('Barriles listos para servir, hielo, vasos y despacho a domicilio.');
    const [bodyText, setBodyText] = useState(
        'Hola,\n\nQueremos compartir contigo nuestras novedades para eventos y celebraciones:\n\n- Dispensadores portátiles desde 10 litros (50 cócteles)\n- Muros de coctelería para eventos de 150+ invitados\n- Barriles desechables de 5 litros listos para disfrutar en casa\n\nCotiza online en minutos y asegura tu fecha con anticipación.'
    );
    const [heroImageUrl, setHeroImageUrl] = useState('');
    const [ctaLabel, setCtaLabel] = useState('Cotizar mi evento');
    const [ctaUrl, setCtaUrl] = useState(`${siteUrl}/eventos`);
    const [includeWhatsappButton, setIncludeWhatsappButton] = useState(true);

    const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');
    const [previewHtml, setPreviewHtml] = useState<string>('');
    const [testEmails, setTestEmails] = useState(defaultReplyTo);
    const [sendMode, setSendMode] = useState<'now' | 'scheduled'>('now');
    const [scheduledAtChile, setScheduledAtChile] = useState('');
    const [confirmModalOpen, setConfirmModalOpen] = useState(false);

    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
    const [saveTplOpen, setSaveTplOpen] = useState(false);
    const [newTplName, setNewTplName] = useState('');
    const [isPending, startTransition] = useTransition();

    const applyEmailTemplate = (t: MarketingTemplate) => {
        if (t.subject) setSubject(t.subject);
        if (t.preview_text !== null) setPreviewText(t.preview_text || '');
        if (t.email_title) setTitle(t.email_title);
        if (t.email_subtitle !== null) setSubtitle(t.email_subtitle || '');
        if (t.email_body) setBodyText(t.email_body);
        if (t.email_hero_url !== null) setHeroImageUrl(t.email_hero_url || '');
        if (t.email_cta_label) setCtaLabel(t.email_cta_label);
        if (t.email_cta_url) setCtaUrl(t.email_cta_url);
        setIncludeWhatsappButton(t.include_whatsapp_button);
    };

    useEffect(() => {
        if (selectedTemplate && (selectedTemplate.channel === 'email' || selectedTemplate.channel === 'both')) {
            applyEmailTemplate(selectedTemplate);
            onClearSelectedTemplate?.();
        }
    }, [selectedTemplate, onClearSelectedTemplate]);

    const handleSaveAsEmailTemplate = () => {
        setFeedback(null);
        startTransition(async () => {
            const res = await saveMarketingTemplateAction({
                name: newTplName,
                channel: 'email',
                subject: subject || null,
                preview_text: previewText || null,
                email_title: title || null,
                email_subtitle: subtitle || null,
                email_body: bodyText || null,
                email_hero_url: heroImageUrl || null,
                email_cta_label: ctaLabel || null,
                email_cta_url: ctaUrl || null,
                include_whatsapp_button: includeWhatsappButton,
            });
            setSaveTplOpen(false);
            if (!res.ok) {
                setFeedback({ type: 'error', text: res.error });
                return;
            }
            onTemplatesChange?.(res.templates);
            setNewTplName('');
            setFeedback({ type: 'ok', text: `Plantilla Email "${res.template.name}" guardada.` });
        });
    };

    useEffect(() => {
        if (senders.length > 0 && !senders.some((s) => s.id === senderId)) {
            setSenderId(defaultSenderId);
        }
    }, [senders, senderId, defaultSenderId]);

    useEffect(() => {
        let cancelled = false;
        const timer = setTimeout(() => {
            previewCampaignHtmlAction({
                title,
                subtitle,
                bodyText,
                heroImageUrl,
                ctaLabel,
                ctaUrl,
                includeWhatsappButton,
            }).then((res) => {
                if (!cancelled && res.ok) setPreviewHtml(res.html);
            });
        }, 250);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [title, subtitle, bodyText, heroImageUrl, ctaLabel, ctaUrl, includeWhatsappButton]);

    const toggleGroupId = (groupId: number) => {
        setSelectedGroupIds((prev) =>
            prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
        );
    };

    const selectedSegments = availableGroups.filter(
        (g) => g.mailrelayGroupId && selectedGroupIds.includes(g.mailrelayGroupId)
    );
    const estimatedRecipients = selectedSegments.reduce(
        (acc, s) => acc + (s.mailrelayCount ?? s.supabaseCount ?? 0),
        0
    );

    const loadExistingDraft = (draft: MailrelayCampaign) => {
        setCampaignId(draft.id);
        setSubject(draft.subject || '');
        setPreviewText(draft.preview_text || '');
        if (draft.sender_id) setSenderId(draft.sender_id);
        setReplyTo(draft.reply_to || defaultReplyTo);
        const allowedIds = new Set(
            availableGroups
                .map((g) => g.mailrelayGroupId)
                .filter((id): id is number => id !== null)
        );
        setSelectedGroupIds((draft.group_ids || []).filter((id) => allowedIds.has(id)));
        setFeedback({
            type: 'ok',
            text: `Borrador #${draft.id} cargado en la cabecera. Ajusta el contenido de la plantilla y vuelve a guardar para actualizar su HTML.`,
        });
    };

    const handleSaveDraft = () => {
        setFeedback(null);
        startTransition(async () => {
            const res = await saveCampaignDraftAction({
                campaignId,
                subject,
                previewText,
                senderId,
                replyTo,
                groupIds: selectedGroupIds,
                title,
                subtitle,
                bodyText,
                heroImageUrl,
                ctaLabel,
                ctaUrl,
                includeWhatsappButton,
            });
            if (!res.ok) {
                setFeedback({ type: 'error', text: res.error });
                return;
            }
            setCampaignId(res.campaign.id);
            setFeedback({
                type: 'ok',
                text: `Borrador guardado en Mailrelay (ID #${res.campaign.id}). Ya puedes enviar un correo de prueba.`,
            });
            onCampaignSaved();
        });
    };

    const handleSendTest = () => {
        setFeedback(null);
        startTransition(async () => {
            let activeId = campaignId;
            if (!activeId) {
                const saveRes = await saveCampaignDraftAction({
                    campaignId: null,
                    subject,
                    previewText,
                    senderId,
                    replyTo,
                    groupIds: selectedGroupIds,
                    title,
                    subtitle,
                    bodyText,
                    heroImageUrl,
                    ctaLabel,
                    ctaUrl,
                    includeWhatsappButton,
                });
                if (!saveRes.ok) {
                    setFeedback({ type: 'error', text: saveRes.error });
                    return;
                }
                activeId = saveRes.campaign.id;
                setCampaignId(activeId);
                onCampaignSaved();
            }

            const testRes = await sendCampaignTestAction({
                campaignId: activeId,
                testEmails,
            });
            if (!testRes.ok) {
                setFeedback({ type: 'error', text: testRes.error });
                return;
            }
            setFeedback({
                type: 'ok',
                text: `Correo de prueba enviado a: ${testRes.sentTo.join(', ')}. Revisa tu bandeja antes de enviar a los grupos.`,
            });
        });
    };

    const handleConfirmSend = () => {
        setFeedback(null);
        startTransition(async () => {
            const saveRes = await saveCampaignDraftAction({
                campaignId,
                subject,
                previewText,
                senderId,
                replyTo,
                groupIds: selectedGroupIds,
                title,
                subtitle,
                bodyText,
                heroImageUrl,
                ctaLabel,
                ctaUrl,
                includeWhatsappButton,
            });
            if (!saveRes.ok) {
                setConfirmModalOpen(false);
                setFeedback({ type: 'error', text: saveRes.error });
                return;
            }

            const activeId = saveRes.campaign.id;
            setCampaignId(activeId);

            const sendRes = await sendOrScheduleCampaignAction({
                campaignId: activeId,
                groupIds: selectedGroupIds,
                scheduledAtChile: sendMode === 'scheduled' ? scheduledAtChile : undefined,
            });

            setConfirmModalOpen(false);
            if (!sendRes.ok) {
                setFeedback({ type: 'error', text: sendRes.error });
                return;
            }

            setFeedback({
                type: 'ok',
                text:
                    sendMode === 'scheduled'
                        ? `Campaña programada correctamente (ID envío #${sendRes.sentCampaign.id}).`
                        : `Campaña enviada a Mailrelay (ID envío #${sendRes.sentCampaign.id}).`,
            });
            setCampaignId(null);
            onCampaignSent();
        });
    };

    if (availableGroups.length === 0) {
        return (
            <div className="bg-admin-surface border border-admin-border rounded-2xl p-6 text-center space-y-3">
                <Users size={28} className="text-primary mx-auto" />
                <h3 className="text-base font-bold text-admin-fg">
                    Primero sincroniza al menos una audiencia COT
                </h3>
                <p className="text-sm text-admin-fg-secondary max-w-md mx-auto">
                    Para proteger la reputación de tu dominio, las campañas solo se envían a los
                    grupos propios sincronizados desde Supabase.
                </p>
                <button
                    type="button"
                    onClick={onGoToAudiences}
                    className="px-4 py-2.5 rounded-xl bg-primary text-slate-950 font-bold text-sm cursor-pointer border-none hover:opacity-90 transition-opacity"
                >
                    Ir a Audiencias y sincronizar
                </button>
            </div>
        );
    }

    return (
        <div className="space-y-4">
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

            {draftCampaigns.length > 0 && (
                <div className="bg-admin-surface border border-admin-border rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-admin-fg-secondary">
                        <span className="font-bold text-admin-fg">Borradores en Mailrelay:</span>{' '}
                        puedes retomar uno existente o crear uno nuevo desde cero.
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {draftCampaigns.slice(0, 4).map((d) => (
                            <button
                                key={d.id}
                                type="button"
                                onClick={() => loadExistingDraft(d)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                                    campaignId === d.id
                                        ? 'bg-primary/15 border-primary text-primary'
                                        : 'bg-admin-elevated border-admin-border text-admin-fg-secondary hover:border-admin-border-strong'
                                }`}
                            >
                                #{d.id} · {d.subject.slice(0, 28)}
                            </button>
                        ))}
                        {campaignId && (
                            <button
                                type="button"
                                onClick={() => setCampaignId(null)}
                                className="px-2.5 py-1.5 rounded-lg text-xs text-admin-fg-secondary hover:text-admin-fg bg-transparent border border-admin-border cursor-pointer"
                            >
                                Nuevo borrador
                            </button>
                        )}
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                {/* Columna Izquierda: Formulario */}
                <div className="xl:col-span-6 space-y-4">
                    {/* Paso 1: Datos de envío */}
                    <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-bold text-admin-fg flex items-center gap-2">
                                <Mail size={16} className="text-primary" /> 1. Asunto y Destinatarios
                            </h3>
                            <div className="flex flex-wrap items-center gap-2">
                                {emailTemplates.length > 0 && (
                                    <select
                                        defaultValue=""
                                        onChange={(e) => {
                                            const found = emailTemplates.find(
                                                (t) => t.id === e.target.value
                                            );
                                            if (found) applyEmailTemplate(found);
                                        }}
                                        className="px-2.5 py-1 rounded-lg bg-admin-elevated border border-admin-border text-xs text-admin-fg outline-none"
                                    >
                                        <option value="">Cargar plantilla...</option>
                                        {emailTemplates.map((t) => (
                                            <option key={t.id} value={t.id}>
                                                {t.name} ({t.channel === 'both' ? 'Email+WA' : 'Email'})
                                            </option>
                                        ))}
                                    </select>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setSaveTplOpen(true)}
                                    className="px-2.5 py-1 rounded-lg bg-admin-elevated hover:bg-admin-elevated border border-admin-border text-[11px] font-bold text-admin-fg-secondary cursor-pointer flex items-center gap-1"
                                >
                                    <Save size={12} /> Guardar plantilla
                                </button>
                                {campaignId && (
                                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-primary/15 text-primary">
                                        Borrador #{campaignId}
                                    </span>
                                )}
                            </div>
                        </div>

                        <div className="space-y-3">
                            <div>
                                <label className="block text-xs font-semibold text-admin-fg-secondary mb-1">
                                    Asunto del correo *
                                </label>
                                <input
                                    type="text"
                                    value={subject}
                                    onChange={(e) => setSubject(e.target.value)}
                                    placeholder="Ej: ¡Celebra con Cocktails on Tap este verano!"
                                    className="w-full px-3.5 py-2.5 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none focus:border-primary"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-admin-fg-secondary mb-1">
                                    Texto de vista previa (opcional)
                                </label>
                                <input
                                    type="text"
                                    value={previewText}
                                    onChange={(e) => setPreviewText(e.target.value)}
                                    placeholder="Frase corta que aparece junto al asunto en Gmail..."
                                    className="w-full px-3.5 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none focus:border-primary"
                                />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-semibold text-admin-fg-secondary mb-1">
                                        Remitente
                                    </label>
                                    <select
                                        value={senderId}
                                        onChange={(e) => setSenderId(Number(e.target.value))}
                                        className="w-full px-3 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none"
                                    >
                                        {senders.map((s) => (
                                            <option key={s.id} value={s.id}>
                                                {s.from_name} ({s.email})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-admin-fg-secondary mb-1">
                                        Responder a (Reply-To)
                                    </label>
                                    <input
                                        type="email"
                                        value={replyTo}
                                        onChange={(e) => setReplyTo(e.target.value)}
                                        className="w-full px-3 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-admin-fg-secondary mb-2">
                                    Grupos propios COT (listas externas bloqueadas por seguridad)
                                </label>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {availableGroups.map((g) => {
                                        const gid = g.mailrelayGroupId!;
                                        const checked = selectedGroupIds.includes(gid);
                                        return (
                                            <button
                                                key={g.key}
                                                type="button"
                                                onClick={() => toggleGroupId(gid)}
                                                className={`text-left px-3 py-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                                                    checked
                                                        ? 'bg-admin-accent-soft border-primary text-admin-fg'
                                                        : 'bg-admin-elevated border-admin-border text-admin-fg-secondary hover:border-admin-border'
                                                }`}
                                            >
                                                <div className="min-w-0">
                                                    <div className="text-xs font-bold truncate">
                                                        {g.groupName}
                                                    </div>
                                                    <div className="text-[11px] text-admin-fg-secondary">
                                                        {g.mailrelayCount ?? g.supabaseCount} en
                                                        Mailrelay
                                                    </div>
                                                </div>
                                                <div
                                                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                                        checked
                                                            ? 'bg-primary border-primary text-slate-950'
                                                            : 'border-admin-border-strong'
                                                    }`}
                                                >
                                                    {checked && <CheckCircle2 size={12} />}
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Paso 2: Contenido */}
                    <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-3">
                        <h3 className="text-sm font-bold text-admin-fg flex items-center gap-2">
                            <Sparkles size={16} className="text-primary" /> 2. Contenido del Boletín
                        </h3>

                        <div>
                            <label className="block text-xs font-semibold text-admin-fg-secondary mb-1">
                                Título principal *
                            </label>
                            <input
                                type="text"
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                className="w-full px-3.5 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none focus:border-primary"
                            />
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-admin-fg-secondary mb-1">
                                Subtítulo (opcional)
                            </label>
                            <input
                                type="text"
                                value={subtitle}
                                onChange={(e) => setSubtitle(e.target.value)}
                                className="w-full px-3.5 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none focus:border-primary"
                            />
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-admin-fg-secondary mb-1">
                                URL de imagen destacada (opcional)
                            </label>
                            <input
                                type="url"
                                value={heroImageUrl}
                                onChange={(e) => setHeroImageUrl(e.target.value)}
                                placeholder="https://cocktailsontap.cl/assets/..."
                                className="w-full px-3.5 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none focus:border-primary"
                            />
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-admin-fg-secondary mb-1">
                                Texto del correo (usa líneas con &quot;- &quot; para viñetas y **negrita**)
                            </label>
                            <textarea
                                rows={7}
                                value={bodyText}
                                onChange={(e) => setBodyText(e.target.value)}
                                className="w-full px-3.5 py-2.5 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none focus:border-primary font-sans"
                            />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-semibold text-admin-fg-secondary mb-1">
                                    Texto del botón principal
                                </label>
                                <input
                                    type="text"
                                    value={ctaLabel}
                                    onChange={(e) => setCtaLabel(e.target.value)}
                                    className="w-full px-3 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-admin-fg-secondary mb-1">
                                    Destino del botón
                                </label>
                                <div className="flex gap-1.5 mb-1.5">
                                    <button
                                        type="button"
                                        onClick={() => setCtaUrl(`${siteUrl}/eventos`)}
                                        className="px-2 py-0.5 rounded bg-admin-elevated hover:bg-admin-elevated text-[11px] text-admin-fg-secondary border border-admin-border cursor-pointer"
                                    >
                                        /eventos
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setCtaUrl(`${siteUrl}/barriles`)}
                                        className="px-2 py-0.5 rounded bg-admin-elevated hover:bg-admin-elevated text-[11px] text-admin-fg-secondary border border-admin-border cursor-pointer"
                                    >
                                        /barriles
                                    </button>
                                </div>
                                <input
                                    type="url"
                                    value={ctaUrl}
                                    onChange={(e) => setCtaUrl(e.target.value)}
                                    className="w-full px-3 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none"
                                />
                            </div>
                        </div>

                        <label className="flex items-center gap-2 text-xs text-admin-fg-secondary cursor-pointer pt-1">
                            <input
                                type="checkbox"
                                checked={includeWhatsappButton}
                                onChange={(e) => setIncludeWhatsappButton(e.target.checked)}
                            />
                            Incluir bloque con botón de WhatsApp al final del correo
                        </label>
                    </div>

                    {/* Paso 3: Prueba y Envío */}
                    <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-4">
                        <h3 className="text-sm font-bold text-admin-fg flex items-center gap-2">
                            <Send size={16} className="text-primary" /> 3. Prueba y Envío Seguro
                        </h3>

                        <div className="flex flex-col sm:flex-row gap-2">
                            <input
                                type="text"
                                value={testEmails}
                                onChange={(e) => setTestEmails(e.target.value)}
                                placeholder="Correo(s) de prueba separados por coma"
                                className="flex-1 px-3.5 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none"
                            />
                            <button
                                type="button"
                                disabled={isPending}
                                onClick={handleSendTest}
                                className="px-4 py-2 rounded-xl bg-admin-elevated hover:bg-admin-elevated text-admin-fg text-xs font-bold border border-admin-border cursor-pointer flex items-center justify-center gap-2 shrink-0 disabled:opacity-50"
                            >
                                {isPending ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />}
                                Enviar prueba
                            </button>
                        </div>

                        <div className="pt-2 border-t border-admin-border flex flex-wrap items-center justify-between gap-3">
                            <button
                                type="button"
                                disabled={isPending}
                                onClick={handleSaveDraft}
                                className="px-4 py-2.5 rounded-xl bg-admin-elevated hover:bg-admin-muted text-admin-fg text-xs font-bold border border-admin-border cursor-pointer flex items-center gap-2 disabled:opacity-50"
                            >
                                {isPending ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                                Guardar borrador
                            </button>

                            <div className="flex flex-wrap items-center gap-2">
                                <select
                                    value={sendMode}
                                    onChange={(e) => setSendMode(e.target.value as 'now' | 'scheduled')}
                                    className="px-3 py-2.5 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-xs outline-none"
                                >
                                    <option value="now">Enviar ahora</option>
                                    <option value="scheduled">Programar envío (Hora Chile)</option>
                                </select>

                                {sendMode === 'scheduled' && (
                                    <input
                                        type="datetime-local"
                                        value={scheduledAtChile}
                                        onChange={(e) => setScheduledAtChile(e.target.value)}
                                        className="px-3 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-xs outline-none"
                                    />
                                )}

                                <button
                                    type="button"
                                    disabled={
                                        isPending ||
                                        selectedGroupIds.length === 0 ||
                                        !subject.trim() ||
                                        (sendMode === 'scheduled' && !scheduledAtChile)
                                    }
                                    onClick={() => setConfirmModalOpen(true)}
                                    className="px-4 py-2.5 rounded-xl bg-primary text-slate-950 font-black text-xs cursor-pointer border-none hover:opacity-90 flex items-center gap-2 disabled:opacity-40"
                                >
                                    {sendMode === 'scheduled' ? (
                                        <CalendarClock size={14} />
                                    ) : (
                                        <Send size={14} />
                                    )}
                                    {sendMode === 'scheduled' ? 'Programar campaña' : 'Enviar campaña'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Columna Derecha: Vista Previa en Vivo */}
                <div className="xl:col-span-6">
                    <div className="bg-admin-surface border border-admin-border rounded-2xl overflow-hidden sticky top-6">
                        <div className="px-4 py-3 border-b border-admin-border flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs font-bold text-admin-fg">
                                <Eye size={15} className="text-primary" /> Vista previa del correo
                            </div>
                            <div className="flex items-center gap-1 bg-admin-elevated p-1 rounded-lg border border-admin-border">
                                <button
                                    type="button"
                                    onClick={() => setPreviewMode('desktop')}
                                    className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer border-none flex items-center gap-1 ${
                                        previewMode === 'desktop'
                                            ? 'bg-primary text-slate-950'
                                            : 'bg-transparent text-admin-fg-secondary hover:text-admin-fg'
                                    }`}
                                >
                                    <Monitor size={13} /> Escritorio
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setPreviewMode('mobile')}
                                    className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer border-none flex items-center gap-1 ${
                                        previewMode === 'mobile'
                                            ? 'bg-primary text-slate-950'
                                            : 'bg-transparent text-admin-fg-secondary hover:text-admin-fg'
                                    }`}
                                >
                                    <Smartphone size={13} /> Móvil
                                </button>
                            </div>
                        </div>

                        <div className="p-4 bg-admin-elevated flex justify-center">
                            <div
                                className={`transition-all duration-200 bg-white rounded-xl overflow-hidden shadow-xl ${
                                    previewMode === 'mobile' ? 'w-[375px]' : 'w-full'
                                }`}
                            >
                                <iframe
                                    title="Vista previa campaña Mailrelay"
                                    srcDoc={previewHtml}
                                    sandbox=""
                                    className="w-full h-[680px] border-0 bg-white"
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Modal de Confirmación de Envío */}
            {saveTplOpen && (
                <div className="fixed inset-0 z-70 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-admin-surface border border-admin-border rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
                        <h4 className="text-sm font-black text-admin-fg">
                            Guardar como plantilla Email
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
                                onClick={() => setSaveTplOpen(false)}
                                className="px-3 py-1.5 rounded-lg bg-admin-elevated text-admin-fg-secondary text-xs font-bold border border-admin-border cursor-pointer"
                            >
                                Cancelar
                            </button>
                            <button
                                type="button"
                                disabled={isPending || !newTplName.trim()}
                                onClick={handleSaveAsEmailTemplate}
                                className="px-3 py-1.5 rounded-lg bg-primary text-slate-950 text-xs font-black border-none cursor-pointer"
                            >
                                Guardar
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {confirmModalOpen && (
                <div className="fixed inset-0 z-70 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-admin-surface border border-admin-border rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
                        <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                                <div className="p-2 rounded-xl bg-amber-500/15 text-amber-700 admin-dark:text-amber-300">
                                    <AlertTriangle size={20} />
                                </div>
                                <h4 className="text-base font-black text-admin-fg">
                                    {sendMode === 'scheduled'
                                        ? 'Confirmar programación'
                                        : 'Confirmar envío masivo'}
                                </h4>
                            </div>
                            <button
                                type="button"
                                onClick={() => setConfirmModalOpen(false)}
                                className="text-admin-muted hover:text-admin-fg bg-transparent border-none cursor-pointer"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="space-y-2 text-sm text-admin-fg-secondary bg-admin-elevated border border-admin-border rounded-xl p-4">
                            <div>
                                <span className="text-admin-muted">Asunto:</span>{' '}
                                <strong className="text-admin-fg">{subject}</strong>
                            </div>
                            <div>
                                <span className="text-admin-muted">Audiencias:</span>{' '}
                                <strong className="text-admin-fg">
                                    {selectedSegments.map((s) => s.groupName).join(', ')}
                                </strong>
                            </div>
                            <div>
                                <span className="text-admin-muted">Destinatarios aprox.:</span>{' '}
                                <strong className="text-primary">{estimatedRecipients}</strong>{' '}
                                <span className="text-xs text-admin-muted">
                                    (Mailrelay deduplica repetidos y omite bajas/rebotes)
                                </span>
                            </div>
                            {sendMode === 'scheduled' && (
                                <div>
                                    <span className="text-admin-muted">Programado (Chile):</span>{' '}
                                    <strong className="text-admin-fg">{scheduledAtChile.replace('T', ' ')}</strong>
                                </div>
                            )}
                        </div>

                        <div className="flex justify-end gap-2 pt-2">
                            <button
                                type="button"
                                onClick={() => setConfirmModalOpen(false)}
                                className="px-4 py-2 rounded-xl bg-admin-elevated hover:bg-admin-elevated text-admin-fg-secondary text-xs font-bold border border-admin-border cursor-pointer"
                            >
                                Cancelar
                            </button>
                            <button
                                type="button"
                                disabled={isPending}
                                onClick={handleConfirmSend}
                                className="px-4 py-2 rounded-xl bg-primary text-slate-950 text-xs font-black border-none cursor-pointer flex items-center gap-2 disabled:opacity-50"
                            >
                                {isPending && <Loader2 size={14} className="animate-spin" />}
                                Sí, {sendMode === 'scheduled' ? 'programar ahora' : 'enviar ahora'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
