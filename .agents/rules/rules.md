---
trigger: always_on
---

# 🧠 AI Context & Project Memory — Cocktails on Tap

Este archivo es la **fuente de verdad** para cualquier agente de IA que trabaje sobre este proyecto.
Define la arquitectura, reglas irrompibles, convenciones de código, esquema de base de datos y flujos críticos de negocio.

> **Antes de hacer cualquier cambio, lee también `.agents/context.md`** para obtener un resumen actualizado del estado del proyecto y los últimos cambios realizados.

---

## 🛠️ Reglas de Oro (MANDATORIAS — CERO EXCEPCIONES)

| # | Regla | Detalle |
|---|-------|---------|
| 1 | **Tailwind CSS v4 Only** | Prohibido crear archivos `.css` adicionales ni etiquetas `<style>`. Solo clases utilitarias de Tailwind. El archivo `globals.css` existe únicamente para el `@import "tailwindcss"` y definir el `@theme` con tokens de diseño. |
| 2 | **Server Actions + API v1** | Mutaciones **web/admin**: Server Actions en `app/actions/`. Mutaciones **integraciones externas** (WhatsApp, Meta, CRM): `app/api/v1/*` autenticadas con `INTEGRATION_API_KEY`, que llaman la misma capa de servicios (`createQuoteCore`, etc.). No duplicar lógica de negocio en las rutas HTTP. |
| 3 | **Capa de Servicios** | La lógica pesada de infraestructura (DB, Google APIs, Resend) reside en `lib/services/`. Los Server Actions solo **orquestan** llamadas a servicios, validaciones Zod y respuestas. |
| 4 | **Zero Trust Financials** | Nunca confiar en precios del frontend. Todo total se **recalcula en el servidor** con `fetchAllProductData()` + `product_prices` / `comunas` antes de persistir. `createQuote` público solo acepta `{ state, confirmNow? }`; admin usa `createQuoteAdmin` tras `validateSession()`. `isAdmin`, `overrides` y `customPrice` **nunca** vienen del cliente público. Confirmación: items = `{ product_id, size, quantity }`; precios vía `lib/catalogPricing.ts`. |
| 5 | **Configuración Centralizada** | Usar siempre las constantes de `lib/config.ts` para URLs, números de contacto y montos base. Prohibido leer `process.env` directamente en componentes client-side. Todo cambio en `.env.local` debe reflejarse en `lib/config.ts`. |
| 6 | **Proxy File Convention** | Prohibido crear `middleware.ts`. Este proyecto usa exclusivamente `proxy.ts` en la raíz para protección de rutas `/admin`. |
| 7 | **Single Contact Source** | El número de WhatsApp oficial es la única vía de soporte mencionada. Usar `WHATSAPP_URL` o `WHATSAPP_NUMBER` de `lib/config.ts`. Nunca hardcodear números. |
| 8 | **Celulares E.164** | Pedir celular con `PhoneInput` (`components/ui/PhoneInput.tsx`). Guardar siempre E.164 con `+` (ej. `+56912345678`) vía `lib/phone.ts`. UI: al focus prefijo `+56` (sin inyectar el 9); máscara/placeholder `+56 9 1234 5678`; validación Chile `+569` + 8 dígitos (acepta CO/PE/VE). WhatsApp: `toWhatsAppDigits()`. |
| 9 | **Iconografía Única** | Prohibido usar emojis o SVGs inline en la UI del dashboard administrativo. Usar exclusivamente **lucide-react** para iconos. Los emojis solo son aceptables en emails y asuntos de correo. **Excepciones:** gráficos SVG de **Recharts** en Dashboard/Estadísticas (visualización de datos) y el componente compartido **`WhatsappIcon`** (`components/shared/icons.tsx`) para identificar el canal WhatsApp. |
| 10 | **Dos Clientes Supabase** | `lib/supabase.ts` (anon key, lectura pública con caché). `lib/supabaseServer.ts` (service_role, solo Server Actions/Components). Nunca importar el server client en código client-side. |
| 11 | **Contexto AI Actualizado** | Al finalizar cambios relevantes (features, flujos, DB, lógica), **actualizar `.agents/context.md`**. Omitir en cambios menores de copy, textos o ajustes puramente estéticos. Ver sección "Protocolo de Contexto AI". |
| 12 | **Verificación Pragmática (Cero Rebuild en Cambios Menores)** | Prohibido ejecutar `npm run build` o esperas de compilación pesadas para cambios triviales, estéticos o de texto (copys, clases Tailwind simples, comentarios, markdown). Reservar la verificación de compilación o typecheck (`npx tsc --noEmit` / `npm run build`) exclusivamente para cambios en contratos TypeScript, Server Actions, APIs, esquemas Zod o lógica financiera/de negocio con riesgo real de regresión. |

