'use client';

import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCLP } from '@/lib/adminStats';
import { EmptyState } from '@/components/admin/ui/EmptyState';
import { useAdminTheme } from '@/components/admin/AdminThemeProvider';

export type CategoryBarItem = {
    name: string;
    value: number;
    color?: string;
    suffix?: string;
};

type CategoryBarsProps = {
    items: CategoryBarItem[];
    height?: number;
    defaultColor?: string;
    formatValue?: (value: number, item: CategoryBarItem) => string;
};

export function CategoryBars({
    items,
    height,
    defaultColor = '#8b5cf6',
    formatValue,
}: CategoryBarsProps) {
    const { resolvedTheme } = useAdminTheme();
    const tickColor = resolvedTheme === 'dark' ? '#cbd5e1' : '#334155';

    if (!items.length) {
        return <EmptyState message="Sin datos suficientes." />;
    }

    const chartHeight = height ?? Math.max(180, items.length * 42);
    const data = items.map((item) => ({ ...item, label: item.name }));

    return (
        <div className="w-full" style={{ height: chartHeight }}>
            <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data} layout="vertical" margin={{ top: 0, right: 10, left: 0, bottom: 0 }}>
                    <XAxis type="number" hide />
                    <YAxis
                        type="category"
                        dataKey="label"
                        width={118}
                        tick={{ fill: tickColor, fontSize: 11, fontWeight: 600 }}
                        axisLine={false}
                        tickLine={false}
                    />
                    <Tooltip
                        cursor={{ fill: resolvedTheme === 'dark' ? 'rgba(255,255,255,0.03)' : 'rgba(15,23,42,0.04)' }}
                        content={({ active, payload, label }) => {
                            if (!active || !payload?.length) return null;
                            const val = Number(payload[0]?.value) || 0;
                            const item = items.find((i) => i.name === label);
                            const display = formatValue ? formatValue(val, item!) : formatCLP(val);
                            return (
                                <div className="rounded-xl border border-admin-border-strong bg-admin-surface/95 backdrop-blur-md px-3 py-2 shadow-lg text-xs">
                                    <div className="text-admin-muted font-semibold text-[11px] mb-0.5">{label}</div>
                                    <div className="text-admin-fg font-bold tabular-nums">{display}</div>
                                </div>
                            );
                        }}
                    />
                    <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={14}>
                        {data.map((entry, index) => (
                            <Cell key={index} fill={entry.color || defaultColor} />
                        ))}
                    </Bar>
                </BarChart>
            </ResponsiveContainer>
        </div>
    );
}
