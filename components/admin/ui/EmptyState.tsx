import type { LucideIcon } from 'lucide-react';
import { Inbox } from 'lucide-react';

export function EmptyState({ message, icon: Icon = Inbox }: { message: string; icon?: LucideIcon }) {
    return (
        <div className="flex flex-col items-center justify-center gap-2.5 p-8 text-center">
            <div className="w-11 h-11 rounded-2xl bg-admin-elevated text-admin-muted flex items-center justify-center">
                <Icon size={20} aria-hidden="true" />
            </div>
            <p className="text-admin-muted text-sm max-w-xs text-pretty">{message}</p>
        </div>
    );
}
