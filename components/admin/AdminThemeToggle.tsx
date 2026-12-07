'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useAdminTheme, type AdminThemePreference } from './AdminThemeProvider';

type AdminThemeToggleProps = {
    variant?: 'compact' | 'segmented';
    className?: string;
};

const OPTIONS: { value: AdminThemePreference; label: string; icon: typeof Sun }[] = [
    { value: 'light', label: 'Claro', icon: Sun },
    { value: 'dark', label: 'Oscuro', icon: Moon },
    { value: 'system', label: 'Auto', icon: Monitor },
];

export function AdminThemeToggle({ variant = 'compact', className = '' }: AdminThemeToggleProps) {
    const { preference, resolvedTheme, setPreference, toggleTheme } = useAdminTheme();

    if (variant === 'compact') {
        const isDark = resolvedTheme === 'dark';
        return (
            <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
                title={isDark ? 'Modo claro' : 'Modo oscuro'}
                className={`inline-flex items-center justify-center w-10 h-10 rounded-xl border border-admin-border bg-admin-surface text-admin-fg-secondary hover:text-admin-fg hover:border-admin-border-strong transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${className}`}
            >
                {isDark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
            </button>
        );
    }

    return (
        <div
            role="radiogroup"
            aria-label="Apariencia del panel"
            className={`grid grid-cols-3 gap-1 rounded-xl border border-admin-border bg-admin-elevated p-1 ${className}`}
        >
            {OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = preference === opt.value;
                return (
                    <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setPreference(opt.value)}
                        className={`flex items-center justify-center gap-1.5 rounded-lg py-2 px-2 text-xs font-semibold transition-colors cursor-pointer border-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                            active
                                ? 'bg-admin-surface text-admin-fg shadow-xs'
                                : 'bg-transparent text-admin-muted hover:text-admin-fg'
                        }`}
                    >
                        <Icon size={13} aria-hidden="true" />
                        <span>{opt.label}</span>
                    </button>
                );
            })}
        </div>
    );
}
