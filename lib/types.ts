import { z } from 'zod';
import { OptionalPhoneSchema, RequiredPhoneSchema } from '@/lib/phone';
import type { BlueExpressHomeRates, BlueExpressTransitTimes } from './blueExpress';
import type { ShippingMethodsSettings } from './shippingMethods';
import type { GlasswareType } from './glassware';

export { OptionalPhoneSchema, RequiredPhoneSchema };
export type { GlasswareType };

export interface MeasurementUnit {
    id: string;
    name: string;
    abbreviation: string;
    is_active: boolean;
}

export interface ProductVariantConfig {
    label: string;
    default: string;
    options: string[];
}

export interface SupabaseProduct {
    id: string;
    name: string;
    description: string;
    image_url: string | null;
    pdp_metadata?: PdpMetadata | null;
    variant_config?: ProductVariantConfig | null;
    categories: { name: string } | null;
    product_prices: {
        size: string;
        size_value: number | null;
        unit_id: string | null;
        is_disposable: boolean | null;
        price: number;
        offer_price: number | null;
        display_order: number | null;
        is_active: boolean;
        image_url?: string | null;
        measurement_units?: {
            id: string;
            name: string;
            abbreviation: string;
        } | null;
    }[];
}

export interface ProductPrice {
    size: string;
    sizeValue: number;
    unit: string;
    unitId: string | null;
    isDisposable: boolean;
    price: number;
    offerPrice: number;
    image?: string;
}

export interface PdpMetadata {
    headline?: string;
    commercial_desc?: string;
    abv?: string;
    serving_temperature?: string;
    glassware?: string;
    garnish?: string;
    flavor_profile?: {
        sweetness?: number; // 1-5
        acidity?: number;   // 1-5
        intensity?: number; // 1-5
        freshness?: number; // 1-5
    };
    recommended_addon_ids?: string[];
    related_product_ids?: string[];
}

export interface Product {
    id: string;
    name: string;
    description: string;
    image: string;
    category: string;
    sizes: ProductPrice[];
    selectedSize?: string;
    pdp_metadata?: PdpMetadata | null;
    variant_config?: ProductVariantConfig | null;
}

export interface CocktailForWizard {
    id: string;
    name: string;
    category: string;
    desc: string;
    image: string;
    variant_config?: ProductVariantConfig | null;
    prices: Record<string, { 
        price: number; 
        offerPrice: number;
        sizeValue: number;
        unit: string;
        unitId: string | null;
        isDisposable: boolean;
        image?: string;
    }>;
}

export interface EventType {
    id: string;
    name: string;
    icon: string;
}

/** Región administrativa (cobertura y tarifas base). */
export interface Region {
    id: string;
    name: string;
    shortName: string;
    code: string;
    displayOrder: number;
    isActive: boolean;
    availableForEvents: boolean;
    availableForDirect: boolean;
    /** Traslado propio (RM) o Blue Express (otras regiones, barriles). */
    shippingCarrier: 'own' | 'blue_express';
    /** Zona Blue Express; null si el carrier es propio. */
    blueExpressZone: 'misma_zona' | 'centro' | 'extremo' | null;
    /** Tarifa eventos; null = no configurada. */
    cost: number | null;
    /** Tarifa barriles (solo carrier propio); null = no configurada. */
    directSaleDeliveryCost: number | null;
    /** Umbral litros de Evento Gratis (solo eventos / traslado propio); null = hereda/no aplica. */
    freeFrom: number | null;
    /** Pedido mínimo de litros en esta región para Dispensador Portátil; null = default global (10L). */
    eventMinPortatilLiters: number | null;
    /** Pedido mínimo de litros en esta región para Muro de Coctelería; null = default global (60L). */
    eventMinMuroLiters: number | null;
}

