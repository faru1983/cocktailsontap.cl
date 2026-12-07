'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

export type AdminThemePreference = 'system' | 'light' | 'dark';
export type ResolvedAdminTheme = 'light' | 'dark';

const STORAGE_KEY = 'cot_admin_theme';

type AdminThemeContextValue = {
    preference: AdminThemePreference;
    resolvedTheme: ResolvedAdminTheme;
    setPreference: (pref: AdminThemePreference) => void;
    toggleTheme: () => void;
};

const AdminThemeContext = createContext<AdminThemeContextValue>({
    preference: 'system',
    resolvedTheme: 'dark',
    setPreference: () => {},
    toggleTheme: () => {},
});

function getSystemTheme(): ResolvedAdminTheme {
    if (typeof window === 'undefined') return 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readStoredPreference(): AdminThemePreference {
    if (typeof window === 'undefined') return 'system';
    try {
        const stored = window.localStorage.getItem(STORAGE_KEY);
        if (stored === 'light' || stored === 'dark') return stored;
    } catch {
        // Ignorar errores de almacenamiento en navegadores restringidos
    }
    return 'system';
}

function applyThemeToDom(resolved: ResolvedAdminTheme) {
    if (typeof document === 'undefined') return;
    document.documentElement.setAttribute('data-admin-theme', resolved);
    const root = document.querySelector<HTMLElement>('.admin-root');
    if (root) {
        root.setAttribute('data-admin-theme', resolved);
    }
    const metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (metaTheme) {
        metaTheme.content = resolved === 'dark' ? '#0b0c0e' : '#f6f6f3';
    }
}

export function AdminThemeProvider({ children }: { children: ReactNode }) {
    const [preference, setPreferenceState] = useState<AdminThemePreference>('system');
    const [systemTheme, setSystemTheme] = useState<ResolvedAdminTheme>('dark');

    useEffect(() => {
        const initialPref = readStoredPreference();
        const initialSys = getSystemTheme();
        setPreferenceState(initialPref);
        setSystemTheme(initialSys);
        applyThemeToDom(initialPref === 'system' ? initialSys : initialPref);

        const media = window.matchMedia('(prefers-color-scheme: dark)');
        const onMediaChange = (e: MediaQueryListEvent) => {
            setSystemTheme(e.matches ? 'dark' : 'light');
        };
        const onStorageChange = (e: StorageEvent) => {
            if (e.key === STORAGE_KEY) {
                setPreferenceState(readStoredPreference());
            }
        };

        media.addEventListener('change', onMediaChange);
        window.addEventListener('storage', onStorageChange);
        return () => {
            media.removeEventListener('change', onMediaChange);
            window.removeEventListener('storage', onStorageChange);
        };
    }, []);

    const resolvedTheme: ResolvedAdminTheme = preference === 'system' ? systemTheme : preference;

    useEffect(() => {
        applyThemeToDom(resolvedTheme);
    }, [resolvedTheme]);

    const setPreference = useCallback((next: AdminThemePreference) => {
        setPreferenceState(next);
        try {
            if (next === 'system') {
                window.localStorage.removeItem(STORAGE_KEY);
            } else {
                window.localStorage.setItem(STORAGE_KEY, next);
            }
        } catch {
            // Ignorar si localStorage está bloqueado
        }
    }, []);

    const toggleTheme = useCallback(() => {
        const currentResolved = preference === 'system' ? getSystemTheme() : preference;
        const target: ResolvedAdminTheme = currentResolved === 'dark' ? 'light' : 'dark';
        const sys = getSystemTheme();
        setPreference(target === sys ? 'system' : target);
    }, [preference, setPreference]);

    return (
        <AdminThemeContext.Provider value={{ preference, resolvedTheme, setPreference, toggleTheme }}>
            {children}
        </AdminThemeContext.Provider>
    );
}

export function useAdminTheme() {
    return useContext(AdminThemeContext);
}
