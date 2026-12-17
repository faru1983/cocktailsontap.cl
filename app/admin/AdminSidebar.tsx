'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { adminLogout } from '@/app/actions/admin/authActions';
import { isStaffAllowedPath, type AdminRole } from '@/lib/adminRoles';
import { AdminThemeToggle } from '@/components/admin/AdminThemeToggle';
import {
    LayoutDashboard,
    CalendarDays,
    Banknote,
    ClipboardList,
    Users,
    GlassWater,
    BookOpen,
    Boxes,
    BarChart3,
    Bell,
    Megaphone,
    Download,
    MapPin,
    Settings,
    LogOut,
    Menu,
    X,
    Martini,
    Smartphone,
    Plus,
} from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type NavItem = {
    href: string;
    label: string;
    shortLabel?: string;
    icon: typeof LayoutDashboard;
};

type NavGroup = {
    title: string;
    items: NavItem[];
};

const navGroups: NavGroup[] = [
    {
        title: 'Operación diaria',
        items: [
            { href: '/admin', label: 'Dashboard', shortLabel: 'Inicio', icon: LayoutDashboard },
            { href: '/admin/agenda', label: 'Agenda', icon: CalendarDays },
            { href: '/admin/quotes', label: 'Cotizaciones', shortLabel: 'Cotizar', icon: ClipboardList },
            { href: '/admin/clients', label: 'Clientes', icon: Users },
        ],
    },
    {
        title: 'Catálogo y Bodega',
        items: [
            { href: '/admin/products', label: 'Productos', icon: GlassWater },
            { href: '/admin/recetario', label: 'Recetario', icon: BookOpen },
            { href: '/admin/inventario', label: 'Inventario', icon: Boxes },
        ],
    },
    {
        title: 'Comunicación',
        items: [
            { href: '/admin/reminders', label: 'Recordatorios', icon: Bell },
            { href: '/admin/marketing', label: 'Marketing', icon: Megaphone },
        ],
    },
    {
        title: 'Finanzas y Sistema',
        items: [
            { href: '/admin/gastos', label: 'Gastos', icon: Banknote },
            { href: '/admin/estadisticas', label: 'Estadísticas', shortLabel: 'Stats', icon: BarChart3 },
            { href: '/admin/exportar', label: 'Exportar', icon: Download },
            { href: '/admin/cobertura', label: 'Cobertura', icon: MapPin },
            { href: '/admin/settings', label: 'Configuración', icon: Settings },
        ],
    },
];

const ADMIN_BOTTOM_TABS: NavItem[] = [
    { href: '/admin', label: 'Inicio', icon: LayoutDashboard },
    { href: '/admin/agenda', label: 'Agenda', icon: CalendarDays },
    { href: '/admin/quotes', label: 'Cotizaciones', shortLabel: 'Cotiz.', icon: ClipboardList },
    { href: '/admin/estadisticas', label: 'Estadísticas', shortLabel: 'Stats', icon: BarChart3 },
];

const STAFF_BOTTOM_TABS: NavItem[] = [
    { href: '/admin/agenda', label: 'Agenda', icon: CalendarDays },
    { href: '/admin/recetario', label: 'Recetario', icon: BookOpen },
    { href: '/admin/inventario', label: 'Inventario', icon: Boxes },
];