/** Comuna con override opcional; null en tarifas = hereda de la región. */
export interface Comuna {
    name: string;
    /** Override tarifa eventos; null = hereda región. */
    cost: number | null;
    freeFrom: number | null;
    directSaleDeliveryCost: number | null;
    regionId: string;
    regionCode: string;
    regionName: string;
    regionShortName: string;
    isActive: boolean;
    /** Tarifa eventos de la región (para herencia). */
    regionCost: number | null;
    regionDirectSaleDeliveryCost: number | null;
    regionFreeFrom: number | null;
    regionEventMinPortatilLiters?: number | null;
    regionEventMinMuroLiters?: number | null;
    regionShippingCarrier: 'own' | 'blue_express';
    regionBlueExpressZone: 'misma_zona' | 'centro' | 'extremo' | null;
    /** Override comuna; null = hereda región. */
    shippingCarrier: 'own' | 'blue_express' | null;
    blueExpressZone: 'misma_zona' | 'centro' | 'extremo' | null;
    /** Tarifas BE vigentes (misma tabla para todas las comunas; viene de site_settings). */
    blueExpressRates: BlueExpressHomeRates;
    /** Tiempos estimados de tránsito BE vigentes (en días hábiles; viene de site_settings). */
    blueExpressTransitDays?: BlueExpressTransitTimes;
    /** Configuración dinámica de métodos de envío (reglas, anticipación, fechas bloqueadas). */
    shippingMethodsConfig?: ShippingMethodsSettings;
}

/** Código por defecto del select de región (Metropolitana). */
export const DEFAULT_REGION_CODE = 'RM';

export interface WizardSelection {
    id: string;
    size: string;
    quantity: number;
    variant?: string | null;
    customPrice?: number;
    customName?: string;
}

export interface WizardState {
    step: number;
    serviceType: 'event' | 'direct' | '';
    eventData: {
        type: string;
        otherType: string;
        date: string;
        startTime: string;
        pickupDate: string;
        pickupTime: string;
        glasswareType?: GlasswareType | '';
        glasswareQuantity?: number;
    };
    consumption: {
        guests: number;
        drinksPerPerson: number;
    };
    contact: {
        firstName: string;
        lastName: string;
        email: string;
        phone: string;
        address: string;
        /** Código de región (ej. RM, V). */
        region: string;
        comuna: string;
        otherComuna: string;
        comments: string;
    };
    selections: WizardSelection[];
    dispenser: 'portatil' | 'muro' | 'desechable' | '';
    expandedCocktailId: string | null;
    expandedCategoryId: string;
    deliveryEstimate?: {
        dispatchEstimatedDate?: string;
        deliveryEstimateMin?: string;
        deliveryEstimateMax?: string;
        deliveryEstimateLabel?: string;
        deliveryEstimateDays?: string;
    };
}

export interface ICart {
    addItem: (productId: string, productName: string, size: string, price: number, offerPrice: number, sizeValue: number, unitId: string | null, isDisposable: boolean, image?: string, variant?: string | null) => void;
    removeItem: (productId: string, size: string, variant?: string | null) => void;
    updateQuantity: (productId: string, size: string, quantity: number, variant?: string | null) => void;
    getQuantity: (productId: string, size: string, variant?: string | null) => number;
}

// ─── Sistema de Cotizaciones Persistente ──────────────────────────────────────

export type QuoteStatus = 'draft' | 'confirmed' | 'in_delivery' | 'cancelled' | 'completed';

/** Despacho venta directa: propio o carrier (Blue Express / otra). */
export type QuoteDispatchMode = 'own' | 'carrier';

/** Re-export: fuente de verdad en `lib/quoteSource.ts`. */
import type { QuoteSource } from '@/lib/quoteSource';
export type { QuoteSource };

export interface Client {
    id: string;
    first_name: string;
    last_name: string | null;
    email: string | null;
    phone: string | null;
    created_at: string;
    google_contact_id?: string | null;
    first_touch_source?: string | null;
    first_touch_at?: string | null;
    merged_into_id?: string | null;
    possible_duplicate?: boolean | null;
    updated_at?: string | null;
}

export interface ClientIdentifier {
    id: string;
    client_id: string;
    type: 'email' | 'phone';
    value: string;
    is_primary: boolean;
    source: string | null;
    created_at: string;
}

