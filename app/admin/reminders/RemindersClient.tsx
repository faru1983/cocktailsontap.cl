'use client';

import { useMemo, useOptimistic, useState, useTransition, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    addReminderSuppression,
    clearReminderLogsAction,
    deleteReminderSuppression,
    deleteReminderTemplate,
    runRemindersNow,
    saveReminderTemplate,
    sendBatchReminders,
    sendTestReminderEmail,
    sendTestReminderWhatsapp,
    updateReminderCronSettings,
} from '@/app/actions/admin/reminderAdminActions';
import {
    resendQuoteEmailAction,
    resendQuoteWhatsappAction,
} from '@/app/actions/admin/quoteAdminActions';
import {
    saveEmailNotificationSettingsAction,
    saveWhatsappNotificationSettingsAction,
    sendTestEmailAction,
    sendTestWhatsappAction,
} from '@/app/actions/admin/settingsAdminActions';
import type { WhatsappNotificationSettings } from '@/lib/services/deskcommService';
import type { EmailNotificationSettings } from '@/lib/services/emailService';
import type { NotificationLogRow } from '@/lib/services/notificationLogService';
import type { ReminderCronSettings, ReminderSuppression } from '@/lib/services/reminderService';
import { adminTabHref, isUnmodifiedLeftClick, replaceAdminTab } from '@/lib/adminTabUrl';
import {
    Activity,
    Ban,
    Bell,
    Check,
    Info,
    LayoutGrid,
    List,
    Plus,
    Settings2,
} from 'lucide-react';
import RemindersConfigTab from './RemindersConfigTab';
import RemindersLogsTab from './RemindersLogsTab';
import RemindersPendientesTab from './RemindersPendientesTab';
import RemindersSuppressTab from './RemindersSuppressTab';
import RemindersTemplatesTab from './RemindersTemplatesTab';
import {
    DEFAULT_TAB,
    normalizeReminderTab,
    type PendingQuoteRow,
    type ReminderAutoChannel,
    type ReminderTabId,
    type ReminderTrigger,
    type TemplateItem,
} from './remindersShared';

const emptyTemplate = (): Partial<TemplateItem> => ({
    name: '',
    subject: '',
    content: '',
    type: 'both',
    trigger: 'draft_event',
    auto_enabled: false,
    auto_channel: 'both',
    days_before: 7,
});

interface Props {
    initialQuotes: PendingQuoteRow[];
    initialAnniversaryQuotes: PendingQuoteRow[];
    initialTemplates: TemplateItem[];
    initialSuppressions: ReminderSuppression[];
    initialLogs: NotificationLogRow[];
    initialCron: ReminderCronSettings;
    initialEmailSettings: EmailNotificationSettings;
    initialWaSettings: WhatsappNotificationSettings;
    deskcommConnection: { configured: boolean; hasWebhook: boolean; crmUrl: string | null };
    resendConfigured: boolean;
    whatsappLabel: string;
    todayChileYmd: string;
    cronChileTime: string;
    initialTab?: string;
}

