import type { ReactNode } from 'react';
import { formatCLP, formatPctDelta } from '@/lib/adminStats';

type DeltaBadgeProps = {
    label: string;
    delta: number;
    amount: number;
    invert?: boolean;
    positiveClass?: string;
    className?: string;
    formatAmount?: (value: number) => string;
};

export function DeltaBadge({
    label,
    delta,
    amount,
    invert = false,
    positiveClass = 'text-emerald-700 admin-dark:text-emerald-400',
    className = '',
    formatAmount = formatCLP,
}: DeltaBadgeProps) {
    const positive = invert ? delta <= 0 : delta >= 0;
    return (
        <div
            className={`text-[11px] font-medium tabular-nums leading-snug ${
                positive ? positiveClass : 'text-rose-700 admin-dark:text-rose-400'
            } ${className}`}
        >
            <span className="text-admin-muted font-normal">{label}: </span>
            <span className="font-semibold">{formatPctDelta(delta)}</span>{' '}
            <span className="opacity-80">({formatAmount(amount)})</span>
        </div>
    );
}

type DeltaChipProps = {
    children: ReactNode;
    positive?: boolean;
};

export function DeltaChip({ children, positive = true }: DeltaChipProps) {
    return (
        <span
            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                positive
                    ? 'bg-emerald-500/12 text-emerald-700 admin-dark:text-emerald-300'
                    : 'bg-rose-500/12 text-rose-700 admin-dark:text-rose-300'
            }`}
        >
            {children}
        </span>
    );
}
