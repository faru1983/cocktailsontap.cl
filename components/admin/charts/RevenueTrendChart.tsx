'use client';

import { useState } from 'react';
import {
    Bar,
    CartesianGrid,
    ComposedChart,
    Legend,
    Line,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import type { TrendPoint } from '@/lib/adminStats';
import { formatCLP, formatLiters } from '@/lib/adminStats';
import { ChartTooltip } from './ChartTooltip';
import { EmptyState } from '@/components/admin/ui/EmptyState';
import { SegmentedControl } from '@/components/admin/ui/SegmentedControl';
import { useAdminTheme } from '@/components/admin/AdminThemeProvider';

type ChartViewMode = 'summary' | 'lanes' | 'yoy' | 'liters';

type RevenueTrendChartProps = {
    data: TrendPoint[];
    height?: number;
    showLegend?: boolean;
    interactive?: boolean;
};

const CHART_COLORS = {
    total: '#E2A049',
    totalLight: '#B5731B',
    event: '#10b981',
    direct: '#f97316',
    expense: '#f43f5e',
    prev: '#64748b',
    liters: '#0ea5e9',
};

export function RevenueTrendChart({
    data,
    height = 300,
    showLegend = true,
    interactive = true,
}: RevenueTrendChartProps) {
    const { resolvedTheme } = useAdminTheme();
    const hasLiters = data.some((d) => typeof d.liters === 'number');
    const [mode, setMode] = useState<ChartViewMode>('summary');

    if (!data.length) {
        return <EmptyState message="Sin datos de tendencia para este periodo." />;
    }

    const isDark = resolvedTheme === 'dark';
    const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(17,19,24,0.07)';
    const xTickColor = isDark ? '#94a3b8' : '#475467';
    const yTickColor = isDark ? '#7c8496' : '#667085';
    const primaryStroke = isDark ? CHART_COLORS.total : CHART_COLORS.totalLight;

    const chartData = data.map((d) => ({
        ...d,
        name: d.label,
        total: d.revenue,
    }));

    const modeOptions: { value: ChartViewMode; label: string }[] = [
        { value: 'summary', label: 'Ventas vs Gastos' },
        { value: 'lanes', label: 'Eventos vs Directas' },
        { value: 'yoy', label: 'vs Año ant.' },
        ...(hasLiters ? [{ value: 'liters' as const, label: 'Litros' }] : []),
    ];

    return (
        <div className="space-y-3">
            {interactive && (
                <div className="flex justify-end">
                    <SegmentedControl
                        value={mode}
                        options={modeOptions}
                        onChange={(v) => setMode(v)}
                        ariaLabel="Vista del gráfico de tendencia"
                        size="sm"
                    />
                </div>
            )}
            <div className="w-full" style={{ height }}>
                <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid stroke={gridColor} vertical={false} />
                        <XAxis
                            dataKey="name"
                            tick={{ fill: xTickColor, fontSize: 11, fontWeight: 600 }}
                            axisLine={false}
                            tickLine={false}
                        />
                        <YAxis
                            tickFormatter={(v) =>
                                mode === 'liters' ? `${Math.round(v)}L` : formatCLP(v).replace('$', '$ ')
                            }
                            tick={{ fill: yTickColor, fontSize: 10 }}
                            axisLine={false}
                            tickLine={false}
                            width={mode === 'liters' ? 48 : 72}
                        />
                        <Tooltip content={<ChartTooltip formatValue={mode === 'liters' ? formatLiters : formatCLP} />} />
                        {showLegend && (
                            <Legend
                                wrapperStyle={{ fontSize: 11, fontWeight: 600 }}
                                formatter={(value) => <span className="text-admin-fg-secondary">{value}</span>}
                            />
                        )}

                        {mode === 'summary' && (
                            <>
                                <Bar
                                    dataKey="total"
                                    name="Ventas"
                                    fill={primaryStroke}
                                    radius={[6, 6, 0, 0]}
                                    maxBarSize={36}
                                />
                                <Line
                                    type="monotone"
                                    dataKey="expenses"
                                    name="Gastos"
                                    stroke={CHART_COLORS.expense}
                                    strokeWidth={2.25}
                                    dot={{ r: 3, fill: CHART_COLORS.expense }}
                                />
                            </>
                        )}

                        {mode === 'lanes' && (
                            <>
                                <Bar
                                    dataKey="event"
                                    name="Eventos"
                                    stackId="rev"
                                    fill={CHART_COLORS.event}
                                    radius={[0, 0, 0, 0]}
                                    maxBarSize={36}
                                />
                                <Bar
                                    dataKey="direct"
                                    name="Directas"
                                    stackId="rev"
                                    fill={CHART_COLORS.direct}
                                    radius={[6, 6, 0, 0]}
                                    maxBarSize={36}
                                />
                            </>
                        )}

                        {mode === 'yoy' && (
                            <>
                                <Line
                                    type="monotone"
                                    dataKey="total"
                                    name="Periodo actual"
                                    stroke={primaryStroke}
                                    strokeWidth={2.5}
                                    dot={{ r: 3.5, fill: primaryStroke }}
                                />
                                <Line
                                    type="monotone"
                                    dataKey="prevRevenue"
                                    name="Año anterior"
                                    stroke={CHART_COLORS.prev}
                                    strokeWidth={2}
                                    strokeDasharray="5 5"
                                    dot={false}
                                />
                            </>
                        )}

                        {mode === 'liters' && (
                            <Bar
                                dataKey="liters"
                                name="Litros vendidos"
                                fill={CHART_COLORS.liters}
                                radius={[6, 6, 0, 0]}
                                maxBarSize={36}
                            />
                        )}
                    </ComposedChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
}