---

## 📐 Arquitectura del Proyecto

### Stack Tecnológico
- **Framework**: Next.js 16 (App Router, React 19, Server Components)
- **Styling**: Tailwind CSS v4 (solo `@theme` + utilidades)
- **Tipografía**: Google Fonts — `Outfit` (variable `--font-outfit`)
- **Database**: Supabase (PostgreSQL, Storage para imágenes de productos)
- **Email**: Resend + React Email (componentes JSX en `components/emails/`)
- **Integraciones**: Google APIs SDK — People API (Contacts), Calendar API
- **Type Safety**: TypeScript + Zod (schemas en `lib/types.ts`)
- **Icons**: lucide-react (exclusivamente)
- **Analytics**: Google Analytics + Meta Pixel (`lib/fpixel.ts`) + Meta CAPI server (`lib/services/metaCapiService.ts`). Pixel browser solo en `cocktailsontap.cl` (no `/admin`, no `*.vercel.app`, no localhost). Conversiones con `trackOnce` + `eventID` estable; CAPI con el mismo `event_id` cuando aplica. Landings `/eventos` y `/barriles` = Pixel `ViewContent` (`service`); cotización = `Lead` (`lead_{token}`); venta/confirmación = `Purchase` (`purchase_{token}`); Interesado WA = `Contact`. PageView no se etiqueta.
- **Hosting**: Vercel (Plan Pro)

### Estructura de Directorios

