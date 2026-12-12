'use client';

import { useState } from 'react';
import type { WhatsappNotificationSettings } from '@/lib/services/deskcommService';
import type { EmailNotificationSettings } from '@/lib/services/emailService';
import type { ReminderCronSettings } from '@/lib/services/reminderService';
import { WhatsappIcon } from '@/components/shared/icons';
import PhoneInput from '@/components/ui/PhoneInput';
import NumberInput from '@/components/admin/ui/NumberInput';
import { formatDateTimeCL } from '@/lib/utils';
import {
    AlertTriangle,
    Check,
    Clock,
    Mail,
    Play,
    Send,
    ShieldCheck,
    Zap,
} from 'lucide-react';
import { CHANNEL_LABELS, TRIGGER_LABELS, type TemplateItem } from './remindersShared';

interface Props {
    cron: ReminderCronSettings;
    cronChileTime: string;
    autoTemplates: TemplateItem[];
    emailSettings: EmailNotificationSettings;
    waSettings: WhatsappNotificationSettings;
    deskcommConnection: { configured: boolean; hasWebhook: boolean; crmUrl: string | null };
    resendConfigured: boolean;
    whatsappLabel: string;
    isPending: boolean;
    onSaveCronPatch: (patch: {
        enabled?: boolean;
        minDraftAgeDays?: number;
        autoCancelExpiredEnabled?: boolean;
        autoCancelAfterDays?: number;
    }) => Promise<void>;
    onRunCronNow: () => Promise<void>;
    onToggleEmailSetting: (key: keyof EmailNotificationSettings) => void;
    onToggleWaSetting: (key: keyof WhatsappNotificationSettings) => void;
    onSendTestEmail: (email: string) => Promise<void>;
    onSendTestWhatsapp: (phone: string) => Promise<void>;
}

const EVENT_ROWS: Array<{
    key: keyof EmailNotificationSettings & keyof WhatsappNotificationSettings;
    title: string;
    description: string;
}> = [
    {
        key: 'webEventQuote',
        title: 'Cotización nueva de Evento en la web',
        description:
            'Envía copia con los cócteles, valores y enlace único apenas el cliente cotiza en la página.',
    },
    {
        key: 'webDirectOrder',
        title: 'Pedido nuevo de Barriles 5L en la web',
        description:
            'Envía el resumen del pedido de barriles desechables junto al total a transferir (100%) y datos bancarios.',
    },
    {
        key: 'eventConfirmed',
        title: 'Reserva de Evento confirmada',
        description:
            'Confirma la reserva con fecha, dirección y datos bancarios para transferir el total (100%).',
    },
    {
        key: 'paymentRegistered',
        title: 'Pago o abono registrado en /admin',
        description:
            'Confirma automáticamente el monto pagado o abonado y muestra el saldo pendiente si existe.',
    },
    {
        key: 'directDispatched',
        title: 'Pedido en reparto / Blue Express',
        description:
            'Avisa al cliente cuando marcas su pedido de barriles como despachado, con su código y link de seguimiento.',
    },
];

function Switch({
    checked,
    disabled,
    color = 'emerald',
    onClick,
    ariaLabel,
}: {
    checked: boolean;
    disabled?: boolean;
    color?: 'emerald' | 'sky' | 'amber';
    onClick: () => void;
    ariaLabel: string;
}) {
    const activeBg =
        color === 'sky'
            ? 'bg-sky-500'
            : color === 'amber'
              ? 'bg-[#E2A049]'
              : 'bg-emerald-500';
    return (
        <button
            type="button"
            disabled={disabled}
            onClick={onClick}
            aria-pressed={checked}
            aria-label={ariaLabel}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer border-none disabled:opacity-50 ${
                checked ? activeBg : 'bg-admin-muted'
            }`}
        >
            <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    checked ? 'translate-x-6' : 'translate-x-1'
                }`}
            />
        </button>
    );
}

