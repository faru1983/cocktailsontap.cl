'use client';

import { useEffect } from 'react';
import { X } from 'lucide-react';

export default function Modal({
    isOpen,
    onClose,
    title,
    children,
    maxWidth = '600px',
}: {
    isOpen: boolean;
    onClose: () => void;
    title: string;
    children: React.ReactNode;
    maxWidth?: string;
}) {
    useEffect(() => {
        if (!isOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-5"
        >
            <div
                onClick={onClose}
                className="fixed inset-0 bg-black/60 backdrop-blur-xs"
                aria-hidden="true"
            />
            <div
                className="relative w-full max-h-[90dvh] overflow-y-auto overscroll-contain bg-admin-surface border border-admin-border rounded-t-3xl sm:rounded-2xl shadow-2xl"
                style={{ maxWidth }}
            >
                <div className="sticky top-0 z-10 bg-admin-surface/95 backdrop-blur-sm px-5 py-4 border-b border-admin-border flex items-center justify-between gap-3">
                    <h3 className="m-0 text-base sm:text-lg font-bold text-admin-fg truncate">{title}</h3>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Cerrar ventana"
                        className="w-9 h-9 flex items-center justify-center rounded-xl bg-admin-elevated text-admin-muted hover:text-admin-fg border-none cursor-pointer transition-colors shrink-0"
                    >
                        <X size={18} aria-hidden="true" />
                    </button>
                </div>
                <div className="p-5 sm:p-6">{children}</div>
            </div>
        </div>
    );
}
