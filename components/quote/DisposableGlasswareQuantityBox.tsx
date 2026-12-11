'use client';

import { Minus, Plus, RotateCcw, GlassWater } from 'lucide-react';
import { DISPOSABLE_CUP_UNIT_PRICE, MIN_DISPOSABLE_CUPS } from '@/lib/config';
import { calculateGlasswareCost, resolveDefaultDisposableGlasswareQty } from '@/lib/glassware';
import { formatCurrency } from '@/lib/utils';

interface Props {
    quantity: number;
    guests: number;
    onChange: (nextQty: number, isManual?: boolean) => void;
    onBlur?: () => void;
    error?: string;
    inputId?: string;
}

export default function DisposableGlasswareQuantityBox({
    quantity,
    guests,
    onChange,
    onBlur,
    error,
    inputId = 'glassware-qty',
}: Props) {
    const defaultForGuests = resolveDefaultDisposableGlasswareQty(guests);
    const effectiveQty = Number.isFinite(quantity) && quantity > 0 ? Math.round(quantity) : 0;
    const cost = calculateGlasswareCost('disposable_pet', effectiveQty);
    const showResetToGuests = guests >= MIN_DISPOSABLE_CUPS && effectiveQty !== defaultForGuests;

    const handleStep = (delta: number) => {
        const next = Math.max(MIN_DISPOSABLE_CUPS, effectiveQty + delta);
        onChange(next, true);
    };

    return (
        <div className="mt-5 rounded-2xl border-2 border-primary/30 bg-primary/[0.04] p-4 sm:p-5 animate-fade-in">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3.5">
                <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                        <GlassWater className="w-4 h-4" />
                    </div>
                    <div>
                        <label
                            htmlFor={inputId}
                            className="block text-sm font-black text-brand-text leading-tight"
                        >
                            Cantidad de vasos PET desechables
                        </label>
                        <p className="text-xs text-brand-text-muted m-0">
                            {formatCurrency(DISPOSABLE_CUP_UNIT_PRICE)} c/u · Mínimo {MIN_DISPOSABLE_CUPS} unid.
                            {guests > 0 ? ` · Sugerido para ${guests} invitados` : ''}
                        </p>
                    </div>
                </div>

                {showResetToGuests && (
                    <button
                        type="button"
                        onClick={() => onChange(defaultForGuests, false)}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline bg-transparent border-none p-0 cursor-pointer self-start sm:self-center"
                    >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Usar invitados ({defaultForGuests})</span>
                    </button>
                )}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3.5">
                {/* Stepper + manual input */}
                <div className="flex items-center gap-1.5 sm:gap-2">
                    <button
                        type="button"
                        onClick={() => handleStep(-10)}
                        disabled={effectiveQty <= MIN_DISPOSABLE_CUPS}
                        aria-label="Restar 10 vasos"
                        className="h-11 px-2.5 rounded-xl border border-brand-border bg-white text-xs font-black text-brand-text hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                    >
                        -10
                    </button>
                    <button
                        type="button"
                        onClick={() => handleStep(-1)}
                        disabled={effectiveQty <= MIN_DISPOSABLE_CUPS}
                        aria-label="Restar 1 vaso"
                        className="h-11 w-10 rounded-xl border border-brand-border bg-white flex items-center justify-center text-brand-text hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                    >
                        <Minus className="w-4 h-4" />
                    </button>

                    <input
                        id={inputId}
                        type="number"
                        inputMode="numeric"
                        min={MIN_DISPOSABLE_CUPS}
                        max={50000}
                        value={quantity > 0 ? quantity : ''}
                        onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === '') {
                                onChange(0, true);
                                return;
                            }
                            const parsed = parseInt(raw, 10);
                            if (!Number.isNaN(parsed)) {
                                onChange(Math.max(0, Math.min(50000, parsed)), true);
                            }
                        }}
                        onBlur={onBlur}
                        className={`h-11 w-24 text-center rounded-xl border bg-white text-base font-black text-brand-text outline-none transition-colors ${
                            error
                                ? 'border-red-400 focus:border-red-500 focus:ring-2 focus:ring-red-100'
                                : 'border-brand-border focus:border-primary focus:ring-2 focus:ring-primary/15'
                        }`}
                    />

                    <button
                        type="button"
                        onClick={() => handleStep(1)}
                        aria-label="Sumar 1 vaso"
                        className="h-11 w-10 rounded-xl border border-brand-border bg-white flex items-center justify-center text-brand-text hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                        <Plus className="w-4 h-4" />
                    </button>
                    <button
                        type="button"
                        onClick={() => handleStep(10)}
                        aria-label="Sumar 10 vasos"
                        className="h-11 px-2.5 rounded-xl border border-brand-border bg-white text-xs font-black text-brand-text hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                        +10
                    </button>
                </div>

                {/* Live cost pill */}
                <div className="flex items-center justify-between sm:justify-end gap-3 rounded-xl bg-white border border-primary/20 px-4 py-2.5">
                    <div className="text-xs text-brand-text-muted font-semibold">
                        <span>{effectiveQty} vasos × {formatCurrency(DISPOSABLE_CUP_UNIT_PRICE)}</span>
                    </div>
                    <div className="text-base sm:text-lg font-black text-primary whitespace-nowrap">
                        +{formatCurrency(cost)}
                    </div>
                </div>
            </div>

            {error && (
                <p className="mt-2.5 text-xs font-bold text-red-600 m-0" role="alert">
                    {error}
                </p>
            )}
        </div>
    );
}
