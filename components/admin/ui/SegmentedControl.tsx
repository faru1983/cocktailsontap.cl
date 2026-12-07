'use client';

type SegmentedOption<T extends string> = {
    value: T;
    label: string;
};

type SegmentedControlProps<T extends string> = {
    value: T;
    options: SegmentedOption<T>[];
    onChange: (value: T) => void;
    ariaLabel: string;
    className?: string;
    size?: 'sm' | 'md';
};

export function SegmentedControl<T extends string>({
    value,
    options,
    onChange,
    ariaLabel,
    className = '',
    size = 'md',
}: SegmentedControlProps<T>) {
    const pad = size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs';

    return (
        <div
            role="tablist"
            aria-label={ariaLabel}
            className={`inline-flex flex-wrap gap-1 rounded-xl border border-admin-border bg-admin-elevated p-1 ${className}`}
        >
            {options.map((opt) => {
                const active = opt.value === value;
                return (
                    <button
                        key={opt.value}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => onChange(opt.value)}
                        className={`rounded-lg font-semibold transition-colors cursor-pointer border-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${pad} ${
                            active
                                ? 'bg-admin-surface text-admin-fg shadow-xs'
                                : 'bg-transparent text-admin-muted hover:text-admin-fg'
                        }`}
                    >
                        {opt.label}
                    </button>
                );
            })}
        </div>
    );
}
