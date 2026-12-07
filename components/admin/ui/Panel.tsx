import type { ReactNode } from 'react';

type PanelProps = {
    title: string;
    subtitle?: string;
    accent?: 'primary' | 'event' | 'direct' | 'profit' | 'expense' | 'neutral';
    actions?: ReactNode;
    children: ReactNode;
    className?: string;
    bodyClassName?: string;
    scroll?: boolean;
};

export function Panel({
    title,
    subtitle,
    actions,
    children,
    className = '',
    bodyClassName = '',
    scroll = false,
}: PanelProps) {
    return (
        <section
            className={`@container bg-admin-surface rounded-2xl border border-admin-border overflow-hidden ${className}`}
        >
            <div className="flex flex-col @sm:flex-row @sm:items-center @sm:justify-between gap-2.5 px-4 py-3.5 @md:px-6 @md:py-4 border-b border-admin-border">
                <div className="min-w-0">
                    <h2 className="text-admin-fg text-base @md:text-[17px] font-bold tracking-tight text-balance">
                        {title}
                    </h2>
                    {subtitle && (
                        <p className="text-admin-muted text-xs mt-0.5 text-pretty">{subtitle}</p>
                    )}
                </div>
                {actions && <div className="shrink-0">{actions}</div>}
            </div>
            <div className={`${scroll ? 'max-h-[420px] overflow-y-auto hide-scrollbar' : ''} ${bodyClassName}`}>
                {children}
            </div>
        </section>
    );
}