export interface QuoteItem {
    id: string;
    quote_id?: string;
    product_id: string | null;
    product_name: string;
    size: string;
    size_value: number | null;
    unit_id: string | null;
    is_disposable: boolean | null;
    quantity: number;
    variant?: string | null;
    price_at_time: number;
    offer_price_at_time: number;
}

export interface Quote {
    id: string;
    created_at: string;
    updated_at: string;
    token: string;
    status: QuoteStatus;

    // Cliente
    client_name: string;
    client_lastname: string | null;
    client_email: string | null;
    client_phone: string | null;
    client_address: string | null;
    comments: string | null;

    // Evento
    event_type_id: string | null;
    event_type_other: string | null;
    event_date: string;
    start_time: string | null;
    pickup_date: string | null;
    pickup_time: string | null;

    // Ubicación
    region_name: string | null;
    comuna_name: string | null;
    comuna_other: string | null;

    // Consumo
    guests: number;
    drinks_per_person: number;

    // Dispensador
    dispenser: 'portatil' | 'muro' | 'desechable';

    // Modalidad de vasos (solo eventos)
    glassware_type?: GlasswareType | null;
    glassware_quantity?: number | null;
    glassware_cost?: number | null;

    // Precios
    total_normal_price: number;
    total_offer_price: number;
    shipping_cost: number;
    installation_cost: number;
    manual_discount: number;
    total_price: number;
    total_liters: number | null;

    service_type?: 'event' | 'direct' | null;
    source?: QuoteSource;
    google_event_id?: string | null;
    google_pickup_event_id?: string | null;
    // Items y Relaciones
    client_id?: string | null;
    quote_items?: QuoteItem[];
    event_types?: { name?: string | null } | null;
    payments?: { date: string; amount: number; note: string }[];

    /** Etiqueta de transporte personalizada desde admin (ej: 'Por Pagar'). Anula '¡Gratis!' en la vista pública. */
    shipping_label?: string | null;

    /** Solo venta directa — en reparto */
    dispatch_mode?: QuoteDispatchMode | null;
    dispatch_carrier_name?: string | null;
    dispatch_tracking_url?: string | null;
    dispatch_tracking_number?: string | null;
    dispatched_at?: string | null;
    dispatch_estimated_date?: string | null;
    delivery_estimate_min?: string | null;
    delivery_estimate_max?: string | null;
    delivery_estimate_label?: string | null;
    delivery_estimate_days?: string | null;
}

// ─── Esquemas de Validación (Zod) ─────────────────────────────────────────────