export default function RemindersClient({
    initialQuotes,
    initialAnniversaryQuotes,
    initialTemplates,
    initialSuppressions,
    initialLogs,
    initialCron,
    initialEmailSettings,
    initialWaSettings,
    deskcommConnection,
    resendConfigured,
    whatsappLabel,
    todayChileYmd,
    cronChileTime,
    initialTab,
}: Props) {
    const router = useRouter();
    const [tab, setTabState] = useState<ReminderTabId>(() => normalizeReminderTab(initialTab));
    const [editingTemplate, setEditingTemplate] = useState<Partial<TemplateItem> | null>(null);
    const [resendingId, setResendingId] = useState<string | null>(null);
    const [isPending, startTransition] = useTransition();
    const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

    const [optTemplates, applyOptTemplate] = useOptimistic(
        initialTemplates,
        (cur, action: { type: 'delete'; id: string } | { type: 'upsert'; item: TemplateItem }) => {
            if (action.type === 'delete') return cur.filter((t) => t.id !== action.id);
            const idx = cur.findIndex((t) => t.id === action.item.id);
            if (idx >= 0) {
                const next = [...cur];
                next[idx] = action.item;
                return next;
            }
            return [action.item, ...cur];
        }
    );

    const [optSuppressions, applyOptSuppression] = useOptimistic(
        initialSuppressions,
        (
            cur,
            action: { type: 'delete'; id: string } | { type: 'add'; item: ReminderSuppression }
        ) => {
            if (action.type === 'delete') return cur.filter((s) => s.id !== action.id);
            return [action.item, ...cur];
        }
    );

    const [optLogs, applyOptLogs] = useOptimistic(initialLogs, (cur, action: 'clear') =>
        action === 'clear' ? [] : cur
    );

    const [optCron, applyOptCron] = useOptimistic(
        initialCron,
        (cur, patch: Partial<ReminderCronSettings>) => ({ ...cur, ...patch })
    );

    const [optEmailSettings, applyOptEmail] = useOptimistic(
        initialEmailSettings,
        (cur, patch: Partial<EmailNotificationSettings>) => ({ ...cur, ...patch })
    );

    const [optWaSettings, applyOptWa] = useOptimistic(
        initialWaSettings,
        (cur, patch: Partial<WhatsappNotificationSettings>) => ({ ...cur, ...patch })
    );

    const showToast = (msg: string, ok = true) => {
        setToast({ msg, ok });
        setTimeout(() => setToast(null), 4000);
    };

    const setTab = (next: ReminderTabId) => {
        setTabState(next);
        replaceAdminTab(next, DEFAULT_TAB);
    };

    const autoTemplates = useMemo(
        () => optTemplates.filter((t) => t.auto_enabled),
        [optTemplates]
    );

    const lastRunSummary = useMemo(() => {
        if (!optCron.lastRunSummary) return null;
        try {
            return JSON.parse(optCron.lastRunSummary) as {
                sent?: number;
                failed?: number;
                skipped?: number;
                processed?: number;
                cancelledExpired?: number;
                reason?: string;
                ran?: boolean;
            };
        } catch {
            return null;
        }
    }, [optCron.lastRunSummary]);

    // ── Handlers: Pendientes ──────────────────────────────────────────────
    const handleSendReminders = async (
        quoteIds: string[],
        templateId: string,
        channel: ReminderAutoChannel
    ) => {
        startTransition(async () => {
            const res = await sendBatchReminders(quoteIds, templateId, channel);
            if (res.success) {
                const okCount = (res.results || []).filter(
                    (r: { success: boolean }) => r.success
                ).length;
                const firstErr = (res.results || []).find(
                    (r: { success: boolean; error?: string }) => !r.success && r.error
                )?.error;
                if (quoteIds.length === 1) {
                    if (okCount === 1) {
                        showToast('Recordatorio enviado correctamente');
                    } else {
                        showToast(firstErr || 'No se pudo enviar el recordatorio', false);
                    }
                } else {
                    showToast(
                        `Envío completado (${okCount}/${quoteIds.length}). Revisa Últimos envíos.`
                    );
                }
                router.refresh();
            } else {
                showToast(res.error || 'Error enviando recordatorio', false);
            }
        });
    };

    // ── Handlers: Últimos envíos ──────────────────────────────────────────
    const handleClearLogs = () => {
        if (
            !confirm(
                '¿Limpiar todo el historial de envíos (Correo + WhatsApp)? Esta acción no se puede deshacer.'
            )
        )
            return;
        startTransition(async () => {
            applyOptLogs('clear');
            const res = await clearReminderLogsAction();
            if (res.success) {
                showToast(`Historial limpiado (${res.deleted ?? 0} registros)`);
            } else {
                showToast(res.error || 'Error al limpiar historial', false);
            }
            router.refresh();
        });
    };

    const handleResendRow = async (log: NotificationLogRow) => {
        if (!log.quote_id) return;
        setResendingId(log.id);
        try {
            const mode =
                log.event_type === 'payment_registered'
                    ? 'payment'
                    : log.event_type === 'direct_dispatched'
                      ? 'dispatch'
                      : log.event_type === 'event_confirmed'
                        ? 'confirmed'
                        : log.event_type === 'web_event_quote' ||
                            log.event_type === 'web_direct_order'
                          ? 'quote'
                          : 'auto';

            if (log.channel === 'email') {
                const res = await resendQuoteEmailAction(log.quote_id, mode);
                if (res.success) showToast(`Correo reenviado (${res.sentKind || 'aviso'})`);
                else showToast(res.error || 'No se pudo reenviar el correo', false);
            } else {
                const res = await resendQuoteWhatsappAction(log.quote_id, mode);
                if (res.success) showToast(`WhatsApp reenviado (${res.sentKind || 'aviso'})`);
                else showToast(res.error || 'No se pudo reenviar el WhatsApp', false);
            }
            router.refresh();
        } finally {
            setResendingId(null);
        }
    };

    // ── Handlers: Plantillas ──────────────────────────────────────────────
    const handleSaveTemplate = async (data: {
        id?: string;
        name: string;
        subject?: string;
        content: string;
        type: string;
        trigger: ReminderTrigger;
        auto_enabled: boolean;
        auto_channel: ReminderAutoChannel;
        days_before: number;
    }) => {
        startTransition(async () => {
            const res = await saveReminderTemplate(data);
            if (res.success && res.template) {
                applyOptTemplate({ type: 'upsert', item: res.template as TemplateItem });
                showToast('Plantilla guardada');
                setEditingTemplate(null);
                router.refresh();
            } else {
                showToast(res.error || 'Error guardando plantilla', false);
            }
        });
    };

    const handleDeleteTemplate = (id: string) => {
        if (
            !confirm(
                '¿Borrar esta plantilla? Los envíos anteriores en Últimos envíos conservan su nombre.'
            )
        )
            return;
        startTransition(async () => {
            applyOptTemplate({ type: 'delete', id });
            const res = await deleteReminderTemplate(id);
            if (res.success) {
                showToast('Plantilla eliminada');
            } else {
                showToast(res.error || 'Error al eliminar plantilla', false);
            }
            router.refresh();
        });
    };

    const handleTestTemplateEmail = async (
        toEmail: string,
        tpl: { subject: string; content: string }
    ) => {
        const res = await sendTestReminderEmail(toEmail, tpl);
        if (res.success) {
            showToast('Email de prueba enviado');
            router.refresh();
        } else {
            showToast(res.error || 'Error enviando email de prueba', false);
        }
    };

    const handleTestTemplateWa = async (toPhone: string, tpl: { content: string }) => {
        const res = await sendTestReminderWhatsapp(toPhone, tpl);
        if (res.success) {
            showToast('WhatsApp de prueba enviado vía Agente');
            router.refresh();
        } else {
            showToast(res.error || 'Error enviando WhatsApp de prueba', false);
        }
    };

    // ── Handlers: Configuración ───────────────────────────────────────────
    const handleSaveCronPatch = async (patch: {
        enabled?: boolean;
        minDraftAgeDays?: number;
        autoCancelExpiredEnabled?: boolean;
        autoCancelAfterDays?: number;
    }) => {
        startTransition(async () => {
            applyOptCron(patch);
            const res = await updateReminderCronSettings(patch);
            if (res.success) {
                showToast('Reglas actualizadas');
            } else {
                showToast(res.error || 'Error guardando reglas', false);
            }
            router.refresh();
        });
    };

    const handleRunCronNow = async () => {
        if (
            !confirm(
                '¿Ejecutar ahora el job de recordatorios automáticos (Email y/o WhatsApp según cada plantilla)?'
            )
        )
            return;
        startTransition(async () => {
            const res = await runRemindersNow();
            if (res.success) {
                const s = res.summary;
                showToast(
                    `Ejecutado: ${s?.sent ?? 0} env, ${s?.failed ?? 0} err, ${s?.skipped ?? 0} omit${s?.cancelledExpired ? `, ${s.cancelledExpired} vencidos cancelados` : ''}`
                );
                router.refresh();
            } else {
                showToast(res.error || 'Error al ejecutar job', false);
            }
        });
    };

    const handleToggleEmailSetting = (key: keyof EmailNotificationSettings) => {
        const nextVal = !optEmailSettings[key];
        startTransition(async () => {
            applyOptEmail({ [key]: nextVal });
            const res = await saveEmailNotificationSettingsAction({ [key]: nextVal });
            if (res.success) {
                showToast('Configuración de Correo guardada');
            } else {
                showToast(res.error || 'Error guardando configuración de Correo', false);
            }
            router.refresh();
        });
    };

    const handleToggleWaSetting = (key: keyof WhatsappNotificationSettings) => {
        const nextVal = !optWaSettings[key];
        startTransition(async () => {
            applyOptWa({ [key]: nextVal });
            const res = await saveWhatsappNotificationSettingsAction({ [key]: nextVal });
            if (res.success) {
                showToast('Configuración de WhatsApp guardada');
            } else {
                showToast(res.error || 'Error guardando configuración de WhatsApp', false);
            }
            router.refresh();
        });
    };

    const handleSendQuickTestEmail = async (email: string) => {
        if (!email.trim()) {
            showToast('Ingresa un email para la prueba', false);
            return;
        }
        const res = await sendTestEmailAction(email);
        if (res.success) showToast('Correo de prueba enviado correctamente');
        else showToast(res.error || 'Error enviando correo de prueba', false);
        router.refresh();
    };

    const handleSendQuickTestWa = async (phone: string) => {
        if (!phone.trim()) {
            showToast('Ingresa un número de WhatsApp para la prueba', false);
            return;
        }
        const res = await sendTestWhatsappAction(phone);
        if (res.success) showToast('WhatsApp de prueba enviado correctamente');
        else showToast(res.error || 'Error enviando WhatsApp de prueba', false);
        router.refresh();
    };

    // ── Handlers: Omitidos ────────────────────────────────────────────────
    const handleAddSuppression = async (input: {
        email?: string;
        phone?: string;
        note?: string;
    }): Promise<boolean> => {
        return new Promise((resolve) => {
            startTransition(async () => {
                const res = await addReminderSuppression(input);
                if (res.success && res.suppression) {
                    applyOptSuppression({
                        type: 'add',
                        item: res.suppression as ReminderSuppression,
                    });
                    showToast('Contacto agregado a Omitidos');
                    router.refresh();
                    resolve(true);
                } else {
                    showToast(res.error || 'Error al agregar a Omitidos', false);
                    resolve(false);
                }
            });
        });
    };

    const handleDeleteSuppression = (id: string) => {
        startTransition(async () => {
            applyOptSuppression({ type: 'delete', id });
            const res = await deleteReminderSuppression(id);
            if (res.success) {
                showToast('Contacto quitado de Omitidos');
            } else {
                showToast(res.error || 'Error al quitar de Omitidos', false);
            }
            router.refresh();
        });
    };

    const tabs: { id: ReminderTabId; label: string; icon: ReactNode }[] = [
        { id: 'list', label: 'Pendientes', icon: <List size={16} /> },
        { id: 'logs', label: 'Últimos envíos', icon: <Activity size={16} /> },
        { id: 'templates', label: 'Plantillas', icon: <LayoutGrid size={16} /> },
        { id: 'config', label: 'Configuración', icon: <Settings2 size={16} /> },
        { id: 'suppress', label: 'Omitidos', icon: <Ban size={16} /> },
    ];

    return (
        <div className="pb-16 w-full">
            {toast && (
                <div
                    className={`fixed top-6 right-6 z-[9999] px-5 py-3.5 rounded-xl border shadow-2xl backdrop-blur-md flex items-center gap-3 ${
                        toast.ok
                            ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-700 admin-dark:text-emerald-300'
                            : 'bg-rose-500/15 border-rose-500/30 text-rose-700 admin-dark:text-rose-300'
                    }`}
                >
                    {toast.ok ? <Check size={18} /> : <Info size={18} />}
                    <span className="font-bold text-sm">{toast.msg}</span>
                </div>
            )}

            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
                <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-[#E2A049]/15 text-admin-accent">
                        <Bell size={22} />
                    </div>
                    <div>
                        <h1 className="text-admin-fg text-2xl font-black mb-0.5">
                            Recordatorios y Notificaciones
                        </h1>
                        <p className="text-admin-fg-secondary text-sm">
                            Seguimiento de cotizaciones, avisos automáticos de Correo + WhatsApp ({whatsappLabel}) e historial unificado
                        </p>
                    </div>
                </div>
                {tab === 'templates' && (
                    <button
                        type="button"
                        className="bg-[#E2A049] text-black px-5 py-2.5 rounded-xl font-black text-sm flex items-center justify-center gap-2 transition-transform active:scale-95 cursor-pointer border-none"
                        onClick={() => setEditingTemplate(emptyTemplate())}
                    >
                        <Plus size={18} /> Nueva Plantilla
                    </button>
                )}
            </div>

            <div className="flex gap-1.5 border-b border-admin-border mb-8 pb-3 overflow-x-auto">
                {tabs.map((t) => (
                    <Link
                        key={t.id}
                        href={adminTabHref('/admin/reminders', t.id, DEFAULT_TAB)}
                        scroll={false}
                        aria-current={tab === t.id ? 'page' : undefined}
                        onClick={(e) => {
                            if (!isUnmodifiedLeftClick(e)) return;
                            e.preventDefault();
                            setTab(t.id);
                        }}
                        className={`px-4 py-2 rounded-lg text-sm font-bold transition-all whitespace-nowrap cursor-pointer flex items-center gap-2 no-underline ${
                            tab === t.id
                                ? 'bg-[#E2A049]/10 text-admin-accent'
                                : 'text-admin-muted hover:text-admin-fg-secondary'
                        }`}
                    >
                        {t.icon} {t.label}
                    </Link>
                ))}
            </div>

            {tab === 'list' && (
                <RemindersPendientesTab
                    quotes={initialQuotes}
                    anniversaryQuotes={initialAnniversaryQuotes}
                    templates={optTemplates}
                    todayChileYmd={todayChileYmd}
                    minDraftAgeDays={optCron.minDraftAgeDays}
                    isPending={isPending}
                    onSendReminders={handleSendReminders}
                    onToast={showToast}
                />
            )}

            {tab === 'logs' && (
                <RemindersLogsTab
                    logs={optLogs}
                    todayChileYmd={todayChileYmd}
                    cronLastRunAt={optCron.lastRunAt}
                    cronLastRunSummary={lastRunSummary}
                    isPending={isPending}
                    resendingId={resendingId}
                    onRefresh={() => router.refresh()}
                    onClearLogs={handleClearLogs}
                    onResendRow={handleResendRow}
                />
            )}

            {tab === 'templates' && (
                <RemindersTemplatesTab
                    templates={optTemplates}
                    editingTemplate={editingTemplate}
                    isPending={isPending}
                    onOpenEdit={(tpl) => setEditingTemplate(tpl ? { ...tpl } : emptyTemplate())}
                    onCloseEdit={() => setEditingTemplate(null)}
                    onSaveTemplate={handleSaveTemplate}
                    onDeleteTemplate={handleDeleteTemplate}
                    onTestEmail={handleTestTemplateEmail}
                    onTestWhatsappAgent={handleTestTemplateWa}
                    onToast={showToast}
                />
            )}

            {tab === 'config' && (
                <RemindersConfigTab
                    cron={optCron}
                    cronChileTime={cronChileTime}
                    autoTemplates={autoTemplates}
                    emailSettings={optEmailSettings}
                    waSettings={optWaSettings}
                    deskcommConnection={deskcommConnection}
                    resendConfigured={resendConfigured}
                    whatsappLabel={whatsappLabel}
                    isPending={isPending}
                    onSaveCronPatch={handleSaveCronPatch}
                    onRunCronNow={handleRunCronNow}
                    onToggleEmailSetting={handleToggleEmailSetting}
                    onToggleWaSetting={handleToggleWaSetting}
                    onSendTestEmail={handleSendQuickTestEmail}
                    onSendTestWhatsapp={handleSendQuickTestWa}
                />
            )}

            {tab === 'suppress' && (
                <RemindersSuppressTab
                    suppressions={optSuppressions}
                    isPending={isPending}
                    onAddSuppression={handleAddSuppression}
                    onDeleteSuppression={handleDeleteSuppression}
                />
            )}
        </div>
    );
}
