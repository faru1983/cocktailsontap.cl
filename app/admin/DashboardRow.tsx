'use client';

import { useRouter } from 'next/navigation';

interface DashboardRowProps {
    href: string;
    children: React.ReactNode;
    className?: string;
}

export function DashboardRow({ href, children, className = '' }: DashboardRowProps) {
    const router = useRouter();
    return (
        <tr
            tabIndex={0}
            onClick={() => router.push(href)}
            onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    router.push(href);
                }
            }}
            className={`cursor-pointer transition-colors hover:bg-admin-elevated/70 focus-visible:outline-none focus-visible:bg-admin-elevated ${className}`}
        >
            {children}
        </tr>
    );
}
