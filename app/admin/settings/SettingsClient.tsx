'use client';

import React from 'react';
import { useState, useTransition } from 'react';
import Link from 'next/link';
import {
    saveAdminSettings,
    updateSiteSetting,
    upsertEventCapacitySetting,
} from '@/app/actions/admin/settingsAdminActions';
import { sendTestReviewEmail } from '@/app/actions/admin/reminderAdminActions';
import {
    saveEventType,
    deleteEventType,
} from '@/app/actions/admin/coverageAdminActions';
import { EVENT_CAPACITY_SETTING_KEY, parseEventCapacityConfig } from '@/lib/eventCapacity';
import Modal from '@/components/admin/Modal';
import CoverageSettings from '@/components/admin/CoverageSettings';
import NumberInput from '@/components/admin/ui/NumberInput';
import { adminTabHref, isUnmodifiedLeftClick, parseAdminTab, replaceAdminTab } from '@/lib/adminTabUrl';
import { 
    Plus, Trash2, Edit2, Calendar, Layout, Cpu, 
    Mail, Star, Check, X, RefreshCw
} from 'lucide-react';
import { ICON_CATALOG, renderIconFromKey } from '@/lib/icons';

type Tab = 'review' | 'events' | 'cobertura' | 'system';
const TAB_IDS = ['review', 'events', 'cobertura', 'system'] as const;
const DEFAULT_TAB: Tab = 'review';

