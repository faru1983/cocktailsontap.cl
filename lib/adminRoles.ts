export type AdminRole = 'admin' | 'staff';

export const STAFF_ALLOWED_PREFIXES = ['/admin/agenda', '/admin/recetario', '/admin/inventario'] as const;

export function isStaffAllowedPath(pathname: string): boolean {
    return STAFF_ALLOWED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}
