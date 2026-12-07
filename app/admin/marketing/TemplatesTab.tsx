'use client';

import { useState, useTransition } from 'react';
import {
    AlertTriangle,
    CheckCircle2,
    FileText,
    Loader2,
    Mail,
    Plus,
    Save,
    Trash2,
    Upload,
    X,
} from 'lucide-react';
import { WhatsappIcon } from '@/components/shared/icons';
import type {
    MarketingTemplate,
    MarketingTemplateChannel,
} from '@/lib/services/marketingWhatsappService';
import {
    deleteMarketingTemplateAction,
    saveMarketingTemplateAction,
    uploadMarketingImageAction,
} from '@/app/actions/admin/marketingActions';

interface Props {
    templates: MarketingTemplate[];
    channelFilter: 'email' | 'whatsapp';
    siteUrl: string;
    onTemplatesChange: (next: MarketingTemplate[]) => void;
    onUseTemplate: (tpl: MarketingTemplate) => void;
}

const CHANNEL_BADGE: Record<MarketingTemplateChannel, { label: string; cls: string }> = {
    email: { label: 'Solo Email', cls: 'bg-sky-500/15 text-sky-700 admin-dark:text-sky-300' },
    whatsapp: { label: 'Solo WhatsApp', cls: 'bg-emerald-500/15 text-emerald-700 admin-dark:text-emerald-300' },
    both: { label: 'Email + WhatsApp', cls: 'bg-primary/15 text-primary' },
};

