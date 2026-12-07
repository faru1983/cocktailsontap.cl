import type { Metadata, Viewport } from 'next';
import { Suspense } from 'react';
import { getSessionRole } from '@/lib/adminAuth';
import { getQuickExpenseMeta } from '@/lib/services/quickExpenseService';
import AdminSidebar from './AdminSidebar';
import AdminPwaRegister from './AdminPwaRegister';
import QuickExpenseMobile from './QuickExpenseMobile';
import { AdminThemeProvider } from '@/components/admin/AdminThemeProvider';

export const metadata: Metadata = {
    title: 'Panel Admin — Cocktails on Tap',
    robots: 'noindex, nofollow',
    manifest: '/admin-manifest.webmanifest',
    appleWebApp: {
        capable: true,
        statusBarStyle: 'black-translucent',
        title: 'COT Admin',
    },
    icons: {
        icon: [
            { url: '/assets/pwa/icon-192.png', sizes: '192x192', type: 'image/png' },
            { url: '/assets/pwa/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
        apple: [{ url: '/assets/pwa/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    },
};

export const viewport: Viewport = {
    themeColor: [
        { media: '(prefers-color-scheme: light)', color: '#f6f6f3' },
        { media: '(prefers-color-scheme: dark)', color: '#0b0c0e' },
    ],
    width: 'device-width',
    initialScale: 1,
    viewportFit: 'cover',
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
    const role = await getSessionRole();
    const quickExpenseMeta = role === 'admin' ? await getQuickExpenseMeta() : null;

    if (!role) {
        return (
            <AdminThemeProvider>
                <div className="admin-root min-h-screen bg-admin-bg text-admin-fg font-sans">
                    <AdminPwaRegister />
                    {children}
                </div>
            </AdminThemeProvider>
        );
    }

    return (
        <AdminThemeProvider>
            <div className="admin-root min-h-screen bg-admin-bg text-admin-fg font-sans transition-colors duration-150">
                <AdminPwaRegister />
                <AdminSidebar role={role} />
                <main className="min-h-screen pt-[calc(4.5rem+env(safe-area-inset-top))] px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-10 lg:pl-60 lg:pt-8 lg:px-8">
                    <div className="mx-auto max-w-[1400px]">{children}</div>
                </main>
                {quickExpenseMeta && (
                    <Suspense fallback={null}>
                        <QuickExpenseMobile meta={quickExpenseMeta} />
                    </Suspense>
                )}
            </div>
        </AdminThemeProvider>
    );
}
