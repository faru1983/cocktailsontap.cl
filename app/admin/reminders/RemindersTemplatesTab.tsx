'use client';

import { useState } from 'react';
import PhoneInput from '@/components/ui/PhoneInput';
import NumberInput from '@/components/admin/ui/NumberInput';
import {
    Check,
    Edit2,
    Info,
    Mail,
    Send,
    TestTube,
    Trash2,
    X,
    Zap,
} from 'lucide-react';
import {
    CHANNEL_LABELS,
    TRIGGER_LABELS,
    type ReminderAutoChannel,
    type ReminderTrigger,
    type TemplateItem,
} from './remindersShared';

interface Props {
    templates: TemplateItem[];
    editingTemplate: Partial<TemplateItem> | null;
    isPending: boolean;
    onOpenEdit: (tpl?: Partial<TemplateItem>) => void;
    onCloseEdit: () => void;
    onSaveTemplate: (data: {
        id?: string;
        name: string;
        subject?: string;
        content: string;
        type: string;
        trigger: ReminderTrigger;
        auto_enabled: boolean;
        auto_channel: ReminderAutoChannel;
        days_before: number;
    }) => Promise<void>;
    onDeleteTemplate: (id: string) => void;
    onTestEmail: (email: string, tpl: { subject: string; content: string }) => Promise<void>;
    onTestWhatsappAgent: (phone: string, tpl: { content: string }) => Promise<void>;
    onToast: (msg: string, ok?: boolean) => void;
}

