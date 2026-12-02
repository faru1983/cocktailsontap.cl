import { cookies } from 'next/headers';
import { createHmac, timingSafeEqual } from 'crypto';
import { redirect } from 'next/navigation';
import { isStaffAllowedPath, STAFF_ALLOWED_PREFIXES, type AdminRole } from './adminRoles';

const SESSION_COOKIE = 'admin_session';
const SESSION_DURATION_SEC = 60 * 60 * 24 * 7; // 7 days

export { isStaffAllowedPath, STAFF_ALLOWED_PREFIXES, type AdminRole };

function getAuthKeyMaterial(): string {
    const password = process.env.ADMIN_PASSWORD;
    const salt = process.env.AUTH_SALT;
    if (!password || !salt) {
        throw new Error('ADMIN_PASSWORD or AUTH_SALT environment variable is missing.');
    }
    return `${salt}:${password}`;
}

function signSessionPayload(role: AdminRole, exp: number, nonce: string): string {
    const payload = `${role}.${exp}.${nonce}`;
    const hmac = createHmac('sha256', getAuthKeyMaterial()).update(payload).digest('hex');
    return `${payload}.${hmac}`;
}

function signLegacySessionPayload(exp: number, nonce: string): string {
    const payload = `${exp}.${nonce}`;
    const hmac = createHmac('sha256', getAuthKeyMaterial()).update(payload).digest('hex');
    return `${payload}.${hmac}`;
}

function safeEqual(a: string, b: string): boolean {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return timingSafeEqual(bufA, bufB);
}

/** Crea token de sesión firmado: role.exp.nonce.hmac */
export function createSessionTokenValue(role: AdminRole = 'admin'): string {
    const exp = Math.floor(Date.now() / 1000) + SESSION_DURATION_SEC;
    const nonce = crypto.randomUUID();
    return signSessionPayload(role, exp, nonce);
}

/** Valida token y extrae rol (`admin` | `staff`). Soporta formato legado (3 partes = admin). */
export function verifySessionToken(token: string): { role: AdminRole } | null {
    const parts = token.split('.');
    const nowSec = Math.floor(Date.now() / 1000);

    if (parts.length === 4) {
        const [roleRaw, expStr, nonce, hmac] = parts;
        if (roleRaw !== 'admin' && roleRaw !== 'staff') return null;
        const exp = Number(expStr);
        if (!Number.isFinite(exp) || exp <= nowSec) return null;
        if (!nonce || !hmac) return null;
        try {
            const expected = signSessionPayload(roleRaw, exp, nonce);
            return safeEqual(token, expected) ? { role: roleRaw } : null;
        } catch {
            return null;
        }
    }

    if (parts.length === 3) {
        const [expStr, nonce, hmac] = parts;
        const exp = Number(expStr);
        if (!Number.isFinite(exp) || exp <= nowSec) return null;
        if (!nonce || !hmac) return null;
        try {
            const expected = signLegacySessionPayload(exp, nonce);
            return safeEqual(token, expected) ? { role: 'admin' } : null;
        } catch {
            return null;
        }
    }

    return null;
}

/** Valida token (cualquier rol válido). */
export function verifySessionTokenValue(token: string): boolean {
    return verifySessionToken(token) !== null;
}

/** Obtiene el rol de la sesión actual o null si no está autenticado. */
export async function getSessionRole(): Promise<AdminRole | null> {
    const cookieStore = await cookies();
    const session = cookieStore.get(SESSION_COOKIE);
    if (!session?.value) return null;
    return verifySessionToken(session.value)?.role ?? null;
}

/** Valida sesión de administrador completo (`role === 'admin'`). */
export async function validateSession(): Promise<boolean> {
    return (await getSessionRole()) === 'admin';
}

/** Valida sesión de administrador o trabajador (`admin` | `staff`). */
export async function validateStaffOrAdminSession(): Promise<boolean> {
    return (await getSessionRole()) !== null;
}

/** Redirect a login si no hay sesión admin, o a /admin/agenda si es staff (RSC admin). */
export async function requireAdmin(): Promise<void> {
    const role = await getSessionRole();
    if (!role) redirect('/admin/login');
    if (role === 'staff') redirect('/admin/agenda');
}

/** Requiere sesión válida (admin o staff) y devuelve el rol (RSC módulos operativos). */
export async function requireStaffOrAdmin(): Promise<AdminRole> {
    const role = await getSessionRole();
    if (!role) redirect('/admin/login');
    return role;
}

export function getSessionCookieOptions(token: string) {
    return {
        name: SESSION_COOKIE,
        value: token,
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict' as const,
        maxAge: SESSION_DURATION_SEC,
        path: '/admin',
    };
}

/** Compara password con una clave esperada de forma timing-safe. */
function verifyPasswordAgainst(candidate: string, expected: string | undefined): boolean {
    if (!expected) return false;
    const a = Buffer.from(candidate);
    const b = Buffer.from(expected);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
}

/** Compara password con ADMIN_PASSWORD de forma timing-safe. */
export function verifyAdminPassword(candidate: string): boolean {
    return verifyPasswordAgainst(candidate, process.env.ADMIN_PASSWORD);
}

/** Compara password con STAFF_PASSWORD de forma timing-safe. */
export function verifyStaffPassword(candidate: string): boolean {
    return verifyPasswordAgainst(candidate, process.env.STAFF_PASSWORD);
}

/** Valida redirect post-login: solo rutas /admin relativas seguras. */
export function sanitizeAdminRedirect(from: string | null | undefined): string {
    const fallback = '/admin';
    if (!from || typeof from !== 'string') return fallback;
    const trimmed = from.trim();
    if (!trimmed.startsWith('/admin')) return fallback;
    if (trimmed.startsWith('//') || trimmed.includes('://') || trimmed.includes('\\')) return fallback;
    return trimmed;
}

export { SESSION_COOKIE, SESSION_DURATION_SEC };
