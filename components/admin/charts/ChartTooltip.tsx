'use client';

import { formatCLP } from '@/lib/adminStats';

type TooltipPayloadItem = {
    name?: string;
    value?: number;
    color?: string;
    dataKey?: string;
};

type ChartTooltipProps = {
    active?: boolean;
    payload?: TooltipPayloadItem[];
    label?: string;
    formatValue?: (value: number) => string;
};

export function ChartTooltip({ active, payload, label, formatValue = formatCLP }: ChartTooltipProps) {
    if (!active || !payload?.length) return null;

    return (
        <div className="rounded-xl border border-admin-border-strong bg-admin-surface/95 backdrop-blur-md px-3.5 py-2.5 shadow-lg">
            {label && (
                <div className="text-admin-muted text-[11px] font-semibold uppercase tracking-wider mb-1.5">
                    {label}
                </div>
            )}
            <div className="space-y-1">
                {payload.map((item) => (
                    <div key={`${item.dataKey}-${item.name}`} className="flex items-center justify-between gap-4 text-xs">
                        <span className="flex items-center gap-2 text-admin-fg-secondary font-medium">
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: item.color }} />
                            {item.name}
                        </span>
                        <span className="text-admin-fg font-bold tabular-nums">
                            {formatValue(Number(item.value) || 0)}
                        </span>
                    </div>
                ))}
            </div>
        </div>
    );
}
