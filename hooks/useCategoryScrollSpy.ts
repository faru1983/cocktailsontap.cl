'use client';

import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import type { Product } from '@/lib/types';

const SCROLL_TRIGGER_TOP_PX = 165;
const PROGRAMMATIC_LOCK_MS = 750;

export function useCategoryScrollSpy(categories: string[], products: Product[]) {
    const visibleCategories = useMemo(
        () => categories.filter((cat) => products.some((p) => p.category === cat)),
        [categories, products]
    );

    const [activeCategory, setActiveCategory] = useState<string>(visibleCategories[0] || '');
    const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
    const isProgrammaticScrollRef = useRef(false);
    const lockTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        if (visibleCategories.length > 0 && !visibleCategories.includes(activeCategory)) {
            setActiveCategory(visibleCategories[0]);
        }
    }, [visibleCategories, activeCategory]);

    const registerSection = useCallback((category: string) => {
        return (el: HTMLElement | null) => {
            sectionRefs.current[category] = el;
        };
    }, []);

    const releaseProgrammaticLock = useCallback(() => {
        isProgrammaticScrollRef.current = false;
        if (lockTimeoutRef.current) {
            clearTimeout(lockTimeoutRef.current);
            lockTimeoutRef.current = null;
        }
    }, []);

    const scrollToCategory = useCallback(
        (category: string) => {
            const targetEl = sectionRefs.current[category];
            setActiveCategory(category);
            if (!targetEl) return;

            isProgrammaticScrollRef.current = true;
            if (lockTimeoutRef.current) {
                clearTimeout(lockTimeoutRef.current);
            }
            lockTimeoutRef.current = setTimeout(releaseProgrammaticLock, PROGRAMMATIC_LOCK_MS);

            const prefersReducedMotion =
                typeof window !== 'undefined' &&
                window.matchMedia('(prefers-reduced-motion: reduce)').matches;

            targetEl.scrollIntoView({
                behavior: prefersReducedMotion ? 'auto' : 'smooth',
                block: 'start',
            });
        },
        [releaseProgrammaticLock]
    );

    useEffect(() => {
        if (visibleCategories.length === 0) return;

        let rafId: number | null = null;

        const updateActiveFromScroll = () => {
            rafId = null;
            if (isProgrammaticScrollRef.current) return;

            const atPageBottom =
                window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 24;

            if (atPageBottom) {
                const lastCat = visibleCategories[visibleCategories.length - 1];
                const lastEl = sectionRefs.current[lastCat];
                if (lastEl && lastEl.getBoundingClientRect().top < window.innerHeight) {
                    setActiveCategory((prev) => (prev === lastCat ? prev : lastCat));
                    return;
                }
            }

            let nextActive = visibleCategories[0];
            for (const cat of visibleCategories) {
                const el = sectionRefs.current[cat];
                if (!el) continue;
                if (el.getBoundingClientRect().top <= SCROLL_TRIGGER_TOP_PX) {
                    nextActive = cat;
                }
            }

            setActiveCategory((prev) => (prev === nextActive ? prev : nextActive));
        };

        const handleScroll = () => {
            if (rafId !== null) return;
            rafId = window.requestAnimationFrame(updateActiveFromScroll);
        };

        const handleScrollEnd = () => {
            if (isProgrammaticScrollRef.current) {
                releaseProgrammaticLock();
            }
        };

        window.addEventListener('scroll', handleScroll, { passive: true });
        window.addEventListener('scrollend', handleScrollEnd, { passive: true });

        return () => {
            window.removeEventListener('scroll', handleScroll);
            window.removeEventListener('scrollend', handleScrollEnd);
            if (rafId !== null) window.cancelAnimationFrame(rafId);
            if (lockTimeoutRef.current) clearTimeout(lockTimeoutRef.current);
        };
    }, [visibleCategories, releaseProgrammaticLock]);

    return {
        visibleCategories,
        activeCategory,
        registerSection,
        scrollToCategory,
    };
}