```
├── app/
│   ├── actions/              # Server Actions (mutaciones web/admin)
│   │   ├── admin/            # Actions por dominio (quote, client, coverage, reminder, settings, agenda, export, gastos, inventory, marketing, product, recetario)
│   │   ├── createQuote.ts    # Wrapper → createQuoteCore
│   │   └── confirmQuote.ts   # Confirmar cotización
│   ├── api/
│   │   ├── cron/reminders/   # Cron diario de recordatorios (email / WhatsApp / ambos)
│   │   ├── mcp/              # Servidor MCP externo (consumido por DeskcommCRM)
│   │   └── v1/               # Integraciones HTTP (Bearer INTEGRATION_API_KEY)
│   │       ├── catalog/      # GET catálogo activo (productos, precios, comunas nacionales, regiones, BE)
│   │       ├── contacts/     # POST primer contacto WhatsApp (phone-only OK + touchpoint + CAPI)
│   │       ├── quotes/       # POST cotización evento (draft)
│   │       └── direct-sales/ # POST venta desechable (confirmed)
│   ├── admin/                # Dashboard administrativo (protegido por proxy.ts)
│   │   ├── clients/          # Gestión de clientes
│   │   ├── estadisticas/     # Estadísticas y BI
│   │   ├── exportar/         # Exportación configurable (Meta Ads, Mailchimp, Contabilidad)
│   │   ├── gastos/           # Gestión de gastos
│   │   ├── inventario/       # Toma de inventario semanal, valorización y lista de compras
│   │   ├── products/         # Gestión de catálogo
│   │   ├── recetario/        # Insumos, recetas/costeo y producción
│   │   ├── quotes/           # Administración de cotizaciones
│   │   ├── reminders/        # Centro único de Recordatorios y Notificaciones (Email + WhatsApp)
│   │   ├── whatsapp/         # Redirección a /admin/reminders?tab=config
│   │   └── settings/         # Configuración dinámica (Cerebro Central)
│   ├── cotizar/              # Wizard público de cotización
│   │   └── [token]/          # Vista de cotización individual (confirmación)
│   ├── globals.css           # @theme tokens de Tailwind v4
│   ├── layout.tsx            # Root layout (Outfit font, Navbar, Footer, analytics)
│   └── page.tsx              # Landing page (Server Component con caché)
├── components/
│   ├── admin/                # Componentes del dashboard (Modal, SortSelect)
│   ├── emails/               # Plantillas React Email (QuoteEmail, ConfirmationEmail)
│   ├── sections/             # Secciones de la landing page
│   ├── ui/                   # Componentes atómicos reutilizables
│   └── wizard/               # Componentes del wizard de cotización (Steps 1-6, Success)
├── hooks/
│   └── useWizard.ts          # Estado global del wizard (useState + callbacks)
├── lib/
│   ├── config.ts             # Constantes centralizadas (SITE_URL, WHATSAPP, MURO_*)
│   ├── types.ts              # Interfaces TypeScript + Schemas Zod
│   ├── wizardLogic.ts        # Lógica pura de negocio (cálculos, precios, rendimientos)
│   ├── serverData.ts         # Fetch con unstable_cache (catálogo, comunas, eventos)
│   ├── googleSync.ts         # Capa base de Google APIs (OAuth2, People, Calendar)
│   ├── adminAuth.ts          # Autenticación admin (SHA-256, cookies)
│   ├── supabase.ts           # Cliente público (anon key)
│   ├── supabaseServer.ts     # Cliente servidor (service_role key)
│   ├── utils.ts              # Helpers (formatCurrency, copyToClipboard)
│   ├── inventory.ts          # Lógica pura de inventario, valorización y compras
│   ├── phone.ts              # Celulares E.164 (normalize, display, WhatsApp, validate)
│   ├── integrationAuth.ts        # Bearer INTEGRATION_API_KEY
│   ├── integrationSchemas.ts     # Zod DTOs /api/v1
│   ├── integrationMapper.ts      # DTO → WizardState
│   ├── integrationApi.ts         # Handler compartido v1
│   ├── mcp/
│   │   └── cocktailsMcpServer.ts # Tools MCP externas (< 4.000 chars) para CRM/agentes IA
│   └── services/
│       ├── createQuoteCore.ts    # Dominio crear cotización (web + API)
│       ├── updateDraftQuoteCore.ts # Auto-guardado Zero Trust para cotizaciones borrador (/cotizar/[token])
│       ├── deskcommService.ts    # Integración Web → DeskcommCRM (WhatsApp automáticos + sync leads)
│       ├── emailService.ts       # Envío centralizado Resend, interruptores email_notifications y reenvío
│       ├── notificationLogService.ts # Bitácora única Email + WhatsApp sobre reminder_logs
│       ├── clientService.ts      # Resolve/create/merge persona + identifiers + touchpoints
│       ├── clientLifecycleService.ts # advanceClientStage + stage events + CAPI único (Contact/Lead/Purchase)
│       ├── metaCapiService.ts    # Meta Conversions API (Contact/Lead/Purchase) server-side
│       ├── quoteService.ts       # Transacciones de BD para cotizaciones
│       ├── googleSyncService.ts  # Orquestación de Google Contacts/Calendar
│       ├── settingsService.ts    # Configuración dinámica desde site_settings
│       ├── reminderService.ts    # Recordatorios: audiencias, omitidos, Resend, cron job
│       ├── productionService.ts  # Costeo de recetas y escalado de producción
│       ├── inventoryService.ts   # Lectura y persistencia Zero Trust de inventario semanal
│       └── exportService.ts      # Exportación admin: clientes/cotizaciones, CSV/TXT/JSON, presets Meta/Mailchimp
├── proxy.ts                  # Protección de rutas /admin (reemplaza middleware.ts)
├── vercel.json               # Redirects + Security Headers + cron horario /api/cron/reminders
└── public/assets/            # Imágenes estáticas (logo, barriles, etc.)
```