export const CreateQuoteSchema = z
    .object({
        state: z
            .object({
                contact: z.object({
                    firstName: z.string().min(2, 'Nombre muy corto'),
                    lastName: z.string().trim().optional().default(''),
                    email: z
                        .string()
                        .trim()
                        .refine((val) => val === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val), {
                            message: 'Email inválido',
                        })
                        .optional(),
                    phone: OptionalPhoneSchema,
                    address: z.string().nullable().optional().or(z.literal('')),
                    region: z.string().min(1, 'Selecciona una región'),
                    comuna: z.string().min(1, 'Selecciona una comuna'),
                    otherComuna: z.string().nullable().optional().or(z.literal('')),
                    comments: z.string().nullable().optional().or(z.literal('')),
                }),
                eventData: z.object({
                    type: z.string().nullable().optional().or(z.literal('')),
                    otherType: z.string().nullable().optional().or(z.literal('')),
                    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida'),
                    startTime: z.string().nullable().optional().or(z.literal('')),
                    pickupDate: z.string().nullable().optional().or(z.literal('')),
                    pickupTime: z.string().nullable().optional().or(z.literal('')),
                    glasswareType: z.enum(['reusable', 'disposable_pet']).nullable().optional().or(z.literal('')),
                    glasswareQuantity: z.coerce.number().int().min(0).max(50000).nullable().optional(),
                }),
                consumption: z.object({
                    guests: z.number().nullable().optional().or(z.number().min(0)),
                    drinksPerPerson: z.number().nullable().optional().or(z.number().min(0)),
                }),
                selections: z
                    .array(
                        z.object({
                            id: z.string(),
                            size: z.string(),
                            quantity: z.number().min(1),
                        })
                    )
                    .min(1, 'Selecciona al menos un producto'),
                dispenser: z.enum(['portatil', 'muro', 'desechable']),
            })
            .passthrough(),
        confirmNow: z.boolean().optional(),
    })
    .superRefine((data, ctx) => {
        const email = (data.state.contact.email || '').trim();
        const phone = (data.state.contact.phone || '').trim();
        if (!email && !phone) {
            ctx.addIssue({
                code: 'custom',
                message: 'Debes ingresar al menos un celular o un email de contacto',
                path: ['state', 'contact', 'phone'],
            });
        }
        if (data.confirmNow && !email) {
            ctx.addIssue({
                code: 'custom',
                message: 'El email es obligatorio para confirmar la reserva',
                path: ['state', 'contact', 'email'],
            });
        }
        if (!data.confirmNow || data.state.dispenser === 'desechable') return;
        const lastName = (data.state.contact.lastName || '').trim();
        if (lastName.length < 2) {
            ctx.addIssue({
                code: 'custom',
                message: 'Apellido muy corto',
                path: ['state', 'contact', 'lastName'],
            });
        }
        const address = (data.state.contact.address || '').trim();
        if (address.length < 5) {
            ctx.addIssue({
                code: 'custom',
                message: 'Dirección obligatoria (mín. 5 caracteres)',
                path: ['state', 'contact', 'address'],
            });
        }
        if (!(data.state.eventData.startTime || '').trim()) {
            ctx.addIssue({
                code: 'custom',
                message: 'Hora de inicio obligatoria',
                path: ['state', 'eventData', 'startTime'],
            });
        }
        const pickupDate = (data.state.eventData.pickupDate || '').trim();
        if (!pickupDate) {
            ctx.addIssue({
                code: 'custom',
                message: 'Fecha de retiro obligatoria',
                path: ['state', 'eventData', 'pickupDate'],
            });
        } else {
            const eventDate = data.state.eventData.date || '';
            const next = eventDate
                ? (() => {
                      const d = new Date(eventDate + 'T12:00:00');
                      d.setDate(d.getDate() + 1);
                      return d.toISOString().split('T')[0];
                  })()
                : '';
            if (pickupDate !== eventDate && pickupDate !== next) {
                ctx.addIssue({
                    code: 'custom',
                    message: 'El retiro solo puede ser el mismo día (sin hora) o el día siguiente',
                    path: ['state', 'eventData', 'pickupDate'],
                });
            }
        }
        const sameDay = pickupDate === data.state.eventData.date;
        if (!sameDay && !(data.state.eventData.pickupTime || '').trim()) {
            ctx.addIssue({
                code: 'custom',
                message: 'Hora de retiro obligatoria',
                path: ['state', 'eventData', 'pickupTime'],
            });
        }
    });

export const ConfirmQuoteSchema = z.object({
    token: z.string(),
    client_name: z.string().trim().min(2, 'Nombre es obligatorio').max(120).optional(),
    client_email: z.string().trim().email('Email inválido').max(180).optional(),
    client_phone: RequiredPhoneSchema,
    client_lastname: z.string().min(2, 'Apellido es obligatorio'),
    client_address: z.string().min(5, 'Dirección inválida'),
    region_name: z.string().nullable().optional(),
    comuna_name: z.string().min(1, 'Comuna es obligatoria'),
    comuna_other: z.string().nullable(),
    guests: z.coerce.number().min(0),
    event_type_id: z.string().nullable(),
    event_type_other: z.string().nullable(),
    event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida'),
    start_time: z.string().nullable(),
    pickup_date: z.string().nullable(),
    pickup_time: z.string().nullable(),
    comments: z.string().nullable(),
    dispenser: z.enum(['portatil', 'muro', 'desechable']),
    glassware_type: z.enum(['reusable', 'disposable_pet']).nullable().optional(),
    glassware_quantity: z.coerce.number().int().min(0).max(50000).nullable().optional(),
    items: z
        .array(
            z.object({
                product_id: z.string().nullable().optional(),
                size: z.string().min(1),
                quantity: z.coerce.number().min(1),
                variant: z.string().max(120).nullable().optional(),
            })
        )
        .min(1, 'Debe haber al menos un producto'),
    fbc: z.string().nullable().optional(),
    fbp: z.string().nullable().optional(),
});