export default function RemindersTemplatesTab({
    templates,
    editingTemplate,
    isPending,
    onOpenEdit,
    onCloseEdit,
    onSaveTemplate,
    onDeleteTemplate,
    onTestEmail,
    onTestWhatsappAgent,
    onToast,
}: Props) {
    const [testModal, setTestModal] = useState<{ show: boolean; template: TemplateItem | null }>({
        show: false,
        template: null,
    });
    const [testInp, setTestInp] = useState({ email: '', phone: '' });
    const [isTesting, setIsTesting] = useState(false);

    const handleRunTest = async (mode: 'email' | 'wa_agent') => {
        if (!testModal.template) return;
        if (mode === 'email') {
            if (!testInp.email.trim()) return onToast('Ingresa un email', false);
            setIsTesting(true);
            try {
                await onTestEmail(testInp.email, {
                    subject: testModal.template.subject || 'Recordatorio de tu evento',
                    content: testModal.template.content,
                });
            } finally {
                setIsTesting(false);
            }
            return;
        }

        if (!testInp.phone.trim()) return onToast('Ingresa un teléfono', false);
        setIsTesting(true);
        try {
            await onTestWhatsappAgent(testInp.phone, {
                content: testModal.template.content,
            });
        } finally {
            setIsTesting(false);
        }
    };

    return (
        <div>
            <div className="bg-admin-surface rounded-2xl border border-admin-border p-6 mb-8 flex flex-col md:flex-row items-start md:items-center gap-6">
                <div className="p-4 bg-[#E2A049]/10 rounded-2xl text-admin-accent">
                    <Info size={26} />
                </div>
                <div className="flex-1">
                    <h3 className="text-admin-fg font-black text-lg mb-1">Variables y automatización</h3>
                    <p className="text-admin-fg-secondary text-sm leading-relaxed">
                        Usa{' '}
                        <code className="px-1.5 py-0.5 bg-admin-elevated/70 rounded text-admin-accent text-xs">
                            {'{nombre}'}
                        </code>{' '}
                        <code className="px-1.5 py-0.5 bg-admin-elevated/70 rounded text-admin-accent text-xs">
                            {'{apellido}'}
                        </code>{' '}
                        <code className="px-1.5 py-0.5 bg-admin-elevated/70 rounded text-admin-accent text-xs">
                            {'{fecha}'}
                        </code>{' '}
                        <code className="px-1.5 py-0.5 bg-admin-elevated/70 rounded text-admin-accent text-xs">
                            {'{total}'}
                        </code>{' '}
                        <code className="px-1.5 py-0.5 bg-admin-elevated/70 rounded text-admin-accent text-xs">
                            {'{link}'}
                        </code>{' '}
                        <code className="px-1.5 py-0.5 bg-admin-elevated/70 rounded text-admin-accent text-xs">
                            {'{whatsapp}'}
                        </code>{' '}
                        y negrita con{' '}
                        <code className="px-1.5 py-0.5 bg-admin-elevated/70 rounded text-admin-accent text-xs">
                            {'**texto**'}
                        </code>{' '}
                        (email y WhatsApp). Las plantillas con envío automático activo se despachan a
                        diario por el canal configurado (Email, WhatsApp o Ambos).
                    </p>
                </div>
            </div>

            {templates.length === 0 ? (
                <div className="text-center py-16 text-admin-muted text-sm">
                    No hay plantillas. Crea la primera.
                </div>
            ) : (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                    {templates.map((t) => {
                        const effectiveCh: ReminderAutoChannel =
                            t.auto_channel === 'whatsapp' || t.auto_channel === 'both'
                                ? t.auto_channel
                                : t.type === 'whatsapp' || t.type === 'both'
                                  ? t.type
                                  : 'email';
                        return (
                            <div
                                key={t.id}
                                className="bg-admin-surface rounded-2xl border border-admin-border p-6 flex flex-col gap-4"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2 mb-2">
                                            <span
                                                className={`w-2 h-2 rounded-full ${
                                                    effectiveCh === 'both'
                                                        ? 'bg-amber-400'
                                                        : effectiveCh === 'email'
                                                          ? 'bg-sky-400'
                                                          : 'bg-emerald-400'
                                                }`}
                                            />
                                            <span className="text-[10px] text-admin-fg-secondary font-black uppercase tracking-widest">
                                                {CHANNEL_LABELS[effectiveCh]}
                                            </span>
                                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-admin-elevated text-admin-fg-secondary font-bold">
                                                {TRIGGER_LABELS[(t.trigger as ReminderTrigger) || 'draft_event']}
                                            </span>
                                            {t.auto_enabled ? (
                                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 admin-dark:text-emerald-300 font-bold flex items-center gap-1">
                                                    <Zap size={10} /> Auto {t.days_before ?? 0}d
                                                </span>
                                            ) : (
                                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-admin-elevated text-admin-muted font-bold">
                                                    Solo manual
                                                </span>
                                            )}
                                        </div>
                                        <h3 className="text-admin-fg font-black text-lg">{t.name}</h3>
                                        <p className="text-[11px] text-admin-muted mt-1 flex items-center gap-1.5 truncate">
                                            <Mail size={11} /> {t.subject || 'Sin asunto'}
                                        </p>
                                    </div>
                                    <div className="flex gap-1 shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => setTestModal({ show: true, template: t })}
                                            className="p-2 bg-sky-500/10 text-sky-700 admin-dark:text-sky-300 hover:bg-sky-500/20 rounded-lg cursor-pointer border-none"
                                            title="Probar"
                                        >
                                            <TestTube size={14} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => onOpenEdit(t)}
                                            className="p-2 bg-emerald-500/10 text-emerald-700 admin-dark:text-emerald-300 hover:bg-emerald-500/20 rounded-lg cursor-pointer border-none"
                                            title="Editar"
                                        >
                                            <Edit2 size={14} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => onDeleteTemplate(t.id)}
                                            className="p-2 bg-rose-500/10 text-rose-700 admin-dark:text-rose-300 hover:bg-rose-500/20 rounded-lg cursor-pointer border-none"
                                            title="Eliminar"
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                </div>
                                <div className="p-4 bg-admin-elevated/70 rounded-xl border border-admin-border text-admin-fg-secondary text-sm leading-relaxed whitespace-pre-wrap max-h-56 overflow-y-auto">
                                    {t.content}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Edit template modal */}
            {editingTemplate && (
                <TemplateEditModal
                    key={editingTemplate.id || 'new'}
                    editingTemplate={editingTemplate}
                    isPending={isPending}
                    onClose={onCloseEdit}
                    onSave={onSaveTemplate}
                />
            )}

            {/* Test modal */}
            {testModal.show && testModal.template && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                    <div
                        className="absolute inset-0 bg-black/80 backdrop-blur-md"
                        onClick={() => setTestModal({ show: false, template: null })}
                    />
                    <div className="relative w-full max-w-lg bg-admin-surface border border-admin-border rounded-3xl p-8 shadow-2xl">
                        <h2 className="text-admin-fg text-xl font-black flex items-center gap-3 mb-4">
                            <TestTube className="text-sky-700 admin-dark:text-sky-300" size={22} /> Probar Plantilla
                        </h2>
                        <p className="text-admin-fg-secondary text-sm mb-6">
                            Prueba{' '}
                            <span className="text-admin-accent font-bold">
                                &quot;{testModal.template.name}&quot;
                            </span>{' '}
                            con datos de ejemplo.
                        </p>
                        <div className="space-y-5">
                            {(testModal.template.auto_channel !== 'whatsapp' ||
                                testModal.template.type === 'both' ||
                                testModal.template.type === 'email') && (
                                <div className="bg-admin-elevated/70 border border-admin-border p-5 rounded-2xl">
                                    <label className="block text-sky-700 admin-dark:text-sky-300 text-[10px] font-black uppercase tracking-widest mb-3">
                                        Correo de prueba (Resend)
                                    </label>
                                    <div className="flex gap-3">
                                        <input
                                            type="email"
                                            className="flex-1 bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-2.5 text-admin-fg text-sm outline-none"
                                            placeholder="tu@email.com"
                                            value={testInp.email}
                                            onChange={(e) =>
                                                setTestInp((prev) => ({
                                                    ...prev,
                                                    email: e.target.value,
                                                }))
                                            }
                                        />
                                        <button
                                            type="button"
                                            className="bg-sky-500 text-sky-950 px-5 rounded-xl font-black text-xs disabled:opacity-30 flex items-center gap-2 cursor-pointer border-none"
                                            onClick={() => handleRunTest('email')}
                                            disabled={isTesting || !testInp.email}
                                        >
                                            <Send size={14} /> Enviar
                                        </button>
                                    </div>
                                </div>
                            )}

                            {(testModal.template.auto_channel !== 'email' ||
                                testModal.template.type === 'both' ||
                                testModal.template.type === 'whatsapp') && (
                                <div className="bg-emerald-500/5 border border-emerald-500/15 p-5 rounded-2xl space-y-3">
                                    <label className="block text-emerald-700 admin-dark:text-emerald-300 text-[10px] font-black uppercase tracking-widest">
                                        WhatsApp de prueba
                                    </label>
                                    <PhoneInput
                                        className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-2.5 text-admin-fg text-sm outline-none"
                                        value={testInp.phone}
                                        onChange={(e164) =>
                                            setTestInp((prev) => ({ ...prev, phone: e164 }))
                                        }
                                    />
                                    <div className="flex gap-2.5">
                                        <button
                                            type="button"
                                            className="w-full bg-emerald-500 hover:bg-emerald-600 text-emerald-950 py-2.5 px-4 rounded-xl font-black text-xs disabled:opacity-30 flex items-center justify-center gap-2 cursor-pointer border-none"
                                            onClick={() => handleRunTest('wa_agent')}
                                            disabled={isTesting || !testInp.phone}
                                        >
                                            <Send size={14} /> Enviar con Agente
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                        <button
                            type="button"
                            className="w-full mt-6 py-3 bg-admin-elevated text-admin-fg-secondary hover:text-admin-fg text-xs font-black rounded-2xl cursor-pointer border-none"
                            onClick={() => setTestModal({ show: false, template: null })}
                        >
                            Cerrar
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

function TemplateEditModal({
    editingTemplate,
    isPending,
    onClose,
    onSave,
}: {
    editingTemplate: Partial<TemplateItem>;
    isPending: boolean;
    onClose: () => void;
    onSave: Props['onSaveTemplate'];
}) {
    const [autoEnabledForm, setAutoEnabledForm] = useState(Boolean(editingTemplate.auto_enabled));
    const [channelForm, setChannelForm] = useState<ReminderAutoChannel>(
        editingTemplate.auto_channel === 'whatsapp' || editingTemplate.auto_channel === 'both'
            ? editingTemplate.auto_channel
            : editingTemplate.type === 'whatsapp' || editingTemplate.type === 'both'
              ? editingTemplate.type
              : 'email'
    );
    const [triggerForm, setTriggerForm] = useState<ReminderTrigger>(
        (editingTemplate.trigger as ReminderTrigger) || 'draft_event'
    );

    const daysBeforeHint =
        triggerForm === 'draft_event'
            ? 'Días antes de la fecha del evento (draft)'
            : 'Días antes del aniversario de su última reserva';

    const handleFormSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        await onSave({
            id: editingTemplate.id,
            name: String(fd.get('name') || ''),
            subject: String(fd.get('subject') || ''),
            content: String(fd.get('content') || ''),
            type: channelForm,
            trigger: triggerForm,
            auto_enabled: autoEnabledForm,
            auto_channel: channelForm,
            days_before: Number(fd.get('days_before') || 7),
        });
    };

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/80 backdrop-blur-md" onClick={onClose} />
            <form
                className="relative w-full max-w-2xl bg-admin-surface border border-admin-border rounded-3xl p-8 shadow-2xl max-h-[90vh] overflow-y-auto"
                onSubmit={handleFormSubmit}
            >
                <div className="flex justify-between items-center mb-6 pb-4 border-b border-admin-border">
                    <h2 className="text-admin-fg text-xl font-black">
                        {editingTemplate.id ? 'Editar Plantilla' : 'Nueva Plantilla'}
                    </h2>
                    <button
                        type="button"
                        onClick={onClose}
                        className="text-admin-muted hover:text-admin-fg p-2 rounded-full hover:bg-admin-elevated cursor-pointer bg-transparent border-none"
                    >
                        <X size={20} />
                    </button>
                </div>
                <div className="space-y-5">
                    <div>
                        <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-2 ml-1">
                            Nombre
                        </label>
                        <input
                            name="name"
                            defaultValue={editingTemplate.name}
                            required
                            className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-3 text-admin-fg outline-none focus:border-[#E2A049] text-sm"
                        />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-2 ml-1">
                                Canal de envío
                            </label>
                            <select
                                value={channelForm}
                                onChange={(e) =>
                                    setChannelForm(e.target.value as ReminderAutoChannel)
                                }
                                className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-3 text-admin-fg outline-none focus:border-[#E2A049] text-sm"
                                required
                            >
                                <option value="both">Ambos (Email + WhatsApp)</option>
                                <option value="email">Solo Email</option>
                                <option value="whatsapp">Solo WhatsApp (Agente)</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-2 ml-1">
                                Audiencia / trigger
                            </label>
                            <select
                                value={triggerForm}
                                onChange={(e) => setTriggerForm(e.target.value as ReminderTrigger)}
                                className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-3 text-admin-fg outline-none focus:border-[#E2A049] text-sm"
                            >
                                <option value="draft_event">Draft (evento próximo)</option>
                                <option value="anniversary_event">Aniversario eventos</option>
                                <option value="anniversary_direct">Aniversario barriles</option>
                            </select>
                        </div>
                    </div>

                    <div className="bg-admin-elevated/70 border border-admin-border rounded-xl p-4 space-y-4">
                        <label className="flex items-center gap-3 cursor-pointer">
                            <input
                                type="checkbox"
                                className="w-5 h-5 accent-[#E2A049]"
                                checked={autoEnabledForm}
                                onChange={(e) => setAutoEnabledForm(e.target.checked)}
                            />
                            <span className="text-sm text-admin-fg font-bold">
                                Incluir en envío automático diario (Cron)
                            </span>
                        </label>

                        {autoEnabledForm ? (
                            <div>
                                <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-2 ml-1">
                                    {daysBeforeHint}
                                </label>
                                <NumberInput
                                    key={`tpl-days-${editingTemplate.id ?? 'new'}`}
                                    name="days_before"
                                    mode="integer"
                                    min={0}
                                    max={365}
                                    emptyBehavior="zero"
                                    defaultValue={editingTemplate.days_before ?? 7}
                                    className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-3 text-admin-fg outline-none focus:border-[#E2A049] text-sm"
                                />
                            </div>
                        ) : (
                            <input
                                type="hidden"
                                name="days_before"
                                value={editingTemplate.days_before ?? 7}
                            />
                        )}
                    </div>

                    {channelForm !== 'whatsapp' ? (
                        <div>
                            <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-2 ml-1">
                                Asunto (email)
                            </label>
                            <input
                                name="subject"
                                defaultValue={editingTemplate.subject || ''}
                                className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-3 text-admin-fg outline-none focus:border-[#E2A049] text-sm"
                            />
                        </div>
                    ) : (
                        <input
                            type="hidden"
                            name="subject"
                            value={editingTemplate.subject || ''}
                        />
                    )}
                    <div>
                        <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-2 ml-1">
                            Contenido
                        </label>
                        <textarea
                            name="content"
                            defaultValue={editingTemplate.content}
                            required
                            rows={10}
                            className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-4 text-admin-fg outline-none focus:border-[#E2A049] text-sm resize-y leading-relaxed"
                        />
                        <p className="text-[11px] text-admin-muted mt-2 ml-1">
                            Negrita para email y WhatsApp:{' '}
                            <code className="text-admin-accent">{'**texto**'}</code>
                        </p>
                    </div>
                </div>
                <div className="flex gap-4 mt-8">
                    <button
                        type="button"
                        className="flex-1 bg-admin-elevated text-admin-fg-secondary py-3.5 rounded-2xl font-black text-xs cursor-pointer border-none"
                        onClick={onClose}
                    >
                        Cancelar
                    </button>
                    <button
                        type="submit"
                        className="flex-1 bg-[#E2A049] text-black py-3.5 rounded-2xl font-black text-xs flex items-center justify-center gap-2 cursor-pointer border-none disabled:opacity-50"
                        disabled={isPending}
                    >
                        <Check size={16} /> Guardar
                    </button>
                </div>
            </form>
        </div>
    );
}