---

## 🗄️ Esquema de Base de Datos (Supabase)

### Tablas Principales

| Tabla | Propósito | Claves |
|-------|-----------|--------|
| `clients` | Persona CRM (UUID = identidad / CAPI `external_id`) | `email`/`phone` = espejo del primary (email nullable); matching vía `client_identifiers`; **`lifecycle_stage`**: `engaged` (Interesado) \| `customer` (Cliente) \| `lost` (Perdido); `intent` event\|direct\|unknown; notes/tags |
| `client_identifiers` | N emails / N phones por persona | `UNIQUE (type, value)`; un primary email y un primary phone por cliente |
| `client_touchpoints` | Primer contacto / attribution (WA, Meta) | `client_id`, `channel`, `type`, `meta_ctwa_clid`, `meta_fbc`, `meta_fbp` |
| `client_stage_events` | Historial de avances de etapa CRM | `from_stage`, `to_stage`, `reason`, `source`, `meta_event_sent` |
| `client_merge_logs` | Auditoría de merges (auto o manual) | `from_client_id`, `into_client_id`, `reason`, `details` |
| `quotes` | Cotizaciones (draft/confirmed/completed/cancelled) | `token` (unique, auto-gen), `client_id` FK |
| `quote_items` | Items de cada cotización con precios congelados | `quote_id` FK, `product_id` FK nullable, `variant` nullable (mezclador/opción elegida) |
| `products` | Catálogo de cócteles | `is_active`, `display_order`, `category_id` FK, `hide_from_recipes` (true = no aparece en Recetario; extras de venta sin BOM), `variant_config` jsonb nullable |
| `product_prices` | Precios por tamaño (5L, 10L, 20L, 30L) | `product_id` FK, `size`, `price`, `offer_price` |
| `categories` | Categorías de productos | `is_active`, `display_order` |
| `regions` | Regiones de Chile (tarifas + transporte) | `code`, flags eventos/barriles, `cost` / `direct_sale_delivery_cost` / `free_from`, `shipping_carrier` (`own`\|`blue_express`), `blue_express_zone` (`centro`\|`extremo`) |
| `comunas` | Comunas (override de tarifa; sin borrar físico) | `region_id` FK, `province_name` (admin), `name`, `cost`/`direct_sale_delivery_cost`/`free_from` nullable=hereda, `shipping_carrier`/`blue_express_zone` nullable=hereda región, `is_active` |
| `event_types` | Tipos de evento (Matrimonio, Cumpleaños, etc.) | `name`, `icon`, `display_order` |
| `expenses` | Registro de gastos del negocio | `amount`, `expense_date`, `category`, `description` |
| `payment_methods` | Medios de pago configurables | `name`, `is_active` |
| `site_settings` | Configuración dinámica (plantillas, templates) | `key` (unique), `category`, `value`, `is_active` — categorías: `reminders` (cron, resguardo días draft, auto-cancelación), `email_notifications` (interruptores automáticos de correo), `whatsapp` (interruptores automáticos y sync DeskcommCRM), `exports` (presets guardados `export_preset_<slug>` con JSON de config) |
| `reminder_templates` | Plantillas de recordatorio (manual + auto Email/WhatsApp) | `trigger` draft_event\|anniversary_event\|anniversary_direct; `auto_enabled`; `auto_channel`; `days_before` |
| `reminder_logs` | Bitácora única de notificaciones (Email + WhatsApp: sistema, recordatorios, reenvíos) | `channel` (`email`\|`whatsapp`); `event_type`; `status` sent\|failed\|skipped; `source` auto\|manual\|cron; `recipient_email`; `recipient_phone`; `recipient_name`; `message_preview`; `target_date`; `template_name` |
| `reminder_suppressions` | Contactos omitidos (no batch ni cron Email/WhatsApp) | `email` nullable unique, `phone` E.164 nullable unique (`email` OR `phone` requerido) |
| `ingredients` | Insumos de producción (formato + precio de compra) | `name` (unique), `category`, `format_qty`, `format_unit` (`ml`\|`g`\|`u`), `format_price`, `supplier` (nullable), `is_active`, `hide_in_production` (true = solo costeo, no lista de producción) |
| `recipes` | Recetas BOM vinculadas al catálogo de venta | `product_id` (unique FK → products), `base_liters` (default 5) |
| `recipe_items` | Líneas de receta (cantidad base por insumo) | `recipe_id` FK, `ingredient_id` FK, `applies_to` (`all`\|`disposable`\|`event`), unique (`recipe_id`,`ingredient_id`) |
| `inventory_items` | Catálogo físico de bodega (con vínculo opcional a `ingredients`) | `ingredient_id` unique FK nullable, `name` unique, `category`, `unit_label`, `unit_price`, `supplier`, `optimal_stock`, `is_active` |
| `inventory_counts` | Tomas semanales de inventario (`draft`\|`completed`) | `count_date`, `status`, `total_value`, `completed_at` |
| `inventory_count_items` | Líneas contadas por toma con snapshot de precio y valor | `count_id` FK, `item_id` FK, `quantity`, `unit_price_snapshot`, `line_value`, unique (`count_id`,`item_id`) |

