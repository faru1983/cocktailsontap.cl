'use client';

import { useState, useTransition } from 'react';
import {
    AlertTriangle,
    CheckCircle2,
    Clock,
    Loader2,
    Save,
    ShieldCheck,
} from 'lucide-react';
import type { MarketingWaSafetyConfig } from '@/lib/services/marketingWhatsappService';
import { saveWaSafetyConfigAction } from '@/app/actions/admin/marketingActions';
import NumberInput from '@/components/admin/ui/NumberInput';

interface Props {
    initialConfig: MarketingWaSafetyConfig;
    onSaved: (next: MarketingWaSafetyConfig) => void;
}

export default function WhatsappSafetyTab({ initialConfig, onSaved }: Props) {
    const [config, setConfig] = useState<MarketingWaSafetyConfig>(initialConfig);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
    const [isPending, startTransition] = useTransition();

    const maxGlobalForAll = Math.max(0, 250 - config.globalDailyReserveForPipe);
    const maxPerHour = config.messagesPerBatch * 12; // cron cada 5 min
    const sampleAudience = 200;
    const estimatedDays = Math.ceil(sampleAudience / Math.max(1, config.dailyCampaignLimit));

    const handleSave = () => {
        setFeedback(null);
        startTransition(async () => {
            const res = await saveWaSafetyConfigAction(config);
            if (!res.ok) {
                setFeedback({ type: 'error', text: res.error });
                return;
            }
            setConfig(res.config);
            onSaved(res.config);
            setFeedback({
                type: 'ok',
                text: 'Reglas de seguridad WhatsApp guardadas correctamente.',
            });
        });
    };

    return (
        <div className="space-y-5">
            <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                    <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-700 admin-dark:text-emerald-300 shrink-0">
                        <ShieldCheck size={20} />
                    </div>
                    <div>
                        <h2 className="text-base font-bold text-admin-fg">
                            Seguridad Anti-Bloqueo (Línea WhatsApp 56962046212)
                        </h2>
                        <p className="text-xs text-admin-fg-secondary mt-0.5">
                            Estas reglas protegen tu número principal donde atiende Pipe 24/7. Se
                            aplican automáticamente en cada corrida del cron cada 5 minutos.
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    disabled={isPending}
                    onClick={handleSave}
                    className="px-4 py-2.5 rounded-xl bg-primary text-slate-950 font-black text-xs border-none cursor-pointer flex items-center gap-2 shrink-0 disabled:opacity-50"
                >
                    {isPending ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    Guardar configuración
                </button>
            </div>

            {feedback && (
                <div
                    className={`rounded-xl border px-4 py-3 text-sm flex items-center gap-2 ${
                        feedback.type === 'ok'
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 admin-dark:text-emerald-300'
                            : 'bg-red-500/10 border-red-500/30 text-rose-700 admin-dark:text-rose-300'
                    }`}
                >
                    {feedback.type === 'ok' ? (
                        <CheckCircle2 size={16} />
                    ) : (
                        <AlertTriangle size={16} />
                    )}
                    {feedback.text}
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-4">
                    <h3 className="text-sm font-bold text-admin-fg">Límites de Envío y Horario</h3>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-semibold text-admin-fg-secondary mb-1">
                                Máximo mensajes de campaña por día (5–120)
                            </label>
                            <NumberInput
                                mode="integer"
                                min={5}
                                max={120}
                                emptyBehavior="min"
                                value={config.dailyCampaignLimit}
                                onValueChange={(v) => {
                                    if (v === null) return;
                                    setConfig({
                                        ...config,
                                        dailyCampaignLimit: v,
                                    });
                                }}
                                className="w-full px-3.5 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none"
                            />
                            <p className="text-[11px] text-admin-muted mt-1">
                                Recomendado: 25 a 40 al día.
                            </p>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-admin-fg-secondary mb-1">
                                Reserva intocable para Pipe / Recordatorios
                            </label>
                            <NumberInput
                                mode="integer"
                                min={20}
                                max={200}
                                emptyBehavior="min"
                                value={config.globalDailyReserveForPipe}
                                onValueChange={(v) => {
                                    if (v === null) return;
                                    setConfig({
                                        ...config,
                                        globalDailyReserveForPipe: v,
                                    });
                                }}
                                className="w-full px-3.5 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none"
                            />
                            <p className="text-[11px] text-admin-muted mt-1">
                                Tope CRM es 250/día (quedan máx. {maxGlobalForAll} totales/día).
                            </p>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-admin-fg-secondary mb-1">
                                Mensajes por tanda (cada 5 min) (1–5)
                            </label>
                            <NumberInput
                                mode="integer"
                                min={1}
                                max={5}
                                emptyBehavior="min"
                                value={config.messagesPerBatch}
                                onValueChange={(v) => {
                                    if (v === null) return;
                                    setConfig({
                                        ...config,
                                        messagesPerBatch: v,
                                    });
                                }}
                                className="w-full px-3.5 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none"
                            />
                            <p className="text-[11px] text-admin-muted mt-1">
                                Ritmo máximo: ~{maxPerHour} mensajes por hora.
                            </p>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className="block text-xs font-semibold text-admin-fg-secondary mb-1">
                                    Desde (hora Chile)
                                </label>
                                <NumberInput
                                    mode="integer"
                                    min={8}
                                    max={20}
                                    emptyBehavior="min"
                                    value={config.windowStartHour}
                                    onValueChange={(v) => {
                                        if (v === null) return;
                                        setConfig({
                                            ...config,
                                            windowStartHour: v,
                                        });
                                    }}
                                    className="w-full px-3 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-admin-fg-secondary mb-1">
                                    Hasta (hora Chile)
                                </label>
                                <NumberInput
                                    mode="integer"
                                    min={10}
                                    max={22}
                                    emptyBehavior="min"
                                    value={config.windowEndHour}
                                    onValueChange={(v) => {
                                        if (v === null) return;
                                        setConfig({
                                            ...config,
                                            windowEndHour: v,
                                        });
                                    }}
                                    className="w-full px-3 py-2 rounded-xl bg-admin-elevated border border-admin-border text-admin-fg text-sm outline-none"
                                />
                            </div>
                        </div>
                    </div>

                    <div className="pt-3 border-t border-admin-border space-y-3">
                        <label className="flex items-start gap-3 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={config.handoffToHumanOnSend}
                                onChange={(e) =>
                                    setConfig({ ...config, handoffToHumanOnSend: e.target.checked })
                                }
                                className="mt-1"
                            />
                            <div>
                                <div className="text-xs font-bold text-admin-fg">
                                    Dejar conversación en atención manual tras enviar
                                </div>
                                <div className="text-[11px] text-admin-fg-secondary">
                                    Recomendado: evita que Pipe responda automático si el cliente solo
                                    dice &quot;Gracias&quot; o &quot;Ok&quot;.
                                </div>
                            </div>
                        </label>

                        <label className="flex items-start gap-3 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={config.allowSundays}
                                onChange={(e) =>
                                    setConfig({ ...config, allowSundays: e.target.checked })
                                }
                                className="mt-1"
                            />
                            <div>
                                <div className="text-xs font-bold text-admin-fg">
                                    Permitir envíos de marketing los días domingo
                                </div>
                                <div className="text-[11px] text-admin-fg-secondary">
                                    Desactivado por defecto para no molestar en fin de semana.
                                </div>
                            </div>
                        </label>

                        <label className="flex items-start gap-3 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={config.allowLostAudience}
                                onChange={(e) =>
                                    setConfig({ ...config, allowLostAudience: e.target.checked })
                                }
                                className="mt-1"
                            />
                            <div>
                                <div className="text-xs font-bold text-amber-700 admin-dark:text-amber-300">
                                    Permitir enviar WhatsApp al segmento &quot;Perdidos&quot;
                                </div>
                                <div className="text-[11px] text-admin-fg-secondary">
                                    Precaución: los contactos que cancelaron o no respondieron antes
                                    tienen mayor probabilidad de reportar spam en WhatsApp.
                                </div>
                            </div>
                        </label>
                    </div>
                </div>

                {/* Calculadora de ritmo */}
                <div className="lg:col-span-5 bg-admin-surface border border-admin-border rounded-2xl p-5 space-y-4">
                    <h3 className="text-sm font-bold text-admin-fg flex items-center gap-2">
                        <Clock size={16} className="text-primary" /> Simulación de Ritmo Actual
                    </h3>

                    <div className="bg-admin-elevated border border-admin-border rounded-xl p-4 space-y-2.5 text-xs text-admin-fg-secondary">
                        <div className="flex justify-between">
                            <span className="text-admin-fg-secondary">Ventana activa (Chile):</span>
                            <strong className="text-admin-fg">
                                {config.windowStartHour}:00 a {config.windowEndHour}:00 hrs
                            </strong>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-admin-fg-secondary">Velocidad por hora:</span>
                            <strong className="text-admin-fg">Hasta {maxPerHour} msgs/h</strong>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-admin-fg-secondary">Tope diario campaña:</span>
                            <strong className="text-primary">{config.dailyCampaignLimit} msgs/día</strong>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-admin-fg-secondary">Ejemplo (200 clientes):</span>
                            <strong className="text-emerald-700 admin-dark:text-emerald-300">~{estimatedDays} días</strong>
                        </div>
                    </div>

                    <div className="text-xs text-admin-fg-secondary leading-relaxed space-y-1.5">
                        <p>
                            • Todos los contactos presentes en <strong>Omitidos</strong> se saltan
                            automáticamente.
                        </p>
                        <p>
                            • Si un cliente ya recibió un mensaje de la campaña, nunca se duplica
                            gracias al bloqueo único por teléfono.
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}
