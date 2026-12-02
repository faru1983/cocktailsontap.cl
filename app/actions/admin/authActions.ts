'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import {
    createSessionTokenValue,
    getSessionCookieOptions,
    isStaffAllowedPath,
    sanitizeAdminRedirect,
    verifyAdminPassword,
    verifyStaffPassword,
    type AdminRole,
} from '@/lib/adminAuth';
import { enforceRateLimit, RATE_LIMIT_MESSAGE } from '@/lib/rateLimit';

export async function adminLogin(formData: FormData): Promise<{ error?: string }> {
    const rl = await enforceRateLimit('adminLogin', { limit: 5, windowMs: 15 * 60 * 1000 });
    if (!rl.ok) return { error: RATE_LIMIT_MESSAGE };

    const password = formData.get('password') as string;
    const from = formData.get('from') as string | null;

    if (!process.env.ADMIN_PASSWORD) {
        return { error: 'Configuración del servidor incompleta.' };
    }

    let role: AdminRole | null = null;
    if (verifyAdminPassword(password)) {
        role = 'admin';
    } else if (verifyStaffPassword(password)) {
        role = 'staff';
    }

    if (!role) {
        return { error: 'Contraseña incorrecta.' };
    }

    const cookieStore = await cookies();
    const token = createSessionTokenValue(role);
    const opts = getSessionCookieOptions(token);
    cookieStore.set(opts.name, opts.value, {
        httpOnly: opts.httpOnly,
        secure: opts.secure,
        sameSite: opts.sameSite,
        maxAge: opts.maxAge,
        path: opts.path,
    });

    const sanitized = sanitizeAdminRedirect(from);
    const target =
        role === 'staff' && !isStaffAllowedPath(sanitized) ? '/admin/agenda' : sanitized;
    redirect(target);
}

export async function adminLogout() {
    const cookieStore = await cookies();
    cookieStore.delete({ name: 'admin_session', path: '/admin' });
    redirect('/admin/login');
}