### Campos Críticos en `quotes`
- `token`: UUID auto-generado por Supabase, usado como URL pública `/cotizar/[token]`
- `source`: Canal al crear — `web` | `admin` | `whatsapp` (default `web`)
- `status`: Enum `draft | confirmed | completed | cancelled`
- `dispenser`: Enum `portatil | muro`
- `total_price`: Recalculado server-side en confirmación
- `region_name`: Snapshot legible de la región (short_name) al crear/confirmar
- `shipping_cost`: `resolveShipping` — eventos: siempre traslado propio (`cost` + `free_from`); desechables: tarifa propia o Blue Express (paquetes M/L); pendiente si falta tarifa o cotizaciones legacy `Otra`
- `installation_cost`: $50.000 solo si `muro` + ≥30L + sin barriles de 5L
- `google_event_id` / `google_pickup_event_id`: IDs de eventos de Calendar para updates
- `manual_discount`: Descuento manual aplicado desde el admin
- `payments`: JSONB array de pagos `[{date, amount, note}]`

---

## 📋 Lógica de Negocio Crítica

### Rendimiento y Conversión
- **1 Litro = 5 Cócteles** (base 200ml por vaso)
- Tamaños disponibles: **5L, 10L, 20L, 30L** (determinados por `product_prices`)

### Muro de Coctelería
- **Pedido mínimo**: volumen total **≥ 60L** (`MURO_MIN_LITERS = 60`).
- **Formatos compatibles**: exclusivamente barriles de **20L y 30L** (`MURO_COMPATIBLE_SIZES = [20, 30]`). Los barriles de 5L y 10L quedan excluidos del Muro.
- **Costo de instalación**: **$50.000 CLP** (`MURO_INSTALLATION_COST`).

### Dispensador Portátil
- **Pedido mínimo**: volumen total **≥ 10L** (`PORTATIL_MIN_LITERS = 10`).
- **Formatos compatibles**: exclusivamente barriles de **5L y 10L** (`PORTATIL_COMPATIBLE_SIZES = [5, 10]`). Los barriles de 20L y 30L quedan excluidos del Dispensador Portátil.
- **Costo de instalación**: **$0 CLP** (Gratis).

