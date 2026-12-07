import type { ReactNode } from 'react';
import { DeltaBadge } from './DeltaBadge';
import { SplitBar } from './SplitBar';

type StatCardProps = {
    label: string;
    value: string;
    icon: ReactNode;
    sub?: string;
    accent?: 'emerald' | 'rose' | 'sky' | 'amber' | 'orange' | 'blue' | 'pink' | 'primary';
    eventAmount?: number;
    directAmount?: number;
    prevDelta?: {
        label: string;
        delta: number;
        amount: number;
        invert?: boolean;
        positiveClass?: string;
        formatAmount?: (value: number) => string;
    };
    yoyDelta?: {
        label: string;
        delta: number;
        amount: number;
        invert?: boolean;
        positiveClass?: string;
        formatAmount?: (value: number) => string;
    };
    className?: string;
};

const iconToneStyles: Record<NonNullable<StatCardProps['accent']>, string> = {
    emerald: 'text-emerald-600 admin-dark:text-emerald-400',
    rose: 'text-rose-600 admin-dark:text-rose-400',
    sky: 'text-sky-600 admin-dark:text-sky-400',
    amber: 'text-admin-accent',
    orange: 'text-orange-600 admin-dark:text-orange-400',
    blue: 'text-sky-600 admin-dark:text-sky-400',
    pink: 'text-admin-accent',
    primary: 'text-admin-accent',
};

export function StatCard({
    label,
    value,
    icon,
    sub,
    accent = 'primary',
    eventAmount,
    directAmount,
    prevDelta,
    yoyDelta,
    className = '',
}: StatCardProps) {
    return (
        <div
            className={`@container bg-admin-surface border border-admin-border rounded-2xl p-4 @md:p-5 hover:border-admin-border-strong transition-colors ${className}`}
        >
            <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-admin-muted text-xs font-medium truncate">{label}</span>
                <div
                    className={`w-8 h-8 rounded-xl bg-admin-elevated flex items-center justify-center shrink-0 ${iconToneStyles[accent]}`}
                >
                    {icon}
                </div>
            </div>
            <div
                className="text-xl @sm:text-2xl font-bold tracking-tight text-admin-fg tabular-nums leading-tight truncate"
                title={value}
            >
                {value}
            </div>
            {sub && <div className="text-admin-fg-secondary text-xs mt-1 truncate">{sub}</div>}
            {eventAmount !== undefined && directAmount !== undefined && (
                <SplitBar event={eventAmount} direct={directAmount} className="mt-3" />
            )}
            {(prevDelta || yoyDelta) && (
                <div className="mt-3 pt-2.5 border-t border-admin-border space-y-1">
                    {prevDelta && (
                        <DeltaBadge
                            label={prevDelta.label}
                            delta={prevDelta.delta}
                            amount={prevDelta.amount}
                            invert={prevDelta.invert}
                            positiveClass={prevDelta.positiveClass}
                            formatAmount={prevDelta.formatAmount}
                        />
                    )}
                    {yoyDelta && (
                        <DeltaBadge
                            label={yoyDelta.label}
                            delta={yoyDelta.delta}
                            amount={yoyDelta.amount}
                            invert={yoyDelta.invert}
                            positiveClass={yoyDelta.positiveClass}
                            formatAmount={yoyDelta.formatAmount}
                        />
                    )}
                </div>
            )}
        </div>
    );
}
