'use client';

import type { ReactNode } from 'react';
import type { Product, ICart } from '@/lib/types';
import ProductCard from '@/components/catalog/ProductCard';

interface ScrollSpyCatalogProps {
    products: Product[];
    categories: string[];
    activeCategory: string;
    registerSection: (category: string) => (el: HTMLElement | null) => void;
    cart: ICart;
    allowDetailLink?: boolean;
    sectionNotes?: Record<string, ReactNode>;
}

export default function ScrollSpyCatalog({
    products,
    categories,
    activeCategory,
    registerSection,
    cart,
    allowDetailLink = false,
    sectionNotes,
}: ScrollSpyCatalogProps) {
    return (
        <div className="space-y-12 md:space-y-16 mt-6">
            {categories.map((category) => {
                const categoryProducts = products.filter((p) => p.category === category);
                if (categoryProducts.length === 0) return null;

                const isActive = category === activeCategory;
                const note = sectionNotes?.[category];

                return (
                    <section
                        key={category}
                        ref={registerSection(category)}
                        data-category={category}
                        className="scroll-mt-[84px]"
                    >
                        <div className="flex items-center justify-between gap-3 mb-4 pb-2.5 border-b border-brand-border/60">
                            <div className="flex items-center gap-2.5">
                                <span
                                    aria-hidden="true"
                                    className={`w-1.5 h-6 rounded-full transition-all duration-300 ${
                                        isActive ? 'bg-primary scale-y-100' : 'bg-brand-border scale-y-75'
                                    }`}
                                />
                                <h3
                                    className={`text-xl sm:text-2xl font-extrabold tracking-tight transition-colors duration-300 ${
                                        isActive ? 'text-brand-text' : 'text-brand-text-muted'
                                    }`}
                                >
                                    {category}
                                </h3>
                            </div>
                            <span
                                className={`text-xs font-bold px-2.5 py-1 rounded-full transition-colors duration-300 ${
                                    isActive
                                        ? 'bg-primary/10 text-primary'
                                        : 'bg-brand-bg-muted text-brand-text-muted'
                                }`}
                            >
                                {categoryProducts.length}{' '}
                                {categoryProducts.length === 1 ? 'opción' : 'variedades'}
                            </span>
                        </div>

                        {note && <div className="mb-5">{note}</div>}

                        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 md:gap-8 items-start w-full">
                            {categoryProducts.map((product) => (
                                <ProductCard
                                    key={product.id}
                                    product={product}
                                    cart={cart}
                                    allowDetailLink={allowDetailLink}
                                />
                            ))}
                        </div>
                    </section>
                );
            })}
        </div>
    );
}