### Envíos Dinámicos
- **Carrier:** región por defecto; **override por comuna** (`shipping_carrier` / `blue_express_zone` null = hereda). RM: provincia Santiago = propio; resto RM = Blue Express `misma_zona`.
- Blue Express domicilio: tarifas en Admin → Cobertura (`misma_zona` / centro / extremo). 5L = 1 barril; 1→M, 2–4→L, 5→L+M. Wizard no muestra provincias.
- Comuna `Otra` desactivada en RM (solo 52 comunas oficiales en selectores públicos y admin; compatibilidad de lectura legacy preservada).
- Flags `available_for_events` / `available_for_direct` por región (default: solo RM en eventos).
- Helper: `resolveShipping()` en `lib/wizardLogic.ts`.

### Smart Config (Sugerencia de Barriles)
- Algoritmo en `calculateSmartConfig()` que recomienda tamaño de barril basado en:
  - Cantidad de invitados
  - Promedio de tragos por persona (determina cantidad de variedades)
- Clasificación: `≤7.5L ideal → 5L`, `≤15L → 10L`, `≤25L → 20L`, `>25L → 30L`

---

## 🚀 Flujos de Ejecución (Server Actions)

### `createQuoteCore` — Crear cotización (web + `/api/v1` + admin)
```
1. Validar esquema Zod (CreateQuoteSchema) salvo isAdmin
2. resolveOrCreateClient (phone-first + identifiers; auto-merge si seguro) → clientId
3. Calcular precios con calculateSummaryData() (Zero Trust; catálogo server-side en API)
4. Insert quote + quote_items (congelar precios)
5. advanceClientStage (única puerta CAPI):
   - evento draft → engaged (Interesado) + Lead `lead_{token}` (+ value + ítems)
   - venta directa → customer (Cliente) + Purchase `purchase_{token}` (+ value + ítems)
   - Canales: web | whatsapp | admin (admin = canal manual/teléfono, action_source phone_call)
6. Google Sync → Contacto (+ Calendar si direct)
7. Resend → Emails (cliente + admin)
8. DeskcommCRM (si source === 'web' y settings WhatsApp activos) → sync lead en embudo + aviso WhatsApp automático
9. Return { success, token, quoteId, totalPrice, status }
```
- Web/admin: `app/actions/createQuote.ts` → core
- Integraciones: `GET /api/v1/catalog` | `POST /api/v1/contacts` | `POST /api/v1/quotes` | `POST /api/v1/direct-sales`
- `GET /catalog` incluye **todas** las comunas activas (no solo RM) con `regionCode`, carrier y tarifas efectivas. El mapper infiere región por nombre de comuna.
- Confirmación de evento: solo cliente en `/cotizar/[token]` (sin endpoint v1); CAPI Purchase vía `advanceClientStage` en `confirmQuote`

### Identidad CRM (`clientService` + `clientLifecycleService`)
- Matching: `client_identifiers` UNIQUE(type, value). Phone-first en WhatsApp; email secundario cuando exista.
- `clients.email` / `clients.phone` = **espejo del primary** (email nullable). Sin emails sintéticos.
- Auto-merge si phone y email apuntan a personas distintas y el caso es seguro (nombres compatibles o ficha pobre) → `client_merge_logs`; si conflicto fuerte → `possible_duplicate`.
- **Ciclo de vida** (`clients.lifecycle_stage`): `engaged` (Interesado) → `customer` (Cliente) y `lost` (Perdido, manual o automático al cancelar todas las cotizaciones sin compras/pagos previos). Desde `lost` se puede reabrir con quote/compra.
- Avance: `advanceClientStage` en `lib/services/clientLifecycleService.ts` → historial en `client_stage_events` + **única salida CAPI**.
  - createQuote evento → `engaged` + Lead `lead_{token}` (+ value + ítems); direct sale → `customer` + Purchase `purchase_{token}` (+ value + ítems)
  - confirmQuote → `customer` + Purchase `purchase_{token}` (+ value)
  - Admin cotización/venta manual = mismo flujo CAPI que web/WhatsApp (`action_source: phone_call`)
