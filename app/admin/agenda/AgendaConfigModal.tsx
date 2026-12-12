'use client';

import { useState } from 'react';
import { X, Save, RotateCcw, Settings2 } from 'lucide-react';
import {
    DEFAULT_AGENDA_CHECKLIST_CONFIG,
    resolveDefaultRuleForProduct,
    type AgendaChecklistConfig,
    type AgendaGarnishType,
    type AgendaGlassType,
    type AgendaIceType,
    type AgendaProductCatalogItem,
    type ProductAgendaRule,
} from '@/lib/agendaChecklist';
import NumberInput from '@/components/admin/ui/NumberInput';

interface AgendaConfigModalProps {
    initialConfig: AgendaChecklistConfig;
    catalog: AgendaProductCatalogItem[];
    onClose: () => void;
    onSave: (config: AgendaChecklistConfig) => Promise<void>;
}

export default function AgendaConfigModal({
    initialConfig,
    catalog,
    onClose,
    onSave,
}: AgendaConfigModalProps) {
    const [config, setConfig] = useState<AgendaChecklistConfig>(() => ({
        ...initialConfig,
        productRules: { ...initialConfig.productRules },
    }));
    const [saving, setSaving] = useState(false);
    const [search, setSearch] = useState('');

    const configurableProducts = catalog.filter((p) => !p.hideFromRecipes);
    const filteredProducts = configurableProducts.filter((p) =>
        p.name.toLowerCase().includes(search.toLowerCase().trim()),
    );

    const getEffectiveRule = (p: AgendaProductCatalogItem): ProductAgendaRule => {
        return config.productRules[p.id] ?? resolveDefaultRuleForProduct(p.name, p.categoryName);
    };

    const updateProductRule = (
        p: AgendaProductCatalogItem,
        patch: Partial<ProductAgendaRule>,
    ) => {
        const current = getEffectiveRule(p);
        setConfig((prev) => ({
            ...prev,
            productRules: {
                ...prev.productRules,
                [p.id]: { ...current, ...patch },
            },
        }));
    };

    const updateNumber = (key: keyof Omit<AgendaChecklistConfig, 'productRules'>, num: number | null) => {
        setConfig((prev) => ({
            ...prev,
            [key]: num !== null && Number.isFinite(num) && num >= 0 ? num : 0,
        }));
    };

    const handleResetDefaults = () => {
        setConfig({
            ...DEFAULT_AGENDA_CHECKLIST_CONFIG,
            productRules: {},
        });
    };

    const handleSubmit = async () => {
        setSaving(true);
        try {
            await onSave(config);
            onClose();
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4">
            <div className="w-full max-w-4xl max-h-[92vh] bg-admin-surface border border-admin-border rounded-t-2xl md:rounded-2xl flex flex-col overflow-hidden shadow-2xl">
                <div className="px-5 py-4 border-b border-admin-border flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                        <div className="p-2 rounded-lg bg-primary/10 text-primary">
                            <Settings2 size={18} />
                        </div>
                        <div>
                            <h2 className="text-sm font-black text-admin-fg">Configurar Reglas de Agenda</h2>
                            <p className="text-[11px] text-admin-fg-secondary">
                                Ajusta las cantidades base y las reglas de cada cóctel cuando cambie la carta.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-2 rounded-lg text-admin-fg-secondary hover:text-admin-fg hover:bg-admin-elevated"
                        aria-label="Cerrar"
                    >
                        <X size={18} />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-6">
                    {/* Parámetros globales */}
                    <section className="space-y-3">
                        <h3 className="text-xs font-black uppercase tracking-wider text-admin-fg-secondary">
                            Cantidades Base y Equipos
                        </h3>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                            {[
                                { key: 'iceKgPer5L', label: 'Hielo cóctel (kg cada 5L)' },
                                { key: 'dispenserIceKgPerUnit', label: 'Hielo dispensador (kg x disp.)' },
                                { key: 'strawsPer5L', label: 'Bombillas (cada 5L)' },
                                { key: 'garnishPacksPer5L', label: 'Packs Garnish (cada 5L)' },
                                { key: 'mintPacksPer5L', label: 'Packs Menta (cada 5L)' },
                                { key: 'barrelsPerDispenser', label: 'Barriles por Dispensador' },
                                { key: 'dispensersPerTable', label: 'Dispensadores por Mesa' },
                                { key: 'muroTables', label: 'Mesas por Muro' },
                                { key: 'muroPineapplePlates', label: 'Platos Piña por Muro' },
                                { key: 'muroTongs', label: 'Pinzas por Muro' },
                            ].map((field) => (
                                <label key={field.key} className="block bg-admin-elevated/70 border border-admin-border rounded-xl p-3">
                                    <span className="block text-[10px] font-bold text-admin-fg-secondary mb-1.5">
                                        {field.label}
                                    </span>
                                    <NumberInput
                                        mode="decimal"
                                        min={0}
                                        emptyBehavior="zero"
                                        value={config[field.key as keyof Omit<AgendaChecklistConfig, 'productRules'>]}
                                        onValueChange={(v) =>
                                            updateNumber(
                                                field.key as keyof Omit<AgendaChecklistConfig, 'productRules'>,
                                                v,
                                            )
                                        }
                                        className="w-full bg-admin-bg border border-admin-border rounded-lg px-2.5 py-1.5 text-xs font-bold text-admin-fg focus:outline-none focus:border-primary"
                                    />
                                </label>
                            ))}
                        </div>
                    </section>

                    {/* Reglas por cóctel */}
                    <section className="space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <h3 className="text-xs font-black uppercase tracking-wider text-admin-fg-secondary">
                                Reglas por Cóctel ({configurableProducts.length})
                            </h3>
                            <input
                                type="search"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Buscar cóctel..."
                                className="w-full sm:w-56 bg-admin-bg border border-admin-border rounded-lg px-3 py-1.5 text-xs text-admin-fg placeholder:text-admin-muted focus:outline-none focus:border-primary"
                            />
                        </div>

                        <div className="space-y-2">
                            {filteredProducts.map((p) => {
                                const rule = getEffectiveRule(p);
                                return (
                                    <div
                                        key={p.id}
                                        className="bg-admin-elevated/70 border border-admin-border rounded-xl p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                                    >
                                        <div className="min-w-0">
                                            <div className="text-xs font-bold text-admin-fg truncate">
                                                {p.name}
                                                {!p.isActive && (
                                                    <span className="ml-2 text-[10px] font-semibold text-admin-muted">
                                                        (Inactivo)
                                                    </span>
                                                )}
                                            </div>
                                            <div className="text-[10px] text-admin-muted">
                                                {p.categoryName || 'Sin categoría'}
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-center">
                                            <select
                                                value={rule.glassType}
                                                onChange={(e) =>
                                                    updateProductRule(p, {
                                                        glassType: e.target.value as AgendaGlassType,
                                                    })
                                                }
                                                className="bg-admin-bg border border-admin-border rounded-lg px-2 py-1.5 text-[11px] font-semibold text-admin-fg"
                                            >
                                                <option value="vaso_450">Vaso 450 ml</option>
                                                <option value="copa_480">Copa 480 ml</option>
                                                <option value="sour_200">Vaso Sour 200 ml</option>
                                            </select>

                                            <select
                                                value={rule.iceType}
                                                onChange={(e) =>
                                                    updateProductRule(p, {
                                                        iceType: e.target.value as AgendaIceType,
                                                    })
                                                }
                                                className="bg-admin-bg border border-admin-border rounded-lg px-2 py-1.5 text-[11px] font-semibold text-admin-fg"
                                            >
                                                <option value="cubo">Hielo Cubo</option>
                                                <option value="frappe">Hielo Frappé</option>
                                            </select>

                                            <select
                                                value={String(rule.iceFactor)}
                                                onChange={(e) =>
                                                    updateProductRule(p, {
                                                        iceFactor: Number(e.target.value),
                                                    })
                                                }
                                                className="bg-admin-bg border border-admin-border rounded-lg px-2 py-1.5 text-[11px] font-semibold text-admin-fg"
                                            >
                                                <option value="1">Hielo 100% (4kg/5L)</option>
                                                <option value="0.5">Hielo 50% (2kg/5L)</option>
                                                <option value="0">Sin hielo (0%)</option>
                                            </select>

                                            <select
                                                value={rule.garnish}
                                                onChange={(e) =>
                                                    updateProductRule(p, {
                                                        garnish: e.target.value as AgendaGarnishType,
                                                    })
                                                }
                                                className="bg-admin-bg border border-admin-border rounded-lg px-2 py-1.5 text-[11px] font-semibold text-admin-fg"
                                            >
                                                <option value="naranja">Naranja</option>
                                                <option value="limon">Limón</option>
                                                <option value="none">Sin garnish</option>
                                            </select>

                                            <div className="flex items-center gap-3 col-span-2 sm:col-span-1">
                                                <label className="flex items-center gap-1.5 text-[11px] text-admin-fg-secondary cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        checked={rule.mint}
                                                        onChange={(e) =>
                                                            updateProductRule(p, { mint: e.target.checked })
                                                        }
                                                        className="accent-primary"
                                                    />
                                                    Menta
                                                </label>
                                                <label className="flex items-center gap-1.5 text-[11px] text-admin-fg-secondary cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        checked={rule.straws}
                                                        onChange={(e) =>
                                                            updateProductRule(p, { straws: e.target.checked })
                                                        }
                                                        className="accent-primary"
                                                    />
                                                    Bomb.
                                                </label>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                </div>

                <div className="px-5 py-3.5 border-t border-admin-border bg-admin-elevated/70 flex flex-wrap items-center justify-between gap-3">
                    <button
                        type="button"
                        onClick={handleResetDefaults}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-admin-fg-secondary hover:text-admin-fg hover:bg-admin-elevated"
                    >
                        <RotateCcw size={14} />
                        Restaurar valores iniciales
                    </button>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 rounded-xl text-xs font-bold text-admin-fg-secondary hover:bg-admin-elevated"
                        >
                            Cancelar
                        </button>
                        <button
                            type="button"
                            disabled={saving}
                            onClick={handleSubmit}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-black text-xs font-black hover:brightness-110 disabled:opacity-60"
                        >
                            <Save size={14} />
                            {saving ? 'Guardando...' : 'Guardar reglas'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
