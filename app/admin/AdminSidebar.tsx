'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { adminLogout } from '@/app/actions/admin/authActions';
import { isStaffAllowedPath, type AdminRole } from '@/lib/adminRoles';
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
    Settings,
    LogOut,
    Menu,
    X,
    Martini,
    Smartphone,
} from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type NavItem = {
    href: string;
    label: string;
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
            { href: '/admin', label: 'Dashboard', icon: LayoutDashboard },
            { href: '/admin/agenda', label: 'Agenda', icon: CalendarDays },
            { href: '/admin/quotes', label: 'Cotizaciones', icon: ClipboardList },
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
            { href: '/admin/estadisticas', label: 'Estadísticas', icon: BarChart3 },
            { href: '/admin/exportar', label: 'Exportar', icon: Download },
            { href: '/admin/settings', label: 'Configuración', icon: Settings },
        ],
    },
];

export default function AdminSidebar({ role = 'admin' }: { role?: AdminRole }) {
    const pathname = usePathname();
    const visibleNavGroups =
        role === 'staff'
            ? navGroups
                  .map((group) => ({
                      ...group,
                      items: group.items.filter((item) => isStaffAllowedPath(item.href)),
                  }))
                  .filter((group) => group.items.length > 0)
            : navGroups;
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

    const sidebarContent = (
        <>
            <div className="px-5 py-6 border-b border-admin-border flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div className="p-2 rounded-xl bg-primary/10 text-primary">
                        <Martini size={18} />
                    </div>
                    <div>
                        <div className="text-primary font-black text-xs leading-tight">Cocktails on Tap</div>
                        <div className="text-slate-500 text-[9px] font-bold uppercase tracking-wider">Control Center</div>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Cerrar menú"
                    className="p-1 text-slate-500 hover:text-slate-300 transition-colors bg-transparent border-none cursor-pointer lg:hidden"
                >
                    <X size={20} />
                </button>
            </div>

            <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto hide-scrollbar">
                {visibleNavGroups.map((group) => (
                    <div key={group.title}>
                        <div className="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500/80">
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
                                        className={`flex items-center gap-3 px-3 py-2 rounded-xl transition-all text-[13px] no-underline border-l-2 ${
                                            isActive
                                                ? 'bg-primary/12 text-white font-bold border-primary'
                                                : 'bg-transparent text-slate-400 font-medium border-transparent hover:text-slate-200 hover:bg-white/5'
                                        }`}
                                    >
                                        <Icon size={17} className={isActive ? 'text-primary' : 'text-slate-500'} />
                                        {item.label}
                                    </Link>
                                );
                            })}
                        </div>
                    </div>
                ))}
            </nav>

            <div className="p-4 border-t border-admin-border space-y-2">
                {!isStandalone && (installPrompt || isIosSafari) && (
                    <div className="space-y-1.5">
                        <button
                            type="button"
                            onClick={handleInstallClick}
                            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-primary/10 hover:bg-primary/20 border border-primary/20 rounded-xl text-primary text-[13px] font-bold transition-all cursor-pointer"
                        >
                            <Smartphone size={16} /> Instalar App
                        </button>
                        {showIosHint && (
                            <p className="text-[11px] text-slate-400 text-center leading-snug px-1">
                                Toca el botón <strong className="text-slate-200">Compartir</strong> de Safari y elige <strong className="text-slate-200">&ldquo;Agregar a inicio&rdquo;</strong>.
                            </p>
                        )}
                    </div>
                )}
                <form action={adminLogout}>
                    <button
                        type="submit"
                        className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-red-500/5 hover:bg-red-500/10 border border-red-500/10 rounded-xl text-red-500 text-[13px] font-bold transition-all cursor-pointer"
                    >
                        <LogOut size={16} /> Cerrar Sesión
                    </button>
                </form>
            </div>
        </>
    );

    if (!isMounted) return null;

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                aria-label="Abrir menú"
                className={`fixed top-4 z-60 lg:hidden bg-admin-surface border border-admin-border rounded-xl text-primary p-2.5 flex items-center justify-center cursor-pointer transition-all duration-300 shadow-2xl ${
                    open ? '-left-16' : 'left-4'
                }`}
            >
                <Menu size={20} />
            </button>

            {open && (
                <div
                    onClick={() => setOpen(false)}
                    className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
                    aria-hidden
                />
            )}

            <aside
                className={`fixed top-0 left-0 bottom-0 z-50 w-60 bg-admin-sidebar border-r border-admin-border flex flex-col transition-transform duration-300 ease-in-out overflow-y-auto lg:translate-x-0 ${
                    open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
                }`}
            >
                {sidebarContent}
            </aside>
        </>
    );
}
