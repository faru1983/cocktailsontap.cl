'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';

interface AdminSearchFormProps {
    action: string;
    defaultQuery?: string;
    placeholder?: string;
    ariaLabel?: string;
    hiddenParams?: Record<string, string | undefined>;
    children?: React.ReactNode;
}

export default function AdminSearchForm({
    action,
    defaultQuery = '',
    placeholder = 'Buscar…',
    ariaLabel,
    hiddenParams,
    children,
}: AdminSearchFormProps) {
    const inputId = useId();
    const formRef = useRef<HTMLFormElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const [value, setValue] = useState(defaultQuery);

    useEffect(() => {
        setValue(defaultQuery);
    }, [defaultQuery]);

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            const nativeEvent = e.nativeEvent;
            if (nativeEvent.isComposing || nativeEvent.keyCode === 229) {
                return;
            }
            e.preventDefault();
            formRef.current?.requestSubmit();
        }
    };

    const handleClear = () => {
        setValue('');
        if (inputRef.current) {
            inputRef.current.value = '';
        }
        formRef.current?.requestSubmit();
    };

    return (
        <search className="w-full sm:w-auto">
            <form
                ref={formRef}
                method="GET"
                action={action}
                className="flex items-stretch gap-2 flex-wrap w-full sm:w-auto"
            >
                {hiddenParams &&
                    Object.entries(hiddenParams).map(([key, val]) =>
                        val ? <input key={key} type="hidden" name={key} value={val} /> : null
                    )}

                <div className="relative flex-1 min-w-[200px] sm:flex-initial sm:w-[260px]">
                    <label htmlFor={inputId} className="sr-only">
                        {ariaLabel || placeholder}
                    </label>
                    <input
                        ref={inputRef}
                        id={inputId}
                        type="search"
                        name="q"
                        value={value}
                        onChange={(e) => setValue(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder={placeholder}
                        enterKeyHint="search"
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        className="w-full h-full border border-admin-border rounded-xl bg-admin-surface text-admin-fg pl-3.5 pr-[72px] py-2.5 sm:py-2 text-base sm:text-sm outline-none transition-colors focus:border-primary placeholder:text-admin-muted [&::-webkit-search-cancel-button]:hidden"
                    />
                    <div className="absolute inset-y-0 right-1 flex items-center gap-0.5">
                        {value.trim().length > 0 && (
                            <button
                                type="button"
                                onClick={handleClear}
                                aria-label="Limpiar búsqueda"
                                title="Limpiar búsqueda"
                                className="w-8 h-8 flex items-center justify-center rounded-lg text-admin-muted hover:text-admin-fg hover:bg-admin-elevated transition-colors cursor-pointer bg-transparent border-none"
                            >
                                <X size={15} aria-hidden="true" />
                            </button>
                        )}
                        <button
                            type="submit"
                            aria-label="Buscar"
                            title="Buscar"
                            className="w-8 h-8 flex items-center justify-center rounded-lg text-admin-accent hover:bg-admin-accent-soft transition-colors cursor-pointer bg-transparent border-none"
                        >
                            <Search size={16} aria-hidden="true" />
                        </button>
                    </div>
                </div>

                {children}
            </form>
        </search>
    );
}