/** Guardado automático de borrador en vista pública `/cotizar/[token]` (Zero Trust en precios). */
export const UpdateDraftQuoteSchema = z.object({
    token: z.string().min(1),
    client_name: z.string().trim().max(120).optional(),
    client_lastname: z.string().trim().max(120).nullable().optional(),
    client_email: z.string().trim().max(180).nullable().optional(),
    client_phone: z.string().trim().max(40).nullable().optional(),
    client_address: z.string().trim().max(300).nullable().optional(),
    region_name: z.string().trim().max(120).nullable().optional(),
    comuna_name: z.string().trim().max(120).nullable().optional(),
    comuna_other: z.string().trim().max(120).nullable().optional(),
    guests: z.coerce.number().int().min(0).max(50000).optional(),
    event_type_id: z.string().max(120).nullable().optional(),
    event_type_other: z.string().trim().max(120).nullable().optional(),
    event_date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .nullable()
        .optional()
        .or(z.literal('')),
    start_time: z.string().max(20).nullable().optional(),
    pickup_date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .nullable()
        .optional()
        .or(z.literal('')),
    pickup_time: z.string().max(30).nullable().optional(),
    comments: z.string().max(2000).nullable().optional(),
    dispenser: z.enum(['portatil', 'muro', 'desechable']),
    glassware_type: z.enum(['reusable', 'disposable_pet']).nullable().optional(),
    glassware_quantity: z.coerce.number().int().min(0).max(50000).nullable().optional(),
    items: z
        .array(
            z.object({
                id: z.string().optional(),
                product_id: z.string().nullable().optional(),
                size: z.string().min(1),
                quantity: z.coerce.number().int().min(1),
                variant: z.string().max(120).nullable().optional(),
            })
        )
        .min(1, 'Agrega al menos un producto para guardar los cambios.'),
});

export type UpdateDraftQuoteInput = z.infer<typeof UpdateDraftQuoteSchema>;

export const QuoteStatusSchema = z.enum([
    'draft',
    'confirmed',
    'in_delivery',
    'cancelled',
    'completed',
]);

/** Campos editables de ficha en admin (QuoteDetailClient). */
export const UpdateQuoteAdminSchema = z
    .object({
        client_name: z.string().min(1).max(120).optional(),
        client_lastname: z.string().max(120).nullable().optional(),
        client_email: z.string().email().nullable().optional().or(z.literal('').transform(() => null)),
        client_phone: z.string().max(30).nullable().optional(),
        client_address: z.string().max(300).nullable().optional(),
        comuna_name: z.string().max(120).nullable().optional(),
        comuna_other: z.string().max(120).nullable().optional(),
        region_name: z.string().max(120).nullable().optional(),
        event_type_id: z.string().nullable().optional(),
        event_type_other: z.string().max(120).nullable().optional(),
        event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().or(z.literal('').transform(() => null)),
        start_time: z.string().max(20).nullable().optional().or(z.literal('').transform(() => null)),
        pickup_date: z.string().nullable().optional().or(z.literal('').transform(() => null)),
        pickup_time: z.string().max(20).nullable().optional().or(z.literal('').transform(() => null)),
        guests: z.coerce.number().min(0).optional(),
        drinks_per_person: z.coerce.number().min(0).optional(),
        comments: z.string().max(2000).nullable().optional(),
        dispenser: z.enum(['portatil', 'muro', 'desechable']).nullable().optional(),
        glassware_type: z.enum(['reusable', 'disposable_pet']).nullable().optional().or(z.literal('').transform(() => null)),
    })
    .strip();