- **Integración CRM / WhatsApp (DeskcommCRM):** bidireccional. El CRM consume el servidor MCP `app/api/mcp` (`lib/mcp/cocktailsMcpServer.ts`; respuestas compactadas `< 4.000` caracteres) para leer catálogo, calcular propuestas y emitir `/cotizar/[token]`; desde la web, `lib/services/deskcommService.ts` envía notificaciones automáticas por WhatsApp (gestionadas desde `/admin/whatsapp` y `/admin/reminders`) y sincroniza leads en el embudo del CRM.
- `POST /api/v1/contacts`: phone requerido; crea/resuelve persona + touchpoint; CAPI vía stage engine.

### `confirmQuote` — Confirmar Reserva
```
1. Validar esquema Zod (ConfirmQuoteSchema)
2. Fetch quote por token, validar status !== 'confirmed'
3. Recalcular precios server-side (Zero Trust):
   - totalNormalPrice, totalOfferPrice, totalLiters
   - shippingCost desde comunas DB
   - installationCost según reglas del Muro
4. Sync items (delete eliminados, insert nuevos, update cantidades)
5. Update quote + syncClientFromContact (identifiers + mirror)
6. advanceClientStage → customer + CAPI Purchase `purchase_{token}` (+ value)
7. Google Sync (blocking):
   - updateContactConfirmedStatus()
   - scheduleCalendarEvents() → Guardar event IDs
8. Resend → Emails de confirmación (cliente + admin)
9. revalidatePath → Invalidar caché de la página
```

### Meta CAPI (`metaCapiService` + `advanceClientStage`)
- Env: `META_CAPI_ACCESS_TOKEN` (requerido), opcional `META_CAPI_TEST_EVENT_CODE`, `META_CAPI_API_VERSION`.
- `user_data.external_id` = hash SHA256 de `clients.id`; `em`/`ph` hasheados de **todos** los identifiers; `ctwa_clid`/`fbc`/`fbp` desde touchpoint o cookies `_fbc`/`_fbp` (web).
- **Disparo solo desde `advanceClientStage`** (no desde createQuoteCore / confirmQuote / bot):
  - Ciclo CRM: Contact `contact_client_{id}` (una vez por persona, solo engaged); curious sin CAPI
  - Contact / Lead / Purchase: mismo par `service=eventos|barriles` + `content_category=Eventos|Barriles` cuando el carril se conoce. Contact sin intent no etiqueta. PageView no etiqueta.
  - Pixel ViewContent (sin CAPI) en `/eventos` y `/barriles` con el mismo par `service` / `content_category`.
  - Canales: web (`website`), whatsapp (`chat`), admin (`phone_call`)
- `meta_event_sent` guarda el `event_id` completo (no solo el nombre del evento).
- Activar campañas PAUSED solo tras validar en Events Manager.

---

## 📐 Integraciones Externas

### Google Contacts (People API)
- **Identidad**: email y/o teléfono. Admin (cotización / reserva / venta directa) sincroniza aunque no haya email; el wizard público sigue exigiendo email para cotizar y confirmar.
- **De-duplicación**: Busca contacto por `google_contact_id` en DB → fallback a búsqueda por email/teléfono; si no existe, crea el contacto.
- **Nombres**: Prefijo "Cócteles - " para diferenciación en CRM
- **Notas**: Bitácora cronológica con links a cotizaciones. La más reciente arriba.
- **Direcciones**: Solo sincroniza si la dirección es "completa" (calle + comuna)

### Google Calendar
- **Dos calendarios**: `CALENDAR_RESERVA_ID` (montaje) y `CALENDAR_RETIRO_ID` (logística); ventas directas → `CALENDAR_DESECHABLE_ID`
- **Eventos**: Pueden ser "All day" o con hora. Soporta rangos para retiro (ej: "12:00 a 14:00")
- **Descripción**: Usa template configurable desde `site_settings` con variables `{{full_name}}`, `{{items_list}}`, etc.
- **Timezone**: `America/Santiago` siempre
- **Cancelar / borrar permanente** (admin): `removeCalendarEventsForQuote` borra reserva+retiro o desechable; limpia `google_event_id` / `google_pickup_event_id`; 404 = OK; fallo Google → nota en `comments`, no bloquea DB