export default function AdminSidebar({ role = 'admin' }: { role?: AdminRole }) {
    const pathname = usePathname();
    const visibleNavGroups = useMemo(
        () =>
            role === 'staff'
                ? navGroups
                      .map((group) => ({
                          ...group,
                          items: group.items.filter((item) => isStaffAllowedPath(item.href)),
                      }))
                      .filter((group) => group.items.length > 0)
                : navGroups,
        [role]
    );

    const currentSectionTitle = useMemo(() => {
        for (const group of visibleNavGroups) {
            for (const item of group.items) {
                const match = item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href);
                if (match) return item.label;
            }
        }
        return 'Control Center';
    }, [pathname, visibleNavGroups]);

    const [open, setOpen] = useState(false);
    const [isMounted, setIsMounted] = useState(false);
    const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
    const [isIosSafari, setIsIosSafari] = useState(false);
    const [showIosHint, setShowIosHint] = useState(false);
    const [isStandalone, setIsStandalone] = useState(false);

    useEffect(() => {
        setIsMounted(true);

        const standalone =
            window.matchMedia('(display-mode: standalone)').matches ||
            (window.navigator as { standalone?: boolean }).standalone === true;
        setIsStandalone(standalone);
        if (standalone) return;

        const ua = window.navigator.userAgent;
        const ios = /iPad|iPhone|iPod/.test(ua);
        const safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
        if (ios && safari) {
            setIsIosSafari(true);
        }

        const handleBeforeInstall = (e: Event) => {
            e.preventDefault();
            setInstallPrompt(e as BeforeInstallPromptEvent);
        };
        const handleAppInstalled = () => {
            setInstallPrompt(null);
            setIsStandalone(true);
        };

        window.addEventListener('beforeinstallprompt', handleBeforeInstall);
        window.addEventListener('appinstalled', handleAppInstalled);
        return () => {
            window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
            window.removeEventListener('appinstalled', handleAppInstalled);
        };
    }, []);

    const handleInstallClick = async () => {
        if (installPrompt) {
            await installPrompt.prompt();
            const choice = await installPrompt.userChoice;
            if (choice.outcome === 'accepted') {
                setInstallPrompt(null);
            }
            return;
        }
        if (isIosSafari) {
            setShowIosHint((prev) => !prev);
        }
    };

    useEffect(() => {
        setOpen(false);
    }, [pathname]);

    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open]);

    const bottomTabs = role === 'staff' ? STAFF_BOTTOM_TABS : ADMIN_BOTTOM_TABS;
    const isInMoreTab =
        role !== 'staff' &&
        !ADMIN_BOTTOM_TABS.some((t) => (t.href === '/admin' ? pathname === '/admin' : pathname.startsWith(t.href)));

    const sidebarContent = (
        <>
            <div className="px-4 py-3.5 border-b border-admin-border flex items-center justify-between gap-2 shrink-0">
                <Link href={role === 'staff' ? '/admin/agenda' : '/admin'} className="flex items-center gap-2.5 no-underline min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-admin-accent-soft text-admin-accent flex items-center justify-center shrink-0">
                        <Martini size={18} aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                        <div className="text-admin-fg font-bold text-sm leading-tight truncate">Cocktails on Tap</div>
                        <div className="text-admin-muted text-[11px] font-medium truncate">
                            {role === 'staff' ? 'Producción' : 'Panel Admin'}
                        </div>
                    </div>
                </Link>
                <div className="flex items-center gap-1 shrink-0">
                    <AdminThemeToggle variant="compact" className="hidden lg:inline-flex w-8 h-8 rounded-lg" />
                    <button
                        type="button"
                        onClick={() => setOpen(false)}
                        aria-label="Cerrar menú"
                        className="w-9 h-9 flex items-center justify-center rounded-xl text-admin-muted hover:text-admin-fg hover:bg-admin-elevated transition-colors bg-transparent border-none cursor-pointer lg:hidden"
                    >
                        <X size={19} aria-hidden="true" />
                    </button>
                </div>
            </div>

            <nav aria-label="Navegación principal" className="flex-1 flex flex-col px-3 py-3 space-y-3 [@media(min-height:900px)]:space-y-4 overflow-y-auto hide-scrollbar">
                {visibleNavGroups.map((group) => (
                    <div key={group.title}>
                        <div className="px-3 mb-1 text-[10px] font-semibold uppercase tracking-wider text-admin-muted">
                            {group.title}
                        </div>
                        <div className="space-y-0.5">
                            {group.items.map((item) => {
                                const Icon = item.icon;
                                const isActive =
                                    item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href);
                                return (
                                    <Link
                                        key={item.href}
                                        href={item.href}
                                        className={`flex items-center gap-3 px-3 py-1.5 [@media(min-height:900px)]:py-2 rounded-xl transition-colors text-[13px] no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                                            isActive
                                                ? 'bg-admin-accent-soft text-admin-accent font-semibold'
                                                : 'bg-transparent text-admin-fg-secondary font-medium hover:text-admin-fg hover:bg-admin-elevated'
                                        }`}
                                    >
                                        <Icon
                                            size={17}
                                            aria-hidden="true"
                                            className={isActive ? 'text-admin-accent' : 'text-admin-muted'}
                                        />
                                        <span className="truncate">{item.label}</span>
                                    </Link>
                                );
                            })}
                        </div>
                    </div>
                ))}

                <div className="mt-auto pt-3 border-t border-admin-border space-y-2">
                    {!isStandalone && (installPrompt || isIosSafari) && (
                        <div className="space-y-1.5">
                            <button
                                type="button"
                                onClick={handleInstallClick}
                                className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-admin-accent-soft hover:opacity-90 border border-admin-border rounded-xl text-admin-accent text-xs font-semibold transition-opacity cursor-pointer"
                            >
                                <Smartphone size={15} aria-hidden="true" /> Instalar App
                            </button>
                            {showIosHint && (
                                <p className="text-[11px] text-admin-muted text-center leading-snug px-1">
                                    Toca <strong className="text-admin-fg">Compartir</strong> en Safari y elige{' '}
                                    <strong className="text-admin-fg">“Agregar a inicio”</strong>.
                                </p>
                            )}
                        </div>
                    )}

                    <form action={adminLogout}>
                        <button
                            type="submit"
                            className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-transparent hover:bg-rose-500/10 border border-admin-border hover:border-rose-500/25 rounded-xl text-rose-600 admin-dark:text-rose-400 text-xs font-semibold transition-colors cursor-pointer"
                        >
                            <LogOut size={15} aria-hidden="true" /> Cerrar Sesión
                        </button>
                    </form>
                </div>
            </nav>
        </>
    );

    if (!isMounted) return null;

    return (
        <>
            {/* Top Bar Móvil */}
            <header className="fixed top-0 left-0 right-0 z-40 lg:hidden bg-admin-sidebar/90 backdrop-blur-md border-b border-admin-border pt-[env(safe-area-inset-top)]">
                <div className="h-14 px-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <button
                            type="button"
                            onClick={() => setOpen(true)}
                            aria-label="Abrir menú completo"
                            className="w-10 h-10 flex items-center justify-center rounded-xl text-admin-fg-secondary hover:text-admin-fg hover:bg-admin-elevated transition-colors bg-transparent border-none cursor-pointer shrink-0"
                        >
                            <Menu size={20} aria-hidden="true" />
                        </button>
                        <div className="flex items-center gap-2 min-w-0">
                            <span className="w-7 h-7 rounded-lg bg-admin-accent-soft text-admin-accent flex items-center justify-center shrink-0">
                                <Martini size={14} aria-hidden="true" />
                            </span>
                            <span className="text-admin-fg font-bold text-sm truncate">{currentSectionTitle}</span>
                        </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                        {role !== 'staff' && (
                            <button
                                type="button"
                                onClick={() => window.dispatchEvent(new CustomEvent('cot:open-quick-expense'))}
                                className="inline-flex items-center gap-1 h-9 px-3 rounded-xl bg-primary text-slate-950 font-bold text-xs border-none cursor-pointer hover:opacity-95 transition-opacity"
                            >
                                <Plus size={15} aria-hidden="true" />
                                <span>Gasto</span>
                            </button>
                        )}
                        <AdminThemeToggle variant="compact" />
                    </div>
                </div>
            </header>

            {/* Overlay Drawer Móvil */}
            {open && (
                <div
                    onClick={() => setOpen(false)}
                    className="fixed inset-0 z-40 bg-black/55 backdrop-blur-xs lg:hidden"
                    aria-hidden="true"
                />
            )}

            {/* Sidebar Desktop + Drawer Móvil */}
            <aside
                className={`fixed top-0 left-0 bottom-0 z-50 w-64 lg:w-60 bg-white admin-dark:bg-[#101216] border-r border-admin-border flex flex-col transition-transform duration-200 ease-out overflow-y-auto lg:translate-x-0 ${
                    open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
                }`}
            >
                {sidebarContent}
            </aside>

            {/* Bottom Tab Bar Móvil */}
            <nav
                aria-label="Accesos rápidos"
                className="fixed bottom-0 left-0 right-0 z-40 lg:hidden bg-admin-sidebar/95 backdrop-blur-md border-t border-admin-border pb-[env(safe-area-inset-bottom)]"
            >
                <div className={`grid ${role === 'staff' ? 'grid-cols-4' : 'grid-cols-5'} h-16 px-1`}>
                    {bottomTabs.map((item) => {
                        const Icon = item.icon;
                        const isActive =
                            item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href);
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                className={`flex flex-col items-center justify-center gap-1 text-[11px] no-underline rounded-xl transition-colors min-h-[44px] ${
                                    isActive
                                        ? 'text-admin-accent font-semibold'
                                        : 'text-admin-muted font-medium hover:text-admin-fg'
                                }`}
                            >
                                <Icon size={19} aria-hidden="true" />
                                <span className="truncate max-w-full px-1">{item.shortLabel || item.label}</span>
                            </Link>
                        );
                    })}

                    {role === 'staff' ? (
                        <form action={adminLogout} className="flex items-stretch justify-center">
                            <button
                                type="submit"
                                className="w-full flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-rose-600 admin-dark:text-rose-400 bg-transparent border-none cursor-pointer min-h-[44px]"
                            >
                                <LogOut size={19} aria-hidden="true" />
                                <span>Salir</span>
                            </button>
                        </form>
                    ) : (
                        <button
                            type="button"
                            onClick={() => setOpen(true)}
                            className={`flex flex-col items-center justify-center gap-1 text-[11px] bg-transparent border-none cursor-pointer min-h-[44px] ${
                                open || isInMoreTab ? 'text-admin-accent font-semibold' : 'text-admin-muted font-medium'
                            }`}
                        >
                            <Menu size={19} aria-hidden="true" />
                            <span>Más</span>
                        </button>
                    )}
                </div>
            </nav>
        </>
    );
}