export const CategorySaveSchema = z.object({
    id: z.string().uuid().optional().nullable(),
    name: z.string().min(1).max(80),
    display_order: z.coerce.number().int().min(0).optional(),
    is_active: z.boolean().optional(),
});

export const ProductPriceSaveSchema = z.object({
    id: z.string().uuid().optional().nullable(),
    size: z.string().min(1),
    size_value: z.coerce.number().min(0),
    unit_id: z.string().uuid().nullable().optional(),
    price: z.coerce.number().min(0),
    offer_price: z.coerce.number().min(0).nullable().optional(),
    is_disposable: z.boolean().optional(),
    is_active: z.boolean().optional(),
    display_order: z.coerce.number().int().min(0).optional(),
    image_url: z.string().max(500).nullable().optional(),
});

export const PdpMetadataSchema = z.object({
    headline: z.string().max(250).optional().nullable(),
    commercial_desc: z.string().max(3000).optional().nullable(),
    abv: z.string().max(50).optional().nullable(),
    serving_temperature: z.string().max(60).optional().nullable(),
    glassware: z.string().max(100).optional().nullable(),
    garnish: z.string().max(150).optional().nullable(),
    flavor_profile: z.object({
        sweetness: z.coerce.number().min(1).max(5).optional(),
        acidity: z.coerce.number().min(1).max(5).optional(),
        intensity: z.coerce.number().min(1).max(5).optional(),
        freshness: z.coerce.number().min(1).max(5).optional(),
    }).optional().nullable(),
    recommended_addon_ids: z.array(z.string().uuid()).optional().nullable(),
    related_product_ids: z.array(z.string().uuid()).optional().nullable(),
}).optional().nullable();

export const ProductVariantConfigSchema = z
    .object({
        label: z.string().trim().min(1).max(80),
        default: z.string().trim().min(1).max(80),
        options: z.array(z.string().trim().min(1).max(80)).min(1),
    })
    .nullable()
    .optional();

export const ProductSaveSchema = z.object({
    id: z.string().uuid().optional().nullable(),
    name: z.string().min(1).max(120),
    description: z.string().max(500).nullable().optional(),
    category_id: z.string().uuid().nullable().optional(),
    display_order: z.coerce.number().int().min(0).optional(),
    is_active: z.boolean().optional(),
    hide_from_recipes: z.boolean().optional(),
    image_url: z.string().max(500).nullable().optional(),
    pdp_metadata: PdpMetadataSchema,
    variant_config: ProductVariantConfigSchema,
});

/** Recetario — insumos y recetas */
export const IngredientCategorySchema = z.enum(['Licor', 'Bebida', 'Endulzante', 'Jugo', 'Otros']);
export const FormatUnitSchema = z.enum(['ml', 'g', 'u']);
export const RecipeAppliesToSchema = z.enum(['all', 'disposable', 'event']);

export const IngredientSaveSchema = z.object({
    id: z.string().uuid().optional().nullable(),
    name: z.string().min(1, 'Nombre requerido').max(120),
    category: IngredientCategorySchema,
    format_qty: z.coerce.number().positive('Formato debe ser > 0'),
    format_unit: FormatUnitSchema,
    format_price: z.coerce.number().min(0, 'Precio inválido'),
    supplier: z.string().max(120).nullable().optional(),
    is_active: z.boolean().optional().default(true),
    hide_in_production: z.boolean().optional().default(false),
});

export const IngredientPatchSchema = z.object({
    id: z.string().uuid(),
    name: z.string().min(1).max(120).optional(),
    category: IngredientCategorySchema.optional(),
    format_qty: z.coerce.number().positive().optional(),
    format_unit: FormatUnitSchema.optional(),
    format_price: z.coerce.number().min(0).optional(),
    supplier: z.string().max(120).nullable().optional(),
    is_active: z.boolean().optional(),
    hide_in_production: z.boolean().optional(),
});