export default function RemindersConfigTab({
    cron,
    cronChileTime,
    autoTemplates,
    emailSettings,
    waSettings,
    deskcommConnection,
    resendConfigured,
    whatsappLabel,
    isPending,
    onSaveCronPatch,
    onRunCronNow,
    onToggleEmailSetting,
    onToggleWaSetting,
    onSendTestEmail,
    onSendTestWhatsapp,
}: Props) {
    const [minDraftAgeDays, setMinDraftAgeDays] = useState(cron.minDraftAgeDays);
    const [autoCancelEnabled, setAutoCancelEnabled] = useState(cron.autoCancelExpiredEnabled);
    const [autoCancelAfterDays, setAutoCancelAfterDays] = useState(cron.autoCancelAfterDays);

    const [testEmail, setTestEmail] = useState('');
    const [testPhone, setTestPhone] = useState('');
    const [sendingEmailTest, setSendingEmailTest] = useState(false);
    const [sendingWaTest, setSendingWaTest] = useState(false);

    let lastRunSummary: {
        sent?: number;
        failed?: number;
        skipped?: number;
        processed?: number;
        cancelledExpired?: number;
        reason?: string;
        ran?: boolean;
    } | null = null;
    if (cron.lastRunSummary) {
        try {
            lastRunSummary = JSON.parse(cron.lastRunSummary);
        } catch {
            lastRunSummary = null;
        }
    }

    const handleSaveRules = async (e: React.FormEvent) => {
        e.preventDefault();
        await onSaveCronPatch({
            minDraftAgeDays,
            autoCancelExpiredEnabled: autoCancelEnabled,
            autoCancelAfterDays,
        });
    };

    const handleEmailTestSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSendingEmailTest(true);
        try {
            await onSendTestEmail(testEmail);
        } finally {
            setSendingEmailTest(false);
        }
    };

    const handleWaTestSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSendingWaTest(true);
        try {
            await onSendTestWhatsapp(testPhone);
        } finally {
            setSendingWaTest(false);
        }
    };

    return (
        <div className="space-y-6">
            {/* ── Card 1: Cron diario + Reglas de Borradores ── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-admin-surface rounded-2xl border border-admin-border p-6 space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="flex items-start gap-3">
                            <div className="p-3 rounded-xl bg-[#E2A049]/10 text-admin-accent">
                                <Zap size={20} />
                            </div>
                            <div>
                                <h3 className="text-admin-fg font-black text-base sm:text-lg">
                                    Cron diario de recordatorios
                                </h3>
                                <p className="text-admin-fg-secondary text-xs sm:text-sm mt-0.5">
                                    Disparo automático diario (Email, WhatsApp o Ambos según cada plantilla).
                                </p>
                            </div>
                        </div>
                        <span
                            className={`text-[10px] font-black uppercase tracking-widest px-3 py-1.5 rounded-full ${
                                cron.enabled
                                    ? 'bg-emerald-500/15 text-emerald-700 admin-dark:text-emerald-300'
                                    : 'bg-slate-500/15 text-admin-fg-secondary'
                            }`}
                        >
                            {cron.enabled ? 'Activo' : 'Pausado'}
                        </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div className="bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-3.5">
                            <div className="flex items-center gap-1.5 text-admin-muted text-[10px] font-black uppercase tracking-widest mb-1">
                                <Clock size={12} /> Hora Chile
                            </div>
                            <div className="text-admin-fg font-black text-2xl">{cronChileTime}</div>
                            <p className="text-admin-muted text-[11px] mt-0.5">Todos los días</p>
                        </div>
                        <div className="bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-3.5">
                            <div className="text-admin-muted text-[10px] font-black uppercase tracking-widest mb-1">
                                Plantillas activas
                            </div>
                            <div className="text-admin-fg font-black text-2xl">{autoTemplates.length}</div>
                            <p className="text-admin-muted text-[11px] mt-0.5">
                                {autoTemplates.map((t) => CHANNEL_LABELS[(t.auto_channel === 'whatsapp' || t.auto_channel === 'both' ? t.auto_channel : 'email')]).join(' · ') || 'Ninguna'}
                            </p>
                        </div>
                    </div>

                    <div>
                        <div className="text-admin-muted text-[10px] font-black uppercase tracking-widest mb-2">
                            Última ejecución:{' '}
                            <span className="text-admin-fg-secondary">
                                {cron.lastRunAt ? formatDateTimeCL(cron.lastRunAt) : 'Aún no corre'}
                            </span>
                        </div>
                        {lastRunSummary?.ran === false ? (
                            <p className="text-amber-700 admin-dark:text-amber-300/90 text-xs">{lastRunSummary.reason}</p>
                        ) : lastRunSummary ? (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                {(
                                    [
                                        ['Enviados', lastRunSummary.sent ?? 0, 'text-emerald-700 admin-dark:text-emerald-300'],
                                        ['Fallidos', lastRunSummary.failed ?? 0, 'text-rose-700 admin-dark:text-rose-300'],
                                        ['Omitidos', lastRunSummary.skipped ?? 0, 'text-admin-fg-secondary'],
                                        ['Revisados', lastRunSummary.processed ?? 0, 'text-admin-accent'],
                                    ] as const
                                ).map(([label, value, color]) => (
                                    <div
                                        key={label}
                                        className="bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-2.5"
                                    >
                                        <div className="text-admin-muted text-[10px] font-bold uppercase">
                                            {label}
                                        </div>
                                        <div className={`text-lg font-black ${color}`}>{value}</div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="text-admin-muted text-xs">Sin resumen todavía.</p>
                        )}
                        {Boolean(lastRunSummary?.cancelledExpired) && (
                            <p className="text-xs text-admin-fg-secondary mt-2">
                                Borradores vencidos auto-cancelados en la última corrida:{' '}
                                <span className="text-admin-fg font-bold">
                                    {lastRunSummary?.cancelledExpired}
                                </span>
                            </p>
                        )}
                    </div>

                    {autoTemplates.length > 0 && (
                        <ul className="space-y-1.5 pt-2 border-t border-admin-border">
                            {autoTemplates.map((t) => {
                                const ch =
                                    t.auto_channel === 'whatsapp' || t.auto_channel === 'both'
                                        ? t.auto_channel
                                        : 'email';
                                return (
                                    <li
                                        key={t.id}
                                        className="flex items-center justify-between gap-2 text-xs bg-admin-elevated/70 rounded-xl px-3 py-2"
                                    >
                                        <span className="text-admin-fg font-bold truncate">{t.name}</span>
                                        <span className="text-admin-fg-secondary shrink-0">
                                            {TRIGGER_LABELS[t.trigger || 'draft_event']} · {t.days_before ?? 0}d ·{' '}
                                            <span className="text-emerald-700 admin-dark:text-emerald-300 font-semibold">
                                                {CHANNEL_LABELS[ch]}
                                            </span>
                                        </span>
                                    </li>
                                );
                            })}
                        </ul>
                    )}

                    <div className="flex flex-wrap gap-3 pt-2 border-t border-admin-border">
                        <button
                            type="button"
                            disabled={isPending}
                            onClick={() => onSaveCronPatch({ enabled: !cron.enabled })}
                            className={`px-5 py-2.5 rounded-xl font-black text-xs cursor-pointer border-none disabled:opacity-40 ${
                                cron.enabled
                                    ? 'bg-admin-elevated text-admin-fg hover:bg-admin-elevated'
                                    : 'bg-[#E2A049] text-black'
                            }`}
                        >
                            {cron.enabled ? 'Pausar Cron' : 'Activar Cron'}
                        </button>
                        <button
                            type="button"
                            disabled={isPending}
                            onClick={onRunCronNow}
                            className="bg-admin-elevated hover:bg-admin-elevated text-admin-fg px-5 py-2.5 rounded-xl font-black text-xs flex items-center gap-2 cursor-pointer border border-admin-border disabled:opacity-40"
                        >
                            <Play size={14} /> Enviar ahora
                        </button>
                    </div>
                </div>

                {/* Reglas de borradores */}
                <form
                    onSubmit={handleSaveRules}
                    className="bg-admin-surface rounded-2xl border border-admin-border p-6 flex flex-col justify-between gap-5"
                >
                    <div className="space-y-5">
                        <div>
                            <h3 className="text-admin-fg font-black text-base sm:text-lg">
                                Reglas de cotizaciones en borrador (Draft)
                            </h3>
                            <p className="text-admin-fg-secondary text-xs sm:text-sm mt-0.5">
                                Controla el resguardo para cotizaciones recientes y la limpieza automática de fechas vencidas.
                            </p>
                        </div>

                        <div className="bg-admin-elevated/70 border border-admin-border rounded-2xl p-4 space-y-2.5">
                            <label className="block text-xs font-bold text-admin-fg">
                                Resguardo para cotizaciones recién creadas (días)
                            </label>
                            <div className="flex items-center gap-3">
                                <NumberInput
                                    mode="integer"
                                    min={0}
                                    max={30}
                                    emptyBehavior="zero"
                                    value={minDraftAgeDays}
                                    onValueChange={(v) =>
                                        setMinDraftAgeDays(Math.min(30, Math.max(0, v ?? 0)))
                                    }
                                    className="w-24 bg-admin-elevated/70 border border-admin-border rounded-xl px-3.5 py-2.5 text-admin-fg font-black text-sm outline-none focus:border-[#E2A049]"
                                />
                                <span className="text-xs text-admin-fg-secondary">
                                    días ({minDraftAgeDays * 24} horas desde creación)
                                </span>
                            </div>
                            <p className="text-[11px] text-admin-muted leading-relaxed">
                                No envía recordatorios automáticos si la cotización en borrador fue
                                generada hace menos de {minDraftAgeDays} día(s). Pon <strong className="text-admin-fg-secondary">0</strong> para desactivar este resguardo.
                            </p>
                        </div>

                        <div className="bg-admin-elevated/70 border border-admin-border rounded-2xl p-4 space-y-3">
                            <div className="flex items-start justify-between gap-4">
                                <div>
                                    <div className="text-xs font-bold text-admin-fg">
                                        Auto-cancelar borradores vencidos
                                    </div>
                                    <p className="text-[11px] text-admin-muted mt-0.5 leading-relaxed">
                                        Si se activa, el cron diario cambia a estado <strong className="text-admin-fg-secondary">Cancelada</strong> los borradores cuya fecha de evento ya venció (no afecta reservas confirmadas).
                                    </p>
                                </div>
                                <Switch
                                    checked={autoCancelEnabled}
                                    disabled={isPending}
                                    color="amber"
                                    onClick={() => setAutoCancelEnabled((v) => !v)}
                                    ariaLabel="Auto-cancelar borradores vencidos"
                                />
                            </div>

                            {autoCancelEnabled && (
                                <div className="pt-2 border-t border-admin-border flex flex-wrap items-center gap-3">
                                    <span className="text-xs text-admin-fg-secondary font-semibold">
                                        Cancelar después de
                                    </span>
                                    <NumberInput
                                        mode="integer"
                                        min={1}
                                        max={90}
                                        emptyBehavior="min"
                                        value={autoCancelAfterDays}
                                        onValueChange={(v) => {
                                            if (v === null) return;
                                            setAutoCancelAfterDays(Math.min(90, Math.max(1, v)));
                                        }}
                                        className="w-20 bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-2 text-admin-fg font-black text-sm outline-none focus:border-[#E2A049]"
                                    />
                                    <span className="text-xs text-admin-fg-secondary">
                                        día(s) desde la fecha del evento
                                    </span>
                                </div>
                            )}
                        </div>
                    </div>

                    <button
                        type="submit"
                        disabled={isPending}
                        className="w-full bg-[#E2A049] text-black py-3 rounded-xl font-black text-xs flex items-center justify-center gap-2 cursor-pointer border-none disabled:opacity-50"
                    >
                        <Check size={15} /> Guardar reglas de borradores
                    </button>
                </form>
            </div>

            {/* ── Card 2: Notificaciones del Sistema (Correo + WhatsApp) ── */}
            <div className="bg-admin-surface rounded-2xl border border-admin-border p-5 sm:p-6 space-y-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div>
                        <h2 className="text-base sm:text-lg font-extrabold text-admin-fg">
                            Notificaciones automáticas del sistema (Correo + WhatsApp)
                        </h2>
                        <p className="text-xs sm:text-sm text-admin-fg-secondary mt-0.5">
                            Activa o pausa cada aviso de forma individual por canal. El agente WhatsApp usa tu línea{' '}
                            <span className="text-admin-fg font-semibold">{whatsappLabel}</span>.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {resendConfigured ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-sky-500/15 border border-sky-500/30 text-sky-700 admin-dark:text-sky-300 text-xs font-bold">
                                <ShieldCheck size={14} /> Resend conectado
                            </span>
                        ) : (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-700 admin-dark:text-rose-300 text-xs font-bold">
                                <AlertTriangle size={14} /> Resend sin API Key
                            </span>
                        )}
                        {deskcommConnection.configured ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 admin-dark:text-emerald-300 text-xs font-bold">
                                <ShieldCheck size={14} /> DeskcommCRM conectado
                            </span>
                        ) : (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-700 admin-dark:text-rose-300 text-xs font-bold">
                                <AlertTriangle size={14} /> DeskcommCRM sin configurar
                            </span>
                        )}
                    </div>
                </div>

                {/* Interruptores Maestros */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-admin-elevated/70 border border-admin-border rounded-2xl p-4 flex items-center justify-between gap-4">
                        <div className="flex items-start gap-3">
                            <div className="p-2.5 rounded-xl bg-sky-500/15 text-sky-700 admin-dark:text-sky-300 shrink-0">
                                <Mail size={18} />
                            </div>
                            <div>
                                <div className="text-sm font-extrabold text-admin-fg">
                                    Interruptor maestro Correo
                                </div>
                                <p className="text-xs text-admin-fg-secondary mt-0.5">
                                    {emailSettings.enabled
                                        ? 'Correos automáticos activos.'
                                        : 'Correos automáticos pausados (reenvío manual sigue activo).'}
                                </p>
                            </div>
                        </div>
                        <Switch
                            checked={emailSettings.enabled}
                            disabled={isPending}
                            color="sky"
                            onClick={() => onToggleEmailSetting('enabled')}
                            ariaLabel="Interruptor maestro Correo"
                        />
                    </div>

                    <div className="bg-admin-elevated/70 border border-admin-border rounded-2xl p-4 flex items-center justify-between gap-4">
                        <div className="flex items-start gap-3">
                            <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-700 admin-dark:text-emerald-300 shrink-0">
                                <WhatsappIcon className="w-[18px] h-[18px]" />
                            </div>
                            <div>
                                <div className="text-sm font-extrabold text-admin-fg">
                                    Interruptor maestro WhatsApp
                                </div>
                                <p className="text-xs text-admin-fg-secondary mt-0.5">
                                    {waSettings.enabled
                                        ? 'WhatsApps automáticos activos (incluidos recordatorios).'
                                        : 'WhatsApps automáticos pausados (reenvío manual sigue activo).'}
                                </p>
                            </div>
                        </div>
                        <Switch
                            checked={waSettings.enabled}
                            disabled={isPending}
                            color="emerald"
                            onClick={() => onToggleWaSetting('enabled')}
                            ariaLabel="Interruptor maestro WhatsApp"
                        />
                    </div>
                </div>

                {/* Matriz por evento */}
                <div className="divide-y divide-admin-border border-t border-admin-border">
                    <div className="py-2.5 hidden sm:grid sm:grid-cols-[1fr_90px_90px] items-center text-[10px] font-black uppercase tracking-widest text-admin-muted">
                        <span>Evento</span>
                        <span className="text-center">Correo</span>
                        <span className="text-center">WhatsApp</span>
                    </div>

                    {EVENT_ROWS.map((row) => (
                        <div
                            key={row.key}
                            className="py-4 flex flex-col sm:grid sm:grid-cols-[1fr_90px_90px] sm:items-center gap-3"
                        >
                            <div className="min-w-0 pr-2">
                                <div className="text-sm font-bold text-admin-fg">{row.title}</div>
                                <p className="text-xs text-admin-fg-secondary mt-0.5 leading-relaxed">
                                    {row.description}
                                </p>
                            </div>

                            <div className="flex items-center justify-between sm:justify-center gap-2">
                                <span className="text-xs text-sky-700 admin-dark:text-sky-300 font-bold sm:hidden">Correo</span>
                                <div className={!emailSettings.enabled ? 'opacity-50' : ''}>
                                    <Switch
                                        checked={emailSettings[row.key]}
                                        disabled={isPending}
                                        color="sky"
                                        onClick={() => onToggleEmailSetting(row.key)}
                                        ariaLabel={`Correo: ${row.title}`}
                                    />
                                </div>
                            </div>

                            <div className="flex items-center justify-between sm:justify-center gap-2">
                                <span className="text-xs text-emerald-700 admin-dark:text-emerald-300 font-bold sm:hidden">
                                    WhatsApp
                                </span>
                                <div className={!waSettings.enabled ? 'opacity-50' : ''}>
                                    <Switch
                                        checked={waSettings[row.key]}
                                        disabled={isPending}
                                        color="emerald"
                                        onClick={() => onToggleWaSetting(row.key)}
                                        ariaLabel={`WhatsApp: ${row.title}`}
                                    />
                                </div>
                            </div>
                        </div>
                    ))}

                    {/* Sync CRM */}
                    <div className="py-4 flex flex-col sm:grid sm:grid-cols-[1fr_180px] sm:items-center gap-3">
                        <div className="min-w-0 pr-2">
                            <div className="text-sm font-bold text-admin-fg flex items-center gap-2">
                                <span>Registrar oportunidades en DeskcommCRM</span>
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-admin-elevated text-admin-fg-secondary font-bold">
                                    CRM
                                </span>
                            </div>
                            <p className="text-xs text-admin-fg-secondary mt-0.5 leading-relaxed">
                                Crea o actualiza la tarjeta del cliente en el embudo &quot;Pedidos&quot;
                                (Cotización enviada → Confirmado) sin activar respuestas automáticas del bot.
                            </p>
                        </div>
                        <div className="flex items-center justify-between sm:justify-end gap-2">
                            <span className="text-xs text-admin-fg-secondary font-bold sm:hidden">Sincronizar</span>
                            <Switch
                                checked={waSettings.syncDeskcommLeads}
                                disabled={isPending}
                                color="emerald"
                                onClick={() => onToggleWaSetting('syncDeskcommLeads')}
                                ariaLabel="Registrar oportunidades en DeskcommCRM"
                            />
                        </div>
                    </div>
                </div>
            </div>

            {/* ── Card 3: Verificación Rápida ── */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <form
                    onSubmit={handleEmailTestSubmit}
                    className="bg-admin-surface border border-admin-border rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                    <div>
                        <div className="text-[10px] font-black uppercase tracking-widest text-sky-700 admin-dark:text-sky-300 mb-1">
                            Verificación rápida · Correo
                        </div>
                        <h3 className="text-base font-extrabold text-admin-fg">Enviar Correo de prueba</h3>
                        <p className="text-xs text-admin-fg-secondary mt-1">
                            Comprueba que Resend está enviando correos y registrando en Últimos envíos.
                        </p>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                        <input
                            type="email"
                            value={testEmail}
                            onChange={(e) => setTestEmail(e.target.value)}
                            placeholder="tu@email.com"
                            className="flex-1 bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-2.5 text-admin-fg outline-none focus:border-sky-500 text-sm"
                        />
                        <button
                            type="submit"
                            disabled={sendingEmailTest || !resendConfigured}
                            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-slate-950 font-black text-xs cursor-pointer border-none"
                        >
                            <Send size={14} />
                            {sendingEmailTest ? 'Enviando...' : 'Probar Correo'}
                        </button>
                    </div>
                </form>

                <form
                    onSubmit={handleWaTestSubmit}
                    className="bg-admin-surface border border-admin-border rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                    <div>
                        <div className="text-[10px] font-black uppercase tracking-widest text-emerald-700 admin-dark:text-emerald-300 mb-1">
                            Verificación rápida · WhatsApp
                        </div>
                        <h3 className="text-base font-extrabold text-admin-fg">Enviar WhatsApp de prueba</h3>
                        <p className="text-xs text-admin-fg-secondary mt-1">
                            Comprueba al instante que tu agente ({whatsappLabel}) entrega mensajes vía DeskcommCRM.
                        </p>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                        <PhoneInput
                            value={testPhone}
                            onChange={setTestPhone}
                            placeholder="+56 9 1234 5678"
                            className="flex-1 bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-2.5 text-admin-fg outline-none focus:border-emerald-500 text-sm"
                        />
                        <button
                            type="submit"
                            disabled={sendingWaTest || !deskcommConnection.configured}
                            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 font-black text-xs cursor-pointer border-none"
                        >
                            <Send size={14} />
                            {sendingWaTest ? 'Enviando...' : 'Probar WhatsApp'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
