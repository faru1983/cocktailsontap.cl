'use client';

import { useMemo } from 'react';
import type { useWizard } from '@/hooks/useWizard';
import type { CocktailForWizard, Product, ICart } from '@/lib/types';
import ScrollSpyCatalog from '@/components/catalog/ScrollSpyCatalog';
import CategoryTabs from '../../ui/CategoryTabs';
import { useCategoryScrollSpy } from '@/hooks/useCategoryScrollSpy';
import { Box, Plus } from 'lucide-react';

type WizardHook = ReturnType<typeof useWizard>;

interface Props {
    wizard: WizardHook;
    cocktails: CocktailForWizard[];
    categories: string[];
}

export default function DirectStep1Products({ wizard, cocktails, categories }: Props) {
    const { state, updateQuantity } = wizard;

    // 1. Mapeamos CocktailForWizard a Product con useMemo para rendimiento (Solo desechables 5L)
    const mappedProducts: Product[] = useMemo(() => cocktails.map(c => {
        const existingSelection = state.selections.find(s => s.id === c.id);

        return {
            id: c.id,
            name: c.name,
            description: c.desc,
            image: c.image,
            category: c.category,
            variant_config: c.variant_config ?? null,
            selectedSize: existingSelection?.size, 
            sizes: Object.entries(c.prices)
                .filter(([_, p]) => p.isDisposable || c.category === 'Otros') // Permitir Otros o productos desechables
                .map(([size, p]) => ({
                    size,
                    price: p.price,
                    offerPrice: p.offerPrice,
                    sizeValue: p.sizeValue,
                    unitId: p.unitId,
                    isDisposable: p.isDisposable,
                    unit: p.unit,
                    image: p.image
                }))
        };
    }), [cocktails, state.selections]);

    const { visibleCategories, activeCategory, registerSection, scrollToCategory } = useCategoryScrollSpy(
        categories,
        mappedProducts
    );

    // 2. Objeto de "carrito" adaptado al Wizard
    const wizardCart: ICart = {
        addItem: (id, name, size, price, offer, sizeValue, unitId, isDisposable, image, variant) =>
            updateQuantity(id, size, 1, variant),
        removeItem: (id, size, variant) => {
            const normVar = variant ?? null;
            const current = state.selections.find(s => s.id === id && s.size === size && (s.variant ?? null) === normVar)?.quantity ?? 0;
            updateQuantity(id, size, -current, normVar);
        },
        updateQuantity: (id, size, newQty, variant) => {
            const normVar = variant ?? null;
            const current = state.selections.find(s => s.id === id && s.size === size && (s.variant ?? null) === normVar)?.quantity ?? 0;
            updateQuantity(id, size, newQty - current, normVar);
        },
        getQuantity: (id, size, variant) => {
            const normVar = variant ?? null;
            return state.selections.find(s => s.id === id && s.size === size && (s.variant ?? null) === normVar)?.quantity ?? 0;
        },
    };

    return (
        <div className="flex flex-col">
            <h3 className="text-2xl font-extrabold text-brand-text mb-2">1. Barriles Desechables (5L)</h3>
            
            <div className="bg-[#fffbf0] rounded-2xl p-5 border border-primary/20 mb-8 flex gap-4 items-start shadow-sm">
                <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center flex-shrink-0 mt-1">
                    <Box className="w-5 h-5 text-primary" />
                </div>
                <div className="text-[0.95rem] text-brand-text-muted leading-relaxed">
                    <p className="mb-2">
                        Nuestros barriles desechables de 5L rinden{' '}
                        <strong className="text-primary font-bold">25 cócteles de 200 ml</strong>. Su envasado especial reduce el oxígeno, conservándolos hasta{' '}
                        <strong className="text-brand-text font-bold">3 semanas refrigerados</strong>. Puedes servir, volver a refrigerar y seguir disfrutando. 🍹
                    </p>
                    <p>
                        <strong className="text-brand-text font-bold">Te recomendamos pedirlo con unos días de anticipación</strong>{' '}
                        para tenerlo listo el día de tu celebración. ¡Enviamos a todo Chile!
                    </p>
                </div>
            </div>

            {/* Barra de categorías shared */}
            <CategoryTabs
                categories={visibleCategories}
                activeCategory={activeCategory}
                onCategoryChange={scrollToCategory}
                stickyTop="top-[-1px]"
                fullWidth={true}
                peekCategoriesOnMobile
            />

            {/* Catálogo de productos */}
            <div className="w-full">
                <ScrollSpyCatalog
                    products={mappedProducts}
                    categories={visibleCategories}
                    activeCategory={activeCategory}
                    registerSection={registerSection}
                    cart={wizardCart}
                    allowDetailLink={true}
                    sectionNotes={{
                        Otros: (
                            <div className="bg-blue-50 rounded-2xl p-4 sm:p-5 border border-blue-200 flex gap-3.5 items-start shadow-sm">
                                <div className="w-9 h-9 bg-blue-100 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                                    <Plus className="w-4 h-4 text-blue-600" />
                                </div>
                                <div className="text-sm sm:text-[0.95rem] text-brand-text-muted leading-relaxed">
                                    <p className="mb-1">
                                        <strong className="text-blue-700 font-bold">¡Complementa tu pedido!</strong> Aquí encontrarás hielo y decoraciones para tus cócteles.
                                    </p>
                                    <p>Asegúrate de tener todo lo necesario para disfrutar la mejor experiencia.</p>
                                </div>
                            </div>
                        ),
                    }}
                />
            </div>
        </div>
    );
}