export const RecipeItemSaveSchema = z.object({
    ingredient_id: z.string().uuid(),
    qty_base: z.coerce.number().positive('Cantidad debe ser > 0'),
    applies_to: RecipeAppliesToSchema.optional().default('all'),
});

export const RecipeSaveSchema = z
    .object({
        id: z.string().uuid().optional().nullable(),
        product_id: z.string().uuid().optional().nullable(),
        new_product_name: z.string().trim().min(2).max(80).optional().nullable(),
        new_product_category_id: z.string().uuid().optional().nullable(),
        base_liters: z.coerce.number().positive().default(5),
        notes: z.string().nullable().optional(),
        is_active: z.boolean().optional().default(true),
        items: z.array(RecipeItemSaveSchema).min(1, 'Agrega al menos un insumo'),
    })
    .superRefine((data, ctx) => {
        if (data.product_id) return;
        if (data.id) {
            ctx.addIssue({ code: 'custom', message: 'Producto requerido', path: ['product_id'] });
            return;
        }
        if (!data.new_product_name?.trim()) {
            ctx.addIssue({
                code: 'custom',
                message: 'Elige un producto o escribe el nombre de uno nuevo.',
                path: ['new_product_name'],
            });
        }
        if (!data.new_product_category_id) {
            ctx.addIssue({
                code: 'custom',
                message: 'Elige la categoría del cóctel.',
                path: ['new_product_category_id'],
            });
        }
    });

export type IngredientSaveInput = z.infer<typeof IngredientSaveSchema>;
export type IngredientPatchInput = z.infer<typeof IngredientPatchSchema>;
export type RecipeSaveInput = z.infer<typeof RecipeSaveSchema>;

/** Inventario */
export const InventoryCategorySchema = z.enum([
    'Licor',
    'Bebida',
    'Pulpa',
    'Fruta',
    'Azúcar',
    'Agua y Hielo',
    'Otros',
]);
export const InventoryUnitSchema = z.enum([
    'botella',
    'lata',
    'bolsa',
    'malla',
    'kg',
    'bidón',
    'unidad',
]);

export const InventoryItemSaveSchema = z.object({
    id: z.string().uuid().optional().nullable(),
    ingredient_id: z.string().uuid().optional().nullable(),
    name: z.string().trim().min(1, 'Nombre requerido').max(120),
    category: InventoryCategorySchema,
    unit_label: InventoryUnitSchema,
    unit_price: z.coerce.number().min(0, 'Precio inválido'),
    supplier: z.string().max(120).nullable().optional(),
    optimal_stock: z.coerce.number().min(0, 'Stock óptimo inválido').default(0),
    display_order: z.coerce.number().int().min(0).default(0),
    is_active: z.boolean().optional().default(true),
});

export const InventoryItemPatchSchema = z.object({
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(120).optional(),
    category: InventoryCategorySchema.optional(),
    unit_label: InventoryUnitSchema.optional(),
    unit_price: z.coerce.number().min(0).optional(),
    supplier: z.string().max(120).nullable().optional(),
    optimal_stock: z.coerce.number().min(0).optional(),
    display_order: z.coerce.number().int().min(0).optional(),
    is_active: z.boolean().optional(),
});

export const InventoryCountSaveSchema = z.object({
    id: z.string().uuid().optional().nullable(),
    count_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (YYYY-MM-DD)'),
    status: z.enum(['draft', 'completed']),
    notes: z.string().max(500).nullable().optional(),
    items: z.array(
        z.object({
            item_id: z.string().uuid(),
            quantity: z.coerce.number().min(0, 'Cantidad inválida'),
        })
    ),
});

export type InventoryItemSaveInput = z.infer<typeof InventoryItemSaveSchema>;
export type InventoryItemPatchInput = z.infer<typeof InventoryItemPatchSchema>;
export type InventoryCountSaveInput = z.infer<typeof InventoryCountSaveSchema>;
