'use client';

import { useActionState } from 'react';
import { AlertCircle, ArrowRight, Martini } from 'lucide-react';
import { adminLogin } from '@/app/actions/admin/authActions';
import { AdminThemeToggle } from '@/components/admin/AdminThemeToggle';

const initialState = { error: undefined };

export default function AdminLoginPage({
    searchParams: _searchParams,
}: {
    searchParams: Promise<{ from?: string }>;
}) {
    const [state, formAction, isPending] = useActionState(
        async (_: unknown, formData: FormData) => {
            return adminLogin(formData);
        },
        initialState
    );

    return (
        <div className="min-h-screen bg-admin-bg text-admin-fg flex flex-col justify-center items-center p-6 relative">
            <div className="absolute top-4 right-4">
                <AdminThemeToggle variant="compact" />
            </div>

            <div className="w-full max-w-[380px]">
                <div className="text-center mb-8">
                    <div className="w-14 h-14 bg-admin-accent-soft text-admin-accent rounded-2xl flex items-center justify-center mx-auto mb-4 border border-admin-border">
                        <Martini size={26} aria-hidden="true" />
                    </div>
                    <h1 className="text-admin-fg text-xl font-bold tracking-tight m-0">Cocktails on Tap</h1>
                    <p className="text-admin-muted text-sm mt-1 m-0">Acceso administrativo</p>
                </div>

                <div className="bg-admin-surface border border-admin-border rounded-2xl p-6 sm:p-7">
                    <form action={formAction} className="space-y-5">
                        <input type="hidden" name="from" value="" />

                        <div>
                            <label
                                htmlFor="admin-password"
                                className="block text-admin-fg-secondary text-xs font-semibold mb-2"
                            >
                                Contraseña de acceso
                            </label>
                            <input
                                id="admin-password"
                                type="password"
                                name="password"
                                required
                                autoComplete="current-password"
                                placeholder="Ingresa tu clave…"
                                className={`admin-input text-base ${
                                    state?.error ? 'border-rose-500 focus:border-rose-500' : ''
                                }`}
                            />
                            {state?.error && (
                                <p
                                    role="alert"
                                    className="text-rose-700 admin-dark:text-rose-400 text-xs font-medium mt-2 flex items-center gap-1.5"
                                >
                                    <AlertCircle size={14} aria-hidden="true" />
                                    <span>{state.error}</span>
                                </p>
                            )}
                        </div>

                        <button
                            type="submit"
                            disabled={isPending}
                            className="w-full py-3 px-4 rounded-xl bg-primary text-slate-950 text-sm font-bold border-none cursor-pointer hover:opacity-95 transition-opacity disabled:opacity-60 flex items-center justify-center gap-2"
                        >
                            <span>{isPending ? 'Verificando…' : 'Ingresar al panel'}</span>
                            {!isPending && <ArrowRight size={16} aria-hidden="true" />}
                        </button>
                    </form>
                </div>

                <p className="text-center text-admin-muted text-xs mt-6">
                    Acceso restringido · Solo personal autorizado
                </p>
            </div>
        </div>
    );
}