export default function SettingsClient({ 
    reviewMode, 
    reviewTemplate, 
    reviewLink, 
    eventTypes: initialEventTypes, 
    regions,
    comunas,
    siteSettings,
    initialTab,
}: { 
    reviewMode: string; 
    reviewTemplate: string; 
    reviewLink: string; 
    eventTypes: any[]; 
    regions: any[];
    comunas: any[]; 
    siteSettings: any[];
    initialTab?: string;
}) {
    const [tab, setTabState] = useState<Tab>(() => {
        const normalized = initialTab === 'comunas' ? 'cobertura' : initialTab;
        return parseAdminTab(normalized, TAB_IDS, DEFAULT_TAB);
    });
    const setTab = (next: Tab) => {
        setTabState(next);
        replaceAdminTab(next, DEFAULT_TAB);
    };
    const [isPending, startTransition] = useTransition();
    const [saved, setSaved] = useState(false);

    // ─── Capacidad Diaria de Equipos ────────────────────────────────────────
    const initialCapacity = parseEventCapacityConfig(
        siteSettings.find((s: any) => s.key === EVENT_CAPACITY_SETTING_KEY)?.value,
    );
    const [portableCapacity, setPortableCapacity] = useState<number>(initialCapacity.portableDispensers);
    const [muroCapacity, setMuroCapacity] = useState<number>(initialCapacity.muroDispensers);
    const [capacitySaved, setCapacitySaved] = useState(false);
    const [capacityError, setCapacityError] = useState<string | null>(null);

    const handleSaveCapacity = () => {
        setCapacityError(null);
        startTransition(async () => {
            const res = await upsertEventCapacitySetting({
                portableDispensers: portableCapacity,
                muroDispensers: muroCapacity,
            });
            if (res.success) {
                setCapacitySaved(true);
                setTimeout(() => setCapacitySaved(false), 3000);
            } else {
                setCapacityError(res.error || 'No se pudo guardar la capacidad.');
            }
        });
    };

    // ─── Post-Venta State ───────────────────────────────────────────────────
    const [mode, setMode] = useState(reviewMode);
    const [template, setTemplate] = useState(reviewTemplate);
    const [link, setLink] = useState(reviewLink);
    const [testEmail, setTestEmail] = useState('');
    const [isTesting, setIsTesting] = useState(false);
    const [testResult, setTestResult] = useState<{ s: boolean; m: string } | null>(null);

    const handleSaveGeneral = (formData: FormData) => {
        startTransition(async () => {
            const res = await saveAdminSettings(formData);
            if (res.success) { setSaved(true); setTimeout(() => setSaved(false), 3000); }
        });
    };

    const handleTest = async () => {
        if (!testEmail) return;
        setIsTesting(true);
        setTestResult(null);
        try {
            const res = await sendTestReviewEmail(testEmail, template, link);
            if (res.success) {
                setTestResult({ s: true, m: 'Email de prueba enviado.' });
                setTimeout(() => setTestResult(null), 4000);
            } else {
                setTestResult({ s: false, m: res.error || 'Error al enviar.' });
            }
        } catch (e) {
            setTestResult({ s: false, m: 'Error de conexión.' });
        } finally {
            setIsTesting(false);
        }
    };

    // ─── Event Types / Comunas / Site Settings Logic ──────────────────────────
    const [modalData, setModalData] = useState<{ isOpen: boolean; type: 'event' | 'system' | null; data: any }>({ isOpen: false, type: null, data: null });

    const openModal = (type: 'event' | 'system', item: any = null) => {
        setModalData({
            isOpen: true,
            type,
            data: item || (
                type === 'event' ? { name: '', icon: 'GlassWater', display_order: 0 } : 
                { key: '', value: '', category: 'global', is_active: true, description: '' }
            )
        });
    };

    const closeModal = () => setModalData({ isOpen: false, type: null, data: null });

    const handleSaveItem = async (e: React.FormEvent) => {
        e.preventDefault();
        const { type, data } = modalData;
        startTransition(async () => {
            try {
                if (type === 'event') await saveEventType(data);
                else if (type === 'system') await updateSiteSetting(data.id, { value: data.value, is_active: data.is_active });
                closeModal();
            } catch (err: any) {
                alert('Error al guardar: ' + err.message);
            }
        });
    };

    const handleDelete = async (id: string, name: string) => {
        if (!confirm(`¿Estás seguro de que quieres eliminar "${name}"?`)) return;
        startTransition(async () => {
            try {
                await deleteEventType(id);
            } catch (err: any) {
                alert('Error al eliminar: ' + err.message);
            }
        });
    };

    const renderIcon = (iconKey: string, size: number = 24, className?: string) => {
        return renderIconFromKey(iconKey, size, className);
    };

    return (
        <div className="pb-16 w-full">
            {/* Header Simplified */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
                <div>
                    <h1 className="text-admin-fg text-2xl font-black mb-1 capitalize">Configuración</h1>
                    <p className="text-admin-muted text-sm">Gestión avanzada del sistema</p>
                </div>
            </div>

            {/* Tabs matching the new standard */}
            <div className="flex gap-1.5 border-b border-admin-border mb-8 pb-3 overflow-x-auto scrollbar-none">
                {[
                    { id: 'review' as const, label: 'Post-Venta' },
                    { id: 'events' as const, label: 'Eventos' },
                    { id: 'system' as const, label: 'Cerebro Central' },
                    { id: 'cobertura' as const, label: 'Cobertura' },
                ].map((t) => (
                    <Link
                        key={t.id}
                        href={adminTabHref('/admin/settings', t.id, DEFAULT_TAB)}
                        scroll={false}
                        aria-current={tab === t.id ? 'page' : undefined}
                        onClick={(e) => {
                            if (!isUnmodifiedLeftClick(e)) return;
                            e.preventDefault();
                            setTab(t.id);
                        }}
                        className={`px-4 py-2 rounded-lg text-sm font-bold transition-all whitespace-nowrap cursor-pointer no-underline ${
                            tab === t.id ? 'bg-[#E2A049]/10 text-admin-accent' : 'text-admin-muted hover:text-admin-fg-secondary'
                        }`}
                    >
                        {t.label}
                    </Link>
                ))}
            </div>

            <div className="animate-in fade-in duration-500">
                {/* ─── TAB: REVIEW ───────────────────────────────────────────────────── */}
                {tab === 'review' && (
                    <div className="bg-admin-surface rounded-2xl border border-admin-border p-6 md:p-8 max-w-2xl shadow-xl">
                        <h2 className="text-admin-fg text-lg font-black mb-6 flex items-center gap-3"><Star className="text-admin-accent" size={22} /> Email de Reseñas</h2>
                        <form action={handleSaveGeneral} className="flex flex-col gap-6">
                            <div>
                                <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-3 ml-1">Modo de envío</label>
                                <div className="grid grid-cols-2 gap-3">
                                    {[{ v: 'manual', l: 'Manual' }, { v: 'auto', l: 'Automático' }].map(opt => (
                                        <label key={opt.v} className={`flex items-center justify-center gap-3 p-4 rounded-xl cursor-pointer border-2 transition-all ${
                                            mode === opt.v 
                                            ? 'border-[#E2A049] bg-[rgba(226,160,73,0.08)]' 
                                            : 'border-admin-border bg-white/3'
                                        }`}>
                                            <input type="radio" name="review_mode" value={opt.v} checked={mode === opt.v} onChange={() => setMode(opt.v)} className="accent-[#E2A049]" />
                                            <span className={`text-sm font-black ${mode === opt.v ? 'text-admin-accent' : 'text-admin-fg-secondary'}`}>{opt.l}</span>
                                        </label>
                                    ))}
                                </div>
                            </div>
                            <div>
                                <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-3 ml-1">Enlace de Calificación Google</label>
                                <input type="url" name="review_link" value={link} onChange={e => setLink(e.target.value)} placeholder="https://g.page/..." 
                                    className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-3 text-admin-fg outline-none focus:border-[#E2A049] transition-colors text-sm" 
                                />
                            </div>
                            <div>
                                <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-3 ml-1">Plantilla de Correo <span className="text-admin-muted lowercase ml-2 font-bold">(Usa {'{nombre}'} para nombre cliente)</span></label>
                                <textarea name="review_template" value={template} onChange={e => setTemplate(e.target.value)} rows={6} 
                                    className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-4 text-admin-fg outline-none focus:border-[#E2A049] transition-colors text-sm resize-none leading-relaxed" 
                                />
                            </div>
                            <div className="pt-6 border-t border-admin-border flex flex-col sm:flex-row justify-between items-center gap-6">
                                <button type="submit" disabled={isPending} 
                                    className="w-full sm:w-auto bg-[#E2A049] text-black px-8 py-3.5 rounded-2xl font-black text-sm active:scale-95 transition-transform flex items-center justify-center gap-2 shadow-lg shadow-[#E2A049]/10 disabled:opacity-50"
                                >
                                    {isPending ? <RefreshCw className="animate-spin" size={16}/> : saved ? <Check size={16}/> : <Check size={16}/>}
                                    {isPending ? 'Procesando' : saved ? 'Guardado Exitosamente' : 'Actualizar Plantilla'}
                                </button>
                                
                                <div className="flex w-full sm:w-auto gap-3 items-center">
                                    <input type="email" placeholder="Email de simulación" value={testEmail} onChange={e => setTestEmail(e.target.value)} 
                                        className="flex-1 sm:w-48 bg-admin-elevated/70 border border-admin-border rounded-xl px-3 py-2 text-admin-fg text-xs outline-none focus:border-sky-500 transition-colors" 
                                    />
                                    <button type="button" onClick={handleTest} disabled={isTesting || !testEmail} 
                                        className="bg-sky-500/10 text-sky-700 admin-dark:text-sky-300 px-4 py-2 rounded-xl font-bold text-xs hover:bg-sky-500/20 active:scale-95 transition-all disabled:opacity-30"
                                    >
                                        {isTesting ? 'Procesando...' : 'Enviar Prueba'}
                                    </button>
                                </div>
                            </div>
                            {testResult && (
                                <div className={`text-xs font-bold p-3 rounded-lg flex items-center gap-2 ${testResult.s ? 'bg-emerald-500/10 text-emerald-700 admin-dark:text-emerald-300 border border-emerald-500/20' : 'bg-rose-500/10 text-rose-700 admin-dark:text-rose-300 border border-rose-500/20'}`}>
                                    {testResult.s ? <Check size={14}/> : <X size={14}/>} {testResult.m}
                                </div>
                            )}
                        </form>
                    </div>
                )}

                {/* ─── TAB: EVENTS ───────────────────────────────────────────────────── */}
                {tab === 'events' && (
                    <div className="max-w-4xl space-y-8">
                        {/* Capacidad Diaria de Equipos */}
                        <div className="bg-admin-surface rounded-2xl border border-admin-border p-5 sm:p-6 shadow-xl">
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
                                <div>
                                    <h2 className="text-admin-fg text-lg font-black">Capacidad Diaria de Equipos</h2>
                                    <p className="text-admin-fg-secondary text-xs mt-1">
                                        Restringe las reservas web y consultas de Pipe según tu stock diario. Cada dispensador portátil soporta hasta 2 barriles (5L o 10L) y al día siguiente quedan disponibles nuevamente.
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={handleSaveCapacity}
                                    className="bg-[#E2A049] text-black px-4 py-2 rounded-xl font-black text-xs sm:text-sm flex items-center gap-2 transition-transform active:scale-95 shadow-lg shadow-[#E2A049]/10 shrink-0 disabled:opacity-50"
                                >
                                    {capacitySaved ? <Check size={16} /> : null}
                                    {capacitySaved ? 'Guardado' : 'Guardar Capacidad'}
                                </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="bg-admin-elevated/70 rounded-xl p-4 border border-admin-border">
                                    <label className="block text-[10px] font-black uppercase tracking-widest text-admin-fg-secondary mb-2">
                                        Dispensadores Portátiles por día
                                    </label>
                                    <NumberInput
                                        mode="integer"
                                        min={0}
                                        max={100}
                                        value={portableCapacity}
                                        emptyBehavior="zero"
                                        onValueChange={(v) => setPortableCapacity(Math.max(0, v ?? 0))}
                                        className="w-full px-3.5 py-2.5 bg-admin-elevated border border-admin-border rounded-xl text-admin-fg font-black text-base focus:outline-none focus:border-[#E2A049]"
                                    />
                                    <p className="text-admin-muted text-[11px] mt-1.5">
                                        Capacidad máxima teórica: hasta {portableCapacity * 2} barriles/día (2 por dispensador).
                                    </p>
                                </div>
                                <div className="bg-admin-elevated/70 rounded-xl p-4 border border-admin-border">
                                    <label className="block text-[10px] font-black uppercase tracking-widest text-admin-fg-secondary mb-2">
                                        Muros de Coctelería por día
                                    </label>
                                    <NumberInput
                                        mode="integer"
                                        min={0}
                                        max={50}
                                        value={muroCapacity}
                                        emptyBehavior="zero"
                                        onValueChange={(v) => setMuroCapacity(Math.max(0, v ?? 0))}
                                        className="w-full px-3.5 py-2.5 bg-admin-elevated border border-admin-border rounded-xl text-admin-fg font-black text-base focus:outline-none focus:border-[#E2A049]"
                                    />
                                    <p className="text-admin-muted text-[11px] mt-1.5">
                                        Eventos con barriles de 20L/30L (1 Muro por evento).
                                    </p>
                                </div>
                            </div>
                            {capacityError && (
                                <p className="mt-3 text-xs text-rose-700 admin-dark:text-rose-300 font-bold">{capacityError}</p>
                            )}
                        </div>

                        <div>
                        <div className="flex justify-between items-center mb-6">
                            <h2 className="text-admin-fg text-lg font-black">Repertorio de Eventos</h2>
                            <button onClick={() => openModal('event')} 
                                className="bg-[#E2A049] text-black px-4 py-2 rounded-xl font-black text-xs sm:text-sm flex items-center gap-2 transition-transform active:scale-95 shadow-lg shadow-[#E2A049]/10"
                            >
                                <Plus size={16} /> <span className="hidden sm:inline">Nuevo Tipo</span>
                            </button>
                        </div>

                        {/* Table View (Desktop) */}
                        <div className="hidden md:block bg-admin-surface rounded-2xl border border-admin-border overflow-hidden shadow-xl">
                            <table className="w-full border-collapse">
                                <thead>
                                    <tr className="bg-white/[0.02]">
                                        <th className="text-left px-6 py-4 text-admin-muted text-[10px] font-black uppercase tracking-widest border-b border-admin-border">Icono</th>
                                        <th className="text-left px-6 py-4 text-admin-muted text-[10px] font-black uppercase tracking-widest border-b border-admin-border">Denominación</th>
                                        <th className="text-left px-6 py-4 text-admin-muted text-[10px] font-black uppercase tracking-widest border-b border-admin-border">Orden</th>
                                        <th className="text-right px-6 py-4 text-admin-muted text-[10px] font-black uppercase tracking-widest border-b border-admin-border">Acciones</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {initialEventTypes.map(item => (
                                        <tr key={item.id} className="border-t border-white/[0.03] hover:bg-white/[0.01] transition-colors">
                                            <td className="px-6 py-4">
                                                <div className="w-10 h-10 flex items-center justify-center bg-admin-elevated/70 shadow-inner rounded-xl border border-admin-border text-admin-accent">
                                                    {renderIcon(item.icon, 20)}
                                                </div>
                                            </td>
                                            <td className="px-6 py-4 text-admin-fg font-bold text-sm">{item.name}</td>
                                            <td className="px-6 py-4 text-admin-muted font-bold text-xs">#{item.display_order}</td>
                                            <td className="px-6 py-4 text-right">
                                                <div className="flex gap-2 justify-end">
                                                    <button onClick={() => openModal('event', item)} className="p-2 text-admin-muted hover:text-admin-accent transition-colors"><Edit2 size={16} /></button>
                                                    <button onClick={() => handleDelete(item.id, item.name)} className="p-2 text-admin-muted hover:text-rose-700 admin-dark:text-rose-300 transition-colors"><Trash2 size={16} /></button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {/* Card View (Mobile) */}
                        <div className="grid grid-cols-1 gap-3 md:hidden">
                            {initialEventTypes.map(item => (
                                <div key={item.id} className="bg-admin-surface p-4 rounded-xl border border-admin-border shadow-md flex justify-between items-center transition-transform active:scale-[0.98]">
                                    <div className="flex items-center gap-4 min-w-0">
                                        <div className="w-10 h-10 flex items-center justify-center bg-admin-elevated/70 rounded-xl border border-admin-border text-admin-accent shrink-0 shadow-inner">
                                            {renderIcon(item.icon, 20)}
                                        </div>
                                        <div className="min-w-0">
                                            <div className="text-admin-fg font-bold text-base truncate">{item.name}</div>
                                            <div className="text-admin-muted text-[10px] font-black uppercase tracking-widest mt-0.5">Orden: {item.display_order}</div>
                                        </div>
                                    </div>
                                    <div className="flex gap-2 shrink-0">
                                        <button onClick={() => openModal('event', item)} className="p-2.5 bg-admin-elevated rounded-lg text-admin-fg-secondary hover:text-admin-accent"><Edit2 size={16} /></button>
                                        <button onClick={() => handleDelete(item.id, item.name)} className="p-2.5 bg-rose-500/10 rounded-lg text-rose-700 admin-dark:text-rose-300"><Trash2 size={16} /></button>
                                    </div>
                                </div>
                            ))}
                        </div>
                        </div>
                    </div>
                )}

                {/* ─── TAB: COBERTURA ────────────────────────────────────────────────── */}
                {tab === 'cobertura' && (
                    <CoverageSettings
                        regions={regions}
                        comunas={comunas}
                        blueExpressRates={
                            siteSettings.find((s: { key: string }) => s.key === 'blue_express_home_rates')?.value
                        }
                        blueExpressTransitDays={
                            siteSettings.find((s: { key: string }) => s.key === 'blue_express_transit_days')?.value
                        }
                        shippingMethodsConfig={
                            siteSettings.find((s: { key: string }) => s.key === 'shipping_methods_config')?.value
                        }
                    />
                )}

                {/* ─── TAB: SYSTEM (Cerebro Central) ────────────────────────────────── */}
                {tab === 'system' && (
                    <div className="max-w-6xl">
                        <div className="mb-6">
                            <h2 className="text-admin-fg text-lg font-black mb-1">Automatizaciones y Configuración</h2>
                            <p className="text-admin-muted text-sm">Gestionar plantillas de comunicación, agenda y reglas globales.</p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                            {['emails', 'calendar', 'contacts'].map(cat => (
                                <div key={cat} className="flex flex-col h-full bg-admin-surface rounded-2xl border border-admin-border p-6 shadow-xl">
                                    <h3 className="text-admin-fg text-sm font-black mb-5 flex items-center gap-3">
                                        <span className={`p-2 rounded-xl ${cat === 'emails' ? 'bg-sky-500/10 text-sky-700 admin-dark:text-sky-300' : cat === 'calendar' ? 'bg-emerald-500/10 text-emerald-700 admin-dark:text-emerald-300' : 'bg-amber-500/10 text-amber-700 admin-dark:text-amber-300'}`}>
                                            {cat === 'emails' ? <Mail size={16} /> : cat === 'calendar' ? <Calendar size={16} /> : <Cpu size={16} />}
                                        </span>
                                        {cat === 'emails' ? 'Plantillas de Correo' : cat === 'calendar' ? 'Eventos Google Calendar' : 'Integración G-Contacts'}
                                    </h3>
                                    <div className="flex flex-col gap-3 overflow-y-auto max-h-[500px] pr-1 scrollbar-thin scrollbar-thumb-white/10">
                                        {siteSettings.filter((s: any) => s.category === cat).map((setting: any) => {
                                            const isDirect = setting.key.includes('direct_sale');
                                            const isDraft = setting.key.includes('draft');
                                            const isConfirmed = setting.key.includes('confirmed') && !isDirect;

                                            return (
                                                <div key={setting.id} onClick={() => openModal('system', setting)} 
                                                    className="group bg-admin-elevated/70 hover:bg-admin-elevated/70 p-4 rounded-xl border border-admin-border hover:border-[#E2A049]/30 cursor-pointer transition-all active:scale-[0.98]"
                                                >
                                                    <div className="flex justify-between items-start mb-2">
                                                        <div className="flex flex-col gap-1">
                                                            <span className="text-admin-fg text-xs font-black group-hover:text-admin-accent transition-colors">{setting.description || setting.key}</span>
                                                            <div className="flex gap-1.5 items-center">
                                                                {isDirect ? (
                                                                    <span className="text-[7px] bg-sky-500/20 text-sky-700 admin-dark:text-sky-300 px-1.5 py-0.5 rounded font-black tracking-widest uppercase border border-sky-500/10">Compra Directa</span>
                                                                ) : (
                                                                    <span className="text-[7px] bg-emerald-500/20 text-emerald-700 admin-dark:text-emerald-300 px-1.5 py-0.5 rounded font-black tracking-widest uppercase border border-emerald-500/10">Evento</span>
                                                                )}
                                                                {isDraft && <span className="text-[7px] bg-admin-elevated text-admin-fg/40 px-1.5 py-0.5 rounded font-black tracking-widest uppercase">Borrador</span>}
                                                                {isConfirmed && <span className="text-[7px] bg-admin-elevated text-admin-fg/40 px-1.5 py-0.5 rounded font-black tracking-widest uppercase">Confirmación</span>}
                                                            </div>
                                                        </div>
                                                        {!setting.is_active && (
                                                            <span className="text-[8px] bg-rose-500/20 text-rose-700 admin-dark:text-rose-300 px-2 py-0.5 rounded-md font-black tracking-widest uppercase">Inactivo</span>
                                                        )}
                                                    </div>
                                                    <p className="text-admin-fg-secondary text-[10px] leading-relaxed line-clamp-2 italic font-mono bg-admin-elevated/70 p-2 rounded-lg border border-admin-border">
                                                        {setting.value}
                                                    </p>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>

            {/* ─── MODAL: EVENT / COMUNA / SYSTEM ─────────────────────────────────── */}
            {modalData.isOpen && modalData.data && (
                <Modal
                    isOpen={modalData.isOpen}
                    onClose={closeModal}
                    title={
                        modalData.type === 'event' ? (modalData.data?.id ? 'Editar Evento' : 'Nuevo Evento') : 
                        'Ajuste Sensible'
                    }
                >
                    <form onSubmit={handleSaveItem} className="flex flex-col gap-6 px-1">
                        {modalData.type === 'event' ? (
                            <>
                                <div>
                                    <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-3 text-left">Denominación</label>
                                    <input type="text" required value={modalData.data.name} onChange={e => setModalData({ ...modalData, data: { ...modalData.data, name: e.target.value } })} 
                                        className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-3 text-admin-fg outline-none focus:border-[#E2A049] transition-colors text-sm font-bold" 
                                    />
                                </div>
                                <div>
                                    <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-3 text-left">Representación Visual (Icono)</label>
                                    <div className="grid grid-cols-4 sm:grid-cols-5 gap-2 max-h-[220px] overflow-y-auto p-2 bg-admin-elevated/70 rounded-xl border border-admin-border scrollbar-thin scrollbar-thumb-white/10">
                                        {ICON_CATALOG.map((iconItem) => {
                                            const isSelected = modalData.data.icon?.toLowerCase() === iconItem.id.toLowerCase();
                                            return (
                                                <button 
                                                    key={iconItem.id} 
                                                    type="button"
                                                    onClick={() => setModalData({ ...modalData, data: { ...modalData.data, icon: iconItem.id } })}
                                                    className={`aspect-square flex flex-col items-center justify-center p-2 rounded-xl transition-all border ${isSelected ? 'bg-[#E2A049]/20 border-[#E2A049] text-admin-accent shadow-inner' : 'bg-admin-elevated border-admin-border text-admin-fg-secondary hover:bg-admin-elevated hover:border-admin-border'}`}
                                                    title={iconItem.name}
                                                >
                                                    {React.createElement(iconItem.component, { size: 24 })}
                                                    <span className="text-[8px] mt-1.5 font-bold truncate w-full text-center tracking-tight">{iconItem.name}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-3 text-left">Ordenanza</label>
                                    <NumberInput
                                        mode="integer"
                                        min={0}
                                        required
                                        value={modalData.data.display_order}
                                        emptyBehavior="zero"
                                        onValueChange={(v) =>
                                            setModalData({
                                                ...modalData,
                                                data: { ...modalData.data, display_order: v ?? 0 },
                                            })
                                        }
                                        className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-3 text-admin-fg outline-none focus:border-[#E2A049] transition-colors text-sm font-bold"
                                    />
                                </div>
                            </>
                        ) : (
                            <>
                                <div className="space-y-4">
                                    <div className="flex justify-between items-center bg-admin-elevated/70 p-4 rounded-xl border border-admin-border">
                                        <label className="block text-admin-fg text-sm font-black tracking-tight text-left">{modalData.data.description || modalData.data.key}</label>
                                        <label className="flex items-center gap-3 cursor-pointer group">
                                            <input type="checkbox" checked={modalData.data.is_active} onChange={e => setModalData({ ...modalData, data: { ...modalData.data, is_active: e.target.checked } })} 
                                                className="w-5 h-5 accent-[#E2A049] cursor-pointer rounded-md bg-admin-elevated/70 border-admin-border" 
                                            />
                                            <span className="text-[10px] font-black text-admin-muted group-hover:text-admin-fg-secondary transition-colors uppercase tracking-widest">Habilitado</span>
                                        </label>
                                    </div>
                                    <textarea 
                                        rows={8} 
                                        value={modalData.data.value} 
                                        onChange={e => setModalData({ ...modalData, data: { ...modalData.data, value: e.target.value } })} 
                                        className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-4 text-emerald-700 admin-dark:text-emerald-300 text-xs md:text-sm font-mono focus:outline-none focus:border-[#E2A049] transition-all resize-y leading-relaxed shadow-inner" 
                                    />
                                    <div className="bg-sky-500/5 p-4 rounded-xl border border-sky-500/10">
                                        <p className="m-0 text-[10px] text-sky-700 admin-dark:text-sky-300 font-black uppercase tracking-widest mb-2 flex items-center gap-1.5"><Layout size={12}/> Variables Disponibles de Contexto:</p>
                                        <div className="flex flex-wrap gap-1.5">
                                            {(modalData.data.category === 'calendar' 
                                                ? ['full_name', 'email', 'phone', 'event_date', 'pickup_date', 'start_time', 'pickup_time', 'event_type', 'comuna', 'address', 'guests', 'total_liters', 'link', 'items_list', 'total_price', 'payments_summary', 'comments'] 
                                                : ['full_name', 'event_date', 'first_name', 'quote_url']
                                            ).map(variable => (
                                                <code key={variable} className="bg-admin-elevated/70 text-admin-fg-secondary text-[10px] font-bold px-2 py-0.5 rounded-md border border-admin-border">{`{{${variable}}}`}</code>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            </>
                        )}
                        <button type="submit" disabled={isPending} 
                            className="mt-6 w-full py-4 bg-[#E2A049] text-black rounded-2xl font-black text-sm shadow-xl active:scale-95 transition-transform flex items-center justify-center gap-2 disabled:opacity-50"
                        >
                            {isPending ? <RefreshCw className="animate-spin" size={16}/> : <Check size={16}/>}
                            {isPending ? 'Sincronizando Cambios...' : 'Consolidar Cambios al Sistema'}
                        </button>
                    </form>
                </Modal>
            )}
        </div>
    );
}
