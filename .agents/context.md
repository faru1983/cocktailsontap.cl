# Contexto de Negocio - Cocktails on Tap

## Reglas Criticas de Calendario (Google Calendar)

### 1. Reserva de Evento

- **Con Hora**: El evento debe tener duracion 0 (hora de inicio y fin identicas).
- **Sin Hora**: Se marca como "Todo el dia". La fecha de fin en Google API debe ser el dia siguiente (exclusiva).

### 2. Retiro de Evento

- **Mismo dia que el evento**: Debe quedar siempre como **Todo el dia**.
- **Dia siguiente**:
  - Si el cliente ingresa un rango (ej: "12:00 a 14:00"), se usa ese rango exacto.
  - Si no hay rango, queda como duracion 0 en la hora de inicio.
  - Si no hay hora, queda como "Todo el dia".

### 3. Sincronizacion

- La base de datos es prioridad. Si Google o Resend fallan, el error se guarda en `comments` de la cotizacion para auditoria, sin bloquear al usuario.
- **Cancelar** (listado masivo o detalle) o **borrar permanente**: elimina eventos de Google Calendar (reserva + retiro, o calendario desechables). Limpia `google_event_id` / `google_pickup_event_id` si el borrado OK o 404.

## Flujos de Venta

- **Evento**: Draft -> Confirmado (via link único), **o** confirmación inmediata en wizard/admin (`confirmNow`: mismos datos obligatorios que al confirmar draft → `confirmQuoteCore`).
- **Venta Directa (Desechables)**: Confirmado directo (sin draft). **Calendar desechables** solo al registrar el primer pago en admin (no al crear pedido). Estados: `confirmed` → `in_delivery` (reparto propio o carrier Blue/custom) → `completed`. Email Resend al registrar pago y al marcar en reparto.
- **Integraciones** (`/api/v1`): mismo dominio que la web; auth Bearer `INTEGRATION_API_KEY`.
  - `GET /catalog` — productos/precios/**todas** las comunas activas + regiones + Blue Express (lectura para WhatsApp).
  - `POST /contacts` — primer contacto / engagement phone-first; avanza `lifecycle_stage` + CAPI opcional.
  - `POST /quotes` | `POST /direct-sales` — crear venta (también avanza stage). `POST /quotes` con `confirmNow: true` confirma la reserva igual que wizard/admin (`confirmQuoteCore`). Sin el flag, WhatsApp sigue en draft.
  - Campo opcional `source` (`web` | `admin` | `whatsapp`) → columna `quotes.source`.
- **Admin** = canal real (wizard manual / teléfono): misma creación vía `createQuoteCore` + CAPI.

## Comunas ambiguas en el MCP (`lib/mcp/mcpInputNormalizer.ts`)

- `findComunaAlternatives()` detecta cuando el texto del cliente calza con más de una comuna: **Florida** (`La Florida` RM / `Florida` Biobío), **Pinto** (`Pinto` Ñuble / `María Pinto` RM) y **Paine** (`Paine` RM / `Torres del Paine` Magallanes).
- Las 4 tools MCP con comuna (`get_catalog_and_delivery`, `calculate_event_proposal`, `create_event_quote_or_reservation`, `update_event_quote`) **asumen la opción con cobertura de eventos (RM primero)** y devuelven `ambiguousComuna` (`options`, `assumed`, `note`) para que `Pipe` re-confirme con el cliente con sus propias palabras antes de descartar el lead. Nunca se concluye "sin cobertura" por un nombre ambiguo.
- Caso real que motivó la regla: lead de Meta que respondió "Florida" y fue marcado `Perdido` (13-12-2026).

## Identidad + ciclo de vida CRM

- Tabla `clients` (UUID = persona / CAPI `external_id`). Matching vía `client_identifiers`.
- `lifecycle_stage`: `engaged` (Interesado) → `customer` (Cliente) (monotónico) y `lost` (Perdido) manual o automático al cancelar todas las cotizaciones sin compras/pagos previos.
- `intent`: `event` | `direct` | `unknown`. Historial en `client_stage_events`.
- Bot legado (`whatsapp-cot`, reemplazado por **DeskcommCRM** en `https://crm.cocktailsontap.cl`): integración bidireccional vía MCP (`/api/mcp`, `lib/mcp/cocktailsMcpServer.ts`, respuestas `< 4.000` chars) y notificaciones automáticas/sync de leads desde `lib/services/deskcommService.ts` (`/admin/whatsapp`).
- **CAPI solo desde `advanceClientStage`** (web / whatsapp / admin): Lead (al cotizar → `engaged`, `lead_{token}`), Purchase (al confirmar/comprar → `customer`, `purchase_{token}`). Sin evento `Contact` ni creación de clientes antes de cotizar.

## Ultimos Cambios

### 16-12-2026 — Sección independiente `/admin/cobertura` con patrón `?tab=`, simplificación de Cobertura y menú lateral adaptativo
- **[`app/admin/cobertura/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/cobertura/page.tsx), [`app/admin/AdminSidebar.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/AdminSidebar.tsx), [`app/admin/settings/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/settings/page.tsx), [`app/admin/settings/SettingsClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/settings/SettingsClient.tsx) y [`app/actions/admin/coverageAdminActions.ts`](file:///c:/Webs/cocktailsontap.cl/app/actions/admin/coverageAdminActions.ts):**
  - Movida la sección **Cobertura** fuera de Configuración siguiendo el patrón estándar `?tab=` (`lib/adminTabUrl.ts`): `/admin/cobertura` (**Regiones y Comunas**), `/admin/cobertura?tab=metodos` (**Métodos de Envío** en tarjetas resumen) y `/admin/cobertura?tab=metodos&editar=reparto-propio|blue-express|eventos` (edición en página completa conservando el encabezado y pestañas). Redirección automática desde `/admin/settings?tab=cobertura` y `?tab=comunas`.
  - Ajustado `AdminSidebar.tsx` para mover *Instalar App* y *Cerrar Sesión* al final del flujo del menú (`mt-auto`) y compactar espaciado vertical adaptativo (`py-1.5 [@media(min-height:900px)]:py-2`) de modo que muestre todas las secciones sin scroll cuando la altura de pantalla lo permite.
- **[`components/admin/CoverageSettings.tsx`](file:///c:/Webs/cocktailsontap.cl/components/admin/CoverageSettings.tsx) y [`components/admin/ShippingMethodsCards.tsx`](file:///c:/Webs/cocktailsontap.cl/components/admin/ShippingMethodsCards.tsx):**
  - En **Regiones y Comunas**: oculta la columna de transporte en regiones homogéneas (fuera de RM sin overrides) y reemplaza el `<select>` de 5 opciones por un botón directo de 2 estados (**`Propio`** / **`Blue Express`**) y acciones rápidas por provincia en RM.
  - En **Métodos de Envío**: separado visualmente arriba **Venta Directa (Barriles 5L)** (*Reparto propio* + *Blue Express*) y abajo **Eventos (Muros y Dispensadores)**, con enlace **Editar** a su vista dedicada `?tab=metodos&editar=...` (incluyendo tarifario M/L, tiempos de tránsito y chips regionales dentro de `blue-express`). Verificado con `npx tsc --noEmit` (`0` errores).

### 13-12-2026 — Nueva herramienta MCP `cancel_event_quote_draft` (cancelación segura solo de borradores)
- **[`lib/mcp/mcpInputNormalizer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/mcpInputNormalizer.ts), [`lib/mcp/cocktailsMcpServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/cocktailsMcpServer.ts) y [`tests/mcpInputNormalizer.test.ts`](file:///c:/Webs/cocktailsontap.cl/tests/mcpInputNormalizer.test.ts):**
  - Agregada la herramienta MCP `cancel_event_quote_draft` con normalización tolerante (`normalizeCancelDraftQuoteArgs`, alias en español/inglés) para cancelar cotizaciones de evento únicamente en estado `draft` cuando un cliente desiste por WhatsApp, deteniendo los recordatorios web de 20 y 6 días y actualizando `lifecycle_stage` vía `markClientsLostIfNoActiveOrWonQuotes`.
  - Bloqueo estricto para reservas `confirmed`/`completed` y ventas directas de barriles (jamás modifica reservas confirmadas ni eventos de Google Calendar).

### 12-12-2026 (6) — Fix carga y propagación de `glassware_quantity` y `glassware_cost` en `/cotizar/[token]`, correos, admin, Calendar, export y MCP
- **Carga pública y vista `/cotizar/[token]` ([`publicQuoteLoader.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/publicQuoteLoader.ts), [`EventQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/EventQuoteView.tsx)):**
  - Agregadas `glassware_quantity` y `glassware_cost` a `PUBLIC_QUOTE_SELECT` para que `/cotizar/[token]` y `/cotizar/[token]/reservar` muestren y restauren el cobro adicional de vasos desechables.
  - Sincronizados `glassware_quantity` y `glassware_cost` en `savedMeta` tras autoguardado y visible el adicional junto a los vasos preseleccionados.
- **Correos de confirmación y Google Calendar ([`confirmQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/confirmQuoteCore.ts), [`googleSyncService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/googleSyncService.ts)):**
  - Propagados `glassware_type`, `glassware_quantity` y `glassware_cost` en `quoteToSync` antes de enviar `ConfirmationEmail` y agendar en Google Calendar; agregada línea explícita de vasos desechables en el desglose de respaldo de Calendar.
- **Admin, Exportación y MCP ([`QuoteOperationalSummary.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/quotes/[id]/QuoteOperationalSummary.tsx), [`CreateQuoteManualClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/quotes/new/CreateQuoteManualClient.tsx), [`exportService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/exportService.ts), [`cocktailsMcpServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/cocktailsMcpServer.ts)):**
  - Sincronización automática de cantidad y costo al cambiar tipo de vaso en `/admin/quotes/[id]`; campo `Vasos Desechables` con override `Auto` en `/admin/quotes/new`; columnas `glassware_type`, `glassware_quantity` y `glassware_cost` en `/admin/exportar`; lectura y formato en `/api/mcp` (`get_active_event_quote` y `update_event_quote`). Verificado con `npx tsc --noEmit` (`0` errores) y `npm test` (`43/43`).

### 12-12-2026 (5) — Blindaje MCP en `syncQuoteLeadToDeskcomm`, confirmación manual `/admin` y textos SEO vasos PET
- **[`lib/services/deskcommService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/deskcommService.ts):** migrados los dos `PATCH /api/v1/leads/:id` en `syncQuoteLeadToDeskcomm` a la herramienta MCP `crm_update_lead`, unificando todas las mutaciones de leads en el canal MCP oficial y preservando el orden estricto antes de `moveLeadStageViaMcp(..., won)`.
- **[`app/actions/admin/quoteAdminActions.ts`](file:///c:/Webs/cocktailsontap.cl/app/actions/admin/quoteAdminActions.ts):** agregado `syncAdminConfirmedQuotes` al pasar cotizaciones de `draft` → `confirmed` en `updateQuoteStatus` y `bulkUpdateQuoteStatus`, sincronizando primero con DeskcommCRM y avanzando `advanceClientStage` (`customer` + Meta CAPI `Purchase`) respetando la supresión anti-duplicación CTWA.
- **[`lib/seoFaqs.ts`](file:///c:/Webs/cocktailsontap.cl/lib/seoFaqs.ts) y [`app/barra-movil-eventos/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/barra-movil-eventos/page.tsx):** alineados los textos públicos sobre vasos (préstamo gratuito de vasos `450 ml` y copas `480 ml` Spritz incluido `$0`; vasos PET desechables `360 ml` opcionales a `$200 c/u`).

### 12-12-2026 (4) — Fix HTTP 405 al buscar leads en DeskcommCRM y deduplicación Pixel en `confirmNow`
- **[`lib/services/deskcommService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/deskcommService.ts):**
  - Reemplazadas las llamadas `GET /api/v1/leads?contact_id=...` (que devolvían `HTTP 405 Method Not Allowed` en DeskcommCRM) por el helper paginado `listOpenPipelineLeadsViaMcp` usando la herramienta MCP oficial `crm_list_leads` en `syncMcpEventQuoteToDeskcomm` y `syncCancelledQuotesToDeskcomm`.
  - En `syncMcpEventQuoteToDeskcomm`, prioriza el lead abierto con `cotizacion_token` coincidente o `source === 'meta_ads'`, evitando duplicar leads y garantizando la transición de etapa hacia `Cotización enviada` (disparo `QualifiedLead` en Meta CAPI).
- **[`lib/services/createQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/createQuoteCore.ts), [`components/wizard/events/EventWizardShell.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/events/EventWizardShell.tsx), [`app/cotizar/[token]/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/cotizar/[token]/page.tsx) y [`components/quote/EventQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/EventQuoteView.tsx):**
  - Propagado `purchaseReportedByCrm` desde `createQuoteCore` (flujo `confirmNow: true`) hasta `EventQuoteView` (`?crm_purchase=1`) para suprimir Browser Pixel `Purchase` cuando DeskcommCRM ya reporta el `Purchase` CTWA (manteniendo GA4 `purchase`).
  - Verificado con `npx tsc --noEmit` (`0` errores) y `npm test` (`43/43` tests Vitest).

### 12-12-2026 (3) — Búsqueda tolerante de comunas en MCP (`findComunaMatch`)
- **[`lib/mcp/mcpInputNormalizer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/mcpInputNormalizer.ts) y [`lib/mcp/cocktailsMcpServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/cocktailsMcpServer.ts):**
  - Agregada `findComunaMatch` reutilizada por `findComuna` para tolerar comunas escritas separadas o juntas sin espacios/guiones (ej. `"Casa Blanca"` → `"Casablanca"`, `"ViñaDelMar"` → `"Viña del Mar"`), manteniendo prioridad para coincidencias exactas y parciales estándar.
  - Verificado con `npx tsc --noEmit` (`0` errores) y `npm test` (`43/43` tests Vitest incluyendo [`tests/mcpInputNormalizer.test.ts`](file:///c:/Webs/cocktailsontap.cl/tests/mcpInputNormalizer.test.ts)).

### 12-12-2026 (2) — Confirmación de reserva por WhatsApp en 2 burbujas (`deskcommService.ts`)
- **[`lib/services/deskcommService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/deskcommService.ts):**
  - Separado el mensaje de confirmación de reserva de eventos (`buildEventConfirmedMessages` + `sendEventConfirmedBubbles`, usado tanto en la confirmación automática `notifyEventQuoteConfirmed` como en el reenvío manual `resendQuoteWhatsapp`) en **2 burbujas secuenciales**:
    1. **Burbuja 1:** saludo de confirmación, aviso de envío de datos en el siguiente mensaje / envío de comprobante y resumen completo de la reserva.
    2. **Burbuja 2 (`+400 ms`):** exclusivamente los datos de transferencia y pago (`*DATOS PARA TRANSFERENCIA:*`, monto `100%` y campos bancarios), facilitando copiar/pegar en la app del banco.

### 12-12-2026 — Corrección Meta CAPI (cero doble `Purchase`), race condition CRM y alineación EMQ
- **Sincronización Web → DeskcommCRM ([`lib/services/deskcommService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/deskcommService.ts)):**
  - Reemplazado el detector de atribución CTWA (`isMetaAdsLead`, que leía campos no expuestos por la API) por consulta directa al contacto (`GET /api/v1/contacts/{id}` → `source_metadata.ad_source_id` / `ad_raw.ctwaClid`).
  - Eliminada condición de carrera al confirmar reservas (`syncQuoteLeadToDeskcomm`): el webhook inicial ya no envía `stage: "Reserva / Pedido confirmado"`; primero actualiza `value_cents` final + enriquece contacto (`name`, `email`, `city`), y recién después mueve a `won`.
  - **Barriles 5L (`isDirect`):** mantiene el reporte de `Purchase` al crear el pedido en web y bloquea el movimiento a `is_won` en DeskcommCRM para contactos con atribución CTWA al registrar pago en `/admin` (etiqueta `barril_5l_pagado_web`), evitando doble `Purchase` en Meta.
- **Deduplicación `Purchase` Eventos ([`lib/services/confirmQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/confirmQuoteCore.ts), [`components/quote/EventReservationFlow.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/EventReservationFlow.tsx)):**
  - Sincronización CRM previa extendida a toda reserva de evento (`whatsapp`, `web` y `admin`) para detectar atribución CTWA del contacto; cuando DeskcommCRM reporta el `Purchase` oficial CTWA, se omite tanto Web CAPI como Browser Pixel `Purchase` (`purchaseReportedByCrm: true`), manteniendo siempre GA4 `purchase`.
- **Alineación EMQ y Graph v22.0 ([`lib/services/metaCapiService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/metaCapiService.ts), [`lib/fpixel.ts`](file:///c:/Webs/cocktailsontap.cl/lib/fpixel.ts), [`tests/metaCapiNormalization.test.ts`](file:///c:/Webs/cocktailsontap.cl/tests/metaCapiNormalization.test.ts)):**
  - Unificada la normalización de `ct` (sin espacios, tildes ni puntuación) y `fn`/`ln` entre Pixel y Web CAPI, eliminado el envío inocuo de `custom_data.ctwa_clid`, actualizado default Graph API a `v22.0` y movido `access_token` a header `Authorization: Bearer`.

### 11-12-2026 (3) — Normalización global de montos CLP y campos numéricos en `/admin`
- **Motor puro y tests ([`lib/numberInput.ts`](file:///c:/Webs/cocktailsontap.cl/lib/numberInput.ts), [`tests/numberInput.test.ts`](file:///c:/Webs/cocktailsontap.cl/tests/numberInput.test.ts)):**
  - Creado módulo determinista (SSR = cliente) para formatear montos CLP con separador de miles chileno (`10.000`), parsear entradas con o sin puntos y texto pegado (`10000`, `10.000`, `$ 150.000`, `150,000`), preservar posición de cursor y sanitizar enteros y decimales (coma o punto).
- **Componentes reutilizables ([`components/admin/ui/CurrencyInput.tsx`](file:///c:/Webs/cocktailsontap.cl/components/admin/ui/CurrencyInput.tsx), [`components/admin/ui/NumberInput.tsx`](file:///c:/Webs/cocktailsontap.cl/components/admin/ui/NumberInput.tsx)):**
  - Reemplazados todos los `<input type="number">` de `/admin` (16 archivos cubriendo los 11 módulos: Cotizaciones detalle/nueva, Gastos + Gasto rápido móvil, Productos, Cobertura/Envíos, Configuración, Inventario, Recetario, Agenda, Recordatorios, Marketing WA y Exportación).
  - Formateo CLP en vivo al escribir, borrado libre sin "0 pegado" (estado de borrador mientras el campo tiene foco), soporte para formularios `FormData` vía `<input type="hidden">` con número entero puro y teclado numérico nativo (`inputMode="numeric"` / `"decimal"`).
  - Verificado con `npx tsc --noEmit` (`0` errores), `npm test` (`40/40` tests Vitest) y `npm run build` exitoso (`54/54` páginas).

### 11-12-2026 (2) — MCP `get_active_event_quote` incluye `formattedQuoteText` oficial
- **Servidor MCP ([`lib/mcp/cocktailsMcpServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/cocktailsMcpServer.ts)):**
  - Ampliado `get_active_event_quote` para consultar también `event_type_other`, `event_types(name)`, `comuna_other`, `region_name`, `total_normal_price`, `total_offer_price`, `shipping_cost` e `installation_cost`, y construir el campo **`formattedQuoteText`** reutilizando `formatMcpEventQuoteText` (mismo formato oficial de `create_event_quote_or_reservation`, con precios tachados, descuento, valores netos y rendimiento). Evita resúmenes improvisados cuando el agente IA recupera una cotización recién emitida tras una interrupción del cliente.

### 11-12-2026 — Vasos PET desechables con costo adicional ($200 c/u) y cantidad editable por invitados
- **Base de datos ([`supabase/migrations/20261211000000_quote_glassware_cost.sql`](file:///c:/Webs/cocktailsontap.cl/supabase/migrations/20261211000000_quote_glassware_cost.sql)):**
  - Agregadas columnas `glassware_quantity integer NOT NULL DEFAULT 0` y `glassware_cost integer NOT NULL DEFAULT 0` en `public.quotes` (con restricciones `>= 0`).
- **Configuración, tipos y lógica Zero Trust ([`lib/config.ts`](file:///c:/Webs/cocktailsontap.cl/lib/config.ts), [`lib/glassware.ts`](file:///c:/Webs/cocktailsontap.cl/lib/glassware.ts), [`lib/types.ts`](file:///c:/Webs/cocktailsontap.cl/lib/types.ts), [`lib/wizardLogic.ts`](file:///c:/Webs/cocktailsontap.cl/lib/wizardLogic.ts), [`updateDraftQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/updateDraftQuoteCore.ts), [`confirmQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/confirmQuoteCore.ts), [`createQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/createQuoteCore.ts), [`quoteService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/quoteService.ts)):**
  - Constantes centralizadas `DISPOSABLE_CUP_UNIT_PRICE = 200` y `MIN_DISPOSABLE_CUPS = 10`.
  - Vasos y copas reutilizables en préstamo quedan como opción por defecto (`$0`); al elegir `disposable_pet`, el servidor recalcula `glassware_cost = glassware_quantity * 200` y lo suma a `total_price` sin alterar el umbral de envío gratis (`free_from` evaluado solo sobre cócteles).
- **UI pública de confirmación y reserva ([`DisposableGlasswareQuantityBox.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/DisposableGlasswareQuantityBox.tsx), [`EventReservationFlow.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/EventReservationFlow.tsx), [`EventWizardReserveFlow.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/events/EventWizardReserveFlow.tsx), [`EventQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/EventQuoteView.tsx), [`QuoteSummaryTotals.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/QuoteSummaryTotals.tsx), [`useDraftQuoteAutoSave.ts`](file:///c:/Webs/cocktailsontap.cl/hooks/useDraftQuoteAutoSave.ts), [`useWizard.ts`](file:///c:/Webs/cocktailsontap.cl/hooks/useWizard.ts)):**
  - En Paso 3 ("Vasos"), al elegir Vasos PET desechables se precarga automáticamente la cantidad de invitados (mínimo `10`), con controles `-10/-1/+1/+10`, edición manual directa, botón para volver a la cantidad de invitados y cálculo en vivo en el desglose y total.
- **Panel `/admin`, Agenda Operativa, Emails y Google Calendar ([`QuoteDetailClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/quotes/[id]/QuoteDetailClient.tsx), [`QuoteOperationalSummary.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/quotes/[id]/QuoteOperationalSummary.tsx), [`CreateQuoteManualClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/quotes/new/CreateQuoteManualClient.tsx), [`quoteAdminActions.ts`](file:///c:/Webs/cocktailsontap.cl/app/actions/admin/quoteAdminActions.ts), [`agendaChecklist.ts`](file:///c:/Webs/cocktailsontap.cl/lib/agendaChecklist.ts), [`agendaService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/agendaService.ts), [`EmailShared.tsx`](file:///c:/Webs/cocktailsontap.cl/components/emails/EmailShared.tsx), [`googleSyncService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/googleSyncService.ts)):**
  - Visibilidad y edición de cantidad/costo en `/admin/quotes/[id]` y `/admin/quotes/new`, desglose en correos/Calendar/WhatsApp y uso de `glassware_quantity` exacto en el checklist de carga de `/admin/agenda`.
  - Verificado con `npx tsc --noEmit` (`0` errores) y `npm test` (`28/28` tests aprobados; en local, pendiente de `git push`).

### 10-12-2026 (2) — Capa de normalización universal MCP (`mcpInputNormalizer.ts` + `z.looseObject`)
- **Nuevo módulo [`lib/mcp/mcpInputNormalizer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/mcpInputNormalizer.ts) y [`lib/mcp/cocktailsMcpServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/cocktailsMcpServer.ts):**
  - Reemplazados los `inputSchema` estrictos de las herramientas MCP activas (`get_catalog_and_delivery`, `calculate_event_proposal`, `create_event_quote_or_reservation`, `update_event_quote`, `create_keg_direct_sale`, `check_event_availability`, `get_active_event_quote`) por `z.looseObject(...)` con campos canónicos livianos.
  - Agregada normalización previa tolerante a campos extra, payloads planos o anidados, alias en español/inglés (`nombre`, `correo`, `comuna`, `fecha`, `invitados`, `coctel`, `variedad`, `litros`, etc.), números en texto (`"35 personas"`), fechas mixtas (`YYYY-MM-DD HH:mm`, `DD/MM/YYYY`), e ítems como string o JSON, devolviendo mensajes legibles cuando falta un dato real en vez de rechazos opacos `-32602`.
  - Agregada suite unitaria [`tests/mcpInputNormalizer.test.ts`](file:///c:/Webs/cocktailsontap.cl/tests/mcpInputNormalizer.test.ts) (`npx tsc --noEmit` y `26/26` tests aprobados).

### 10-12-2026 — Normalización de fechas con hora en herramientas MCP (`McpDateSchema`)
- **Servidor MCP ([`lib/mcp/cocktailsMcpServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/cocktailsMcpServer.ts)):**
  - Agregado `McpDateSchema` (`normalizeMcpDateValue`) en `create_event_quote_or_reservation`, `update_event_quote`, `create_keg_direct_sale` y `check_event_availability` para aceptar fechas con hora (`YYYY-MM-DD HH:mm` o ISO datetime) y extraer automáticamente `YYYY-MM-DD`, evitando rechazos de esquema Zod cuando el agente IA envía fecha y hora juntas.

### 09-12-2026 (2) — Alias en español para ítems MCP (`nombre`, `producto`, `litros`, `variante`)
- **Servidor MCP ([`lib/mcp/cocktailsMcpServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/cocktailsMcpServer.ts)):**
  - Ampliados `McpItemInputSchema` y `normalizeMcpItemsInput` para aceptar también `nombre`, `producto`, `litros` y `variante` además de `productId` / `name` / `size` / `liters` / `variant`, evitando rechazos cuando un modelo IA envía claves traducidas al español.

### 09-12-2026 — Enriquecimiento de contacto DeskcommCRM antes de `QualifiedLead` y `Purchase`
- **Sincronización Web → CRM ([`lib/services/deskcommService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/deskcommService.ts)):**
  - Agregados helpers `buildRealContactName`, `buildRealCity` y `enrichDeskcommContact` para actualizar `name` (nombre y apellido reales, evitando placeholders como `Cliente Web`), `email` y `city` (comuna) en la ficha del contacto de DeskcommCRM vía `crm_update_contact` tanto al emitir cotizaciones MCP (`syncMcpEventQuoteToDeskcomm` → etapa `Cotización enviada`) como al confirmar reservas en `/cotizar/[token]` (`syncQuoteLeadToDeskcomm` → etapa `Reserva / Pedido confirmado`), antes de que DeskcommCRM dispare `QualifiedLead` o `Purchase` hacia Meta CAPI.

### 08-12-2026 — Medición GA4 (`G-N4MLRD1LLD`) + Desbloqueo CSP para Google Analytics / Google Ads
- **CSP Producción ([`vercel.json`](file:///c:/Webs/cocktailsontap.cl/vercel.json)):** ampliado `Content-Security-Policy` (`script-src`, `connect-src`, `frame-src`) para permitir `*.google-analytics.com`, `*.analytics.google.com`, `*.googletagmanager.com`, `www.googleadservices.com`, `*.g.doubleclick.net` y `www.google.com`, resolviendo el bloqueo de recogida de datos en GA4.
- **Eventos GA4 ([`lib/gtag.ts`](file:///c:/Webs/cocktailsontap.cl/lib/gtag.ts), [`EventQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/EventQuoteView.tsx), [`EventReservationFlow.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/EventReservationFlow.tsx), [`DirectQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/DirectQuoteView.tsx)):** agregado `trackGaOnce` (solo producción `cocktailsontap.cl`, sin `/admin`, deduplicado por pestaña) disparando `generate_lead` al emitir cotización de eventos y `purchase` al confirmar reserva o compra de barriles 5L (`transaction_id`, `value`, `currency: 'CLP'`, `items`).

### 07-12-2026 — Optimización SEO Integral, Sitemap Dinámico, FAQ y Landings por Intención de Búsqueda
- **SEO Técnico y Metadatos ([`app/sitemap.ts`](file:///c:/Webs/cocktailsontap.cl/app/sitemap.ts), [`app/layout.tsx`](file:///c:/Webs/cocktailsontap.cl/app/layout.tsx)):**
  - Ampliado `sitemap.ts` como generador dinámico (`revalidate = 86400`) con todas las rutas públicas (`/`, `/eventos`, `/barriles`, `/cotizar`, 4 landings SEO y todas las fichas `/barriles/[slug]` vía `fetchAllProductData()`).
  - Actualizado `metadata` global (títulos con template, descripción comercial alineada sin términos prohibidos, soporte opcional `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION`) y Schema JSON-LD (`LocalBusiness` + `Caterer`, `areaServed`, `hasOfferCatalog` y `sameAs`).
- **Portada, `/eventos`, `/barriles` y FAQ ([`HeroSection.tsx`](file:///c:/Webs/cocktailsontap.cl/components/sections/HeroSection.tsx), [`CoctelesSection.tsx`](file:///c:/Webs/cocktailsontap.cl/components/sections/CoctelesSection.tsx), [`FaqSection.tsx`](file:///c:/Webs/cocktailsontap.cl/components/sections/FaqSection.tsx), [`lib/seoFaqs.ts`](file:///c:/Webs/cocktailsontap.cl/lib/seoFaqs.ts), [`app/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/page.tsx), [`app/eventos/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/eventos/page.tsx), [`app/barriles/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/barriles/page.tsx)):**
  - Optimizado el `<h1>` de portada para búsquedas de *Bar Móvil Autoservicio para Eventos* y limpiado copy de `CoctelesSection` según reglas comerciales.
  - Creado componente reutilizable `FaqSection` con marcado Schema `FAQPage` integrado en portada y `/eventos`, además de bloques informativos indexables bajo los wizards de `/eventos` y `/barriles`.
- **4 Nuevas Páginas de Aterrizaje SEO ([`SeoLandingTemplate.tsx`](file:///c:/Webs/cocktailsontap.cl/components/landing/SeoLandingTemplate.tsx), [`Footer.tsx`](file:///c:/Webs/cocktailsontap.cl/components/shared/Footer.tsx)):**
  - Creadas `/barra-movil-eventos`, `/bartender-para-eventos` (con tabla comparativa vs. barman tradicional), `/eventos-matrimonios` y `/eventos-empresas`, todas con Schema `Service` + `FAQPage` y enlazadas desde el Footer y `/eventos`.
  - Optimizadas 4 nuevas fotografías reales/marca a `.webp` en `public/assets/` (`dispensador-noche.webp`, `dispensador-doble.webp`, `muro-rojo.webp`, `muro-rojo-evento.webp`), ajustado el encuadre vertical (`aspect-[4/5]`) en el hero de `SeoLandingTemplate` e integradas imágenes en las tarjetas de formatos (*Dispensador Portátil* y *Muro de Coctelería*) de las 4 páginas.
  - Comprimidos los 4 videos verticales a MP4 web (`540×960`, `faststart`, `preload="metadata"`) en `public/assets/` (`video-como-funciona.mp4`, `video-matrimonio-dispensador.mp4`, `video-muro-boda.mp4`, `video-carlos-explicacion.mp4`) e integrados en el bloque **Video en vivo** de `SeoLandingTemplate` para las 4 landings.
- **CSP Producción ([`vercel.json`](file:///c:/Webs/cocktailsontap.cl/vercel.json)):** agregado `https://embedsocial.com` y `https://*.embedsocial.com` a `Content-Security-Policy` para que el widget de Instagram cargue en Vercel.

### 06-12-2026 (5) — Rediseño UX/UI Global `/admin` (Claro/Oscuro/Auto, Mobile-First, Dashboard Ejecutivo y Estadísticas Pro)
- **Sistema de Diseño Claro/Oscuro (`app/globals.css`, [`components/admin/AdminThemeProvider.tsx`](file:///c:/Webs/cocktailsontap.cl/components/admin/AdminThemeProvider.tsx), [`components/admin/AdminThemeToggle.tsx`](file:///c:/Webs/cocktailsontap.cl/components/admin/AdminThemeToggle.tsx)):**
  - Definidos tokens semánticos `--admin-bg`, `--admin-surface`, `--admin-elevated`, `--admin-sidebar`, `--admin-border`, `--admin-fg`, `--admin-fg-secondary`, `--admin-muted`, `--admin-accent` y `@custom-variant admin-dark` aislados en `.admin-root` (sin afectar el sitio público).
  - Switch de 3 estados (`Claro` | `Oscuro` | `Auto`) persistido en `localStorage` (`cot_admin_theme`) con script anti-FOUC en [`app/admin/layout.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/layout.tsx) y actualización dinámica de `meta[name="theme-color"]`.
- **Shell Mobile-First y Primitivos Compartidos ([`app/admin/AdminSidebar.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/AdminSidebar.tsx), [`QuickExpenseMobile.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/QuickExpenseMobile.tsx), `components/admin/ui/*`, `components/admin/charts/*`, `Modal.tsx`):**
  - Agregada Top Bar móvil con toggle de tema y acceso `+ Cotizar`, y **Bottom Tab Bar** fija (`Inicio`, `Agenda`, `Cotizaciones`, `Estadísticas`, `Más` para `admin`; `Agenda`, `Recetario`, `Inventario`, `Salir` para `staff`).
  - Rediseñados `Panel`, `StatCard`, `DeltaBadge`, `SegmentedControl`, `SplitBar`, `Modal` (bottom-sheet en móvil + cierre `Escape`) y gráficos Recharts (`RevenueTrendChart` interactivo con selector `Ventas vs Gastos | Eventos vs Directas | vs Año ant. | Litros`).
- **Dashboard Ejecutivo y Estadísticas Pro ([`lib/adminStats.ts`](file:///c:/Webs/cocktailsontap.cl/lib/adminStats.ts), [`lib/adminStatsServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/adminStatsServer.ts), [`app/admin/DashboardClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/DashboardClient.tsx), [`app/admin/estadisticas/StatsClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/estadisticas/StatsClient.tsx)):**
  - Dashboard renovado sin tarjetas duplicadas, con `actionPulse` (`Por cobrar`, `Borradores vigentes`, `Próximos 7 días`) y pestañas compactas de operación.
  - Estadísticas ampliadas con **Conversión por canal** (`Web` vs `WhatsApp / Pipe` vs `Admin`), **Recaudado real vs Saldo por cobrar**, **Rentabilidad estimada por cóctel** (cruzando con `recipes`/`ingredients`) y **Recurrencia de clientes** (nuevos vs recurrentes).
- **Migración Global `/admin`:** unificados `login` y los 11 módulos restantes al sistema de tokens bitema. Verificado con `npx tsc --noEmit`, `npm test` (`21/21` incluyendo `tests/adminStats.test.ts`) y `npm run build`.

### 06-12-2026 (4) — Búsqueda Móvil (`Enter`/Botón) y Búsqueda Tolerante a Tildes y Multi-Palabra en `/admin`
- **Componente compartido ([`components/admin/AdminSearchForm.tsx`](file:///c:/Webs/cocktailsontap.cl/components/admin/AdminSearchForm.tsx)):**
  - Creado `<search><form method="GET">` con `type="search"`, `enterKeyHint="search"`, manejo seguro de `Enter` (`isComposing` / `keyCode !== 229` + `requestSubmit()`), botón explícito de lupa (`type="submit"`) y botón `X` para limpiar búsqueda, resolviendo el bloqueo de envío al presionar `Enter` en teclados móviles en `/admin/quotes` y `/admin/clients`.
- **Base de datos y helpers ([`supabase/migrations/20261206210000_admin_search_unaccent.sql`](file:///c:/Webs/cocktailsontap.cl/supabase/migrations/20261206210000_admin_search_unaccent.sql), [`lib/utils.ts`](file:///c:/Webs/cocktailsontap.cl/lib/utils.ts)):**
  - Habilitadas extensiones `unaccent` y `pg_trgm` con función `immutable_unaccent` y columnas generadas `search_text` + índices GIN trigrama en `quotes` (nombre, apellido, email, teléfono, comuna, token) y `clients` (nombre, apellido, email, teléfono).
  - Agregados `normalizeSearchText`, `getPostgrestSearchTokens` y `matchesSearchTerms` para búsquedas sin tildes, sin distinción de mayúsculas y multi-palabra (`"Jose Perez"`, `"Nunoa"`, etc.) en [`app/admin/quotes/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/quotes/page.tsx), [`app/admin/clients/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/clients/page.tsx) y filtros client-side (`RemindersPendientesTab`, `RemindersLogsTab`, `InventarioClient`, `GastosClient`, `CoverageSettings`).

### 06-12-2026 (3) — Auditoría Técnica: Seguridad RLS, Dependencias, Vitest, Modularización y Hero LCP
- **Seguridad y Dependencias (`supabase/migrations/20261206200000_db_indexes_and_rls_cleanup.sql`, `app/api/events/availability/route.ts`, `package.json`):**
  - Activado RLS (`deny_api_access`) en `public.agenda_checklist_states` y cerrada política en `public.whatsapp_notification_logs`; eliminados índices duplicados en `reminder_logs` y agregado índice FK en `marketing_wa_queue(client_id)`.
  - Aplicado `npm audit fix` (`0` vulnerabilidades en producción) y parches menores seguros (`next@16.5.0`, `@supabase/supabase-js`, `tailwindcss@4.3.5`, `resend`, `recharts`).
  - Agregado `enforceRateLimit` (`60/min`) en `/api/events/availability`.
- **Pruebas Automáticas (`vitest.config.ts`, `tests/*.test.ts`):**
  - Instalado `vitest` (`npm test`) con 16 pruebas unitarias sobre lógica comercial crítica (`wizardLogic`, `businessDays`, `blueExpress`, `agendaChecklist`, `inventory`).
- **Modularización y Optimización (`app/actions/admin/*`, `components/sections/HeroSection.tsx`, `lib/`):**
  - Dividido `adminActions.ts` (`1.925` líneas) en 5 módulos por dominio (`quoteAdminActions`, `clientAdminActions`, `coverageAdminActions`, `reminderAdminActions`, `settingsAdminActions`).
  - Eliminado bloqueo `opacity-0` en `HeroSection` (LCP móvil) con carga progresiva del video `hero-bg.webm` respetando `prefers-reduced-motion` y `saveData`.
  - Limpiadas referencias obsoletas (`/lp/eventos`, `whatsapp_notification_logs`) y errores de tipado/ESLint en `lib/shippingMethods.ts`, `lib/services/settingsService.ts`, `lib/services/updateDraftQuoteCore.ts`.

### 06-12-2026 (2) — Nuevo Módulo `/admin/marketing` (Email Mailrelay + WhatsApp por Goteo Seguro + Plantillas)
- **Configuración y DB (`lib/config.ts`, `.env.local`, Vercel, `supabase/migrations/20261206180000_marketing_whatsapp_and_templates.sql`):**
  - Registradas `MAILRELAY_API_KEY` y `MAILRELAY_API_URL` (`https://cocktailsontap.ipzmarketing.com/api/v1`) exclusivamente en servidor.
  - Creadas tablas `marketing_templates`, `marketing_wa_campaigns` y `marketing_wa_queue` con RLS exclusivo `service_role`.
- **Canal Email / Mailrelay (`lib/services/mailrelayService.ts`, `lib/services/marketingAudienceService.ts`, `lib/mailrelayTemplates.ts`):**
  - Sincronización manual (`POST /imports`) desde `clients` (`merged_into_id IS NULL`) + `quotes` hacia 5 grupos dedicados (`COT - Clientes (Todos)`, `COT - Clientes Eventos`, `COT - Clientes Barriles 5L`, `COT - Interesados`, `COT - Perdidos`), excluyendo `reminder_suppressions` y bloqueando las listas externas antiguas.
- **Canal WhatsApp / DeskcommCRM (`lib/services/marketingWhatsappService.ts`, `app/api/cron/marketing-whatsapp/route.ts`, `vercel.json`, `lib/services/deskcommService.ts`):**
  - Cola por goteo lento procesada cada 5 min por `/api/cron/marketing-whatsapp` (salida `<50 ms` si no hay campañas activas) respetando ventana horaria Chile, tope diario de campaña, reserva para `Pipe`, bloqueo opcional de `Perdidos`, handoff humano configurable (`site_settings` `marketing_wa_safety_config`), imagen adjunta opcional (`wa_media_url` / subida a `product-images/marketing/`) y **exclusiones inteligentes** (clics/aperturas de campañas Mailrelay anteriores, cotizaciones/compras recientes y exclusión manual por correo/teléfono).
- **UI y Server Actions (`app/admin/marketing/*`, `app/actions/admin/marketingActions.ts`, `AdminSidebar.tsx`):**
  - Selector superior independiente `Email (Mailrelay)` | `WhatsApp (DeskcommCRM)` con gestor de plantillas (`Email`, `WhatsApp`, `Ambos`), vista previa Escritorio/Móvil y burbuja WhatsApp, pruebas, cola Pausar/Reanudar/Cancelar y pestaña `Seguridad WA`.
  - **UI Admin (`app/admin/layout.tsx`, `app/admin/page.tsx`):** movido `QuickExpenseMobile` para que el botón rápido de gasto móvil solo aparezca en el Dashboard (`/admin`) y no en las demás secciones. Verificado con `npx tsc --noEmit` sin errores.

### 06-12-2026 — Simplificación CRM Web (`Interesado → Cliente → Perdido`) y Sincronización de Cancelaciones
- **Ciclo de vida y Meta CAPI ([`lib/services/clientLifecycleService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/clientLifecycleService.ts), [`lib/services/createQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/createQuoteCore.ts)):**
  - Unificadas las etapas activas a `engaged` (**Interesado**, al cotizar), `customer` (**Cliente**, al confirmar reserva o compra directa) y `lost` (**Perdido**). Eliminadas `curious` y `quoted` de la UI y flujo activo.
  - Eliminado el disparo CAPI `Contact`; `Lead` (`lead_{token}`) se emite de forma unificada para toda cotización (web, admin o WhatsApp) y `Purchase` (`purchase_{token}`) al confirmar/comprar.
  - Agregada `markClientsLostIfNoActiveOrWonQuotes` para pasar automáticamente a `Perdido` cuando se cancelan todas las cotizaciones de un cliente sin compras/pagos previos.
- **Sincronización de cancelaciones Web → DeskcommCRM ([`lib/services/deskcommService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/deskcommService.ts), [`app/actions/admin/adminActions.ts`](file:///c:/Webs/cocktailsontap.cl/app/actions/admin/adminActions.ts), [`lib/services/reminderService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/reminderService.ts)):**
  - Agregada `syncCancelledQuotesToDeskcomm` al cancelar manualmente en `/admin/quotes` o por auto-cancelación de borradores vencidos.
- **Pre-contactos sin cotización ([`app/api/v1/contacts/route.ts`](file:///c:/Webs/cocktailsontap.cl/app/api/v1/contacts/route.ts), [`lib/mcp/cocktailsMcpServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/cocktailsMcpServer.ts)):**
  - Evitada la creación de fichas en `clients` antes de emitir una cotización o compra.
- **UI Admin ([`app/admin/clients/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/clients/page.tsx), [`app/admin/clients/[id]/ClientDetailClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/clients/[id]/ClientDetailClient.tsx), [`app/admin/exportar/ExportClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/exportar/ExportClient.tsx)):**
  - Pestañas, badges y filtros actualizados a `Interesados | Clientes | Perdidos`.

### 04-12-2026 (2) — Tolerancia de alias `eventDate` y `eventTime` en `/api/mcp`
- **[`lib/mcp/cocktailsMcpServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/cocktailsMcpServer.ts):** agregados `event.eventDate` (alias opcional de `event.date`) y `event.eventTime` (alias opcional de `event.startTime`) en `create_event_quote_or_reservation`, evitando errores `-32602` cuando el LLM envía esos nombres alternativos al emitir cotizaciones desde WhatsApp. Verificado con `npx tsc --noEmit` sin errores.

### 04-12-2026 — Optimización de consumo de CPU en Vercel (`/barriles/[slug]`, `/cotizar/[token]` y `robots.ts`)
- **[`app/barriles/[slug]/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/barriles/[slug]/page.tsx):** agregados `generateStaticParams()` y `revalidate = 86400` para pre-generar en build/CDN todas las fichas individuales de barriles (evitando ejecuciones serverless por cada visita o bot).
- **[`lib/services/publicQuoteLoader.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/publicQuoteLoader.ts), [`app/cotizar/[token]/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/cotizar/[token]/page.tsx), [`app/cotizar/[token]/reservar/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/cotizar/[token]/reservar/page.tsx):** unificada la carga de cotizaciones públicas mediante `getPublicQuoteByToken` envuelto en `React.cache`, eliminando la doble consulta a Supabase entre `generateMetadata` y la página.
- **[`app/robots.ts`](file:///c:/Webs/cocktailsontap.cl/app/robots.ts):** bloqueados rastreadores de IA/scraping (`GPTBot`, `ChatGPT-User`, `CCBot`, `Bytespider`, `ClaudeBot`, `anthropic-ai`, `Google-Extended`, `PerplexityBot`, `Amazonbot`) y agregado `/admin/` a `disallow`. Verificado con `npx tsc --noEmit` sin errores (en local, pendiente de `git push`).

### 03-12-2026 (2) — Autoguardado de variantes (ej. bebida en Piscola) en `/cotizar/[token]`
- **[`hooks/useDraftQuoteAutoSave.ts`](file:///c:/Webs/cocktailsontap.cl/hooks/useDraftQuoteAutoSave.ts):** incluido `variant: i.variant ?? null` en `serializeImmediatePart()` para que cambiar la variante/bebida de un producto en cotizaciones borrador dispare el autoguardado (`updateDraftQuoteCore`) y persista al recargar la página.

### 03-12-2026 — Sincronización CRM en segundo plano (`after()`) en `/api/mcp`
- **[`lib/mcp/cocktailsMcpServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/cocktailsMcpServer.ts):** extraído el helper `scheduleMcpDeskcommSync` usando `after()` de `next/server` para ejecutar `syncMcpEventQuoteToDeskcomm` en segundo plano al crear (`create_event_quote_or_reservation`) o actualizar (`update_event_quote`) cotizaciones de eventos vía MCP, evitando que la respuesta supere el timeout de `~8s` del cliente MCP en DeskcommCRM.

### 02-12-2026 (5) — Catálogo continuo con scroll-spy automático en `/eventos` y `/barriles`
- **Hook y componente compartido ([`hooks/useCategoryScrollSpy.ts`](file:///c:/Webs/cocktailsontap.cl/hooks/useCategoryScrollSpy.ts), [`components/catalog/ScrollSpyCatalog.tsx`](file:///c:/Webs/cocktailsontap.cl/components/catalog/ScrollSpyCatalog.tsx)):**
  - Muestra todas las categorías con productos en secciones verticales continuas para que el cliente vea Clásicos, Combinados, Mocktails (y Otros en `/barriles`) al bajar sin quedarse atrapado en una sola pestaña.
  - Al hacer scroll hacia abajo o hacia arriba, la barra fija [`CategoryTabs.tsx`](file:///c:/Webs/cocktailsontap.cl/components/ui/CategoryTabs.tsx) cambia automáticamente la pestaña activa y la centra suavemente; al hacer clic en una pestaña, hace scroll suave hacia esa sección respetando `prefers-reduced-motion`.
- **Integración en wizards ([`EventWizardCatalog.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/events/EventWizardCatalog.tsx), [`DirectStep1Products.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/direct/DirectStep1Products.tsx)):** reemplazado el filtrado de una sola categoría por `ScrollSpyCatalog` (manteniendo el aviso de complementos dentro de la sección `Otros` en `/barriles`).

### 02-12-2026 (4) — Corrección de descarga en `/admin/exportar`
- **[`app/admin/exportar/ExportClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/exportar/ExportClient.tsx):** reemplazado `window.location.href = '/admin/exportar/download?c=...'` por descarga vía `fetch('/admin/exportar/download', { method: 'POST', ... })` + `Blob` + `<a download>`, agregando estado `isDownloading` (`Descargando...`) y manejo de errores visible en la UI (`setError`), evitando bloqueos de navegación/PWA y límites de URL. Verificado con `npx tsc --noEmit` sin errores (en local, pendiente de `git push`).

### 02-12-2026 (3) — Optimización de consumo en Vercel y eliminación de `/lp/eventos`
- **Eliminación de `<SpeedInsights />` ([`app/layout.tsx`](file:///c:/Webs/cocktailsontap.cl/app/layout.tsx), [`package.json`](file:///c:/Webs/cocktailsontap.cl/package.json), [`vercel.json`](file:///c:/Webs/cocktailsontap.cl/vercel.json)):**
  - Removido `@vercel/speed-insights` (superaba el límite gratuito de 10.000 puntos/mes en Vercel Hobby) y limpiados los dominios `va.vercel-scripts.com` / `vitals.vercel-insights.com` del CSP.
- **Optimización de [`proxy.ts`](file:///c:/Webs/cocktailsontap.cl/proxy.ts):**
  - Restringido `config.matcher` exclusivamente a `/admin/:path*`, `/cotizar/:path*` y rutas con query `?fbclid=` (captura server-side de `_fbc` por 90 días para Safari ITP). Eliminada la generación de `_fbp` en el servidor (ya cubierta en navegador por [`MetaPixel.tsx`](file:///c:/Webs/cocktailsontap.cl/components/shared/MetaPixel.tsx)), evitando invocaciones de función en visitas públicas y bots.
- **Eliminación de `/lp/eventos`:**
  - Removidos `app/lp/eventos/page.tsx`, `components/landing/EventosAdsLanding.tsx`, `components/landing/LandingReelPlayer.tsx` y los 5 archivos multimedia `public/assets/video_lp_*` (~54,9 MB), además de la referencia en [`lib/fpixel.ts`](file:///c:/Webs/cocktailsontap.cl/lib/fpixel.ts). Verificado con `npm run build` sin errores.

### 02-12-2026 (2) — Acceso con rol `staff` (Producción) en `/admin`
- **Autenticación y proxy ([`lib/adminAuth.ts`](file:///c:/Webs/cocktailsontap.cl/lib/adminAuth.ts), [`proxy.ts`](file:///c:/Webs/cocktailsontap.cl/proxy.ts), [`app/actions/admin/authActions.ts`](file:///c:/Webs/cocktailsontap.cl/app/actions/admin/authActions.ts)):**
  - Agregada segunda clave de acceso vía variable de entorno `STAFF_PASSWORD` (rol `staff`) en el mismo login de `/admin/login`.
  - Token firmado `role.exp.nonce.hmac` (retrocompatible con tokens legados de 3 partes). Si inicia sesión `staff`, redirige por defecto a `/admin/agenda` y `proxy.ts` restringe la navegación exclusivamente a `/admin/agenda`, `/admin/recetario` y `/admin/inventario`.
- **Layout y permisos por módulo ([`app/admin/layout.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/layout.tsx), [`AdminSidebar.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/AdminSidebar.tsx), `agenda/`, `recetario/`, `inventario/`):**
  - `AdminSidebar` filtra las rutas visibles para `staff` y `layout.tsx` oculta `QuickExpenseMobile`.
  - **Agenda**: solo lectura de pedidos/resumen + permiso para marcar el checklist diario (`saveAgendaChecklistStateAction`); bloqueada la edición de reglas (`saveAgendaConfigAction`) y links a fichas de cotización.
  - **Recetario**: 100% solo lectura (ocultos botones de crear/editar/eliminar y edición inline; mutaciones bloqueadas en servidor).
  - **Inventario**: lectura de stock/compras + permiso para registrar tomas de inventario (`saveInventoryCount`), bloqueando creación/edición/eliminación de ítems maestros, precios, proveedores o historial de tomas.

### 02-12-2026 — Invalidación inmediata de caché en cobertura/eventos (`/admin`)
- **`app/actions/admin/adminActions.ts`**: reemplazado `revalidateTag('product-data', 'max')` por `updateTag('product-data')` en `revalidateCoveragePaths()`, `saveEventType()` y `deleteEventType()`, evitando respuestas *stale* en `/api/mcp` (`get_catalog_and_delivery`) al modificar cobertura regional/comunal o temáticas desde `/admin/settings`.

### 01-12-2026 (6) — Auto-sincronización de leads CRM en `/api/mcp` y robustez de ítems

- **Integración CRM (`lib/services/deskcommService.ts`):**
  - Agregada función best-effort `syncMcpEventQuoteToDeskcomm` que, al crear o actualizar una cotización de evento vía MCP, actualiza automáticamente el correo del contacto y el lead abierto en DeskcommCRM (etapa `Cotización enviada`, `value_cents`, `expected_close_date`, `custom_fields` y etiqueta de formato), preservando la atribución `meta_ads` y sin silenciar al agente IA.
- **Servidor MCP (`lib/mcp/cocktailsMcpServer.ts`):**
  - `create_event_quote_or_reservation` y `update_event_quote` invocan `syncMcpEventQuoteToDeskcomm` automáticamente y devuelven `crmLeadSynced`.
  - `McpItemInputSchema` y `normalizeMcpItemsInput` aceptan alias de tamaño (`liters`, `format`, `tamano`) y usan `quantity = 1` por defecto cuando se omite; descripciones de herramientas compactadas para menor consumo de tokens. Verificado con `npx tsc --noEmit` sin errores (en local, pendiente de `git push`).

### 01-12-2026 (5) — Resolución tolerante de comunas compuestas en `/api/mcp`

- **Servidor MCP ([`lib/mcp/cocktailsMcpServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/cocktailsMcpServer.ts)):**
  - Ampliado `findComuna` para resolver nombres compuestos que incluyen provincia/sector (ej. `"San Pedro de Melipilla"` → `"San Pedro"`, `"Santiago Centro"` → `"Santiago"`) mediante coincidencia de palabra completa contenida, priorizando prefijo y mayor longitud, evitando errores `Comuna no encontrada` al cotizar desde `Pipe`. Verificado con `npx tsc --noEmit` sin errores (en local, pendiente de `git push`).

### 01-12-2026 (4) — Litros Vendidos de Cócteles en Dashboard (`/admin`) y Estadísticas (`/admin/estadisticas`)

- **Lógica compartida y agregación ([`lib/adminStats.ts`](file:///c:/Webs/cocktailsontap.cl/lib/adminStats.ts), [`lib/adminStatsServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/adminStatsServer.ts)):**
  - Agregados `parseLitersFromSize`, `formatLiters`, `buildQuoteLitersMap` y `splitLitersByLane` para extraer estrictamente los litros de cócteles desde `quote_items.size` (`5L`, `5L - Desechable`, `10L`, `20L`, `30L`) ignorando extras en gramos, kilos o unidades (`30g`, `2kg`, `50unid`, `Servicio`) sobre pedidos `confirmed` y `completed`.
  - Extendidos `buildDashboardPayload`, `buildStatsBundleForPeriod` y `buildOperationsPayload` con métricas de litros por carril (Eventos vs Directas), YoY, YTD, `topProductsByLiters` y volumen histórico por formato.
- **Dashboard (`/admin` — [`app/admin/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/page.tsx), [`DashboardClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/DashboardClient.tsx)):**
  - Sumados litros en las 3 tarjetas superiores (`Ventas del mes`, `Eventos`, `Ventas directas`) y agregados bloques dedicados de **Litros del mes vs año anterior** y **Litros acumulados del año (YTD) vs año anterior** con desglose Eventos vs Directas en `Mix`.
- **Estadísticas (`/admin/estadisticas` — [`app/admin/estadisticas/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/estadisticas/page.tsx), [`StatsClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/estadisticas/StatsClient.tsx), [`StatCard.tsx`](file:///c:/Webs/cocktailsontap.cl/components/admin/ui/StatCard.tsx), [`DeltaBadge.tsx`](file:///c:/Webs/cocktailsontap.cl/components/admin/ui/DeltaBadge.tsx), [`LaneDonut.tsx`](file:///c:/Webs/cocktailsontap.cl/components/admin/charts/LaneDonut.tsx), [`ChartTooltip.tsx`](file:///c:/Webs/cocktailsontap.cl/components/admin/charts/ChartTooltip.tsx)):**
  - Agregados litros totales, por carril y comparativa YoY en `Ventas del periodo`, nueva tarjeta KPI `Litros vendidos` (con promedio por pedido, `vs periodo anterior` y `vs año anterior`), toggle `Ingresos ($) | Litros (L)` en `Catálogo destacado`, gráfico `Volumen histórico (litros)` en `Operaciones` y corrección de etiqueta duplicada `L` en `Rotación de formatos`. Verificado `npx tsc --noEmit` sin errores (pendiente de `git push`).

### 01-12-2026 (3) — Litros Mínimos de Eventos Configurables por Región

- **Base de datos (`supabase/migrations/20261201133000_region_event_min_liters.sql`):**
  - Agregadas columnas nullable `event_min_portatil_liters` (`CHECK 5..500`) y `event_min_muro_liters` (`CHECK 20..1000`) en `public.regions`. Cuando son `NULL`, heredan los estándares globales (`PORTATIL_MIN_LITERS = 10`, `MURO_MIN_LITERS = 60`).
- **Panel Admin (`components/admin/CoverageSettings.tsx`, `app/actions/admin/adminActions.ts`, `lib/serverData.ts`, `lib/types.ts`):**
  - Configurables por región en `/admin/settings?tab=cobertura` (`updateQuickRegionField`) con edición inline, validación de rangos y badge resumen cuando difiere del estándar.
- **Motor compartido, API y MCP (`lib/wizardLogic.ts`, `app/api/v1/catalog/route.ts`, `lib/mcp/cocktailsMcpServer.ts`, `lib/services/createQuoteCore.ts`, `lib/services/confirmQuoteCore.ts`):**
  - `resolveRegionEventMinLiters` y `resolveEventMinLiters` resuelven el mínimo efectivo por región/comuna; `calculateSmartConfig`, `calculateEstimatedProposal` y `calculateSummaryData` (`SummaryData.minPortatilLiters` / `minMuroLiters` y `canHavePortatil` / `canHaveMuro`) aplican esos umbrales.
  - `get_catalog_and_delivery` expone `minPortatilLiters` y `minMuroLiters` en `deliveryLookup` y `regions[]`; `calculate_event_proposal`, `create_event_quote_or_reservation`, `update_event_quote`, `createQuoteCore` (flujo público) y `confirmQuoteCore` (manteniendo `allowAdminMinLitersOverride`) validan el mínimo regional.
  - Actualizados todos los flujos públicos (`EventWizardCheckoutModal` con cascada explícita `Región → Comuna` vía `RegionComunaFields`, `EventStepQuickQuote`, `EventWizardReserveFlow`, `EventQuoteView`, `EventReservationFlow`, `EventosAdsLanding`) y advertencia visual en `CreateQuoteManualClient`.

### 01-12-2026 (2) — Unificación de Recordatorios y Notificaciones (Correo + WhatsApp) en `/admin/reminders`

- **Base de datos (`supabase/migrations/20261201000000_unified_notifications.sql`):**
  - Ampliada `reminder_logs` como bitácora única de notificaciones (`event_type`, `recipient_phone`, `recipient_name`, `message_preview`, `source IN ('auto','manual','cron')`) y migrados sin duplicados los envíos históricos de `whatsapp_notification_logs`.
  - Ampliada `reminder_suppressions` para omitir tanto por `email` como por `phone` E.164.
  - Agregadas claves en `site_settings`: `reminders_min_draft_age_days` (`2`), `reminders_auto_cancel_expired_enabled` (`false`), `reminders_auto_cancel_after_days` (`1`) e interruptores en categoría `email_notifications` (`email_notify_enabled`, `email_notify_web_event_quote`, `email_notify_web_direct_order`, `email_notify_event_confirmed`, `email_notify_payment_registered`, `email_notify_direct_dispatched`).
- **Servicios centralizados (`lib/services/notificationLogService.ts`, `lib/services/emailService.ts`, `lib/services/deskcommService.ts`, `lib/services/reminderService.ts`, `paymentEmailService.ts`, `directSaleEmailService.ts`, `createQuoteCore.ts`, `confirmQuoteCore.ts`):**
  - Eliminado el doble registro de recordatorios WhatsApp; todos los correos y WhatsApps del sistema quedan en `reminder_logs` con vista previa, soporte de reenvío (`resendQuoteEmailAction` / `resendQuoteWhatsappAction`) e interruptores individuales por canal/evento.
  - Corregida deduplicación `alreadySent` (`quote_id` en `draft_event`, `client_id` en aniversarios), antigüedad mínima de borradores configurable en días (`minDraftAgeDays`), auto-cancelación opcional de borradores vencidos en `runReminderJob`, y pruebas de plantilla por correo y agente WhatsApp.
- **UI Unificada (`/admin/reminders` y redirección `/admin/whatsapp`):**
  - Eliminada la entrada separada de WhatsApp en [`AdminSidebar.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/AdminSidebar.tsx) (manteniendo `/admin/whatsapp` como redirección a `/admin/reminders?tab=config`).
  - Reestructurada la pantalla en 5 pestañas (`Pendientes`, `Últimos envíos`, `Plantillas`, `Configuración`, `Omitidos`) usando `useOptimistic` + `router.refresh()` para refresco inmediato, columna `Último Envío` ordenada por último `status = 'sent'`, filtros en hora de Chile y modal único de envío (1 o N cotizaciones) con selector de canales Correo + WhatsApp vía Agente DeskcommCRM (eliminado el flujo legado de `wa.me` manual). Verificado `npx tsc --noEmit` y ESLint sin errores (pendiente de `git push`).

### 01-12-2026 (2) — Cobertura Dinámica de Eventos por Región y Comuna en `/api/mcp`

- **Servidor MCP ([`lib/mcp/cocktailsMcpServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/cocktailsMcpServer.ts)):**
  - `get_catalog_and_delivery` devuelve ahora `deliveryLookup.availableForEvents` (evaluado en vivo desde `regions.availableForEvents` + `regions.isActive`), omite `eventShipping` engañoso cuando la región no tiene eventos activos (`eventCoverageNote`), expone `rules.eventRegions` con las regiones activas para eventos y elimina textos fijos que asumían cobertura exclusiva en RM en `get_catalog_and_delivery`, `calculate_event_proposal`, `create_event_quote_or_reservation` y `update_event_quote`.

### 01-12-2026 — Ficha de Cotización Pre-Formateada en Servidor MCP (`/api/mcp`)

- **Servidor MCP ([`lib/mcp/cocktailsMcpServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/cocktailsMcpServer.ts)):**
  - Agregada función pura `formatMcpEventQuoteText` (reutilizando `formatCurrency`, `formatEventDate` y `formatProductWithVariant` de `lib/wizardLogic.ts` y `lib/utils.ts`) para entregar el campo `formattedQuoteText` listo para enviar por WhatsApp en `calculate_event_proposal` (`exactSummary`, solo eventos), `create_event_quote_or_reservation` y `update_event_quote`, ahorrando tokens de generación y asegurando formato exacto en CLP. Verificado con `npx tsc --noEmit` y test unitario (en local, pendiente de `git push`).

### 30-11-2026 (3) — Blindaje Integral del Servidor MCP (`/api/mcp`), Motor de Propuestas y Prevención de Duplicados

- **Motor compartido ([`lib/wizardLogic.ts`](file:///c:/Webs/cocktailsontap.cl/lib/wizardLogic.ts), [`lib/catalogPricing.ts`](file:///c:/Webs/cocktailsontap.cl/lib/catalogPricing.ts)):**
  - `calculateSmartConfig` y `calculateEstimatedProposal` aceptan ahora `dispenser?: 'portatil' | 'muro'` y garantizan compatibilidad estricta de formatos sin mezclar tamaños ilegales (`Portátil`: solo `5L/10L` ≥ 10L; `Muro`: solo `20L/30L` ≥ 60L).
  - `resolveProductVariant` incorpora resolución tolerante a mayúsculas, acentos y alias chilenos de bebidas (`"coca-cola zero"` → `"Coca Zero"`, `"coca normal"` → `"Coca Original"`, `"sprite zero"` → `"Sprite Zero"`).
- **Servidor MCP ([`lib/mcp/cocktailsMcpServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/cocktailsMcpServer.ts)):**
  - Normalización tolerante de enums (`McpDispenserSchema`, `McpCatalogServiceTypeSchema`, `McpProposalServiceTypeSchema`, alias `productName`/`name`/`cantidad`) y alias de nombres de cócteles (`caipirinha`, `gin tonic`, `pisco sour`, `margarita`, `aperol`, coincidencia exacta prioritaria para `"sangria"`).
  - `create_event_quote_or_reservation` incorpora lock de concurrencia en memoria (15s) para bloquear llamadas paralelas idénticas, deduplicación ampliada a 30 minutos (indicando usar `update_event_quote` cuando ya existe borrador reciente del mismo cliente/fecha) y respuesta enriquecida con desglose completo de ítems, subtotales, descuento, traslado e instalación (eliminando la doble llamada previa a `calculate_event_proposal`).
  - Agregada herramienta de solo lectura **`get_active_event_quote`** para recuperar por `token`, teléfono de WhatsApp o correo la cotización/reserva más reciente del cliente (`draft` o `confirmed`).
  - Verificado con `npx tsc --noEmit` y tests unitarios sin errores (en local, pendiente de `git push`).

### 30-11-2026 (2) — Nueva Sección `/admin/inventario` (Inventario Aislado, Valorización y Lista de Compras)

- **Base de datos (`supabase/migrations/20261130120000_inventory.sql`):**
  - Creadas tablas `inventory_items`, `inventory_counts` e `inventory_count_items` con RLS habilitado exclusivamente para `service_role`.
  - Unificado el insumo duplicado `Tres Erres Transparente 40°` → `Pisco 3R Transparente 40°` en `recipe_items` (marcando el duplicado como `is_active = false`, `hide_in_production = true`) y normalizado el proveedor `Distribuidora Dorsal` en `ingredients`.
  - Sembrados `36` ítems activos de inventario: `29` vinculados vía `ingredient_id` a `ingredients` (licores, bebidas base, pulpas, limón amarillo/naranja en malla, limón sutil en kg y agua filtrada en bidón 20L, excluyendo `Barril Pet 5L Talos`, `Goma de menta`, `Albumina`, `Pomelo` y decoraciones) + `7` ítems propios de bodega (`Coca-Cola Original 3L`, `Coca-Cola Zero 3L`, `Sprite 3L`, `Sprite Zero 3L`, `Azúcar` `$700/kg`, `Hielo Cubo` `$506/kg` y `Hielo Frappé` `$506/kg`).
- **Lógica pura, servicio y Server Actions ([`lib/inventory.ts`](file:///c:/Webs/cocktailsontap.cl/lib/inventory.ts), [`lib/services/inventoryService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/inventoryService.ts), [`app/actions/admin/inventoryActions.ts`](file:///c:/Webs/cocktailsontap.cl/app/actions/admin/inventoryActions.ts), [`recetarioActions.ts`](file:///c:/Webs/cocktailsontap.cl/app/actions/admin/recetarioActions.ts), [`lib/types.ts`](file:///c:/Webs/cocktailsontap.cl/lib/types.ts)):**
  - Cálculo de valorización total/por categoría, variación vs toma anterior, stock óptimo, lista de compras agrupada por proveedor y mensajes WhatsApp; sincronización bidireccional de precio y proveedor para ítems vinculados con `ingredients` y normalización `normalizeSupplierName` en Recetario e Inventario.
- **UI y navegación ([`app/admin/inventario/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/inventario/page.tsx), [`InventarioClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/inventario/InventarioClient.tsx), [`AdminSidebar.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/AdminSidebar.tsx)):**
  - Enlace directo `Inventario` en el menú lateral con 3 pestañas (`Stock y Valorización`, `Tomar Inventario` estilo bar con decimales y botones `±0.25/±0.5/+1`, y `Lista de Compras` por proveedor con envío a WhatsApp).

### 30-11-2026 — Nueva Sección `/admin/agenda` (Agenda Operativa, Resumen de Carga, Checklist Móvil y Reglas Configurables)

- **Base de datos (`supabase/migrations/20261130000000_agenda_checklist_states.sql` + `site_settings`):**
  - Creada tabla `agenda_checklist_states` (`checklist_date` PK, `checked_keys` jsonb, `updated_at`) para persistir el avance del checklist de carga por fecha en terreno.
  - Guardado de reglas editables bajo `site_settings` (`key = 'agenda_checklist_config'`, `category = 'agenda'`).
- **Lógica pura, servicio y Server Actions ([`lib/agendaChecklist.ts`](file:///c:/Webs/cocktailsontap.cl/lib/agendaChecklist.ts), [`lib/services/agendaService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/agendaService.ts), [`app/actions/admin/agendaActions.ts`](file:///c:/Webs/cocktailsontap.cl/app/actions/admin/agendaActions.ts)):**
  - Implementado cálculo por pedido y agregación diaria (sumando consumibles y calculando equipos/accesorios por evento antes de sumar): barriles, hielo Cubo vs. Frappé (`4 kg/5L`; Pisco Sour `2 kg/5L` en Cubo o Frappé extra si el resto del pedido es solo Frappé), vasos/copas por invitados (`PET 360 ml`, `Vaso 450 ml`, `Copa 480 ml` incluyendo `Gin & Tonic` y unificación automática `Sangría + Copas`, `Vaso Sour 200 ml`, mezcla proporcional + `20%` redondeada a `5`), garnish/menta (`1 pack 25u/5L`: naranja en Spritz/Tropical/Sangría, limón en el resto salvo Piscolas/Whiskcola, menta en Mojitos/Moscow Mule), bombillas (`25u/5L`) y equipos (`Portátil` vs. `Muro`).
- **UI móvil-first y navegación ([`app/admin/agenda/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/agenda/page.tsx), [`AgendaClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/agenda/AgendaClient.tsx), [`AgendaDayDetail.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/agenda/AgendaDayDetail.tsx), [`AgendaConfigModal.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/agenda/AgendaConfigModal.tsx), [`AdminSidebar.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/AdminSidebar.tsx), [`public/admin-manifest.webmanifest`](file:///c:/Webs/cocktailsontap.cl/public/admin-manifest.webmanifest)):**
  - Vistas `Día | Semana | Mes`, atajos `Hoy | Mañana | Fin de semana`, filtros multi-selección (`Todos`, `Dispensador` + `Muro` activos por defecto, `Desechables 5L`), pestañas `Resumen | Pedidos | Checklist` con enlaces a Maps/Waze/Llamar/WhatsApp, alerta de saldo pendiente y modal `Configurar reglas`.

### 29-11-2026 (2) — Tolerancia a alias de LLM en Servidor MCP (`/api/mcp`)

- **Servidor MCP ([`lib/mcp/cocktailsMcpServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/cocktailsMcpServer.ts)):**
  - Agregada normalización tolerante de parámetros (`McpItemInputSchema`, `normalizeMcpItemsInput`, `normalizeMcpClientName`) en `calculate_event_proposal`, `create_event_quote_or_reservation`, `update_event_quote` y `create_keg_direct_sale`: acepta `qty` como alias de `quantity`, `client.name` como alias de `client.firstName` (separando apellido si viene completo), `event.comuna`/`event.address` como fallback de `client.comuna`/`client.address`, y `event.eventType` como alias de `event.type`, manteniendo intactas las validaciones finales de negocio en `IntegrationEventQuoteSchema` e `IntegrationDirectSaleSchema`. Verificado con `npx tsc --noEmit` sin errores.

### 29-11-2026 — Resguardo 48h en Recordatorios Draft y Tolerancia + Compactación en Servidor MCP

- **Recordatorios automáticos ([`lib/services/reminderService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/reminderService.ts)):**
  - Agregada constante `MIN_DRAFT_AGE_HOURS_FOR_REMINDER = 48` y filtro `.lte('created_at', maxCreatedAtIso)` en `resolveDraftCandidates` para que el cron diario no envíe recordatorios a cotizaciones borrador recién creadas (menos de 48 horas desde su creación).
- **Servidor MCP ([`lib/mcp/cocktailsMcpServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/cocktailsMcpServer.ts)):**
  - Agregada normalización tolerante (`McpSizeSchema`, `resolveMcpItemsAgainstCatalog`, `extractQuoteToken`) en `calculate_event_proposal`, `create_event_quote_or_reservation`, `update_event_quote` y `create_keg_direct_sale`: acepta nombres exactos de cócteles o UUID en `productId`, tamaños flexibles (`5`, `"5"`, `"5L"`, `"5l"`), y token directo o URL completa `/cotizar/<token>` en `update_event_quote`.
  - Compactado `get_catalog_and_delivery` por debajo de `4.000` caracteres (moviendo `mixerOptions` a `rules` y omitiendo UUIDs redundantes en `catalogSummary`), verificado con `npx tsc --noEmit` sin errores.

### 26-11-2026 — Anticipación Configurable (Días Hábiles vs. Corridos), Hora de Corte y Tránsito Blue Express (`Lun–Vie` / `Lun–Sáb`)

- **Cálculo de fechas y hora de corte ([`lib/businessDays.ts`](file:///c:/Webs/cocktailsontap.cl/lib/businessDays.ts), [`lib/shippingMethods.ts`](file:///c:/Webs/cocktailsontap.cl/lib/shippingMethods.ts), [`lib/blueExpress.ts`](file:///c:/Webs/cocktailsontap.cl/lib/blueExpress.ts)):**
  - Agregados `offsetMode` (`'business'` Lun–Vie | `'calendar'` Lun–Dom), `cutoffEnabled` y `cutoffTime` (`HH:MM` hora Chile) por método en `shipping_methods_config` (defaults retrocompatibles: Eventos `'calendar'` 2 días, Barriles Propio `'business'`, Blue Express `'business'`).
  - Corregido el cálculo directo sin `+1` oculto y con soporte real para `0` días: en días hábiles, pedidos en fin de semana parten el lunes y suman `N` hábiles (ej. domingo o lunes + 2 hábiles → miércoles); si está activa la hora de corte en día hábil y se supera, el conteo corre al día siguiente.
  - En **Blue Express**, la fecha de entrega en sucursal respeta ahora `offsetMode`, hora de corte, `availableWeekdays` y `blockedDates`, y `blue_express_transit_days` incorpora `deliveryDaysMode` (`'mon_fri'` | `'mon_sat'`) para calcular el rango de llegada al comprador.
- **Panel Admin y Selectores ([`ShippingMethodsCards.tsx`](file:///c:/Webs/cocktailsontap.cl/components/admin/ShippingMethodsCards.tsx), [`adminActions.ts`](file:///c:/Webs/cocktailsontap.cl/app/actions/admin/adminActions.ts), [`ShippingDatePicker.tsx`](file:///c:/Webs/cocktailsontap.cl/components/ui/ShippingDatePicker.tsx)):**
  - En `/admin/settings?tab=cobertura`, cada tarjeta incorpora radios **Días hábiles / Días corridos**, input desde `0`, toggle + hora de corte opcional y **vista previa en vivo** en hora de Chile; en Blue Express se suma el radio `Lunes a Viernes` / `Lunes a Sábado` con vista previa por zona.
  - Eliminado el bloque decorativo/desintegrado de *"Agregar Nuevo Método de Envío"* (`custom_methods`) en la UI admin y reemplazada la leyenda `"No hábil"` por `"No disponible"` en `ShippingDatePicker` (con `todayStr` en hora Chile).
- **Validaciones Web, Dashboard Admin y Servidor MCP ([`confirmQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/confirmQuoteCore.ts), [`createQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/createQuoteCore.ts), [`DashboardClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/DashboardClient.tsx), [`cocktailsMcpServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/cocktailsMcpServer.ts), [`DirectWizardCheckoutModal.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/direct/DirectWizardCheckoutModal.tsx), [`DirectQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/DirectQuoteView.tsx), [`EventStepQuickQuote.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/events/EventStepQuickQuote.tsx), [`EventWizardReserveFlow.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/events/EventWizardReserveFlow.tsx), [`EventReservationFlow.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/EventReservationFlow.tsx), [`EventQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/EventQuoteView.tsx)):**
  - Textos de ayuda y error sincronizados con `días hábiles` / `días corridos` según método, y cerrada la validación server-side en `confirmQuoteCore.ts` para eventos públicos (`quote.source !== 'admin'` y `!bypassCapacityCheck`).
  - Movido el panel **Capacidad diaria** en `/admin` (`DashboardClient.tsx`) justo después de los gráficos de estadísticas de venta (`Tendencia 12 meses` y `Mix`), antes de las tablas de próximos eventos/ventas directas.
  - Enriquecido `/api/mcp`: `check_event_availability` valida ahora en vivo **fechas bloqueadas manualmente**, **días operativos**, **anticipación mínima / hora de corte** (`isShortNotice` / `requiresHumanApproval`) y **cupo de Portátiles y Muros**, y `get_catalog_and_delivery` incluye `rules.eventSchedulePolicy`. Verificado `npx tsc --noEmit` sin errores.

### 24-11-2026 — Rediseño UX de Eventos: Cotización Rápida + Flujo Unificado de Reserva en 4 Tarjetas + Elección de Vasos (`glassware_type`)

- **Base de datos y catálogo de vasos (`supabase/migrations/20261124000000_quote_glassware_type.sql`, [`lib/glassware.ts`](file:///c:/Webs/cocktailsontap.cl/lib/glassware.ts), `public/assets/glassware/`):**
  - Agregada columna `quotes.glassware_type` (`'reusable' | 'disposable_pet'`, nullable). **Vasos PET** (`360 ml`, desechables sin devolución) figura como primera opción y marcada por defecto en reserva; **Vasos y Copas Reutilizables** (en préstamo: vasos `450 ml` y copas `480 ml` exclusivas para cócteles tipo Spritz como Aperol Spritz, Ramazzotti Spritz y Tropical Gin; faltante/daño `$1.000` vaso / `$2.000` copa) como segunda opción.
  - Guardadas las 3 fotografías oficiales en `public/assets/glassware/` y retirado el término *"cristalería"* en favor de vasos y copas a elección en wizard, landing `/lp/eventos` y contrato.
- **Wizard unificado de 5 pasos + Modal limpio de barra en `/eventos` ([`app/layout.tsx`](file:///c:/Webs/cocktailsontap.cl/app/layout.tsx), [`useWizard.ts`](file:///c:/Webs/cocktailsontap.cl/hooks/useWizard.ts), [`EventWizardCheckoutModal.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/events/EventWizardCheckoutModal.tsx), [`EventStepQuickQuote.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/events/EventStepQuickQuote.tsx), [`EventWizardReserveFlow.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/events/EventWizardReserveFlow.tsx), [`EventWizardShell.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/events/EventWizardShell.tsx), [`EventWizardCatalog.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/events/EventWizardCatalog.tsx)):**
  - Cargados todos los pesos de `Outfit` (`300`–`900`) y unificada la jerarquía visual de encabezados y barra de progreso en 5 pasos sincronizados con URL (`?step=1..4` y `?step=5&mode=cotizacion|reserva`).
  - El modal (`<dialog>` nativo) queda exclusivamente como resumen editable de **"Tu Barra"** + selector opcional de comuna RM y 2 botones limpios (**"Generar Cotización"** / **"Reservar Ahora"**) que llevan a `EventStepQuickQuote` o a las 4 tarjetas de `EventWizardReserveFlow` (con chips de hora `16:00`–`22:00` incluyendo `17:00` y contrato dinámico).
- **Propuesta limpia y flujo unificado de reserva en 4 tarjetas ([`EventQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/EventQuoteView.tsx), [`app/cotizar/[token]/reservar/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/cotizar/%5Btoken%5D/reservar/page.tsx), [`EventReservationFlow.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/EventReservationFlow.tsx)):**
  - `/cotizar/[token]` en estado `draft` muestra primero **Tu Barra** (editable con autoguardado), datos del evento en ficha compacta con botón *"Editar datos"*, inclusiones `$0` y CTA **"Reservar mi fecha"**.
  - `/cotizar/[token]/reservar` unifica la confirmación de reservas web y WhatsApp en **4 tarjetas paso a paso con autoguardado**: (1) Lugar RM + fecha + hora de inicio con chips rápidos, (2) Retiro Día siguiente vs Mismo día, (3) Elección visual de vasos con fotos reales, y (4) Revisión final + **contrato dinámico** (omite cobros de vasos/copas cuando el cliente elige Vasos PET desechables).
- **Propagación operativa (`quoteService.ts`, `createQuoteCore.ts`, `updateDraftQuoteCore.ts`, `confirmQuoteCore.ts`, `googleSyncService.ts`, `EmailShared.tsx`, `wizardLogic.ts`, `/admin/quotes`):**
  - El tipo de vasos elegido queda visible en comprobante web, correos, WhatsApp, descripción de Google Calendar y editable en `/admin/quotes/[id]` y `/admin/quotes/new`. Verificado `npx tsc --noEmit` sin errores (pendiente de revisión local antes de `git push`).

### 24-11-2026 — Excepción de cobertura fuera de RM para cotizaciones de eventos creadas desde `/admin`

- **Selectores y Google Places ([`RegionComunaFields.tsx`](file:///c:/Webs/cocktailsontap.cl/components/ui/RegionComunaFields.tsx), [`lib/utils.ts`](file:///c:/Webs/cocktailsontap.cl/lib/utils.ts), [`EventQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/EventQuoteView.tsx)):**
  - Agregada prop opcional `allowAllActiveRegions` en `RegionComunaFields` y parámetro `allowAllActiveRegions` en `evaluateGoogleEventAddress`.
  - Cuando la cotización de evento fue creada desde `/admin` (`quote.source === 'admin'`), `/cotizar/[token]` muestra todas las regiones activas y acepta direcciones de otras regiones sin mostrar el bloqueo de RM (mantiene la restricción estricta de 52 comunas RM para cotizaciones `web` y `whatsapp`).
- **Autoguardado Zero Trust ([`updateDraftQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/updateDraftQuoteCore.ts)):**
  - Si `quote.source === 'admin'`, el autoguardado de borradores valida que la comuna esté activa sin restringirla a `availableForEvents`.
- **Autocompletado sin apertura automática al cargar ([`AddressAutocomplete.tsx`](file:///c:/Webs/cocktailsontap.cl/components/ui/AddressAutocomplete.tsx)):**
  - Agregado `hasUserEditedRef` para evitar que al abrir una cotización `draft` con dirección ya guardada se dispare una búsqueda automática en Google Places y se abra el desplegable tapando el campo de comentarios.

### 24-11-2026 — Corrección de duplicación de comuna/región en direcciones (Google Places + `formatQuoteAddress`)

- **Autocomplete sin duplicación en `client_address` ([`AddressAutocomplete.tsx`](file:///c:/Webs/cocktailsontap.cl/components/ui/AddressAutocomplete.tsx)):**
  - `extractAddressDetails` ahora devuelve únicamente calle y número (el complemento opcional de Depto/Casa/Referencia se agrega justo después), dejando `comuna_name` y `region_name` en sus campos dedicados.
  - Agregada prop opcional `detectedLocationLabel` para mostrar un badge discreto con la comuna y región detectadas en los checkouts minimalistas ([`DirectWizardCheckoutModal.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/direct/DirectWizardCheckoutModal.tsx) y [`EventWizardCheckoutModal.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/events/EventWizardCheckoutModal.tsx)).
- **Formateo centralizado y WhatsApp unificado ([`lib/geo.ts`](file:///c:/Webs/cocktailsontap.cl/lib/geo.ts), [`lib/wizardLogic.ts`](file:///c:/Webs/cocktailsontap.cl/lib/wizardLogic.ts)):**
  - Reforzado `stripTrailingComuna` y `formatQuoteAddress` para limpiar país (`Chile`), región y comuna duplicados al final en direcciones históricas o manuales sin recortar calles que coincidan con nombres de comunas.
  - Unificado `buildWhatsAppMessage` para usar `formatQuoteAddress` al igual que `buildWhatsAppMessageFromQuote`, emails, `/admin` y Google Sync.

### 24-11-2026 — Rango de entrega Blue Express en `/cotizar/[token]` (venta directa) y sincronización Admin/Borrador

- **Consulta pública ([`app/cotizar/[token]/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/cotizar/%5Btoken%5D/page.tsx)):**
  - Agregados a `PUBLIC_QUOTE_SELECT` los campos `dispatch_estimated_date`, `delivery_estimate_min`, `delivery_estimate_max`, `delivery_estimate_label`, `delivery_estimate_days`, `dispatch_mode`, `dispatch_carrier_name`, `dispatch_tracking_number` y `variant` en `quote_items`.
- **Vista pública de venta directa ([`DirectQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/DirectQuoteView.tsx)):**
  - Calculado `resolvedBlueExpressEstimateLabel` como respaldo dinámico desde `eventDate` (fecha interna de entrega en oficina Blue Express) + días de tránsito de la comuna, evitando mostrar al cliente la fecha interna de despacho en sucursal cuando `delivery_estimate_label` falte o cambie en borrador, y ajustado el texto del modal de términos para Blue Express.
- **Helper único y sincronización ([`lib/blueExpress.ts`](file:///c:/Webs/cocktailsontap.cl/lib/blueExpress.ts), [`createQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/createQuoteCore.ts), [`updateDraftQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/updateDraftQuoteCore.ts), [`adminActions.ts`](file:///c:/Webs/cocktailsontap.cl/app/actions/admin/adminActions.ts)):**
  - Creado `buildBlueExpressEstimate` para calcular `delivery_estimate_*` sin sobreescribir la fecha manual ingresada desde `/admin/quotes/new`, y recalculando automáticamente el rango al editar fecha o comuna en `/admin/quotes/[id]` o en borradores directos.

### 24-11-2026 — Selector de variedad/bebida al editar cotizaciones en `/admin` y en borrador `/cotizar/[token]`

- **Edición de ítems en detalle de cotización (`/admin/quotes/[id]`, [`QuoteOperationalSummary.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/quotes/%5Bid%5D/QuoteOperationalSummary.tsx), [`QuoteDetailClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/quotes/%5Bid%5D/QuoteDetailClient.tsx)):**
  - Agregado `<select>` de variedad (`product.variant_config.options`) junto al formato en el modo edición de ítems para poder cambiar el tipo de bebida en combinados.
  - Corregida la visualización duplicada de `item.variant` en modo edición (ej. `(Coca Original) (Coca Original)`), y normalizada la variante por defecto al abrir la edición si el ítem no tenía una guardada.
- **Edición de variedad en cotización borrador pública (`/cotizar/[token]`, [`QuoteSummaryProducts.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/QuoteSummaryProducts.tsx), [`EventQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/EventQuoteView.tsx)):**
  - Agregado selector desplegable de variedad (`variantOptions`) cuando la cotización está en estado `draft` (`isEditable`), conectado al autoguardado (`updateDraftQuote`) y con fusión automática si ya existe el mismo producto/tamaño con esa variedad.

### 22-11-2026 — Recordatorios Automáticos por Email + WhatsApp y Silencio Automático de IA Post-Cotización (`deskcommService.ts` + `reminder_templates`)

- **Plantillas de Recordatorios (`reminder_templates` en Supabase):**
  - Activado `auto_channel = 'both'` (**Email + WhatsApp**) en las 3 plantillas automáticas del cron diario (`/api/cron/reminders`): `Cotización (20 días)`, `Cotización (6 días)` y `Aniversario evento (30 dias)`.
- **Traspaso a atención manual en WhatsApp ([`lib/services/deskcommService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/deskcommService.ts), [`lib/services/reminderService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/reminderService.ts)):**
  - `sendWhatsappMessageViaDeskcomm` ejecuta ahora `assignConversationToOwnerViaMcp` (`crm_assign_conversation` con `reason: 'transfer'`) tras enviar cualquier notificación o recordatorio oficial desde la web (excepto `test`).
  - Garantiza que cuando un cliente recibe una cotización o un recordatorio automático de la web y responde por WhatsApp, el agente IA del CRM permanezca en silencio y la respuesta quede en atención manual del dueño (salvo reactivación manual en el Inbox).

### 22-11-2026 — Mensajes Contextuales de Registro de Pagos (Email + WhatsApp + `/admin`)

- **Lógica compartida ([`lib/paymentMessageContext.ts`](file:///c:/Webs/cocktailsontap.cl/lib/paymentMessageContext.ts)):**
  - `resolvePaymentMessageContext` clasifica automáticamente cada pago según: **tipo de pago** (`full_single` pago único total, `final_balance` saldo pendiente con pagos previos, `partial` abono), **momento en zona horaria `America/Santiago`** (`upcoming`, `today`, `past`, además de estados `completed` e `in_delivery`) y **tipo de servicio** (Evento vs Barriles 5L, respetando `delivery_estimate_label` en Blue Express y evitando texto roto si falta fecha).
- **Correo y WhatsApp alineados ([`PaymentRegisteredEmail.tsx`](file:///c:/Webs/cocktailsontap.cl/components/emails/PaymentRegisteredEmail.tsx), [`paymentEmailService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/paymentEmailService.ts), [`deskcommService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/deskcommService.ts), [`adminActions.ts`](file:///c:/Webs/cocktailsontap.cl/app/actions/admin/adminActions.ts)):**
  - Elimina frases en futuro cuando el evento ya pasó o el pedido ya fue despachado/entregado, corrige concordancia de género en WhatsApp, incluye resumen acumulado (`Este pago` / `Total pagado` / `Saldo pendiente`) cuando existen múltiples pagos y aplica la misma lógica al reenvío manual de WhatsApp.
- **Glosa y botón rápido inteligente en `/admin` ([`directSaleFulfillment.ts`](file:///c:/Webs/cocktailsontap.cl/lib/directSaleFulfillment.ts), [`QuoteOperationalSummary.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/quotes/%5Bid%5D/QuoteOperationalSummary.tsx), [`QuoteDetailClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/quotes/%5Bid%5D/QuoteDetailClient.tsx)):**
  - Agregada constante `PAYMENT_NOTE_BALANCE` (`"Pago de saldo"`). Cuando la cotización ya tiene al menos un abono previo, el botón rápido y la opción del modal cambian automáticamente de *"Transferencia total"* a *"Pago de saldo"*, usando fecha local (`toLocaleDateString('en-CA')`).

### 22-11-2026 — Gasto Rápido Móvil en 1 Toque (`QuickExpenseMobile` en `/admin`)

- **Servicio de metadata y atajos ([`lib/services/quickExpenseService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/quickExpenseService.ts)):**
  - `getQuickExpenseMeta()` obtiene categorías, subcategorías y medios de pago activos junto con los 4 combos más frecuentes de los últimos 60 gastos reales.
- **Cajón móvil exclusivo ([`app/admin/QuickExpenseMobile.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/QuickExpenseMobile.tsx), [`app/admin/layout.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/layout.tsx)):**
  - Visible únicamente en móvil (`lg:hidden`) como botón flotante **`+ Gasto`** en todo `/admin`, además de abrirse automáticamente vía shortcut de la PWA (`/admin?quickExpense=1` en [`public/admin-manifest.webmanifest`](file:///c:/Webs/cocktailsontap.cl/public/admin-manifest.webmanifest)).
  - Incluye atajos frecuentes, monto con teclado numérico y chips (`+$5k`, `+$10k`, `+$20k`, `+$50k`), fecha rápida (`Hoy`/`Ayer`/`Otro`), pills de medio de pago, chips táctiles de categoría/subcategoría y modo **`+ Otro`** para pasar varias boletas seguidas.
- **Revalidación del Dashboard ([`app/actions/admin/gastosActions.ts`](file:///c:/Webs/cocktailsontap.cl/app/actions/admin/gastosActions.ts)):**
  - Agregado `revalidatePath('/admin')` en las mutaciones de gastos para refrescar los KPIs del inicio de inmediato.

### 22-11-2026 — PWA Instalable Exclusiva para `/admin` (`COT Admin`)

- **Manifiesto, Service Worker e íconos ([`public/admin-manifest.webmanifest`](file:///c:/Webs/cocktailsontap.cl/public/admin-manifest.webmanifest), [`public/admin-sw.js`](file:///c:/Webs/cocktailsontap.cl/public/admin-sw.js), `public/assets/pwa/`):**
  - Generados íconos PNG reales (`icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`) con el isotipo oficial sobre fondo `#0d1117`.
  - Configurado `start_url: "/admin"`, `scope: "/admin"`, `display: "standalone"` y accesos directos (*Cotizaciones*, *Nueva Cotización*, *Recetario*), sin exponer el manifest en la web pública.
  - Service Worker `admin-sw.js` en modo Network-Only (no cachea HTML ni Server Actions) con header `Service-Worker-Allowed: /admin` en [`vercel.json`](file:///c:/Webs/cocktailsontap.cl/vercel.json) y excluido en [`proxy.ts`](file:///c:/Webs/cocktailsontap.cl/proxy.ts).
- **Integración en Admin ([`app/admin/layout.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/layout.tsx), [`app/admin/AdminPwaRegister.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/AdminPwaRegister.tsx), [`app/admin/AdminSidebar.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/AdminSidebar.tsx)):**
  - Enlazados `manifest`, `appleWebApp` y `viewport` (`themeColor: '#0d1117'`, `viewportFit: 'cover'`) únicamente en `/admin`.
  - Agregado botón **"Instalar App"** en `AdminSidebar.tsx` (soporta `beforeinstallprompt` en Android/Chrome y guía rápida en iOS Safari; se oculta automáticamente en modo `standalone`).

### 22-11-2026 — Optimización de caché ISR y prefetch en Vercel (`serverData.ts` + `/barriles/[slug]`)

- **Caché de catálogo bajo demanda ([`lib/serverData.ts`](file:///c:/Webs/cocktailsontap.cl/lib/serverData.ts)):**
  - Aumentado el `revalidate` de `fetchAllProductData` de `300` s (5 min) a `86400` s (24 h), apoyado en la invalidación explícita `revalidateTag('product-data', 'max')` que ya ejecutan las mutaciones de `/admin/products`, `/admin/recetario` y `/admin/settings`.
- **Prefetch selectivo en fichas de producto ([`components/catalog/ProductCard.tsx`](file:///c:/Webs/cocktailsontap.cl/components/catalog/ProductCard.tsx), [`components/products/ProductDetailView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/products/ProductDetailView.tsx)):**
  - Agregado `prefetch={false}` en los `<Link>` hacia `/barriles/[slug]` para evitar precargas automáticas masivas en segundo plano en cada visita pública.

### 22-11-2026 — Control de Capacidad Diaria de Dispensadores Portátiles y Muros

- **Base de datos y configuración (`supabase/migrations/20261122000000_event_capacity_config.sql`, `site_settings`):**
  - Agregada clave `event_capacity_config` (`{ portableDispensers: 10, muroDispensers: 1 }`) editable desde `/admin/settings` (pestaña **Eventos**, Server Action `upsertEventCapacitySetting`).
- **Lógica compartida y servicio ([`lib/eventCapacity.ts`](file:///c:/Webs/cocktailsontap.cl/lib/eventCapacity.ts), [`lib/services/eventCapacityService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/eventCapacityService.ts)):**
  - Calcula ocupación diaria solo sobre eventos en su mismo `event_date` con estado activo (`confirmed`, `in_delivery`, `completed`; al día siguiente los equipos vuelven a quedar libres).
  - Regla Portátil: cada dispensador soporta hasta **2 barriles** de `5L`/`10L` (`Math.max(1, Math.ceil(kegs / 2))`). Si queda 1 dispensador libre, solo permite pedidos de hasta 2 barriles. Regla Muro: `1` Muro por evento.
- **API, Validación Web y Libertad Admin ([`app/api/events/availability/route.ts`](file:///c:/Webs/cocktailsontap.cl/app/api/events/availability/route.ts), [`confirmQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/confirmQuoteCore.ts), [`createQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/createQuoteCore.ts)):**
  - Endpoint `GET /api/events/availability` consumido por [`ShippingDatePicker.tsx`](file:///c:/Webs/cocktailsontap.cl/components/ui/ShippingDatePicker.tsx) en [`EventWizardCheckoutModal.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/events/EventWizardCheckoutModal.tsx) y [`EventQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/EventQuoteView.tsx) para bloquear días llenos o con cupo insuficiente de dispensadores/Muros.
  - Validación server-side estricta al confirmar desde Web/MCP (`!bypassCapacityCheck`), manteniendo **libertad total en Admin** (`isAdmin` → `bypassCapacityCheck: true`).
- **Inicio Admin y Herramienta MCP ([`app/admin/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/page.tsx), [`DashboardClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/DashboardClient.tsx), [`cocktailsMcpServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/cocktailsMcpServer.ts)):**
  - Agregado panel compacto **"Capacidad diaria · Portátiles y Muros"** en `/admin` (con consultor rápido por fecha) sin crear nuevas rutas.
  - Agregada tool MCP `check_event_availability` para que `Pipe` consulte disponibilidad por fecha o rango (máx. 14 días).

### 21-11-2026 — Herramienta MCP `update_event_quote`, Blindajes e Idempotencia MCP

- **Servidor MCP ([`lib/mcp/cocktailsMcpServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/cocktailsMcpServer.ts), [`lib/integrationSchemas.ts`](file:///c:/Webs/cocktailsontap.cl/lib/integrationSchemas.ts), [`lib/services/updateDraftQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/updateDraftQuoteCore.ts), [`lib/services/createQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/createQuoteCore.ts))**:
  - Agregada la tool `update_event_quote` que actualiza cotizaciones de eventos en estado `draft` usando su `token` vía `updateDraftQuoteCore` (recalcula totales Zero Trust en servidor, conserva el mismo enlace `/cotizar/<token>` y evita duplicar borradores, correos Resend o eventos `Lead` en Meta CAPI).
  - Agregada validación estricta `validateEventDispenserAndItems` en `calculate_event_proposal`, `create_event_quote_or_reservation` y `update_event_quote` (`Portátil`: solo `5L/10L` y `≥ 10L`; `Muro`: solo `20L/30L` y `≥ 60L`).
  - Ampliado `IntegrationClientSchema.region` (`max(100)` en lugar de `max(16)` para tolerar nombres completos como *"Región Metropolitana"*), tolerancia en `findComuna` para strings con coma (*"Quilicura, Región Metropolitana"*), alineado `inputSchema` de `create_event_quote_or_reservation` (`firstName` mín. 2, `email` requerido, `drinksPerPerson` desde 0), e incluido `(id:<uuid>)` dentro de `catalogSummary` en `get_catalog_and_delivery` más `variant` en `updateDraftQuoteCore.ts`.
  - **Protección anti-duplicados y menor latencia MCP**: en `createQuoteCore.ts` (`!wantsConfirmNow`), `recordTouchpoint` + `advanceClientStage` (incluyendo Meta CAPI) pasaron a ejecutarse dentro de `after(runBackgroundTasks)` en paralelo con Resend y Google Sync (manteniendo `readMetaBrowserCookies()` síncrono en canal `web`); además `create_event_quote_or_reservation` incluye `findRecentDuplicateEventDraft` (ventana de 120 segundos) para devolver con `deduplicated: true` un borrador idéntico recién creado si un cliente MCP reintenta tras un timeout.

### 21-11-2026 — Autocompletado de Direcciones con Google Places (New) + Modo Manual

- **Configuración y Carga Bajo Demanda ([`lib/config.ts`](file:///c:/Webs/cocktailsontap.cl/lib/config.ts), [`lib/googleMapsLoader.ts`](file:///c:/Webs/cocktailsontap.cl/lib/googleMapsLoader.ts))**:
  - Agregada `GOOGLE_MAPS_API_KEY` (`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`) y loader asíncrono bajo demanda de `google.maps.importLibrary('places')` (`language=es`, `region=CL`).
- **Componente Reutilizable ([`components/ui/AddressAutocomplete.tsx`](file:///c:/Webs/cocktailsontap.cl/components/ui/AddressAutocomplete.tsx))**:
  - Usa `AutocompleteSuggestion.fetchAutocompleteSuggestions` + `AutocompleteSessionToken` + `Place.fetchFields({ fields: ['formattedAddress', 'addressComponents'] })` restringido a Chile (`cl`), priorizando la comuna seleccionada.
  - Al elegir una dirección de Google, extrae calle y número y habilita un sub-campo opcional para **Depto / Casa / Torre / Referencia** (combinado en `client_address`).
  - Incluye botón explícito *"¿No encuentras tu dirección? Escríbela manualmente"* (y vuelta a *"Buscar dirección con Google"*), más fallback automático a modo manual si falta la API Key o falla la carga.
- **Integración en Formularios**:
  - Conectado en [`DirectWizardCheckoutModal.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/direct/DirectWizardCheckoutModal.tsx) (modo minimalista en `/barriles`: oculta Región/Comuna y fecha/Blue Express hasta resolver comuna, autocompleta ambos vía `resolveEligibleComunaFromGoogle` en [`lib/utils.ts`](file:///c:/Webs/cocktailsontap.cl/lib/utils.ts) incluyendo comuna y región en la línea de dirección, reinicia envío/fecha al borrar la dirección o alternar manual ↔ Google, y despliega/oculta selectores manuales según el modo activo).
  - Conectado en [`EventWizardCheckoutModal.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/events/EventWizardCheckoutModal.tsx): al marcar **"Confirmar reserva ahora"** oculta los selectores superiores de Región/Comuna, autocompleta y valida estrictamente las **52 comunas de la Región Metropolitana** (bloqueando direcciones fuera de RM con enlace directo a `/barriles`), y al desmarcar **"Confirmar reserva ahora"** reinicia dirección, comuna, horarios y aceptación de contrato volviendo a la vista de cotización.
  - Conectado en [`EventQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/EventQuoteView.tsx) y [`DirectQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/DirectQuoteView.tsx): mantienen visibles Región y Comuna (ya que los borradores pueden llegar sin dirección), sincronizan ambos al elegir dirección en Google vía `evaluateGoogleEventAddress` / `resolveEligibleComunaFromGoogle`, bloquean direcciones fuera de RM en eventos (sin autoguardarlos ni permitir confirmar, con enlace a `/barriles`), y [`updateDraftQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/updateDraftQuoteCore.ts) valida en servidor que las cotizaciones de eventos solo acepten comunas activas de RM.
  - [`QuoteSummaryTotals.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/QuoteSummaryTotals.tsx) / [`QuoteSummaryProducts.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/QuoteSummaryProducts.tsx) / [`CheckoutCartSection.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/CheckoutCartSection.tsx): muestran `"Ingresa dirección para calcular"` en venta directa o cuando se confirma reserva en `/eventos` sin dirección aún.

### 21-11-2026 — Normalización de Nombres y Correos en Formularios y Servicios

- **Helpers compartidos ([`lib/utils.ts`](file:///c:/Webs/cocktailsontap.cl/lib/utils.ts))**:
  - Agregados `normalizePersonName` (Title Case por palabra respetando tildes/`ñ` en español, colapsando espacios) y `normalizeEmail` (recorte y minúsculas).
- **Wizards, Landing y Cotización Pública**:
  - Aplicada normalización visual en `onBlur` (y en vivo a minúsculas para email en `onChange`) + antes de enviar en [`DirectWizardCheckoutModal.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/direct/DirectWizardCheckoutModal.tsx), [`EventWizardCheckoutModal.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/events/EventWizardCheckoutModal.tsx), [`EventosAdsLanding.tsx`](file:///c:/Webs/cocktailsontap.cl/components/landing/EventosAdsLanding.tsx), [`EventQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/EventQuoteView.tsx) y [`DirectQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/DirectQuoteView.tsx).
- **Respaldo Server-Side**:
  - Reforzada normalización al persistir clientes y cotizaciones en [`quoteService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/quoteService.ts), [`createQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/createQuoteCore.ts), [`confirmQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/confirmQuoteCore.ts) y [`updateDraftQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/updateDraftQuoteCore.ts).

### 21-11-2026 — Control Opcional de Notificaciones Automáticas en `/admin`

- **Creación manual en `/admin/quotes/new` ([`CreateQuoteManualClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/quotes/new/CreateQuoteManualClient.tsx), [`createQuoteAdmin.ts`](file:///c:/Webs/cocktailsontap.cl/app/actions/admin/createQuoteAdmin.ts), [`createQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/createQuoteCore.ts), [`confirmQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/confirmQuoteCore.ts))**:
  - Agregado interruptor **"Notificar al cliente al crear"** (activado por defecto) que controla `skipEmail` y el nuevo flag `skipWhatsapp`. Al desactivarlo, se omite el email y el WhatsApp automático de confirmación (`confirmNow`), manteniendo la sincronización de Calendar y CRM.
- **Cambio de estado a `completed` ([`QuoteDetailClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/quotes/[id]/QuoteDetailClient.tsx), [`page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/quotes/[id]/page.tsx), [`adminActions.ts`](file:///c:/Webs/cocktailsontap.cl/app/actions/admin/adminActions.ts))**:
  - Si `review_mode === 'auto'` y `review_email_sent` es falso, al pulsar `Completada` se abre un modal de confirmación propio con el interruptor **"Enviar correo de reseña al cliente"** (activado por defecto), conectado a `updateQuoteStatus(..., { skipReview })`.
- **Registro de pagos ([`QuoteDetailClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/quotes/[id]/QuoteDetailClient.tsx), [`adminActions.ts`](file:///c:/Webs/cocktailsontap.cl/app/actions/admin/adminActions.ts))**:
  - Agregado interruptor **"Notificar al cliente"** (activado por defecto) dentro del modal **Registrar pago**, conectado a `addQuotePayment(..., { skipNotifications })` para omitir email y WhatsApp cuando se desactiva. Los botones rápidos (*Transferencia total* y *Abono 50%*) mantienen el flujo directo con notificación.

### 21-11-2026 — Variantes / Mezcladores Configurables por Producto (`variant_config` + `quote_items.variant`)

- **Base de datos (`supabase/migrations/20261121000000_product_variants.sql`)**:
  - Agregada columna `products.variant_config` (`jsonb`: `{ label, default, options }`) y `quote_items.variant` (`text`).
  - Preconfigurados los productos de categoría `Combinados` con `"Elige tu bebida"`: `Coca Original` (por defecto), `Coca Zero`, `Sprite` y `Sprite Zero`.
- **Catálogo, Precios Zero Trust y APIs**:
  - `lib/serverData.ts` (`normalizeVariantConfig`), `lib/catalogPricing.ts` (`resolveProductVariant` en `resolveQuoteItemsFromCatalog`), `app/api/v1/catalog/route.ts`, `lib/integrationSchemas.ts`, `lib/integrationMapper.ts` y `lib/mcp/cocktailsMcpServer.ts`.
- **Web, Cotizaciones, WhatsApp, Emails y Calendar**:
  - Selector desplegable compacto en `ProductCard.tsx` (`/barriles`, `/eventos`, `/cotizar/[token]`), `ProductDetailView.tsx` (`/barriles/[slug]`, sincronizado con `cot_direct_selections`), `EventosAdsLanding.tsx` (`/lp/eventos`), `QuoteSummaryProducts.tsx`, `useWizard.ts`, `DirectQuoteView.tsx`, `EventQuoteView.tsx`, `lib/wizardLogic.ts`, `EmailShared.tsx` y `lib/utils.ts` (`formatQuoteItemCalendarLine`).
- **Admin y Recetario (`/admin/products`, `/admin/quotes`, `/admin/recetario`)**:
  - Editor de `variant_config` en `ProductsClient.tsx`, soporte en `CreateQuoteManualClient.tsx`, `QuoteDetailClient.tsx`, `QuoteOperationalSummary.tsx` y `adminActions.ts`.
  - `lib/services/productionService.ts` (`aggregateFromQuotes` + `scaleProduction`) separa los litros por variante y desglosa el insumo de categoría `Bebida` por variante elegida en listas de producción/compras.

### 21-11-2026 — Alineación de Señales Meta Pixel/CAPI en Eventos y Limpieza MCP

- **Consistencia Pixel vs CAPI en confirmación inmediata ([`EventQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/EventQuoteView.tsx))**:
  - Actualizado `isConfirmedParam` para aceptar tanto `?confirmed=true` como `?confirmed=1` (emitido por [`EventWizardShell.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/events/EventWizardShell.tsx)).
  - En el `useEffect` de primera vista (`isNew`), si `quote.status === 'confirmed'`, el navegador ahora dispara **`Purchase`** (`purchase_${token}`) en lugar de `Lead`, quedando 1:1 con la señal CAPI server-side de [`confirmQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/confirmQuoteCore.ts).
- **Advanced Matching en `/lp/eventos` ([`EventosAdsLanding.tsx`](file:///c:/Webs/cocktailsontap.cl/components/landing/EventosAdsLanding.tsx))**:
  - Agregado `quotePixelUserData(...)` (`em`, `ph`, `fn`, `ln`, `ct`) y `order_id` al disparo de Pixel `Lead` (`lead_${token}`).
- **Alineación a reglas vigentes ([`EventWizardShell.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/events/EventWizardShell.tsx) y [`cocktailsMcpServer.ts`](file:///c:/Webs/cocktailsontap.cl/lib/mcp/cocktailsMcpServer.ts))**:
  - Reemplazado el umbral de respaldo `>= 40` por `MURO_MIN_LITERS` (`60L`) en `handleNextFromProposal`.
  - Actualizado el mensaje de comuna no encontrada en `get_catalog_and_delivery` eliminando la mención obsoleta a `"Otra"`.

### 19-11-2026 — Auto-guardado Inmediato y Edición Completa en Cotizaciones Borrador (`/cotizar/[token]`)

- **Persistencia automática Zero Trust para borradores (`updateDraftQuote.ts` y `updateDraftQuoteCore.ts`)**:
  - Creados el Server Action [`app/actions/updateDraftQuote.ts`](file:///c:/Webs/cocktailsontap.cl/app/actions/updateDraftQuote.ts) (con rate limit dedicado de 120 req/10 min por IP) y el servicio de dominio [`lib/services/updateDraftQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/updateDraftQuoteCore.ts) respaldado por `UpdateDraftQuoteSchema` en [`lib/types.ts`](file:///c:/Webs/cocktailsontap.cl/lib/types.ts).
  - **Seguridad y Zero Trust Financials**: bloquea estrictamente actualizaciones si `quotes.status !== 'draft'`, recalcula precios/totales en servidor contra `product_prices` vía `resolveQuoteItemsFromCatalog` y `calculateSummaryData`, preserva ítems personalizados fijados por admin (`product_id: null`) sin permitir alteración de precios, mantiene `manual_discount` y `shipping_label` (`"Por Pagar"`), y sincroniza `quote_items` por diferencia (preservando UUIDs).
  - **Salvaguarda de carrito vacío**: solo guarda cuando existe al menos 1 producto en la cotización (mostrando aviso al cliente si deja el carrito vacío temporalmente).
  - **Sin efectos secundarios intrusivos**: el autoguardado de `draft` no envía emails, WhatsApp, Calendar ni CAPI ni muta `clients`; invalida caché vía `revalidatePath` en `/cotizar/[token]` y `/admin/quotes/[id]`.
- **Edición completa de datos y productos con autoguardado en vista pública ([`EventQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/EventQuoteView.tsx) y [`DirectQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/DirectQuoteView.tsx))**:
  - Creados el hook [`hooks/useDraftQuoteAutoSave.ts`](file:///c:/Webs/cocktailsontap.cl/hooks/useDraftQuoteAutoSave.ts) (cola secuencial sin condiciones de carrera, guardado inmediato en ~300 ms para productos/selectores/dispensador, debounce de ~700 ms + `onBlur` para texto libre, y `flushNow()` previo a confirmar) y el indicador visual [`components/quote/DraftSaveBadge.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/DraftSaveBadge.tsx).
  - Habilitada la edición de **Nombre, Apellido y Email** (además de celular, ubicación, dirección, fecha, horario, retiro, temática, invitados, comentarios, productos y dispensador) y propagada también en `ConfirmQuoteSchema` / [`confirmQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/confirmQuoteCore.ts) y [`lib/fpixel.ts`](file:///c:/Webs/cocktailsontap.cl/lib/fpixel.ts).
  - Corregida la validación cliente de `canHaveMuro` en [`EventQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/EventQuoteView.tsx) a la regla vigente (`MURO_MIN_LITERS = 60` y `MURO_COMPATIBLE_SIZES = [20, 30]`) y evitado el cambio forzado de Muro a Portátil cuando el volumen baja temporalmente al intercambiar barriles.

### 13-11-2026 — Simplificación de Retiro de Eventos (Día Siguiente por Defecto 12:00 a 14:00 hrs)

- **Eliminación de selección de rango horario para clientes (`EventWizardCheckoutModal.tsx` y `EventQuoteView.tsx`)**:
  - En el modal de reserva del wizard `/eventos` y en la confirmación de cotizaciones borrador en `/cotizar/[token]`, el cliente ahora solo debe seleccionar entre **"Mismo día"** o **"Día siguiente"**.
  - Se eliminó el selector desplegable de rangos horarios para el día siguiente. Al seleccionar "Día siguiente", se fija automáticamente el estándar **`12:00 a 14:00`** (`EVENT_DEFAULT_NEXT_DAY_PICKUP_TIME` en `lib/wizardLogic.ts`).
  - Estado inicial obligatorio en "Seleccionar..." con validación estricta en el formulario (permite deseleccionar).
  - Al seleccionar "Mismo día", se informa al cliente que se coordinará el mejor horario con él durante el evento (Todo el día en Google Calendar).
  - En `/cotizar/[token]` se eliminó el campo contiguo de Horario Retiro, presentando el texto descriptivo directamente bajo la selección.
- **Consistencia en Google Calendar y Backend (`createQuoteCore.ts`, `confirmQuoteCore.ts`, `confirmNowValidation.ts`)**:
  - Validaciones y capas de creación asignan `12:00 a 14:00` por defecto si es día siguiente.
  - En Google Calendar, `CALENDAR_RETIRO_ID` recibe el bloque 12:00–14:00 hrs automáticamente o Todo el día si es misma fecha.
- **Flexibilidad Administrativa Intacta**:
  - En el dashboard admin (`/admin/quotes/new?type=event` y `/admin/quotes/[id]`), los administradores mantienen la capacidad de configurar o editar cualquier rango horario manual o seleccionar "Todo el día" según sea necesario.

### 09-11-2026 — Mensajes Preformateados de WhatsApp Enriquecidos (Eventos y Barriles)

- **Actualización de `buildWhatsAppMessage` y `buildWhatsAppMessageFromQuote` (`lib/wizardLogic.ts`)**:
  - **Identificación limpia sin etiquetas**: Datos de contacto directos al inicio (`Felipe Ramírez`, `+56 9 1234 5678`, `correo@...`) sin prefijos como `Nombre:` ni `Teléfono:`.
  - **Títulos contextualizados**:
    - `*COTIZACIÓN EVENTO*` (cotizaciones de eventos en borrador).
    - `*RESERVA EVENTO CONFIRMADA*` (reservas de eventos confirmadas con dirección y retiro).
    - `*PEDIDO BARRIL DESECHABLE*` (pedidos de barriles desechables en venta directa).
  - **Detalles de entrega y eventos**:
    - **Eventos**: Fecha y hora de inicio, dirección/comuna completa formateada con `formatQuoteAddress`, horario de retiro si aplica, temática e invitados, y formato de dispensador.
    - **Barriles (Venta Directa)**: Soporte nativo para estimación de Blue Express a regiones (`quote.delivery_estimate_label` o `state.deliveryEstimate.deliveryEstimateLabel`) mostrando `📦 Llegada estimada: [Rango] (Blue Express)` o fecha de entrega agendada en Santiago (`📅 Fecha de entrega: [Fecha]`), junto con dirección y comuna.
  - **Productos y Desglose**: Viñetas con cantidades y tamaños, subtotales, costo de despacho/traslados, costo de instalación (si aplica) y total general, junto con el enlace permanente de la cotización/reserva en `cocktailsontap.cl/cotizar/[token]`.

### 09-11-2026 — Desacoplamiento de Despachos en /barriles (Días Hábiles, Blue Express y Google Calendar)

- **Cálculo de Días Hábiles en Producción (`lib/businessDays.ts` y `lib/shippingMethods.ts`)**:
  - Los días de anticipación configurados en el Admin (`minOffsetDays`) ahora se calculan estrictamente como **días hábiles (Lunes a Viernes)**, omitiendo sábados y domingos (`getProductionReadyDate`).
  - Ejemplo: si la compra se realiza un domingo y la producción es de 2 días hábiles, el producto queda listo para despacho o reparto el día miércoles.
- **Separación de Experiencia de Entrega en Checkout (`DirectWizardCheckoutModal.tsx`)**:
  - **Santiago (Reparto Propio)**: Conserva el selector interactivo de fechas (`ShippingDatePicker`), iniciando su disponibilidad a partir del día hábil posterior a la producción.
  - **Regiones (Blue Express)**: Se eliminó el selector manual de fecha. El cliente visualiza una tarjeta informativa limpia de e-commerce con el plazo estimado (`4–5 días hábiles`), el rango de llegada (`Llegada: DD al DD de Mes`) y el detalle de producción + transporte a su destino.
- **Base de Datos y Persistencia de Rangos (`quotes` y `quoteService.ts`)**:
  - Creada migración `supabase/migrations/20261109000000_quote_delivery_estimates.sql` con columnas retrocompatibles: `dispatch_estimated_date`, `delivery_estimate_min`, `delivery_estimate_max`, `delivery_estimate_label` y `delivery_estimate_days`.
- **Google Calendar para Venta Directa (`googleSyncService.ts`)**:
  - **Fecha de Despacho Operativa**: Para Blue Express, el evento en `CALENDAR_DESECHABLE_ID` se agenda en `dispatch_estimated_date` (el día hábil después de producción, ej. el miércoles), representando la fecha física en que el taller entrega los bultos al courier. Para reparto propio, se mantiene la fecha elegida por el cliente.
  - **Supresión Total de Notificaciones**: En todas las ventas directas (`isDirectSale`), se eliminó al cliente de `attendees` (`attendees: []`), evitando que Google Calendar envíe correos o invitaciones de calendario a los compradores de barriles.
- **Coherencia en Comunicaciones (Emails y Comprobante Web)**:
  - En correos (`DirectSaleEmail.tsx`, `ConfirmationEmail.tsx`, `EmailShared.tsx`) y en la vista con token único (`DirectQuoteView.tsx`, `QuoteSummaryReservation.tsx`), los pedidos de Blue Express muestran la ventana de entrega estimada (*"Llegada estimada: 01 al 05 de Noviembre (vía Blue Express)"*), manteniendo perfecta coherencia con lo visto en el checkout.
  - En el panel de administración (`QuoteOperationalSummary.tsx` y `CreateQuoteManualClient.tsx`), se presenta el desglose claro entre la fecha de despacho en taller y la ventana de llegada del cliente.
- **Alineación de Textos en Panel Admin de Cobertura (`ShippingMethodsCards.tsx` en `/admin/settings?tab=cobertura`)**:
  - Reemplazados todos los textos y sufijos de *"días corridos"* por **"días hábiles"** en Transporte Propio, Eventos y Blue Express.
  - Actualizados los labels a *"Tiempo de producción / preparación (días hábiles)"* y los textos de ayuda explicativos de anticipación.
- **Gestión Editable de Tiempos de Tránsito Courier Blue Express (`ShippingMethodsCards.tsx` y `site_settings`)**:
  - Incorporada tarjeta interactiva en `/admin/settings?tab=cobertura` para configurar los días hábiles de transporte courier por zona (`misma_zona`, `centro`, `extremo`) con rangos `minDays` y `maxDays`.
  - Persistencia en `site_settings` bajo la clave `blue_express_transit_days` a través del Server Action `saveBlueExpressTransitDays`.
  - Servido a través de `fetchAllProductData` en caché y consumido dinámicamente en el checkout modal y en el core de cotizaciones/ventas directas (`getBlueExpressTransitDays(zone, transitMatrix)`).

### 01-11-2026 — Unificación de CTA Único Oficial y Email Obligatorio en `/lp/eventos`

- **Email Obligatorio y Calidad Máxima de Matching Meta (CAPI + Pixel)**:
  - En el formulario de `#bar-studio` ([`EventosAdsLanding.tsx`](file:///c:/Webs/cocktailsontap.cl/components/landing/EventosAdsLanding.tsx)), el campo `email` pasó a ser 100% obligatorio junto con Nombre, Apellido, Celular, Comuna y Fecha.
  - Esto garantiza que toda cotización generada despache a Meta Ads (tanto por servidor CAPI como por navegador) los identificadores `em` + `ph` hasheados en SHA-256 para lograr un Match Quality óptimo.
- **Unificación de CTA en Botón Único y Redirección a Cotización Nativa**:
  - Reemplazado el bloque de doble botón (WhatsApp vs Email) por un único botón principal: **"Generar Cotización Oficial"**.
  - El formulario procesa la cotización vía `createQuote` (generando registro CRM, congelando precios, enviando email por Resend y evento CAPI `Lead`), dispara el Pixel `Lead` con deduplicación `lead_{token}`, y redirige de inmediato a la vista oficial `/cotizar/${token}?new=true`.
  - En la vista de cotización, el cliente recibe el mensaje de confirmación en pantalla, tiene su respaldo en el correo y dispone del botón prominente de WhatsApp para continuar la conversación con el mensaje preformateado y su link oficial, resolviendo la fuga en frío que ocurría en PC cuando el usuario no tenía WhatsApp instalado.

### 01-11-2026 — Corrección y Limpieza de Cotizador Móvil, Regla Oficial de Tragos y Vaciado de Carta en `/lp/eventos`

- **Cotizador Limpio desde Cero e Inicio sin Barra Inferior Móvil ([`EventosAdsLanding.tsx`](file:///c:/Webs/cocktailsontap.cl/components/landing/EventosAdsLanding.tsx))**:
  - Eliminada la barra inferior flotante móvil (`fixed bottom-0`) que precargaba por defecto 60 invitados y 200 copas. La tarjeta superior adherente es suficiente para monitorear el precio en pantallas pequeñas.
  - El cotizador ahora inicia en **0 invitados** (estado completamente limpio). Los presets numéricos del Paso 1 aparecen deseleccionados y las selecciones automáticas no se generan hasta que el usuario elija su cantidad de invitados.
  - Si el usuario navega desde los botones rápidos del Hero (ej: 30, 50, 80, 100, 150), se preconfigura esa cantidad y se hace scroll directo a `#bar-studio`.
- **Soporte de Vaciado y Borrado Completo de Cócteles en Paso 3**:
  - Resuelto el problema donde al eliminar todos los cócteles de la barra el sistema volvía a cargar la lista recomendada por defecto.
  - Se desacopló el estado de edición manual usando `manualSelections: WizardSelection[] | null` (donde `null` indica uso de sugerencias automáticas y `[]` indica que el usuario eliminó todos los cócteles manualmente).
  - Al vaciar la barra, se preserva la lista en 0 mostrando el mensaje amigable de barra vacía y permitiendo restaurar la sugerencia mediante el botón *"Sugeridos"*.
- **Regla Oficial del Wizard para Cálculo de Tragos y Litros**:
  - El cálculo de necesidad de consumo ahora adopta exactamente la regla oficial de [`calculateLiveQuoterSuggestion`](file:///c:/Webs/cocktailsontap.cl/lib/wizardLogic.ts):
    `targetDrinksNeeded = guests * drinksPerPerson` (ej: 60 inv. × 3 tr/p = 180 cócteles; 36L exactos → 40L recomendados en barriles).
  - La meta en litros sugeridos y el feedback dinámico comparan contra `calculateLiveQuoterSuggestion(guests, drinksPerPerson)`, reflejando en tiempo real tanto las copas exactas necesarias como la cobertura en barriles sugerida.
  - Se agregó salvaguarda en `calculateSmartConfig` y `calculateEstimatedProposal` en [`lib/wizardLogic.ts`](file:///c:/Webs/cocktailsontap.cl/lib/wizardLogic.ts) para retornar ceros limpios cuando `guests <= 0`.

### 01-11-2026 — Migración de Señal de Cotización de Eventos a 'Lead' en Meta Ads (Pixel + CAPI)

- **Alineación con el Embudo Real de Eventos**:
  - Reemplazado el evento `InitiateCheckout` por el evento estándar nativo **`Lead`** (Cliente Potencial) para toda cotización de evento creada en web, landing (`#bar-studio` en `/lp/eventos`), wizard y admin.
  - El modelo de eventos es de venta asistida/prospecto calificado: el usuario deja sus datos completos para cotizar, por lo que optimizar hacia `Lead` entrena el algoritmo de Meta con personas con intención real de contactar y ser cerradas.
  - Al confirmarse la reserva (abono del 50%), el sistema continúa despachando **`Purchase`** con el valor real y deduplicación exacta.
- **Deduplicación 1:1 Pixel Browser + Server-Side CAPI**:
  - Tanto en frontend (`EventosAdsLanding.tsx` y `EventQuoteView.tsx`) como en backend (`clientLifecycleService.ts` vía `advanceClientStage`), el `event_id` se unificó bajo el formato determinista **`lead_{quoteToken}`**.
  - `metaCapiService.ts`: Agregado `'Lead'` al tipo `MetaCapiEventName` y actualizado el mapeo de metadata comercial y Advanced Matching.

### 01-11-2026 — Refactorización Espaciosa y 100% Texto de "Configura tu Barra en 30 Segundos" (`#bar-studio`) en `/lp/eventos`

- **Espacio amplio y modular ([`EventosAdsLanding.tsx`](file:///c:/Webs/cocktailsontap.cl/components/landing/EventosAdsLanding.tsx))**:
  - Contenedor expandido de `max-w-6xl` a `max-w-7xl` para dar respiro visual tanto a la columna de configuración como al ticket de cotización.
  - La columna izquierda fue dividida en 3 tarjetas independientes y ordenadas (*Paso 1: Invitados y Ritmo de Consumo*, *Paso 2: Estación de Coctelería*, *Paso 3: Carta de Cócteles de tu Barra*), eliminando la sensación de hacinamiento y cajones colapsados en 288px.
- **Eliminación total de fotos diminutas en favor de diseño 100% texto con ingredientes directos**:
  - Removidas todas las imágenes de cócteles comprimidas (36px) que eran ilegibles en móvil.
  - La selección de variedades ahora es 100% textual, limpia y directa: nombre del cóctel en tipografía destacada, badge de categoría (*Cóctel Clásico*, *Combinado*, *Sin Alcohol 0.0%*), graduación alcohólica (ABV) y la **lista concisa de ingredientes** (`info.ingredients`) en lugar de textos largos comerciales.
  - El buscador en vivo ahora indexa también los ingredientes (ej: buscar *"menta"*, *"maracuyá"*, *"canela"*, *"ron"*, *"cachaça"*).
- **Recomendación por defecto basada en Cócteles Clásicos más económicos**:
  - `topSellers` ahora filtra exclusivamente la categoría `Cocktails` y prioriza en orden estricto las opciones más económicas y de alta rotación: **Mojito Tradicional, Sangría, Caipiriña, Mojito Sabores (Maracuyá/Frambuesa/Mango), Pisco Sour Clásico, Gin and Tonic**, completando con los demás clásicos en orden ascendente de precio.
  - Esto garantiza que la cotización inicial por defecto sea mucho más accesible, competitiva y alineada a las preferencias reales del cliente.
- **Medidor en vivo de balance de litros y cobertura**:
  - Barra de progreso que compara en tiempo real el volumen configurado (`summaryData.totalLiters`) contra la meta calculada (`proposal.liters`) y el mínimo exigido según dispensador (Portátil 10L, Muro 60L).
  - Feedback dinámico con alertas por déficit de mínimo, sugerencia de litros faltantes para cubrir todo el evento o confirmación de balance óptimo.
- **Lista de barra activa con controles directos**:
  - Vista limpia de los cócteles actualmente en la barra con su rendimiento en copas (`10L = ~50 copas`), controles `[-]` / `[+]` directos y botón de eliminación rápida (`X`) sin tener que abrir el catálogo completo.
- **Explorador completo de variedades con filtros y buscador en vivo**:
  - Pestañas de filtrado por categoría (*Todos*, *Cócteles*, *Combinados*, *Sin Alcohol*) con conteo dinámico.
  - Buscador textual interactivo (por nombre, ingredientes o licor) con limpieza rápida (`X`).
  - Grilla responsiva de 2 columnas con tarjetas de texto, selectores de formato compatibles (5L/10L para Portátil, 20L/30L para Muro) y resaltado visual dorado inmediato cuando la cantidad es mayor a cero.
- **Ticket de cotización con desglose ítem por ítem en tiempo real**:
  - La tarjeta flotante/adherente (`#studio-checkout-card`) ahora incluye la lista desglosada de los barriles seleccionados (`2x 10L Pisco Sour Catedral (100 copas)...`), reflejando al instante cada ajuste realizado en la barra.

### 01-11-2026 — Arquitectura Narrativa Post-Clic (Texto ↔ Video Nativo) en `/lp/eventos` y Desbloqueo LAN `next dev`

- **Eliminación de pestañas e `<iframe>` de Instagram en favor de narrativa progresiva ([`EventosAdsLanding.tsx`](file:///c:/Webs/cocktailsontap.cl/components/landing/EventosAdsLanding.tsx))**:
  - Removido el selector de pestañas y el embed externo de Instagram (cero fuga de clics pagados y limpieza de `https://www.instagram.com` en CSP de [`vercel.json`](file:///c:/Webs/cocktailsontap.cl/vercel.json)).
  - **Ritmo móvil Texto → Video 1 → Valor/Acción en Hero**: en pantallas móviles, tras el titular y gancho inicial aparece de inmediato [`video_lp_cot.mp4`](file:///c:/Webs/cocktailsontap.cl/public/assets/video_lp_cot.mp4) (evento real de día y noche en `9:16`), seguido de la ecuación de valor (`$0` en extras) y los botones rápidos de invitados (`30–150`); en escritorio mantiene el split asimétrico `7/5` sin duplicar DOM.
  - **Sección 3 (`#como-funciona-video`) rediseñada con Video Explicativo + Línea de Tiempo Operativa**: integra [`video_lp_como_funciona.mp4`](file:///c:/Webs/cocktailsontap.cl/public/assets/video_lp_como_funciona.mp4) acompañado de las 3 etapas del servicio (*01 Horas antes: montaje completo*, *02 Durante la fiesta: autoservicio en 5 seg sin cobro por hora*, *03 Al día siguiente: retiro sin lavar*), seguido de los 4 pasos en barra y el bento de formatos.
- **Reproductor vertical propio estilo Reels ([`LandingReelPlayer.tsx`](file:///c:/Webs/cocktailsontap.cl/components/landing/LandingReelPlayer.tsx))**:
  - Portadas livianas en WebP `405x720` (`9:16` real: [`video_lp_cot_poster.webp`](file:///c:/Webs/cocktailsontap.cl/public/assets/video_lp_cot_poster.webp) y [`video_lp_como_funciona_poster.webp`](file:///c:/Webs/cocktailsontap.cl/public/assets/video_lp_como_funciona_poster.webp)), barra de progreso superior tipo *Stories*, controles fuera del área central/inferior para no tapar los subtítulos quemados del video explicativo, reinicio automático desde `0:00` al activar audio por primera vez, exclusión mutua de sonido entre videos (`cot:reel-unmute`), pausa automática fuera de pantalla, respeto a `prefers-reduced-motion` y carga diferida (`loading="lazy"` + fallback `IntersectionObserver`) para no descargar los `20,8 MB` del segundo video en la carga inicial.
- **Desarrollo en red local (`npm run dev`)**: configurado `allowedDevOrigins` dinámico en [`next.config.ts`](file:///c:/Webs/cocktailsontap.cl/next.config.ts) para permitir pruebas móviles por IP Wi-Fi en Next.js `16.4.2`.

### 30-10-2026 — Optimización CRO Mobile-First y Carrusel de Cócteles Clásicos en `/lp/eventos`

- **Nuevo Mensaje Comercial y Hero Responsivo ([`EventosAdsLanding.tsx`](file:///c:/Webs/cocktailsontap.cl/components/landing/EventosAdsLanding.tsx))**:
  - Titular reemplazado por *«Los mejores cócteles, listos para servir. Tu evento, a otro nivel.»* con énfasis en degradado dorado/ámbar y saltos de línea equilibrados en móvil y escritorio.
  - Selector rápido de invitados (`30, 50, 80, 100, 150`) dispuesto en una única fila simétrica de 5 columnas también en móvil, eliminando saltos asimétricos y reduciendo altura vertical sobre el pliegue.
- **Carrusel Protagonista de Cócteles Clásicos (`Cocktails`)**:
  - Reemplazada la grilla de miniaturas (`80px`) por un carrusel horizontal táctil (`snap-x snap-mandatory`) con controles de navegación en escritorio, ubicado estratégicamente justo después del Hero.
  - Muestra los **13 cócteles activos de la categoría `Cocktails`** con fotografías cuadradas a tamaño completo (`aspect-square`, `226px–266px`, sin repetir títulos ya impresos en el arte oficial) acompañadas únicamente de la descripción breve de ingredientes reales y puente directo al cotizador.
- **Optimización Integral de Conversión Móvil (Tráfico Meta Ads / Instagram WebView)**:
  - **4 Pasos Autoservicio**: compactados en móvil en grilla `2x2` (`grid-cols-2 lg:grid-cols-4`), reduciendo más de 700px de scroll vertical innecesario.
  - **Visibilidad continua de precio en `Bar Studio`**: incorporada tarjeta resumen en vivo en móvil (`lg:hidden`) al inicio del configurador y ajustado el `IntersectionObserver` del `Sticky Bottom Bar` para ocultarse recién al llegar al formulario final (`#studio-checkout-card`), evitando que el precio desaparezca mientras el usuario ajusta invitados o sabores.
  - **Formulario Semántico `<form>` Anti-Zoom iOS & Autofill**: controles con `text-base sm:text-sm` (`16px` en móvil para evitar el auto-zoom forzado de Safari iOS / Instagram), asociación explícita `label`/`id`/`name`, atributos `autoComplete` (`given-name`, `family-name`, `tel`, `email`), placeholder nativo en [`PhoneInput`](file:///c:/Webs/cocktailsontap.cl/components/ui/PhoneInput.tsx) e input condicional para celebración `"Otro"`.
  - **Prueba Social y Cierre**: reseñas de Google Maps deslizables horizontalmente en móvil + bloque compacto de 4 preguntas frecuentes con acordeón nativo `<details name="eventos-faq">` y CTA final.

### 30-10-2026 — Deep Linking Nativo a Instagram para Códigos QR (`/qr` y `/qr/activacion`)

- **Reemplazo de redirecciones HTTP estáticas por puente inteligente de Deep Linking**:
  - Eliminadas las redirecciones estáticas `307`/`308` de `/qr/activacion` y `/qr` en [`vercel.json`](file:///c:/Webs/cocktailsontap.cl/vercel.json), ya que los navegadores móviles (iOS Safari / Android Chrome) suprimen Universal Links y App Links al recibir redirecciones HTTP `3xx` cross-domain desde escaneos de cámara.
  - Creadas rutas dinámicas Server Component [`app/qr/activacion/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/qr/activacion/page.tsx) y [`app/qr/page.tsx`](file:///c:/Webs/cocktailsontap.cl/app/qr/page.tsx) (`dynamic = 'force-dynamic'`, `noindex, nofollow`).
  - **Enrutamiento por `User-Agent` ([`lib/instagramDeepLink.ts`](file:///c:/Webs/cocktailsontap.cl/lib/instagramDeepLink.ts))**:
    - **Desktop, bots de previsualización (WhatsApp/Meta) y navegador interno de Instagram**: redirección inmediata en servidor (`HTTP 307`) hacia la URL web de Instagram sin pantalla intermedia.
    - **iOS**: conversión determinista (`BigInt`) del shortcode del Reel (`DfIICbCANvA` → `4019498018263849920`) para invocar `instagram://media?id=...` en `/qr/activacion` y `instagram://user?username=cocktailsontap.chile` en `/qr`.
    - **Android**: construcción de `intent://...#Intent;package=com.instagram.android;scheme=https;S.browser_fallback_url=...;end` para abrir directamente el Reel o perfil en la app oficial con fallback seguro a web si no está instalada.
  - **UI de respaldo ultraligera ([`InstagramDeepLinkBridge.tsx`](file:///c:/Webs/cocktailsontap.cl/components/shared/InstagramDeepLinkBridge.tsx))**: dispara la apertura automática al montar y presenta de inmediato un botón `<a href>` con gesto directo del usuario + enlace secundario al navegador web. Ocultados [`Navbar.tsx`](file:///c:/Webs/cocktailsontap.cl/components/shared/Navbar.tsx) y [`Footer.tsx`](file:///c:/Webs/cocktailsontap.cl/components/shared/Footer.tsx) en `/qr*`.
  - Constantes centralizadas en [`lib/config.ts`](file:///c:/Webs/cocktailsontap.cl/lib/config.ts) (`INSTAGRAM_USERNAME`, `INSTAGRAM_PROFILE_URL`, `QR_ACTIVACION_REEL_SHORTCODE`, `QR_ACTIVACION_REEL_URL`).

### 25-10-2026 — Soporte para Ítems/Productos Personalizados (Custom Items) en Cotizaciones Admin

- **Capacidad Admin para Ítems Personalizados (`admin/quotes/`)**:
  - Habilitada la creación y edición de productos/servicios personalizados (solo para administradores) con nombre, valor unitario en CLP, cantidad y formato/unidad (por defecto *"Servicio"*, editable).
  - Disponible tanto en la **edición de cotizaciones existentes** ([`QuoteOperationalSummary.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/quotes/%5Bid%5D/QuoteOperationalSummary.tsx) / [`QuoteDetailClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/quotes/%5Bid%5D/QuoteDetailClient.tsx)) como en la **creación de cotizaciones manuales** ([`CreateQuoteManualClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/quotes/new/CreateQuoteManualClient.tsx)).
  - **Edición directa de cantidad manual**: En [`CreateQuoteManualClient.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/quotes/new/CreateQuoteManualClient.tsx), el selector de cantidad ahora es un input numérico editable directamente (pudiendo escribir 300 de inmediato para vasos, insumos o extras) conservando además los botones `+` y `-` para ajustes rápidos.
- **Base de Datos & Esquema (`quote_items`)**:
  - Utiliza `product_id: null` en `quote_items`, guardando el nombre personalizado en `product_name`, formato en `size`, y `size_value = 0` para no inflar los litros de cóctel de eventos.
  - Soporte robusto de inserciones/upserts con asignación de UUID en [`adminActions.ts`](file:///c:/Webs/cocktailsontap.cl/app/actions/admin/adminActions.ts) (`updateQuoteItemsAdmin`).
- **Seguridad y Zero Trust en Confirmación Pública**:
  - [`ConfirmQuoteSchema`](file:///c:/Webs/cocktailsontap.cl/lib/types.ts): actualizado para permitir `product_id: z.string().nullable().optional()`.
  - [`confirmQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/confirmQuoteCore.ts): separa líneas de catálogo (recalculadas contra DB) y líneas custom preexistentes en la cotización, preservando estrictamente el precio fijado por el admin e impidiendo que el cliente inyecte o altere valores. Resuelto bug de inserción en lote en Supabase donde la presencia dispar de la clave `id` en ítems custom provocaba violación de `NOT NULL` en ítems de catálogo; ahora `insertPayload` mapea campos homogéneamente omitiendo `id` para delegar la generación a PostgreSQL (`gen_random_uuid()`).
  - [`EventQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/EventQuoteView.tsx) / [`DirectQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/DirectQuoteView.tsx): eliminado helper local legado `getSizeLiters` que retornaba 10L por defecto al no encontrar "30L/20L/10L/5L", lo que provocaba que ítems custom de servicio con cantidad 2 sumaran 20L espurios. Ahora utiliza la función canónica de [`wizardLogic.ts`](file:///c:/Webs/cocktailsontap.cl/lib/wizardLogic.ts) que retorna 0L si no es formato de litros.
  - [`createQuoteCore.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/createQuoteCore.ts): flexibilizado chequeo de `hasMainProduct` cuando `isAdmin: true`.
- **Compatibilidad 360° Verificada**:
  - Emails Resend ([`QuoteEmail.tsx`](file:///c:/Webs/cocktailsontap.cl/components/emails/QuoteEmail.tsx), [`ConfirmationEmail.tsx`](file:///c:/Webs/cocktailsontap.cl/components/emails/ConfirmationEmail.tsx)), Google Calendar ([`googleSyncService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/googleSyncService.ts)), Recetario/Producción ([`productionService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/productionService.ts)), y Meta CAPI/Pixel ([`metaCapiService.ts`](file:///c:/Webs/cocktailsontap.cl/lib/services/metaCapiService.ts)) operan sin advertencias ni regresiones.

### 22-10-2026 — Desactivación de opción "Otra" en comunas de RM y limpieza de flujo

- **Base de datos (`comunas`)**:
  - Desactivada la comuna sintética `"Otra"` en Región Metropolitana (`is_active = false` en `comunas` id `fcb5f2aa-8806-4d70-ae38-dda99b6de556`).
  - Solo quedan activas las 52 comunas oficiales y reales de las 6 provincias de la RM (Santiago, Chacabuco, Cordillera, Maipo, Melipilla, Talagante).
- **Compatibilidad histórica garantizada**:
  - 33 cotizaciones históricas que utilizaron `"Otra"` y `comuna_other` mantienen su display intacto (`resolveComunaDisplay`), mostrando sus nombres reales (*"Papudo"*, *"Viña del Mar"*, *"Talca"*, etc.).
  - En la edición de cotizaciones del admin ([`QuoteOperationalSummary.tsx`](file:///c:/Webs/cocktailsontap.cl/app/admin/quotes/%5Bid%5D/QuoteOperationalSummary.tsx)), si se edita una cotización histórica con `comuna_name = 'Otra'`, se presenta como opción histórica sin romper el selector ni borrar datos.
- **Frontend y Wizards**:
  - [`RegionComunaFields.tsx`](file:///c:/Webs/cocktailsontap.cl/components/ui/RegionComunaFields.tsx): eliminado el input condicional "Especificar Comuna" y la etiqueta artificial "Otra / No está en la lista".
  - Removidas validaciones de `otherComuna` en modales de checkout ([`EventWizardCheckoutModal.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/events/EventWizardCheckoutModal.tsx), [`DirectWizardCheckoutModal.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/direct/DirectWizardCheckoutModal.tsx), [`EventosAdsLanding.tsx`](file:///c:/Webs/cocktailsontap.cl/components/landing/EventosAdsLanding.tsx), [`DirectQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/DirectQuoteView.tsx), [`EventQuoteView.tsx`](file:///c:/Webs/cocktailsontap.cl/components/quote/EventQuoteView.tsx)).
- **Validaciones & Lógica de Servidor**:
  - Limpiadas validaciones Zod en [`lib/types.ts`](file:///c:/Webs/cocktailsontap.cl/lib/types.ts) y helpers en [`lib/confirmNowValidation.ts`](file:///c:/Webs/cocktailsontap.cl/lib/confirmNowValidation.ts).
  - Limpiado el ordenamiento artificial de "Otra" en [`lib/serverData.ts`](file:///c:/Webs/cocktailsontap.cl/lib/serverData.ts) y [`lib/geo.ts`](file:///c:/Webs/cocktailsontap.cl/lib/geo.ts).
  - Limpiada la agrupación de provincia artificial "Otra" en [`CoverageSettings.tsx`](file:///c:/Webs/cocktailsontap.cl/components/admin/CoverageSettings.tsx).
  - Actualizados `README.md` y [`.agents/rules/rules.md`](file:///c:/Webs/cocktailsontap.cl/.agents/rules/rules.md).

### 21-10-2026 — Actualización Regla Muro de Coctelería a 60L y Pedidos Mínimos en Ficha Informativa (Paso 3)

- **Regla de negocio `MURO_MIN_LITERS = 60`**:
  - Actualizado el umbral mínimo del Muro de Coctelería de 40L a **60 Litros** (`MURO_MIN_LITERS = 60` en [`lib/config.ts`](file:///c:/Webs/cocktailsontap.cl/lib/config.ts)).
  - La recomendación automática de dispensador en base a volumen ahora sugiere Muro a partir de 60L (antes 40L).
  - Validaciones de servidor y cliente actualizadas (Zero Trust: confirmación, catálogo, checkout y cálculo de cotización aplican 60L para Muro y 10L para Portátil).
- **Ficha informativa y tarjetas en Paso 3 ([`components/wizard/events/EventStepProposal.tsx`](file:///c:/Webs/cocktailsontap.cl/components/wizard/events/EventStepProposal.tsx))**:
  - **Tarjetas principales**: incorporado badge visible de pedido mínimo en cada formato (`Pedido mín. 10L` en Portátil, `Pedido mín. 60L` en Muro) junto al formato de barriles compatibles.
  - **Ficha informativa modal ("Ver fotos y detalles")**: agregada cuadrícula comparativa destacando explícitamente el **Pedido Mínimo** (`Desde 10L / 50 cócteles` vs `Desde 60L / 300 cócteles`), formatos compatibles y costo de instalación.
  - **Modal de inclusiones**: especificado el mínimo correspondiente para cada dispensador en la sección de autoservicio.
  - Actualizados los textos dinámicos en la landing [`components/landing/EventosAdsLanding.tsx`](file:///c:/Webs/cocktailsontap.cl/components/landing/EventosAdsLanding.tsx), `README.md` y `.agents/rules/rules.md`.

### 21-10-2026 — Fix Sincronización y Búsqueda Google Contacts (Formato Celular E.164 / Display)

- **Investigación compra directa token `18536d87b03efb743f1e91be4beaaf75` (Fernando Herrmann)**:
  - El cliente sí se registró y sincronizó automáticamente a Supabase (`clients.id = d120dd64-46b4-4b54-9670-fa84465e0778`) y a Google Contacts (`people/c8460540917755675828`) en la cuenta de Google oficial (`coctelesenbarril@gmail.com`).
  - **Causa raíz de la no visibilidad en búsquedas**: Google People API realiza indexación estricta por tokens. Al guardarse el teléfono únicamente como string compacto sin espacios (`+56998181790`) y sin `type: 'mobile'`, las búsquedas con espacios como `+56 9 9818 1790` o dígitos parciales `9818 1790` arrojaban 0 resultados (solo coincidía buscando por nombre "Fernando", "Herrmann" o el string compacto sin espacios).
  - Además, en la lista alfabética de Google Contacts figura como **`Cócteles - Fernando Herrmann`** (bajo la letra **C** y no la F ni H).
  - **Mejoras implementadas en [`lib/googleSync.ts`](file:///c:/Webs/cocktailsontap.cl/lib/googleSync.ts)**:
    1. **Guardado dual y tipado de teléfono**: ahora se envía el número formateado con espacios (`formatPhoneDisplay(data.phone)`) con `type: 'mobile'` (permitiendo búsquedas directas con espacios y en dialers móviles) y la versión compacta E.164 con `type: 'other'`.
    2. **Búsqueda robusta**: `searchContacts` consulta tanto el formato compacto como el formateado para deduplicar contra contactos existentes creados manualmente.
    3. **Notas limpias**: evita duplicar la fecha y enlace si `noteLabel` ya viene resuelto desde `site_settings`.
  - El contacto de Fernando Herrmann fue actualizado en tiempo real en Google Contacts con su dirección completa, ambos formatos de teléfono y nota limpia.

### 21-10-2026 — Auditoría Técnica Integral y Ejecución Completa (Fases 1, 2 y 3)

- **Auditoría Técnica Completa**:
  - Diagnóstico exhaustivo documentado en artefacto de auditoría con matriz completa de 28 tablas de Supabase, análisis oficial del aviso de Supabase del 30 de octubre de 2026, mitigación de 23 CVEs y plan de acción de 3 fases ejecutado al 100%.
- **Ejecución Fase 3 (Infraestructura, Aceleración Checkout, Optimización de Imágenes y Limpieza Tailwind v4)**:
  - **Aislamiento de Tablas de Respaldo en Supabase**:
    - Movidas las tablas huérfanas `_backup_clients_20260803` y `_backup_quotes_client_fk_20260803` desde el esquema `public` al esquema privado `archive` (`ALTER TABLE ... SET SCHEMA archive;`). El esquema `public` queda con 0 tablas sin clave primaria, 0 tablas huérfanas y 0 lints de seguridad en los Supabase Advisors.
  - **Seguridad en Cabeceras Vercel (CSP)**:
    - Agregado `https://*.facebook.com` a la directiva `connect-src` del Content Security Policy (CSP) en `vercel.json` junto con las cabeceras HSTS y Permissions-Policy existentes, evitando bloqueos en la entrega de eventos Meta Pixel.
  - **Aceleración de Checkout y Creación de Cotizaciones (`after()`)**:
    - En `lib/services/createQuoteCore.ts`, las tareas secundarias de red (sincronización con Google People/Calendar y despacho de correos por Resend) se desacoplaron envolviéndolas en `after()` de `next/server`. El endpoint responde al usuario en <300ms de forma no bloqueante manteniendo la ejecución segura en Vercel.
  - **Optimización y Límites en Carga de Imágenes de Catálogo**:
    - Configurado `experimental: { serverActions: { bodySizeLimit: '6mb' } }` en `next.config.ts` para admitir fotografías tomadas con smartphones sin rechazo por payload.
    - En `app/actions/admin/productActions.ts` (`uploadImage`), integrada compresión y redimensionamiento con `sharp` hacia WebP (máximo 1200x1200px, 82% calidad), reduciendo archivos a <350KB antes de subirlos a Supabase Storage y respetando holgadamente la cuota de 2MB del bucket `product-images`.
  - **Cumplimiento Estricto de la Regla de Oro #1 (Tailwind CSS v4 Only)**:
    - Eliminadas todas las etiquetas `<style>` y `<style jsx>` en las vistas de administración: `ClientsList`, `ClientDetail`, `QuotesList`, `QuoteDetail` y `CreateQuoteManual`.
    - Definidas las utilidades `@utility admin-input` y `@utility scrollbar-none` en `app/globals.css` bajo la especificación nativa de Tailwind v4. Cero etiquetas `<style>` en todo el repositorio.
  - **Corrección en Selección de Dispensador en Wizard de Eventos**:
    - Corregida la condición de carrera y desincronización de closure entre `EventStepProposal.tsx` y `EventWizardShell.tsx`. Al avanzar desde el Paso 3, `handleNextFromProposal` evaluaba `!state.dispenser` (vacío en el primer renderizado) y sobreescribía la elección manual del usuario con la recomendación algorítmica por defecto. Se implementó el paso directo del parámetro `dispenserOverride` en `onNext(id)` y `handleNextFromProposal`, garantizando que la opción seleccionada por el usuario prevalezca inmediatamente sin requerir volver atrás.
- **Ejecución Fase 2 (Integridad de Datos, Límites de 1.000 Filas, Conversiones CAPI y Validación Zod)**:
  - **Eliminación de Truncamiento en PostgREST (1.000 filas)**:
    - En Estadísticas (`app/admin/estadisticas/page.tsx`), se anidó `quote_items(...)` dentro de la consulta de `quotes` con filtro de fecha, eliminando la consulta global que truncaba items antiguos y reduciendo a 2 llamadas HTTP a Supabase.
    - En Clientes Admin (`app/admin/clients/page.tsx`), `getStageCounts()` ahora utiliza `{ count: 'exact', head: true }` por cada etapa (transferencia de 0 bytes y conteo exacto sin límites).
    - En Catálogo de Clientes (`lib/serverData.ts`), añadido tag `['clients-data']` para permitir invalidación selectiva en caché.
  - **Optimización de Conversiones Meta CAPI**:
    - Enriquecido el payload de CAPI en `sendMetaCapiEvent` y `advanceClientStage` pasando `client_ip_address` y `client_user_agent` desde `headers()` en `createQuote.ts` y `confirmQuote.ts`, maximizando el Event Match Quality (EMQ).
    - Eliminado el doble disparo CAPI (`InitiateCheckout` + `Purchase`) cuando `confirmNow = true` en `createQuoteCore.ts`.
  - **Rendimiento de Envío de Recordatorios**:
    - En `reminderService.ts` (`sendManualBatchReminders`), los envíos de correos válidos ahora se procesan en paralelo con `Promise.all`, evitando esperas secuenciales excesivas.
  - **Validación Zod y Caché en Admin**:
    - Validados los inputs de `addExpense` y `updateExpense` en `gastosActions.ts` mediante `ExpenseInputSchema`.
    - Validados `addQuotePayment` y `saveEventType` en `adminActions.ts` con esquemas Zod estrictos.
    - Añadida invalidación `revalidateTag('product-data', 'max')` en `saveEventType`, `deleteEventType` y `updateSiteSetting` para que los cambios en tarifas y configuración se reflejen inmediatamente.
- **Ejecución Fase 1 (Urgente / Seguridad & Preparación Supabase)**:
  - **Supabase Endurecimiento Grants & Pre-30 Oct**: Creada migración `supabase/migrations/20261021110000_security_and_grants_oct30.sql` aplicada exitosamente en producción que revoca accesos de escritura a `anon`/`authenticated`, restringe tablas privadas a `service_role`, ajusta RLS de catálogo a `is_active = true`, configura `ALTER DEFAULT PRIVILEGES` para `service_role` y crea los 9 índices faltantes en claves foráneas (`clients.merged_into_id`, etc.).
  - **Corrección Rules of Hooks en `Navbar.tsx`**: Movido el retorno condicional de rutas excluidas (`/admin`, `/lp`) posterior al `useEffect`, eliminando el riesgo de fallo de hidratación/renderizado en navegaciones cliente.
  - **Privacidad y UX en `/lp/eventos`**: Limpiado el campo `comments` en `EventosAdsLanding.tsx` para evitar que metadatos internos de campaña se filtren en la vista del cliente o en los correos transaccionales de cotización.
  - **Sanitización HTML y Seguridad en Correos**:
    - Creado helper `escapeHtml()` en `lib/utils.ts`.
    - Sanitizadas variables y plantillas en `lib/services/reminderService.ts` (`renderReminderEmailHtml`) y `app/actions/admin/adminActions.ts` (`sendReviewEmail`).
    - Validado esquema de protocolo (`http://` o `https://`) en `dispatch_tracking_url` en `markDirectSaleInDelivery`.
  - **Actualización de Dependencias**:
    - Actualizado `next` de `16.1.6` a `16.4.2` y `eslint-config-next` a `16.4.2` (mitigando 23 CVEs críticos/altos).
    - Actualizado `sharp` a `^0.35.5`.
    - Verificación exitosa de compilación TypeScript (`npx tsc --noEmit`) y compilación de producción (`npm run build` - 21/21 rutas OK).


### 17-10-2026 — Landing Page Comercial Meta Ads (/lp/eventos), Experimento Dual WhatsApp vs. Email y CAPI InitiateCheckout

- **Nueva Landing Comercial dedicada para Meta Ads (`app/lp/eventos/page.tsx` & `components/landing/EventosAdsLanding.tsx`)**:
  - Diseñada 100% mobile-first para tráfico frío/tibio de anuncios pagados en Instagram y Facebook con estructura de scroll narrativo (educación + acción).
  - **Aislamiento total de navegación**: Menú hamburguesa ([`Navbar.tsx`](file:///c:/Webs/cocktailsontap.cl/components/shared/Navbar.tsx)) y footer corporativo con enlaces internos ([`Footer.tsx`](file:///c:/Webs/cocktailsontap.cl/components/shared/Footer.tsx)) ocultos en `/lp/*` para eliminar fugas de clics pagados.
  - **Secciones de alta conversión**:
    1. Hero comercial con video background y 3 badges de beneficios (`Hielo y vasos a $0`, `Sin límite de horas`, `Cócteles en 5 seg`).
    2. Embed oficial del Reel de Instagram (`DY-WKXHgBXz`) + explicación de los 4 simples pasos.
    3. Tabla comparativa: Barra Tradicional / Por tu cuenta vs. Cocktails on Tap.
    4. Grilla de inclusiones sin costos sorpresa a $0 (Hielo, Vasos/Copas, Garnish, Accesorios de bar, Dispensador y Sin límite de tiempo).
    5. Formatos de barra (Dispensador Portátil vs. Muro) y vitrina de cócteles estrella.
    6. Reseñas reales de clientes en Google Maps (5.0 ★★★★★) con enlace directo a la ficha oficial.
  - **Calculadora interactiva en vivo incrustada en la página**:
    - Selección táctil de invitados (30, 50, 80, 100, 150 o personalizado) e intensidad de tragos (2, 3 o 4+ tragos p/p).
    - Cálculo instantáneo de litros y presupuesto estimado usando `calculateEstimatedProposal`.
    - **Pre-selección inteligente de Top Sellers**: Asigna automáticamente los barriles calculados a variedades populares (Pisco Sour, Aperol Spritz, Mojito, etc.), con botón desplegable para personalizar sabores en vivo si el usuario desea.
  - **Experimento Dual de CTA (WhatsApp vs. Email)**:
    - **Botón A (WhatsApp)**: Crea la cotización borrador en base de datos con su token único, registra el touchpoint con `ctaChannel: 'whatsapp'`, dispara `InitiateCheckout` en Meta CAPI + Pixel, y abre WhatsApp con el mensaje estructurado pre-llenado incluyendo el link `/cotizar/[token]`.
    - **Botón B (Email)**: Crea la cotización en base de datos, registra el touchpoint con `ctaChannel: 'email'`, dispara `InitiateCheckout` en Meta CAPI + Pixel, despacha el correo vía Resend y redirige al checkout `/cotizar/[token]?new=true` para reserva inmediata online.
- **Soporte de Atribución y Esquemas**:
  - `lib/types.ts`: `CreateQuoteSchema` ahora permite que `email` sea opcional en cotizaciones cuando se ingresa celular válido (`phone`), manteniéndolo obligatorio únicamente para reservas inmediatas (`confirmNow`).
  - `lib/services/createQuoteCore.ts` y `app/actions/createQuote.ts`: Aceptan `landingMeta: { landing: string; ctaChannel: 'whatsapp' | 'email' }`, persistiendo siempre la elección en `client_touchpoints.payload` para análisis A/B en base de datos.
  - `lib/fpixel.ts`: `metaServiceLineFromPath` ampliado para reconocer `/lp/eventos` y disparar `ViewContent` con `service: 'eventos'` y `content_category: 'Eventos'`.
  - `vercel.json`: Actualizado Content-Security-Policy (CSP) habilitando `https://www.instagram.com` en `frame-src` y `script-src` para el reproductor embebido.
- **Archivos**: `app/lp/eventos/page.tsx`, `components/landing/EventosAdsLanding.tsx`, `lib/types.ts`, `lib/services/createQuoteCore.ts`, `app/actions/createQuote.ts`, `lib/fpixel.ts`, `components/shared/Navbar.tsx`, `components/shared/Footer.tsx`, `vercel.json`.

### 16-10-2026 — Recetario / Producción: Corrección de cócteles omitidos (`size_value` nulo) y selección granular de cócteles por pedido

- **Causa raíz de cócteles omitidos en Producción ("Sin receta o no líquidos: Caipiriña / Pisco Sour")**:
  - Al editar una cotización desde `/admin/quotes/[id]` y agregar nuevos productos (`handleAddItem` en `QuoteDetailClient.tsx` + `updateQuoteItemsAdmin` en `app/actions/admin/adminActions.ts`), los ítems se guardaban en `quote_items` con `size_value = null`, `unit_id = null` e `is_disposable = false`.
  - Cuando `aggregateFromQuotes` (`lib/services/productionService.ts`) procesaba las cotizaciones confirmadas, evaluaba `Number(item.size_value) || 0` → `0`, omitiendo esos barriles del cálculo de litros y mostrándolos en la alerta de *"Sin receta o no líquidos (omitidos)"* aunque el cóctel sí tuviera receta activa (y aunque otros pedidos del mismo mes sí sumaran ese mismo cóctel).
- **Solución integral**:
  - **Backfill en BD**: Actualizadas las 544 filas históricas de `quote_items` que tenían `size_value IS NULL` cruzándolas contra `product_prices` (`size_value`, `unit_id`, `is_disposable`).
  - **Persistencia completa al editar en Admin**: `handleAddItem` (`QuoteDetailClient.tsx`) y `updateQuoteItemsAdmin` (`app/actions/admin/adminActions.ts`) ahora resuelven y persisten siempre `size_value`, `unit_id` e `is_disposable` desde el catálogo del servidor (con fallback al parseo numérico de `size`).
  - **Resiliencia en `aggregateFromQuotes` (`lib/services/productionService.ts`)**: Añadido `resolveQuoteItemSizeValue(item)` que extrae el volumen desde `item.size` (ej. `"5L"`, `"10L"`, `"5L - Desechable"`) si `size_value` llegara vacío.
- **Selección por cliente o por cóctel individual en Producción (`RecetarioClient.tsx`)**:
  - En `/admin/recetario` → Producción → "Desde pedidos", ahora se puede:
    - Marcar el checkbox del cliente para seleccionar o deseleccionar **todos** los cócteles de su pedido de una vez (igual que antes).
    - Hacer clic sobre los chips individuales de cada cóctel dentro del pedido para incluir o excluir **solo algunos cócteles específicos** de ese cliente (mostrando estado indeterminado e indicador `X de Y seleccionados` cuando la selección es parcial).
    - Usar el botón rápido **"Seleccionar todos / Deseleccionar todos"** para marcar todos los pedidos del rango con 1 clic.
- **Archivos**: `lib/services/productionService.ts`, `app/actions/admin/adminActions.ts`, `app/admin/quotes/[id]/QuoteDetailClient.tsx`, `app/actions/admin/recetarioActions.ts`, `app/admin/recetario/RecetarioClient.tsx`.

### 14-10-2026 — Páginas Únicas de Producto (`/barriles/[slug]`), SEO Rich Snippets, Cross-selling y Meta CAPI/Pixel Granular

- **Páginas de Detalle de Producto (PDP) para Barriles 5L (`/barriles/[slug]`)**:
  - Implementada la ruta dinámica Server Component `app/barriles/[slug]/page.tsx` para las 25 variedades de cócteles, combinados y mocktails.
  - Creado `lib/productDetails.ts` con slugs SEO canónicos y catálogo enriquecido de datos comerciales: notas de cata, maridaje, perfil de sabor visual (dulzor, acidez, intensidad, refrescancia 1-5), graduación alcohólica (ABV), temperatura de servicio y cristalería recomendada.
  - Generación de metadatos dinámicos (`generateMetadata`) con OpenGraph optimizado para WhatsApp y redes sociales (fotos de alta resolución, títulos y precios).
  - Schema.org JSON-LD de tipo `Product` con moneda CLP, precio oferta, disponibilidad en stock y marca para rich snippets en Google Search y Google Shopping orgánico.
- **Componente de Ficha de Producto (`components/products/ProductDetailView.tsx`)**:
  - Vista responsiva con galería visual, badges de formato (Party Keg 5L, 25 Cócteles de 200 ml), cálculo comparativo de ahorro frente a barra tradicional (\$1.800/trago vs \$6.500 en bar), e infografía educativa en 3 pasos sobre el funcionamiento del barril con grifo integrado sin devolución de equipos.
  - **Cross-selling interactivo (Perfect Serve)**: Checkboxes opcionales para sumar en 1 clic hielo (cubo/frappe), decoraciones (menta fresca, rodajas de limón o naranja deshidratada) y bombillas ecológicas de la categoría `Otros`.
  - Botones duales de llamada a la acción: "Agregar al Pedido" y "Comprar Ahora" (con redirección directa al checkout con modal auto-abierto vía `?checkout=open`), más botón de consulta rápida por WhatsApp pre-rellenado con el cóctel.
- **Optimización y Navegación en Catálogo (`ProductCard.tsx` & `DirectWizardShell.tsx`)**:
  - Eliminado el selector desplegable redundante de 5L cuando los productos tienen un solo tamaño disponible, dejando la tarjeta más limpia y compacta.
  - **Aislamiento de links por contexto (`allowDetailLink`)**: El enlace hacia la ficha de producto `/barriles/[slug]` queda **exclusivo para `/barriles`** (`DirectStep1Products.tsx`). En el wizard de eventos (`EventWizardCatalog.tsx`), `EventQuoteView.tsx` y `DirectQuoteView.tsx`, `allowDetailLink = false`, manteniendo el catálogo de eventos 100% enfocado en armar la barra sin enlaces que desvíen al usuario fuera del embudo de cotización.
  - **Corrección de Imagen Desechable**: En `ProductDetailView.tsx` y `app/barriles/[slug]/page.tsx`, la selección de imagen y precio ahora prioriza estrictamente `isDisposable === true`, garantizando que se muestre la foto real del barril Party Keg desechable (en lugar del barril Inox de arriendo) tanto en la web como en OpenGraph y Schema.org.
  - El botón "Agregar" y los selectores de cantidad `+` / `-` se mantuvieron 100% operativos en el catálogo para compras rápidas.
  - **Sincronización de Carrito**: Persistencia cruzada de selecciones en `localStorage` (`cot_direct_selections`) para compartir ítems entre la PDP y el catálogo principal, con limpieza automática al completar la compra o reiniciar el wizard.
- **Tracking Granular de Meta Pixel**:
  - Nuevas funciones `trackProductViewContent` y `trackProductAddToCart` en `lib/fpixel.ts`.
  - Disparo de `ViewContent` por producto con `content_ids` (UUID Supabase), valor, moneda y categoría al ingresar a la ficha, habilitando retargeting dinámico (DPA) y campañas de catálogo Advantage+.
  - Disparo de `AddToCart` al pulsar "Agregar" tanto en la tarjeta de catálogo como en la PDP.
- **Persistencia Dinámica en Base de Datos y Panel Admin (`pdp_metadata` JSONB)**:
  - Añadida columna `pdp_metadata JSONB DEFAULT '{}'::jsonb` a la tabla `products` (`supabase/migrations/20261014140000_product_pdp_metadata.sql`).
  - Sembrados metadatos comerciales completos para los 27 productos del catálogo (`scripts/seedPdpMetadata.ts`): subtítulo, descripción técnica, ABV, temperatura de servicio, cristalería, garnish, perfil de sabor (dulzor, acidez, intensidad, frescura 1-5), complementos recomendados específicos y cócteles relacionados.
  - Tipado en `lib/types.ts` (`PdpMetadata`, `PdpMetadataSchema`, `Product.pdp_metadata`) y mapeado con caché en `lib/serverData.ts`.
  - En `/admin/products` (`ProductsClient.tsx`), incorporada sección desplegable "Ficha E-commerce / Barriles 5L (PDP)" para editar en tiempo real subtítulos, descripciones comerciales, notas de cata, sliders de perfil de sabor (1 a 5), selección de complementos recomendados (categoría 'Otros') y selección de cócteles relacionados ("También te podría gustar"). Modal ampliado a `maxWidth="840px"`.
  - En `ProductDetailView.tsx`:
    - Conectado a `product.pdp_metadata` con fallback transparente a `ENRICHED_CATALOG`.
    - **Complementos dinámicos y cantidades múltiples**: Solo se muestran los complementos recomendados configurados para el cóctel (ej. Mojito -> Hielo Frappe, Menta, Limón, Bombillas). Reemplazado el toggle binario por selector interactivo de cantidad `[-] qty [+]` que permite pedir múltiples bolsas de hielo, paquetes de menta o cítricos y sumarlos al carrito compartido.
    - **Recomendaciones dinámicas**: "También te podría gustar" prioriza los cócteles configurados en `pdp_metadata.related_product_ids`.
- **Archivos**: `lib/types.ts`, `lib/serverData.ts`, `app/actions/admin/productActions.ts`, `app/admin/products/ProductsClient.tsx`, `components/admin/Modal.tsx`, `components/products/ProductDetailView.tsx`, `app/barriles/[slug]/page.tsx`, `supabase/migrations/20261014140000_product_pdp_metadata.sql`, `scripts/seedPdpMetadata.ts`.

### 13-10-2026 — Limpieza de Código Muerto, Eliminación de Redundancias y Unificación de Helpers

- **Eliminación de archivos huérfanos y componentes obsoletos**:
  - Eliminados componentes y hooks en desuso procedentes del antiguo wizard de 6 pasos y carritos de compra (`hooks/useCart.ts`, `components/catalog/CartModal.tsx`, `components/wizard/events/EventStepDispenser.tsx`, `components/wizard/events/EventWizardConfig.tsx`, `components/ui/OptionCard.tsx`, `components/ui/SelectField.tsx`, `components/ui/InfoTooltip.tsx`).
  - Eliminados SVGs iniciales de plantilla de Next.js (`public/file.svg`, `public/globe.svg`, `public/next.svg`, `public/vercel.svg`, `public/window.svg`) y archivos temporales (`temp_flyer.svg`, `scripts/_mcp_args.json`).
- **Remoción de código muerto**:
  - Eliminada la función sin invocadores `syncClientToGoogle` en `app/actions/admin/adminActions.ts`.
  - Eliminado helper deprecado `formatPhoneNumber` en `lib/utils.ts` (reemplazado por `formatPhoneDisplay` de `lib/phone.ts`).
  - Eliminada la interfaz no utilizada `CartItem` en `lib/types.ts`.
- **Deduplicación y unificación de esquemas de teléfono**:
  - Esquemas Zod `OptionalPhoneSchema` y `RequiredPhoneSchema` centralizados en `lib/phone.ts`, importados y re-exportados consistentemente en `lib/types.ts` y consumidos en `lib/integrationSchemas.ts`.
- **Centralización de estados e insignias de cotización**:
  - Extraído `STATUS_CONFIG` a `components/quote/quoteStatusConfig.ts`, deduplicando los mapeos de estados, colores e iconos Lucide entre `EventQuoteView.tsx` y `DirectQuoteView.tsx`.
- **Unificación de cálculo de pagos**:
  - Reemplazadas reducciones inline de pagos (`payments.reduce`) en `EventQuoteView.tsx`, `DirectQuoteView.tsx` y `lib/services/googleSyncService.ts` por los helpers existentes `sumQuotePayments(quote)` y `getQuoteBalance(quote)`.
- **Eliminación de números mágicos**:
  - Reemplazado `/ 5` por la constante `COCKTAILS_PER_LITER` en `calculateLiveQuoterSuggestion()` (`lib/wizardLogic.ts`).
- **Limpieza de documentación y reglas**:
  - Actualizado el árbol de directorios en `.agents/rules/rules.md` eliminando referencias a archivos borrados (`useCart.ts` y `lib/emails.ts`).
- **Verificación**:
  - Typecheck completo verificado con `npx tsc --noEmit` resultando en 0 errores.

### 13-10-2026 — Endurecimiento Integral de Seguridad (BD, Storage, APIs y Over-fetching)

- **Supabase Storage protegido (`product-images`)**:
  - Restringidas las políticas de `INSERT`, `UPDATE` y `DELETE` en `storage.objects` exclusivamente al rol `service_role`. Ningún cliente público anónimo puede borrar, sobreescribir o inyectar imágenes en el bucket.
  - Limitado el bucket a cuota de **2 MB** por archivo y lista blanca de tipos MIME autorizados (`image/webp`, `image/jpeg`, `image/png`, `image/gif`).
- **PostgreSQL / RLS sellado**:
  - Reasignadas las políticas de `site_settings` y `expense_payment_methods` a `service_role`. Acceso anónimo denegado por defecto vía PostgREST, previniendo fuga de configuraciones internas, plantillas, logs de cron y métodos de pago de gastos.
  - Limpieza de política redundante en `product_prices` (mantenida solo una política limpia de lectura para `public`).
  - Creada migración rastreable en `supabase/migrations/20261013180000_security_hardening.sql`.
- **Prevención de Over-fetching en `/cotizar/[token]`**:
  - La página pública de confirmación (`app/cotizar/[token]/page.tsx`) ahora proyecta explícitamente los campos necesarios para la UI y el wizard de confirmación, excluyendo del payload RSC datos internos como `client_id` (UUID CRM), `google_event_id` y `google_pickup_event_id`.
- **Mitigación de IP Spoofing en Rate Limiting**:
  - `lib/rateLimit.ts` (`getClientIp`): Prioriza cabeceras confiables inmutables de proxy (`x-real-ip` y `x-vercel-ip`) por sobre `x-forwarded-for` para evitar que peticiones maliciosas con IPs arbitrarias en el encabezado reinicien contadores y eludan los límites.
- **Sanitización de búsquedas PostgREST**:
  - Creado `sanitizePostgrestSearch()` en `lib/utils.ts` y aplicado en los listados del admin (`app/admin/quotes/page.tsx` y `app/admin/clients/page.tsx`) para eliminar caracteres de control de PostgREST (`[,().:\"'\\%_]`), previniendo errores 400 y roturas de sintaxis en filtros `.or()`.
- **Status HTTP estándar en API v1**:
  - `lib/integrationAuth.ts`: Devuelve código HTTP `429 Too Many Requests` (antes 401) cuando se excede la tasa de peticiones en `/api/v1/*`.
- **Saneamiento de fallbacks de configuración**:
  - `lib/config.ts`: Eliminados datos bancarios personales en el string de fallback estático del código fuente, reemplazándolos por marcadores genéricos de empresa (los datos reales residen exclusivamente en `.env.local` / Vercel).
- **Parches de dependencias**:
  - Ejecutado `npm audit fix` reduciendo vulnerabilidades transitivas de paquetes de 22 a 8. Verificado typecheck estricto (`tsc --noEmit`) con 0 errores.

### 12-10-2026 — Paridad en Registro de Pagos y Email de Confirmación de Pago para Eventos (`/admin`)

- **Problema resuelto**: En el panel de administración (`/admin/quotes/[id]`), los eventos no contaban con el botón rápido de registro de total como en venta directa (estaba condicionado a `isDirectSale`), y el Server Action `addQuotePayment` solo enviaba el email de confirmación de pago si la cotización era de venta directa, dejando a los clientes de eventos sin correo de comprobante a pesar de que el toast del frontend indicaba "email enviado".
- **Botones rápidos de pago unificados (`QuoteOperationalSummary.tsx` & `QuoteDetailClient.tsx`)**:
  - Habilitado el botón de **"Transferencia total ($Saldo)"** para cualquier cotización (eventos y ventas directas) con saldo pendiente (`balance > 0`).
  - Agregado botón de acceso rápido **"Abonar 50% ($Mitad)"** exclusivo para eventos cuando no existen pagos previos (`payments.length === 0`).
  - En el modal de registro manual de pago, el placeholder del monto sugiere automáticamente el saldo pendiente.
- **Capa de Servicios y Email Dinámico (`paymentEmailService.ts` & `PaymentRegisteredEmail.tsx`)**:
  - Creado `lib/services/paymentEmailService.ts` (`sendPaymentRegisteredEmail`) que unifica el despacho de correo vía Resend tanto para eventos como para venta directa.
  - `PaymentRegisteredEmail.tsx` adapta sus copys inteligentemente:
    - Eventos: saludo *"para tu evento del {fecha}"*, mensaje de 100% *"Tu evento está pagado en su totalidad. ¡Tenemos todo agendado y listo para tu celebración!"*, o saldo de abono *"el saldo pendiente puede abonarse según lo coordinado o a más tardar el día del evento"*, y botón *"Ver detalle de tu reserva →"*.
    - Venta directa: mantiene terminología de *"pedido"*, despacho y encomienda.
    - Asuntos diferenciados para pago total y abono parcial.
  - `app/actions/admin/adminActions.ts` (`addQuotePayment`): ahora despacha el email para todo tipo de cotización con cliente que posea email, y devuelve advertencia precisa (`Sin email de cliente`) cuando no tiene correo para evitar falsos positivos en la UI.
- **Archivos**: `components/emails/PaymentRegisteredEmail.tsx`, `lib/services/paymentEmailService.ts`, `lib/services/directSaleEmailService.ts`, `app/actions/admin/adminActions.ts`, `app/admin/quotes/[id]/QuoteDetailClient.tsx`, `app/admin/quotes/[id]/QuoteOperationalSummary.tsx`.

### 12-10-2026 — Validación en Tiempo Real y Guía Visual en Modales de Checkout (`/eventos` y `/barriles`)

- **Problema resuelto**: Anteriormente, si un usuario ingresaba datos incompletos o con formato incorrecto (ej: celular sin los 9 dígitos, email inválido o comuna sin seleccionar), el botón de envío no respondía o los errores se mostraban detrás del modal (`z-50`) en la página principal, dejando al usuario sin retroalimentación clara de qué corregir.
- **Validación inline y guía visual clara**:
  - Bordes destacados en rojo (`border-red-400 bg-red-50/20 focus:border-red-500 focus:ring-red-100`) para cada input con error.
  - Mensajes de ayuda contextuales debajo de cada campo con icono `AlertCircle` indicando exactamente qué falta (ej: *"Ingresa tu celular de 9 dígitos (ej: +56 9 1234 5678)"*, *"Ingresa un email válido"*, *"Selecciona tu comuna"*).
  - Validación inmediata al desenfocar (`onBlur`) para Email y WhatsApp, y al escribir (`onChange`) para limpiar el error una vez corregido.
  - **Auto-scroll y foco automático**: Al presionar enviar con errores, la pantalla hace scroll suave y enfoca automáticamente el primer campo con error.
  - **Banner de error visible en el footer del modal**: Alerta clara dentro del modal destacando que deben revisarse los campos en rojo, mostrando además cualquier error devuelto por el servidor (`saveError`).
  - **Paridad total entre flujos**: Implementado tanto en `EventWizardCheckoutModal` (`/eventos`) como en `DirectWizardCheckoutModal` (`/barriles`), con soporte extendido en `RegionComunaFields`.
- **Archivos**: `components/ui/RegionComunaFields.tsx`, `components/wizard/events/EventWizardCheckoutModal.tsx`, `components/wizard/events/EventWizardShell.tsx`, `components/wizard/direct/DirectWizardCheckoutModal.tsx`, `components/wizard/direct/DirectWizardShell.tsx`.

### 12-10-2026 — Reorganización de Bloques en Modal de Cotización de Eventos (`EventWizardCheckoutModal.tsx`)

- **Estructura lógica de 2 bloques**:
  - **Bloque 1: Datos Personales y Contacto**: Se trasladaron al inicio los campos de Nombre, Apellido, Email, WhatsApp y Región/Comuna, facilitando la captura de datos básica y alineando el orden con `/barriles`.
  - **Bloque 2: Detalles del Evento**: Agrupa Fecha del Evento y Temática junto con el toggle "Confirmar reserva ahora" (y su despliegue de Dirección, Horarios y Retiro) y los comentarios opcionales. Esto unifica la agenda y logística del evento en una sola sección continua.
  - **Validación en orden visual**: La validación en `handleSubmit` ahora verifica primero datos de contacto y luego datos del evento.
- **Archivos**: `components/wizard/events/EventWizardCheckoutModal.tsx`.

### 12-10-2026 — Mejora de Sticky Bottom Bar en Catálogo de Eventos (`EventWizardCatalog.tsx`)

- **Paridad de UX con `/barriles`**:
  - **Aparición condicional**: La barra fija inferior ahora solo se muestra cuando se agrega al menos un barril (`totalItems > 0`), manteniendo el catálogo despejado y limpio al ingresar al Paso 4. Animada con `animate-slide-up`.
  - **Eliminación de redundancias**: Se removió el botón "Atrás" de la barra fija (ya existe en la cabecera del wizard) y el contador `xx Inv / x Tragos`.
  - **Subtotal en tiempo real**: Se incorporó el subtotal monetario con formato de moneda (`text-primary`), visible en desktop al lado de los litros y en mobile alineado a la derecha junto al botón "Cotizar".
  - **Métricas de Litros**: Se conservó el indicador `Sugerido: currentLiters/recommendedLiters` con retroalimentación visual de colores según el cumplimiento de metas y mínimos de dispensador.
- **Archivos**: `components/wizard/events/EventWizardCatalog.tsx`.

### 11-10-2026 — Refactor UX Wizard Eventos: Flujo simplificado a 4 pasos

- **Integración de selección de dispensador en Paso 3 (`EventStepProposal.tsx`)**:
  - Se eliminó el paso independiente de selección de dispensador (anterior Paso 4), fusionándolo directamente dentro del Paso 3 (Propuesta Sugerida).
  - El wizard de eventos `/eventos` ahora cuenta con un flujo directo y fluido de **4 pasos**:
    1. Invitados (`EventStepGuests.tsx`)
    2. Tragos por persona / Intensidad de barra (`EventStepDrinks.tsx`)
    3. Propuesta Sugerida + Selección de Formato de Dispensador (`EventStepProposal.tsx`)
    4. Catálogo de Cócteles compatibles (`EventWizardCatalog.tsx`)
    - Modal: Checkout y datos de contacto / fecha (`EventWizardCheckoutModal.tsx`).
  - **Refinamiento de UX en Paso 3**:
    - **Orden de valor primero**: El bloque de "Insumos y Cristalería Incluidos ($0)" se ubicó justo después del presupuesto y antes de los dispensadores, reforzando la confianza y percepción de valor antes de la decisión de formato.
    - **Avance en 1 solo clic (sin botón continuar al fondo)**: Pinchar sobre la tarjeta del dispensador deseado (Portátil o Muro) selecciona el formato y avanza inmediatamente al catálogo de cócteles tras una micro-animación de feedback (180ms).
    - **Badge inteligente 'Recomendado para tu evento'**: Se eliminó el texto de advertencia/fricción ("Tu sugerencia es de XL, te faltan YL para el Muro...") y se reemplazó por un badge positivo que destaca la opción ideal según el volumen sugerido (<40L: Dispensador Portátil; ≥40L: Muro de Coctelería).
    - Enlace de fotos independiente: "Ver fotos y detalles" abre el modal con `stopPropagation` para no avanzar involuntariamente si el cliente solo quiere mirar.
  - Al avanzar al Paso 4, el catálogo filtra exclusivamente los tamaños compatibles (5L/10L para portátil o 20L/30L para muro).
- **Archivos**: `components/wizard/events/EventStepProposal.tsx`, `components/wizard/events/EventWizardShell.tsx`, `components/wizard/events/EventWizardCatalog.tsx`.

### 11-10-2026 — Nueva regla de negocio: Muro de Coctelería (Mínimo 40L, solo 20L y 30L)

- **Regla de negocio**:
  - **Muro de Coctelería**: solo barriles de **20L y 30L** y pedido mínimo de **40L** (`MURO_MIN_LITERS = 40`, `MURO_COMPATIBLE_SIZES = [20, 30]`).
  - **Dispensador Portátil**: continúa con barriles de **5L y 10L** y pedido mínimo de **10L** (`PORTATIL_MIN_LITERS = 10`, `PORTATIL_COMPATIBLE_SIZES = [5, 10]`).
- **Lógica de cotizador y catálogo (`lib/wizardLogic.ts`, `EventWizardCatalog.tsx`)**:
  - `isEventBarrelCompatibleWithDispenser`: filtra dinámicamente en catálogo según el dispensador elegido (Muro: 20L y 30L; Portátil: 5L y 10L).
  - Medidor de avance y alertas de pedido mínimo en catálogo y checkout evalúan dinámicamente `minRequiredLiters` (40L para Muro, 10L para Portátil).
  - Alertas en `EventStepDispenser.tsx` avisan de litros faltantes al seleccionar el Muro si la propuesta calculada es menor a 40L.
  - Validación server-side en `confirmQuoteCore.ts` y wizard step 5 (`hooks/useWizard.ts`) diferenciada por formato.
- Archivos: `lib/config.ts`, `lib/wizardLogic.ts`, `hooks/useWizard.ts`, `components/wizard/events/EventWizardCatalog.tsx`, `components/wizard/events/EventStepDispenser.tsx`, `lib/services/confirmQuoteCore.ts`, `app/admin/quotes/new/CreateQuoteManualClient.tsx`, `.agents/rules/rules.md`.

### 11-10-2026 — Actualización de texto superior en /barriles

- **Texto informativo en `DirectStep1Products.tsx`**: Se actualizó el texto descriptivo del banner superior de barriles desechables de 5L destacando rendimiento de aprox. 25 cócteles de 200 ml, conservación de hasta 3 semanas refrigerados gracias a su envasado especial, y recomendación de pedido con anticipación.
- Archivo: `components/wizard/direct/DirectStep1Products.tsx`.

### 02-10-2026 (Rama feat/event-wizard-redesign) — Rediseño del Wizard de Eventos (/eventos)

- **Flujo interactivo de 5 pasos**:
  1. Invitados (chips 30, 50, 80, 100, 150, personalizado con auto-avance).
  2. Intensidad de barra (2, 3 o 4+ tragos/persona sin selección por defecto; auto-avance).
  3. Propuesta sugerida con total de tragos, litros recomendados, variedades sugeridas y presupuesto estimado calculado con catálogo en vivo; inclusiones en $0; botón central "Elegir formato de dispensador".
  4. Formato de dispensador (Portátil o Muro de Coctelería con auto-avance sin barra inferior).
  5. Catálogo de cócteles interactivo con medidor de litros sugeridos vs seleccionados y botón de cotización.
- **Modal de checkout ("Resumen de Cotización")**:
  - Incorpora Fecha del Evento y Temática directamente en el formulario (sin tarjeta contenedora redundante).
  - Deduplicación de temática "Otro" (filtrado de duplicados y opción única al final con campo condicional para especificar temática).
- **Navegación en Shell**:
  - "Reiniciar" en esquina superior derecha restablece y lleva a `/eventos`.
  - "Volver al inicio" en paso 1 lleva a `/cotizar`.
- **Ocultamiento en scroll**:
  - Menú sándwich (`Navbar.tsx`) y botón flotante de WhatsApp (`FloatingWhatsapp.tsx`) ahora se ocultan suavemente al hacer scroll hacia abajo y reaparecen al subir o al llegar al tope (aplicado exclusivamente en `/eventos` y `/barriles`). Default de WhatsApp ajustado al borde izquierdo.


- Todas las secciones admin con pestañas persisten en `?tab=` al recargar (mismo patrón que Recetario).
- **Nuevo**: Productos (`categories` / `units` / `gallery`) y Configuración (`events` / `system` / `comunas`).
- **Alineado**: Gastos y Recordatorios usan el mismo helper (`lib/adminTabUrl.ts`): Link + `replaceState` (sin refetch al cambiar de pestaña).
- Ya tenían URL: Recetario, Estadísticas, Clientes (`?stage=`), Cotizaciones (`?status=`).
- Archivos: `lib/adminTabUrl.ts`, `app/admin/products/*`, `app/admin/settings/*`, `app/admin/gastos/*`, `app/admin/reminders/RemindersClient.tsx`, `app/admin/recetario/RecetarioClient.tsx`.

### 08-09-2026 (Sesión 119) — Recetario: pestañas con URL persistente

- Las pestañas de `/admin/recetario` (Producción, Recetas, Insumos) ahora viven en query `?tab=`.
- Recargar o compartir deja en la misma pestaña: `/admin/recetario?tab=recetas`, `?tab=insumos`. Producción es el default (sin query).
- Cambio de pestaña usa `history.replaceState` (sin refetch de insumos/recetas). El servidor lee `searchParams.tab` al cargar.
- Archivos: `app/admin/recetario/page.tsx`, `app/admin/recetario/RecetarioClient.tsx`.

### 08-09-2026 (Sesión 118) — Subida de oferta desechables + quitar banner lanzamiento

- **Precios**: `offer_price` de los 25 barriles 5L desechables (`is_disposable = true`) subió **+$5.000**. Precio lista sin cambios. Ej: Pisco Sour $47.990 → $52.990; Mojito Tradicional $39.990 → $44.990; Margarita $71.990 → $76.990.
- **Frontend `/barriles`**: se eliminó la tarjeta “Oferta de Lanzamiento / 20% de descuento por tiempo limitado”.
- **Gateway `/cotizar`**: se quitó el badge “20% OFF Lanzamiento” (misma campaña); queda “¡Nuevo Formato!”.
- Archivos: `app/barriles/page.tsx`, `components/wizard/CotizarGateway.tsx`. Datos en `product_prices` (producción). Caché catálogo 5 min.

### 08-09-2026 (Sesión 117) — Hardening seguridad post-auditoría

- **Zero Trust**: `createQuote` público solo `{ state, confirmNow? }`; catálogo vía `fetchAllProductData()`. Admin: `createQuoteAdmin` + `validateSession()`. `confirmQuoteCore` recalcula precios desde catálogo; confirm solo desde `status=draft` con UPDATE atómico.
- **Sesión admin**: cookie HMAC firmada (no hash estático del password); `timingSafeEqual`; `requireAdmin()` en RSC; logout con path `/admin`.
- **Rate limit**: `lib/rateLimit.ts` en login, cotizar, confirmar, `/api/v1`.
- **Higiene**: Zod whitelist en `updateQuoteAdmin` / productos / status; upload MIME allowlist; CSP + HSTS en `vercel.json`; escape fórmulas TXT export.
- **Vercel Firewall (manual)**: sugerido POST login 5/min/IP; `/api/v1/*` 60/min/IP.

### 08-09-2026 (Sesión 116) — Google Contacts phone-only desde admin

- Cotización, reserva y venta directa desde admin ya sincronizaban Google Contacts, pero se abortaba si no había email.
- Ahora se sincroniza con email y/o celular: si no hay `google_contact_id`, busca por teléfono/email; si no existe, crea el contacto y guarda el ID.
- El wizard público sigue exigiendo email para cotizar/confirmar; admin puede crear clientes solo con celular.
- Archivo: `lib/services/googleSyncService.ts`.

### 25-09-2026 (Sesión 121) — Fixes Google Calendar (temática 'Otro' + horario Chile) y autofill retiro admin

- **Google Calendar: Temática 'Otro'**: Al cotizar/confirmar con temática "Otro" (o ingresada manualmente), se guardaba `event_type_other` y `event_type_id = null`. En Google Calendar figuraba en `null` / vacío porque solo se leía `quote.event_type_id`. Ahora `variables.event_type` en [googleSyncService.ts](file:///d:/Webs/cocktailsontap.cl/lib/services/googleSyncService.ts) prioriza `quote.event_type_other` cuando `event_type_id` es null o 'Otro', o el nombre de `event_types(name)`. Además, se agregó `event_types(name)` a las consultas de admin para que las plantillas de Calendar muestren el nombre de la temática.
- **Google Calendar: Horarios post cambio de hora Chile**: Los horarios de reserva y retiro se estaban enviando con el offset `-04:00` hardcodeado (`${date}T${time}:00-04:00`), lo que provocaba un desfase de 1 hora al entrar el horario de verano de Chile (`-03:00`). Ahora [googleSyncService.ts](file:///d:/Webs/cocktailsontap.cl/lib/services/googleSyncService.ts) genera `dateTime` local (`${date}T${time}:00`) sin offset hardcodeado, permitiendo a la API de Google Calendar usar el `timeZone: 'America/Santiago'`, respetando automáticamente el horario exacto configurado.
- **Admin: Autollenado de fecha y horario de retiro**: En [CreateQuoteManualClient.tsx](file:///d:/Webs/cocktailsontap.cl/app/admin/quotes/new/CreateQuoteManualClient.tsx), al seleccionar o modificar la fecha del evento, se completan automáticamente la fecha de retiro al día siguiente (`calculateMaxPickupDate`) y el horario de retiro en `12:00 a 14:00`.
- Archivos: `lib/services/googleSyncService.ts`, `lib/types.ts`, `app/actions/admin/adminActions.ts`, `app/admin/quotes/new/CreateQuoteManualClient.tsx`.

### 01-10-2026 (Sesión 122) — Fixes Admin: Horario de Retiro en Cotizaciones, Regiones Nacionales en Admin y Categoría Padre en Gastos

- **Admin Cotizaciones: Edición de Horario de Retiro y "Todo el Día"**:
  - Se corrigió el desborde horizontal (overflow) en PC en el campo de horario de retiro dentro de `QuoteOperationalSummary.tsx` ampliando el grid a `minmax(180px, 1fr)`, asignando `span 2` y `minWidth: 220px` al bloque de horario, e incorporando `min-w-0` a los inputs.
  - Se corrigió la persistencia al editar cuando el retiro es "Todo el día" (mismo día o sin rango horario específico). Se normaliza a `'--:--'` en frontend y en el Server Action `updateQuoteAdmin`, y se actualizó `UpdateQuoteAdminSchema` en `lib/types.ts` para aceptar `pickup_time`, `pickup_date`, `event_date` y `dispenser` con transformaciones limpias a `null` si vienen vacíos.
- **Admin Crear Cotización: Selección de todas las regiones de Chile**:
  - En `RegionComunaFields.tsx`, cuando `variant === 'admin'`, se listan todas las regiones activas del país ordenadas por `display_order`, manteniendo a la Región Metropolitana como selección predeterminada.
  - El wizard público del cliente (`/cotizar`) continúa filtrado estrictamente según la disponibilidad del servicio (`filterRegionsForService`).
- **Admin Gastos: Modificación de categoría principal en subcategorías**:
  - En `app/actions/admin/gastosActions.ts`, se actualizó `updateExpenseSubcategory` para permitir modificar `category_id`, actualizando a la vez los registros históricos en la tabla `expenses` (`WHERE subcategory_id = ...`) para mantener la integridad relacional.
  - En `app/admin/gastos/GastosClient.tsx`, se reemplazó el inline text input por un modal de edición completo que permite renombrar la subcategoría y reasignar su categoría padre mediante un selector.
- Archivos: `lib/types.ts`, `app/actions/admin/adminActions.ts`, `app/admin/quotes/[id]/QuoteDetailClient.tsx`, `app/admin/quotes/[id]/QuoteOperationalSummary.tsx`, `components/ui/RegionComunaFields.tsx`, `app/actions/admin/gastosActions.ts`, `app/admin/gastos/GastosClient.tsx`.

### 01-10-2026 (Sesión 123) — Landing: Rediseño sección cócteles a formato Carta informativa

- **Rama**: `feature/landing-carta-cocteles`.
- **Enfoque informativo**: Se transformó `components/sections/CoctelesSection.tsx` en una "Carta" elegante y minimalista a 2 columnas, eliminando la duplicidad del flujo de compra (carrito, `useCart`, `ProductCatalog`, selector de tamaños y precios) de la landing `/`.
- **Contenido y estilo**: Título "Nuestros Cócteles" para total consistencia con el navbar y enlaces del sitio. Copy enfocado en calidad artesanal, frescura de insumos y preparación sin esperas, con insignias de beneficios (100% Natural, Listos para servir, Calidad Premium).
- **Filtro de categorías**: Se excluye la categoría `Otros` de la carta, ya que corresponde a complementos/insumos de compra desechable (hielos, vasos, etc.) y no a cócteles.
- **Balanceo visual en PC**: Se estructuró la carta en dos columnas simétricas: columna izquierda para 'Cocktails' (13 variedades) y columna derecha para 'Combinados' (6 variedades) + 'Mocktails' (6 variedades), eliminando el espacio en blanco y logrando un balance 50/50 perfecto en PC.
- **Llamados a la Acción (CTA)**: Tarjeta final que invita a celebrar con dos accesos directos hacia `/eventos` y `/barriles`.
- Archivo: `components/sections/CoctelesSection.tsx`.

### 01-10-2026 (Sesión 124) — Atribución Meta Ads CAPI 360° (Click ID fbc y fbp persistente)

- **Captura Server-Side resistente a Safari ITP (`proxy.ts`)**:
  - Se amplió el matcher del proxy para interceptar visitas a páginas públicas.
  - Al recibir `?fbclid=...`, el proxy fija automáticamente la cookie HTTP oficial de primer dominio `_fbc = fb.1.<ts>.<fbclid>` (90 días, `SameSite=Lax`, Secure en prod) y fija `_fbp` si no existe.
- **Captura y Respaldo Client-Side (`lib/attribution.ts` + `MetaPixel.tsx`)**:
  - `initClientMetaAttribution`: captura `fbclid` de la URL, sincroniza cookies `_fbc` / `_fbp` y respalda en `localStorage` (`cot_meta_fbc`, `cot_meta_fbp`, `cot_meta_fbclid`).
  - Se ejecuta en el montaje de `MetaPixel.tsx` y en cada cambio de ruta.
- **Formularios y Server Actions (Eventos y Barriles)**:
  - En `DirectWizardShell.tsx` (barriles) y `EventWizardShell.tsx` (eventos), `createQuote` recibe `fbc` y `fbp`.
  - En `DirectQuoteView.tsx` y `EventQuoteView.tsx`, `confirmQuote` envía `fbc` y `fbp`.
  - En `createQuoteCore.ts` y `confirmQuoteCore.ts`, se leen cookies/parámetros, se registra el touchpoint en la tabla `client_touchpoints` con `meta_fbc` / `meta_fbp` y se pasa a `advanceClientStage`.
  - Herencia automática: confirmaciones días después rescatan el `meta_fbc` histórico de `client_touchpoints` para `Purchase` CAPI.
- **API v1 (`/api/v1/quotes` y `/api/v1/direct-sales`)**:
  - Se ampliaron `IntegrationEventQuoteSchema` e `IntegrationDirectSaleSchema` en `lib/integrationSchemas.ts` para aceptar `fbc`, `fbp` y `ctwaClid`.
  - `lib/integrationApi.ts` y los routes HTTP reenvían estos parámetros a `createQuoteCore`.
- Archivos: `lib/attribution.ts`, `proxy.ts`, `components/shared/MetaPixel.tsx`, `app/actions/createQuote.ts`, `lib/services/createQuoteCore.ts`, `lib/services/confirmQuoteCore.ts`, `lib/types.ts`, `lib/integrationSchemas.ts`, `lib/integrationApi.ts`, `app/api/v1/quotes/route.ts`, `app/api/v1/direct-sales/route.ts`, `components/wizard/direct/DirectWizardShell.tsx`, `components/wizard/events/EventWizardShell.tsx`, `components/quote/DirectQuoteView.tsx`, `components/quote/EventQuoteView.tsx`.

### 02-10-2026 (Sesión 125) — Rediseño sin fricción del Wizard de Eventos (/eventos)

- **Rama**: `feat/event-wizard-redesign`.
- **Objetivo**: Eliminar la sobrecarga cognitiva inicial del primer paso de `/eventos`, postergando fecha y temática para el checkout y ofreciendo un cálculo de propuesta y presupuesto estimado transparente e instantáneo.
- **Flujo de 5 Pasos**:
  1. **Paso 1: Invitados (`EventStepGuests.tsx`)**: Chips táctiles rápidos de un toque (`[30] [50] [80] [100] [150] [Personalizado]`) con avance automático suave o selector numérico.
  2. **Paso 2: Tragos p/p (`EventStepDrinks.tsx`)**: Tarjetas de elección guiada (Barra Complemento 2 tr/p, Recomendado Estándar 3 tr/p con badge dorada, Personalizado 4+ tr/p) con cálculo en vivo de cócteles totales.
  3. **Paso 3: Propuesta Sugerida (`EventStepProposal.tsx`)**: Cálculo automático de cobertura (cócteles totales, litros sugeridos y variedades recomendadas), presupuesto estimado ($ total y por cóctel) usando promedios reales del catálogo (`calculateEstimatedProposal`), y cuadrícula de beneficios/inclusiones a costo $0 con modal descriptivo.
  4. **Paso 4: Dispensador (`EventStepDispenser.tsx`)**: Comparativa visual entre Dispensador Portátil ($0 instalación) y Muro de Coctelería ($50.000 instalación) con imágenes, características, modal ampliado y advertencia amigable si la sugerencia es <30L.
  5. **Paso 5: Catálogo de Cócteles (`EventWizardCatalog.tsx`)**: Selección de cócteles del catálogo con barra de progreso de litros sugeridos.
  6. **Checkout Modal (`EventWizardCheckoutModal.tsx`)**: Los datos del evento removidos del paso 1 (Fecha tentativa y Temática) se integraron en el formulario final junto a Nombre, Apellido, Email, WhatsApp, Región y Comuna.
- **Lógica y Hooks (`lib/wizardLogic.ts`, `hooks/useWizard.ts`)**:
  - `calculateSmartConfig`: ahora retorna `varietiesCount` y `counts` de barriles.
  - `calculateEstimatedProposal`: estima el presupuesto de la propuesta de eventos basándose en el precio de oferta mínimo real por tamaño de la categoría `Cocktails` (evitando promedios inflados con cócteles premium o combinados/mocktails) y entregando el valor exacto de catálogo (Opción A).
  - `useWizard`: se adaptó la guarda de refresco para eventos y se actualizó `validateStep` para soportar las reglas de los 5 pasos y el formulario final.
- **Archivos creados/modificados**:
  - Creados: `components/wizard/events/EventStepGuests.tsx`, `components/wizard/events/EventStepDrinks.tsx`, `components/wizard/events/EventStepProposal.tsx`, `components/wizard/events/EventStepDispenser.tsx`.
  - Modificados: `components/wizard/events/EventWizardShell.tsx`, `components/wizard/events/EventWizardCatalog.tsx`, `components/wizard/events/EventWizardCheckoutModal.tsx`, `lib/wizardLogic.ts`, `hooks/useWizard.ts`.

### 02-10-2026 (Sesión 126) — Optimización del Presupuesto Sugerido y Rendimiento de Barriles (/eventos?step=3)

- **Unificación de Rendimiento en `calculateSmartConfig` (`lib/wizardLogic.ts`)**:
  - Se eliminó la regla histórica dividida y obsoleta de $1\text{L} = 6\text{ cócteles}$ internos vs $1\text{L} = 5\text{ cócteles}$ cliente.
  - Ahora todo el motor de cálculo y visualización utiliza de forma consistente la constante oficial `COCKTAILS_PER_LITER = 5` (vaso de 200ml: 5L = 25, 10L = 50, 20L = 100, 30L = 150 cócteles).
  - Se corrigió también la venta directa (`isDirect`), calculando barriles desechables de 5L a razón de 25 cócteles por barril en vez de 30.
  - Se amplió el espacio de búsqueda de combinaciones y se agregó criterio de desempate por homogeneidad de tamaños (`distinctSizes`), prefiriendo por ejemplo dos barriles simétricos de 20L antes que mezclar 30L + 10L.
  - Resultados:
    - 100 personas x 2 tragos (200 cócteles) $\rightarrow$ **2 Barriles de 20L** (40L = 200 cócteles exactos, 2 variedades).
    - 150 personas x 2 tragos (300 cócteles) $\rightarrow$ **2 Barriles de 30L** (60L = 300 cócteles exactos, 2 variedades).
    - 50 personas x 2 tragos (100 cócteles) $\rightarrow$ **2 Barriles de 10L** (20L = 100 cócteles exactos, 2 variedades).
    - 50 personas x 3 tragos (150 cócteles) $\rightarrow$ **3 Barriles de 10L** (30L = 150 cócteles exactos, 3 variedades).
    - 25 personas x 1 trago (25 cócteles) $\rightarrow$ **1 Barril de 5L** (5L = 25 cócteles exactos, 1 variedad).
- **Ajuste en `calculateEstimatedProposal` (`lib/wizardLogic.ts`)**:
  - Filtra específicamente por la categoría `Cocktails` (`category.toLowerCase() === 'cocktails'`) y toma el **precio de oferta mínimo real** por tamaño de barril (`min(offerPrice)` en formato arriendo `!isDisposable && unit === 'L'`).
  - Opción A: valor real de catálogo sin redondeo a miles.
- **UI (`EventStepProposal.tsx` y `EventStepDrinks.tsx`)**:
  - En `EventStepProposal.tsx`: Se actualizó la leyenda inferior de la tarjeta de presupuesto estimado de *"Basado en promedio del catálogo"* a *"Calculado desde cócteles base"*.
  - En `EventStepDrinks.tsx` (Paso 2): Se reemplazaron los botones fijos `[4, 5, 6, 7]` de la tarjeta "Personalizado" por un drawer desplegable idéntico al del Paso 1, permitiendo al usuario **escribir manualmente la cantidad exacta de cócteles por persona** con cálculo de total de cócteles en vivo y botón de confirmación.

### 11-10-2026 (Sesión 127) — Refactorización Módulo de Cobertura y Métodos de Envío (Admin + Checkout)

- **Separación de Vistas en Cobertura y Despacho (`admin/settings?tab=cobertura`)**:
  - Sub-pestañas: `[ 🚚 Métodos de Envío ]` y `[ 🗺️ Matriz de Comunas y Cobertura ]`.
  - **Métodos de Envío (`ShippingMethodsCards.tsx`)**:
    - **Transporte Propio (Desechables)**: Días de operación (ej: Lun-Vie), días de anticipación (lead time), bloqueo de fechas calendario (blackout dates), ventana de entrega ("todo el día"), umbral de envío gratis opcional por monto o litros, y herramienta de copia masiva de tarifas base ("Copiar tarifa a todas las comunas de una región").
    - **Transporte y Montaje (Eventos)**: Configurable independientemente (Lun-Dom, 5 días de anticipación, bloqueo de fechas por alta demanda, regla de envío gratis por litros o monto, copia masiva de flete base).
    - **Blue Express (Courier Nacional)**: Gestión de tarifas por bulto M/L (misma zona, centro, extremo), días de despacho a courier, anticipación y bloqueo de fechas.
    - **+ Agregar Nuevo Método**: Soporte extensible para nuevos couriers de reparto en Santiago o regiones.
  - **Matriz de Comunas (`CoverageSettings.tsx`)**:
    - Mantiene la tabla geográfica por región y comuna con búsqueda rápida, edición directa de tarifas, carrier preferido (`own` vs `blue_express`), zona Blue Express, y botón para aplicar tarifas masivas por región.
- **Validación de Fechas en Wizard y Checkout**:
  - `lib/shippingMethods.ts`: Funciones `validateShippingDate`, `isDateBlocked`, `isWeekdayAllowed`, `getMinSelectableDate` y `isFreeShippingApplicable`.
  - En venta directa (`DirectWizardCheckoutModal.tsx` y `DirectQuoteView.tsx`): selector de fecha con `min` dinámico y validación de anticipación, días de entrega y fechas bloqueadas.
  - En eventos (`EventWizardCheckoutModal.tsx` y `EventQuoteView.tsx`): selector con `min` dinámico (5 días por defecto o configurado) y validación de días permitidos y fechas bloqueadas.
  - En backend (`createQuoteCore.ts` y `confirmQuoteCore.ts`): validación Zero Trust server-side de fechas y carrier activo antes de persistir la cotización o reserva.
- **Nuevo Selector de Fecha Interactivo (`components/ui/ShippingDatePicker.tsx`)**:
  - Reemplazó los `<input type="date">` nativos del navegador (los cuales no soportan deshabilitar fechas individuales arbitrarias en su menú desplegable nativo).
  - Despliega un calendario flotante con navegación de meses, días de la semana y estados claros:
    - Fechas bloqueadas (`blockedDates`): estilizadas en fondo rojo suave, tachadas, con icono de candado e imposibles de cliquear (`cursor-not-allowed`, `pointer-events-none`).
    - Días fuera de anticipación o días no operativos de la semana: deshabilitados en gris suave.
    - Fechas disponibles: resaltadas con interacción suave.
    - Tipografía refinada: alineada con Outfit, sin negritas agresivas, formato en español natural ("Jueves, 15 de octubre de 2026"), días circulares orgánicos e icono chevron sutil idéntico a los selects de la plataforma.
    - **Posicionamiento inteligente (Auto-flip)**: Detección dinámica de colisiones y espacio disponible (`updatePlacement`). Calcula el espacio inferior y superior tanto respecto a la ventana del navegador (`viewport`) como al contenedor con scroll del modal (`.overflow-y-auto`). Si el espacio inferior es insuficiente (< 340px) y hay más espacio arriba, el calendario se despliega automáticamente hacia arriba (`bottom-full mb-1.5`), evitando que quede cortado u oculto por el borde del modal. Sincronizado reactivamente ante eventos de resize y scroll (capture phase).
  - Integrado en todos los flujos: `EventWizardCheckoutModal.tsx`, `DirectWizardCheckoutModal.tsx`, `EventQuoteView.tsx` y `DirectQuoteView.tsx`.
- **Persistencia**:
  - Guardado en `site_settings` bajo la clave `shipping_methods_config` (`category: 'shipping'`).
  - Cache invalidado con `revalidateCoveragePaths` y re-fetch en catálogo vía `serverData.ts`.
- **Archivos creados/modificados**:
  - Creados: `lib/shippingMethods.ts`, `components/admin/ShippingMethodsCards.tsx`, `components/ui/ShippingDatePicker.tsx`.
  - Modificados: `app/actions/admin/adminActions.ts`, `app/admin/settings/SettingsClient.tsx`, `components/admin/CoverageSettings.tsx`, `components/quote/DirectQuoteView.tsx`, `components/quote/EventQuoteView.tsx`, `components/wizard/direct/DirectWizardCheckoutModal.tsx`, `components/wizard/events/EventWizardCheckoutModal.tsx`, `lib/serverData.ts`, `lib/services/confirmQuoteCore.ts`, `lib/services/createQuoteCore.ts`, `lib/types.ts`, `lib/wizardLogic.ts`.

---

*Ultima actualizacion: 11-10-2026 (Sesión 127)*