export default function TemplatesTab({
    templates,
    channelFilter,
    siteUrl,
    onTemplatesChange,
    onUseTemplate,
}: Props) {
    const [editingId, setEditingId] = useState<string | null>(null);
    const [showAllChannels, setShowAllChannels] = useState(true);

    const [name, setName] = useState('');
    const [channel, setChannel] = useState<MarketingTemplateChannel>(channelFilter);
    const [subject, setSubject] = useState('');
    const [previewText, setPreviewText] = useState('');
    const [emailTitle, setEmailTitle] = useState('');
    const [emailSubtitle, setEmailSubtitle] = useState('');
    const [emailBody, setEmailBody] = useState('');
    const [emailHeroUrl, setEmailHeroUrl] = useState('');
    const [emailCtaLabel, setEmailCtaLabel] = useState('Cotizar mi evento');
    const [emailCtaUrl, setEmailCtaUrl] = useState(`${siteUrl}/eventos`);
    const [includeWaBtn, setIncludeWaBtn] = useState(true);
    const [waBody, setWaBody] = useState(
        'Hola {{nombre}}, te saludamos de Cocktails on Tap. Queremos contarte sobre...'
    );
    const [waMediaUrl, setWaMediaUrl] = useState('');
    const [uploadingImg, setUploadingImg] = useState(false);

    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
    const [isPending, startTransition] = useTransition();

    const resetForm = (defaultChan: MarketingTemplateChannel = channelFilter) => {
        setEditingId(null);
        setName('');
        setChannel(defaultChan);
        setSubject('');
        setPreviewText('');
        setEmailTitle('');
        setEmailSubtitle('');
        setEmailBody('');
        setEmailHeroUrl('');
        setEmailCtaLabel('Cotizar mi evento');
        setEmailCtaUrl(`${siteUrl}/eventos`);
        setIncludeWaBtn(true);
        setWaBody('Hola {{nombre}}, te saludamos de Cocktails on Tap. Queremos contarte sobre...');
        setWaMediaUrl('');
    };

    const startEdit = (t: MarketingTemplate) => {
        setEditingId(t.id);
        setName(t.name);
        setChannel(t.channel);
        setSubject(t.subject || '');
        setPreviewText(t.preview_text || '');
        setEmailTitle(t.email_title || '');
        setEmailSubtitle(t.email_subtitle || '');
        setEmailBody(t.email_body || '');
        setEmailHeroUrl(t.email_hero_url || '');
        setEmailCtaLabel(t.email_cta_label || 'Cotizar mi evento');
        setEmailCtaUrl(t.email_cta_url || `${siteUrl}/eventos`);
        setIncludeWaBtn(t.include_whatsapp_button);
        setWaBody(t.wa_body || '');
        setWaMediaUrl(t.wa_media_url || '');
    };

    const handleUploadWaImage = async (file: File | undefined) => {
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
                setWaMediaUrl(res.url);
                setFeedback({ type: 'ok', text: 'Imagen subida correctamente.' });
            }
        } finally {
            setUploadingImg(false);
        }
    };

    const handleSave = () => {
        setFeedback(null);
        startTransition(async () => {
            const res = await saveMarketingTemplateAction({
                id: editingId,
                name,
                channel,
                subject: channel !== 'whatsapp' ? subject : null,
                preview_text: channel !== 'whatsapp' ? previewText : null,
                email_title: channel !== 'whatsapp' ? emailTitle : null,
                email_subtitle: channel !== 'whatsapp' ? emailSubtitle : null,
                email_body: channel !== 'whatsapp' ? emailBody : null,
                email_hero_url: channel !== 'whatsapp' ? emailHeroUrl : null,
                email_cta_label: channel !== 'whatsapp' ? emailCtaLabel : null,
                email_cta_url: channel !== 'whatsapp' ? emailCtaUrl : null,
                include_whatsapp_button: includeWaBtn,
                wa_body: channel !== 'email' ? waBody : null,
                wa_media_url: channel !== 'email' ? waMediaUrl || null : null,
            });
            if (!res.ok) {
                setFeedback({ type: 'error', text: res.error });
                return;
            }
            onTemplatesChange(res.templates);
            setFeedback({
                type: 'ok',
                text: editingId ? 'Plantilla actualizada.' : 'Plantilla guardada.',
            });
            resetForm(channel);
        });
    };

    const handleDelete = (id: string) => {
        setFeedback(null);
        startTransition(async () => {
            const res = await deleteMarketingTemplateAction(id);
            if (!res.ok) {
                setFeedback({ type: 'error', text: res.error });
                return;
            }
            onTemplatesChange(res.templates);
            if (editingId === id) resetForm();
            setFeedback({ type: 'ok', text: 'Plantilla eliminada.' });
        });
    };

    const visibleTemplates = showAllChannels
        ? templates
        : templates.filter((t) => t.channel === channelFilter || t.channel === 'both');

    const includesEmail = channel === 'email' || channel === 'both';
    const includesWa = channel === 'whatsapp' || channel === 'both';

    return (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Lista de plantillas guardadas */}
            <div className="xl:col-span-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-admin-fg flex items-center gap-2">
                        <FileText size={17} className="text-primary" />
                        Plantillas guardadas ({visibleTemplates.length})
                    </h2>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => setShowAllChannels((p) => !p)}
                            className="px-2.5 py-1 rounded-lg bg-admin-elevated border border-admin-border text-[11px] text-admin-fg-secondary cursor-pointer"
                        >
                            {showAllChannels ? 'Todas' : `Solo ${channelFilter === 'email' ? 'Email' : 'WhatsApp'}`}
                        </button>
                        <button
                            type="button"
                            onClick={() => resetForm(channelFilter)}
                            className="px-2.5 py-1 rounded-lg bg-primary/15 border border-primary/30 text-primary text-[11px] font-bold cursor-pointer flex items-center gap-1"
                        >
                            <Plus size={12} /> Nueva
                        </button>
                    </div>
                </div>

                {visibleTemplates.length === 0 ? (
                    <div className="bg-admin-surface border border-admin-border rounded-2xl p-6 text-center text-sm text-admin-muted">
                        Aún no tienes plantillas guardadas. Crea la primera a la derecha.
                    </div>
                ) : (
                    <div className="space-y-2.5">
                        {visibleTemplates.map((t) => {
                            const badge = CHANNEL_BADGE[t.channel];
                            const compatible = t.channel === channelFilter || t.channel === 'both';
                            return (
                                <div
                                    key={t.id}
                                    className={`bg-admin-surface border rounded-2xl p-4 space-y-2.5 ${
                                        editingId === t.id
                                            ? 'border-primary'
                                            : 'border-admin-border'
                                    }`}
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <div className="text-sm font-bold text-admin-fg">
                                                {t.name}
                                            </div>
                                            <span
                                                className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${badge.cls}`}
                                            >
                                                {badge.label}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            {compatible && (
                                                <button
                                                    type="button"
                                                    onClick={() => onUseTemplate(t)}
                                                    className="px-2.5 py-1 rounded-lg bg-primary text-slate-950 text-[11px] font-black border-none cursor-pointer"
                                                >
                                                    Usar
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => startEdit(t)}
                                                className="px-2.5 py-1 rounded-lg bg-admin-elevated text-admin-fg text-[11px] font-semibold border-none cursor-pointer"
                                            >
                                                Editar
                                            </button>
                                            <button
                                                type="button"
                                                disabled={isPending}
                                                onClick={() => handleDelete(t.id)}
                                                aria-label="Eliminar plantilla"
                                                className="p-1.5 rounded-lg bg-red-500/10 text-rose-700 admin-dark:text-rose-300 hover:bg-red-500/20 border-none cursor-pointer"
                                            >
                                                <Trash2 size={13} />
                                            </button>
                                        </div>
                                    </div>
                                    {t.subject && (
                                        <div className="text-xs text-admin-fg-secondary truncate">
                                            Asunto: {t.subject}
                                        </div>
                                    )}
                                    {t.wa_body && (
                                        <div className="text-xs text-admin-fg-secondary line-clamp-2">
                                            WA: {t.wa_body}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Editor de Plantilla */}
            <div className="xl:col-span-7 bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-4">
                <h3 className="text-sm font-bold text-admin-fg">
                    {editingId ? 'Editar plantilla' : 'Crear nueva plantilla'}
                </h3>

                {feedback && (
                    <div
                        className={`rounded-xl border px-4 py-2.5 text-xs flex items-center gap-2 ${
                            feedback.type === 'ok'
                                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 admin-dark:text-emerald-300'
                                : 'bg-red-500/10 border-red-500/30 text-rose-700 admin-dark:text-rose-300'
                        }`}
                    >
                        {feedback.type === 'ok' ? (
                            <CheckCircle2 size={15} />
                        ) : (
                            <AlertTriangle size={15} />
                        )}
                        {feedback.text}
                    </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label className="block text-xs font-semibold text-admin-fg-secondary mb-1">
                            Nombre de la plantilla *
                        </label>
                        <input
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Ej: Promo Año Nuevo / Reactivación"
                            className="w-full px-3.5 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none"
                        />
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-admin-fg-secondary mb-1">
                            Canal de la plantilla
                        </label>
                        <select
                            value={channel}
                            onChange={(e) =>
                                setChannel(e.target.value as MarketingTemplateChannel)
                            }
                            className="w-full px-3.5 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none"
                        >
                            <option value="email">Solo Email (Mailrelay)</option>
                            <option value="whatsapp">Solo WhatsApp</option>
                            <option value="both">Ambos canales (Email + WhatsApp)</option>
                        </select>
                    </div>
                </div>

                {includesEmail && (
                    <div className="space-y-3 pt-3 border-t border-admin-border">
                        <div className="text-xs font-bold text-sky-700 admin-dark:text-sky-300 flex items-center gap-1.5">
                            <Mail size={14} /> Contenido para Email
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <input
                                type="text"
                                value={subject}
                                onChange={(e) => setSubject(e.target.value)}
                                placeholder="Asunto del correo"
                                className="px-3 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-xs outline-none"
                            />
                            <input
                                type="text"
                                value={previewText}
                                onChange={(e) => setPreviewText(e.target.value)}
                                placeholder="Texto de vista previa"
                                className="px-3 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-xs outline-none"
                            />
                        </div>
                        <input
                            type="text"
                            value={emailTitle}
                            onChange={(e) => setEmailTitle(e.target.value)}
                            placeholder="Título dentro del correo"
                            className="w-full px-3 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-xs outline-none"
                        />
                        <input
                            type="text"
                            value={emailSubtitle}
                            onChange={(e) => setEmailSubtitle(e.target.value)}
                            placeholder="Subtítulo (opcional)"
                            className="w-full px-3 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-xs outline-none"
                        />
                        <textarea
                            rows={4}
                            value={emailBody}
                            onChange={(e) => setEmailBody(e.target.value)}
                            placeholder="Texto del correo (párrafos y viñetas con '- ')"
                            className="w-full px-3 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-xs outline-none"
                        />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <input
                                type="text"
                                value={emailCtaLabel}
                                onChange={(e) => setEmailCtaLabel(e.target.value)}
                                placeholder="Texto botón CTA"
                                className="px-3 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-xs outline-none"
                            />
                            <input
                                type="url"
                                value={emailCtaUrl}
                                onChange={(e) => setEmailCtaUrl(e.target.value)}
                                placeholder="URL botón CTA"
                                className="px-3 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-xs outline-none"
                            />
                        </div>
                    </div>
                )}

                {includesWa && (
                    <div className="space-y-2 pt-3 border-t border-admin-border">
                        <div className="text-xs font-bold text-emerald-700 admin-dark:text-emerald-300 flex items-center gap-1.5">
                            <WhatsappIcon className="w-3.5 h-3.5" /> Mensaje para WhatsApp
                        </div>
                        <textarea
                            rows={4}
                            value={waBody}
                            onChange={(e) => setWaBody(e.target.value)}
                            placeholder="Usa {{nombre}} para personalizar cada mensaje..."
                            className="w-full px-3 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-xs outline-none"
                        />
                        <p className="text-[11px] text-admin-muted">
                            Variables disponibles: <code>{'{{nombre}}'}</code> (primer nombre) y{' '}
                            <code>{'{{nombre_completo}}'}</code>.
                        </p>
                        <div className="space-y-2 pt-2">
                            <label className="block text-[11px] font-semibold text-admin-fg-secondary">
                                Imagen adjunta opcional (JPG/PNG/WebP máx. 4 MB o URL)
                            </label>
                            <div className="flex flex-wrap items-center gap-2">
                                <input
                                    type="url"
                                    value={waMediaUrl}
                                    onChange={(e) => setWaMediaUrl(e.target.value)}
                                    placeholder="https://..."
                                    className="flex-1 min-w-[180px] px-3 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-xs outline-none"
                                />
                                <label className="px-3 py-2 rounded-xl bg-admin-elevated hover:bg-admin-elevated text-admin-fg text-xs font-bold border border-admin-border cursor-pointer flex items-center gap-1.5">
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
                                            handleUploadWaImage(e.target.files?.[0]);
                                            e.target.value = '';
                                        }}
                                    />
                                </label>
                                {waMediaUrl && (
                                    <button
                                        type="button"
                                        onClick={() => setWaMediaUrl('')}
                                        className="p-2 rounded-xl bg-red-500/10 text-rose-700 admin-dark:text-rose-300 border-none cursor-pointer"
                                        title="Quitar imagen"
                                    >
                                        <X size={13} />
                                    </button>
                                )}
                            </div>
                            {waMediaUrl && (
                                <img
                                    src={waMediaUrl}
                                    alt="Vista previa WA"
                                    className="max-h-32 rounded-xl border border-admin-border object-cover"
                                />
                            )}
                        </div>
                    </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                    {editingId && (
                        <button
                            type="button"
                            onClick={() => resetForm()}
                            className="px-4 py-2 rounded-xl bg-admin-elevated text-admin-fg-secondary text-xs font-bold border border-admin-border cursor-pointer"
                        >
                            Cancelar edición
                        </button>
                    )}
                    <button
                        type="button"
                        disabled={isPending || !name.trim()}
                        onClick={handleSave}
                        className="px-4 py-2.5 rounded-xl bg-primary text-slate-950 font-black text-xs border-none cursor-pointer flex items-center gap-2 disabled:opacity-40"
                    >
                        {isPending ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                        {editingId ? 'Guardar cambios' : 'Guardar plantilla'}
                    </button>
                </div>
            </div>
        </div>
    );
}