### Resend + React Email
- **Plantillas JSX**: `components/emails/QuoteEmail.tsx`, `ConfirmationEmail.tsx`
- **Shared Layout**: `EmailShared.tsx` con componentes reutilizables
- **Subjects dinámicos**: Configurables desde `site_settings` con SettingsService
- **From**: `contacto@cocktailsontap.cl`

### Settings Service (Cerebro Central)
- Templates de emails, calendarios y contactos configurables desde el admin
- Variables con sintaxis `{{variable}}`
- Fallback hardcoded si el setting no existe o está desactivado

---

## 🛡️ Seguridad

- **Proxy (`proxy.ts`)**: Protege todas las rutas `/admin/*` excepto `/admin/login`
- **Sesión admin**: Cookie `admin_session` = `exp.nonce.hmac` (HMAC-SHA256 con `AUTH_SALT` + `ADMIN_PASSWORD`); `timingSafeEqual`; TTL 7 días; logout con `path: '/admin'`
- **RSC admin**: `requireAdmin()` en cada page bajo `/admin` (excepto login) además del proxy
- **Rate limit**: `lib/rateLimit.ts` — login 5/15min, createQuote 8/10min, confirmQuote 15/10min, `/api/v1` 60/min (por IP; refuerzar con Vercel Firewall en prod)
- **Exportar (`/admin/exportar`)**: datasets Clientes y Cotizaciones; campos/filtros/formato configurables; presets builtin Meta Ads (PII crudo o SHA-256), Mailchimp y Contabilidad; presets propios en `site_settings` (`category=exports`); descarga vía `POST /admin/exportar/download` (Blob, también soporta GET) con `Content-Disposition`; vista previa 20 filas vía Server Action
- **Auth**: SHA-256 hash de `ADMIN_PASSWORD` almacenado en cookie `admin_session` (7 días)
- **Session Validation**: `lib/adminAuth.ts` → `validateSession()` verifica cookie vs hash
- **Security Headers**: `vercel.json` → `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`
- **Admin Layout**: Si no hay sesión válida, renderiza solo `{children}` (login form)

---

## 📌 Optimización para Capa Gratuita

- **unstable_cache**: Catálogo y comunas cacheados 5 minutos (`serverData.ts`)
- **Execution Timeout**: Todas las llamadas externas usan `try-catch` local. Si Google falla, el flujo principal continúa.
- **Supabase Connections**: Pool bajo. Preferir `select` de campos específicos sobre `select('*')`.
- **Promise.allSettled**: Para emails (no bloquear si uno falla).
- **Aggregations**: Estadísticas calculadas server-side en Server Components, no en el cliente.
- **Bandwidth**: Dashboard minimiza payload con selects mínimos.

---

## 📝 Protocolo de Contexto AI

Para mantener la eficiencia y agilidad en sesiones con agentes de IA:

1. **Al inicio** de cada sesión, leer `.agents/context.md` para obtener el estado actual.
2. **Al final** de sesiones con **cambios relevantes** (features, lógica de negocio, arquitectura, flujos o DB), actualizar `.agents/context.md` con:
   - Fecha de la sesión
   - Resumen breve de los cambios realizados
   - Archivos modificados/creados
   - Issues conocidos pendientes
   *(Omitir actualización de `.agents/context.md` para cambios triviales de textos, copys, estilos menores o respuestas a consultas).*
3. Mantener la sección "Últimos Cambios" limitada a las **últimas 5 sesiones**.
4. **Verificación Pragmática**: No correr builds pesados (`npm run build`) para cambios obvios o cosméticos que no alteren la funcionalidad.

*Última actualización: 21-11-2026*