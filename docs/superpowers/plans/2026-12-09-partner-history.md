# Historial de parejas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que cada contacto tenga un historial de parejas (nombre libre, enlace opcional a un contacto, fecha de inicio y fin, nota) con años juntos y aniversario en el calendario, en backend, web y app.

**Architecture:** Tabla nueva `contact_partnerships` con id propio, copiando en cada capa el patrón de `locations` (también tiene id propio y sincroniza). El aniversario se calcula desde `start_date` con una función pura por cliente.

**Tech Stack:** Go + Postgres (chi, pgx), SvelteKit (web), Expo/React Native + SQLite (native-client), tests con `go test`, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-09-partner-history-design.md`

## Global Constraints

- Migración nueva: `backend/pkg/migrate/migrations/016_partnerships.sql`.
- Tabla `contact_partnerships`: `user_id`, `partnership_id` (PK compuesta con `user_id`), `contact_id`, `partner_name TEXT NOT NULL`, `partner_contact_id TEXT NULL`, `start_date TEXT NULL`, `end_date TEXT NULL` (`YYYY-MM-DD`), `notes TEXT NULL`, `updated_at BIGINT`, `deleted INT`.
- Validación: `partner_name` no vacío tras `trim`; si hay ambas fechas, `end_date >= start_date`; `partner_contact_id` distinto de `contact_id`.
- El aniversario se calcula desde `start_date` (opción A); no existe campo de boda.
- Solo las parejas actuales (sin `end_date`) dan aniversario, en la tarjeta y en el calendario.
- Borrado lógico (`deleted`) y `updated_at` en milisegundos, como las demás tablas.
- Textos en español e inglés. Sin Co-Authored-By ni "Generated with" en los commits.
- Sin notificaciones push, sin exportar a Google/Outlook, sin mostrar "pareja de X" en la ficha enlazada.

## Review Focus

- `end_date` anterior a `start_date`: el backend responde 400 y los formularios no dejan guardar.
- Pareja con `partner_contact_id` igual al propio contacto: se rechaza.
- Inicio el 29 de febrero: el aniversario cae el 28 de febrero en años no bisiestos.
- `start_date` hoy o en el futuro: años juntos = 0, nunca negativo.
- Contacto enlazado borrado: el nombre se conserva, el enlace desaparece y la tarjeta no falla.
- La misma persona dos veces: dos filas, ninguna pisa a la otra (también al sincronizar).
- Un borrado (tombstone) recibido en el pull quita la fila local.

---

### Task 1: Backend — tabla, modelo, validación, CRUD y rutas

**Files:**
- Create: `backend/pkg/migrate/migrations/016_partnerships.sql`
- Create: `backend/pkg/app/partnership.go` (validación y handlers)
- Create: `backend/pkg/app/partnership_test.go`
- Modify: `backend/pkg/model/model.go` (nuevo tipo)
- Modify: `backend/pkg/store/store.go` (CRUD tras el bloque de Locations; sección `partnerships` en `GetContactFull`, línea ~446)
- Modify: `backend/pkg/app/app.go` (rutas junto a las de locations, línea ~122)

**Interfaces:**
- Produces: `model.ContactPartnership{UserID, ContactID, PartnershipID, PartnerName string; PartnerContactID, StartDate, EndDate, Notes *string}` con tags json `user_id, contact_id, partnership_id, partner_name, partner_contact_id, start_date, end_date, notes`.
- Produces: `func validatePartnership(p model.ContactPartnership) error` en package `app`.
- Produces: `Store.ListPartnerships(userID, contactID string, limit, offset int) ([]model.ContactPartnership, int, error)`, `CreatePartnership(userID, contactID string, p model.ContactPartnership) (model.ContactPartnership, error)`, `UpdatePartnership(userID, contactID string, p model.ContactPartnership) error`, `DeletePartnership(userID, contactID, partnershipID string) error`.
- Rutas: `GET/POST /contacts/{id}/partnerships`, `PUT/DELETE /contacts/{id}/partnerships/{partnershipId}`.

- [ ] **Step 1: Write the failing tests** in `partnership_test.go`: `TestValidatePartnership` en tabla con estos casos: nombre vacío y `"   "` → error que contiene `partner_name`; `end_date` `2018-01-01` con `start_date` `2019-03-12` → error que contiene `end_date`; fecha `2019-13-40` → error que contiene `start_date`; `partner_contact_id` igual a `ContactID` → error que contiene `partner_contact_id`; solo nombre → nil; inicio sin fin → nil; inicio igual a fin → nil.
- [ ] **Step 2: Run** `cd backend && go test ./pkg/app -run TestValidatePartnership` — Expected: FAIL, `validatePartnership` no definido.
- [ ] **Step 3: Implement** `validatePartnership` con `time.Parse("2006-01-02", …)` y las reglas de Global Constraints.
- [ ] **Step 4: Run** el mismo comando — Expected: PASS.
- [ ] **Step 5: Migración y modelo.** Crear la tabla con PK `(user_id, partnership_id)`, índice `(user_id, contact_id)` e índice `(user_id, updated_at)`, y `model.ContactPartnership`.
- [ ] **Step 6: Store y rutas.** CRUD copiando Locations; `partnership_id` con `genID("par")` si viene vacío. Las lecturas devuelven `partner_contact_id` solo si ese contacto existe y `COALESCE(deleted,0)=0` (LEFT JOIN a `contacts`). Los handlers llaman a `validatePartnership` y responden 400 con su mensaje. Orden de la lista: `start_date DESC NULLS LAST, partnership_id`. Añadir `section("partnerships", …)` en `GetContactFull`.
- [ ] **Step 7: Verify** `cd backend && go build ./... && go vet ./... && go test ./...` — Expected: todo pasa.
- [ ] **Step 8: Commit** `feat(backend): partnerships table, validation and CRUD`.

---

### Task 2: Backend — sync, exportación, importación y borrado de cuenta

**Files:**
- Modify: `backend/pkg/store/sync.go` (tipo `SyncPartnership`, campo `Partnerships []SyncRow[SyncPartnership] json:"partnerships"`, inicialización vacía en ~147, consulta de pull junto a Nationalities)
- Modify: `backend/pkg/store/sync_push.go` (`UpsertPartnership`, `SoftDeletePartnership`)
- Modify: `backend/pkg/app/sync_push.go` (`entityRanks["partnership"] = 13`; casos de upsert y de borrado como `location`)
- Modify: `backend/pkg/store/export.go`, `backend/pkg/store/import.go`, `backend/pkg/store/delete_account.go`
- Test: `backend/pkg/app/sync_push_test.go`, `backend/pkg/store/export_test.go`

**Interfaces:**
- Consumes: `model.ContactPartnership` y `validatePartnership` (Task 1).
- Produces: `Store.UpsertPartnership(userID, contactID string, p model.ContactPartnership) error`, `Store.SoftDeletePartnership(userID, contactID, partnershipID string) error`, `ExportData.Partnerships []SyncPartnership json:"partnerships"`.

- [ ] **Step 1: Write the failing tests.** En `sync_push_test.go`, siguiendo el caso de location: un cambio `partnership` con `partner_name` vacío → `invalid`; con `end_date` anterior a `start_date` → `invalid`; válido → `applied`. En `export_test.go`: `ExportData` incluye las parejas de contactos exportados y omite las de contactos no seleccionados.
- [ ] **Step 2: Run** `cd backend && go test ./pkg/app ./pkg/store` — Expected: FAIL.
- [ ] **Step 3: Implement** upsert (`ON CONFLICT (user_id, partnership_id)` que pone `deleted = 0`), soft delete, pull, export, import (mismo mecanismo `jsonb_populate_recordset` que las demás tablas) y `"contact_partnerships"` en `userOwnedTables` antes de `"contacts"`. El push valida con `validatePartnership`. vCard, Google y Outlook no exportan parejas (decisión del diseño).
- [ ] **Step 4: Run** `cd backend && go test ./... && go vet ./...` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(backend): sync, export, import and account deletion for partnerships`.

---

### Task 3: Backend — endpoint de aniversarios para el calendario web

**Files:**
- Modify: `backend/pkg/store/store.go` (`ListAnniversaries`), `backend/pkg/app/app.go` (ruta `GET /anniversaries` junto a `/birthdays`, handler al estilo de `getBirthdays`)
- Test: `backend/pkg/app/partnership_test.go`

**Interfaces:**
- Produces: `Store.ListAnniversaries(userID string, month int) ([]model.Anniversary, error)` con `model.Anniversary{ContactID, ContactName, PartnerName string; StartDate string}`; solo parejas con `end_date IS NULL`, `deleted = 0`, `start_date` no nulo y mes igual al pedido. Respuesta: `GET /api/anniversaries?month=3` → `{"data":[...]}` como `paginatedResp`.

- [ ] **Step 1: Write the failing test** `TestParseAnniversaryMonth`: `"3"` → 3; `""`, `"0"`, `"13"`, `"x"` → error.
- [ ] **Step 2: Run** `cd backend && go test ./pkg/app -run TestParseAnniversaryMonth` — Expected: FAIL.
- [ ] **Step 3: Implement** `parseAnniversaryMonth(s string) (int, error)`, la consulta (`EXTRACT(MONTH FROM start_date::date)`) y el handler.
- [ ] **Step 4: Run** `cd backend && go test ./... && go build ./...` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(backend): anniversaries endpoint`.

---

### Task 4: Web — resumen de pareja y aniversario (función pura)

**Files:**
- Create: `web/src/lib/partnerships.js`, `web/src/lib/partnerships.test.js`

**Interfaces:**
- Produces: `partnershipSummary(p: {start_date?: string|null, end_date?: string|null}, today: Date = new Date()) → { current: boolean, years: number|null, anniversary: {month: number, day: number}|null }`. `years` = años cumplidos hasta `end_date` (o hasta `today` si es actual); `null` sin `start_date`. `anniversary` solo si es actual y hay `start_date`.
- Produces: `anniversaryDay(startDate: string, year: number) → number|null` (día del mes del aniversario en ese año; 29 feb → 28 en años no bisiestos).
- Produces: `sortPartnerships(list) → list` (actual primero, luego `start_date` descendente, sin fecha al final).

- [ ] **Step 1: Write the failing tests** (`node --test src/lib/*.test.js`): inicio `2019-03-12`, sin fin, hoy `2026-03-11` → `{current:true, years:6, anniversary:{month:3,day:12}}`; hoy `2026-03-12` → `years:7`; inicio `2015-06-01` fin `2018-05-31` → `{current:false, years:2, anniversary:null}`; inicio futuro → `years:0`; sin inicio → `years:null, anniversary:null`; `anniversaryDay('2020-02-29', 2025)` → 28 y `(…, 2028)` → 29; `sortPartnerships` ordena como se describe.
- [ ] **Step 2: Run** — Expected: FAIL, módulo no existe.
- [ ] **Step 3: Implement** las tres funciones sin dependencias.
- [ ] **Step 4: Run** `cd web && node --test src/lib/*.test.js` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): partnership summary and anniversary helpers`.

---

### Task 5: Web — tarjeta "Parejas" en la ficha y sección en la edición

**Files:**
- Modify: `web/src/routes/contacts/[id]/+page.svelte` (tarjeta tras Ubicaciones, línea ~552; añadir `['partnership','itemPartnership']` a la lista de ~597), `web/src/routes/contacts/[id]/edit/+page.svelte` (sección `partnership`, colección con `saveCollection(partnerships, original.partnerships, '/api/contacts/${id}/partnerships', 'partnership_id')`), `web/src/lib/i18n.svelte.js` (es/en)

**Interfaces:**
- Consumes: `partnershipSummary`, `sortPartnerships` (Task 4); `c.partnerships` del detalle (Task 1).

- [ ] **Step 1:** Tarjeta: por pareja, nombre (enlace `/contacts/{partner_contact_id}` si existe, texto si no), rango "Desde 12 mar 2019 · actual · 6 años" o "2015 – 2018 (2 años)", "Aniversario: 12 de marzo" solo si es actual, y la nota. Botones Añadir y Editar con los mismos componentes que Ubicaciones. Claves i18n: `partnershipTitle`, `itemPartnership`, `partnershipName`, `partnershipLinked`, `partnershipStart`, `partnershipEnd`, `partnershipCurrent`, `partnershipYears`, `partnershipAnniversary`, `partnershipNotes`, `partnershipDateOrder`.
- [ ] **Step 2:** Edición: fila con nombre, selector de contacto enlazado (reutiliza la búsqueda de contactos de la sección Relaciones), `start_date`, `end_date` y nota; botón Guardar deshabilitado y mensaje `partnershipDateOrder` si `end_date < start_date`; el selector excluye al propio contacto.
- [ ] **Step 3: Verify** `cd web && pnpm check && node --test src/lib/*.test.js && pnpm build` — Expected: 0 errores, tests pasan, build OK.
- [ ] **Step 4: Verify en navegador** con Playwright (hay uno en `/home/kv/.local/share/mise/installs/npm-playwright/latest/node_modules`): alta de una pareja, edición, borrado, y enlace que navega a la otra ficha.
- [ ] **Step 5: Commit** `feat(web): partnerships card and edit section`.

---

### Task 6: Web — aniversarios en el calendario

**Files:**
- Modify: `web/src/routes/calendar/+page.svelte`, `web/src/lib/i18n.svelte.js`

**Interfaces:**
- Consumes: `GET /api/anniversaries?month=` (Task 3), `anniversaryDay` y `partnershipSummary` (Task 4).

- [ ] **Step 1:** Cargar aniversarios del mes mostrado junto a los cumpleaños (misma caché y el mismo manejo de errores). Marcar el día con un icono distinto al de cumpleaños (`Heart` de `@lucide/svelte`); el modal del día lista "Nombre y pareja · N años" bajo los cumpleaños. Año de la fecha de inicio igual o posterior al mostrado: no se lista (años = 0 no se muestra).
- [ ] **Step 2: Verify** `cd web && pnpm check && pnpm build` — Expected: OK. Revisión visual con Playwright de un mes con un aniversario.
- [ ] **Step 3: Commit** `feat(web): anniversaries in the calendar`.

---

### Task 7: App — resumen de pareja y aniversario (función pura)

**Files:**
- Create: `native-client/utils/partnerships.ts`, `native-client/tests/partnerships.test.mjs`

**Interfaces:**
- Produces: las mismas tres funciones y con la misma semántica que en Task 4: `partnershipSummary`, `anniversaryDay`, `sortPartnerships` (copia en TypeScript, como ya se hace con otras utilidades).
- Produces: `validatePartnershipInput(input: {name: string; start?: string|null; end?: string|null}): {ok: true; value: {name: string; start: string|null; end: string|null}} | {ok: false; error: 'name' | 'dateOrder' | 'date'}`.

- [ ] **Step 1: Write the failing tests** con los mismos casos de la Task 4 más: `validatePartnershipInput` con nombre `"  "` → `{ok:false,error:'name'}`; fin anterior a inicio → `'dateOrder'`; `2019-13-40` → `'date'`; nombre con espacios alrededor → recortado.
- [ ] **Step 2: Run** `cd native-client && node --test tests/partnerships.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement** en `partnerships.ts` sin imports de react-native, para que corra bajo `node --test` (patrón de `placeRecords.ts`).
- [ ] **Step 4: Run** el mismo comando — Expected: PASS.
- [ ] **Step 5: Commit** `feat(native): partnership helpers`.

---

### Task 8: App — esquema local y sincronización

**Files:**
- Modify: `native-client/utils/dbSchema.js` (tabla en el esquema inicial y en la lista de migraciones, junto a `contact_location`), `utils/syncChildren.ts` (nueva entrada de `ChildTable`), `utils/syncApply.ts` (`CONTACT_CHILD_TABLES`, `PULLED_BY_TABLE`, `PulledChanges.partnerships`), `utils/syncPush.ts` (`ID_TABLES.partnership = "contact_partnership"` y caso `partnership` en el payload), `utils/localDataReset.ts`
- Test: `native-client/tests/dbSchema.test.mjs`, `syncChildren.test.mjs`, `syncApply.test.mjs`, `syncPush.test.mjs`

**Interfaces:**
- Consumes: la forma de fila del servidor `{partnership_id, contact_id, partner_name, partner_contact_id, start_date, end_date, notes, updated_at, deleted}` (Task 2).
- Produces: tabla local `contact_partnership(id INTEGER PK AUTOINCREMENT, contact_id TEXT NOT NULL, partner_name TEXT NOT NULL DEFAULT '', partner_contact_id TEXT, start_date TEXT, end_date TEXT, notes TEXT, remote_id TEXT, updated_at TEXT DEFAULT (datetime('now')))`.
- Produces: payload de push `{partner_name, partner_contact_id, start_date, end_date, notes}` (nulos como `null`).

- [ ] **Step 1: Write the failing tests**, siguiendo los de `location` en cada archivo: el esquema contiene la tabla y su migración; un pull con una pareja nueva la inserta con su `remote_id`; un pull de dos parejas con el mismo `partner_name` crea dos filas (no se funden: `matchByValue: false`); un pull con `deleted: 1` la quita; borrar un contacto vacía sus parejas; el push de una pareja local produce el payload indicado; reset de datos locales la vacía.
- [ ] **Step 2: Run** `cd native-client && node --test tests/*.test.mjs` — Expected: FAIL en los tests nuevos.
- [ ] **Step 3: Implement** copiando cada punto de `contact_location`/`location`. `hasContent`: `partner_name` no vacío.
- [ ] **Step 4: Run** `cd native-client && node --test tests/*.test.mjs && pnpm typecheck` — Expected: PASS (184 previos + nuevos).
- [ ] **Step 5: Commit** `feat(native): local table and sync for partnerships`.

---

### Task 9: App — acciones, tipos y contexto

**Files:**
- Modify: `native-client/utils/contactsTypes.ts`, `utils/contactsActions.records.ts` (junto a `getLocations`), `utils/context.tsx`

**Interfaces:**
- Consumes: tabla `contact_partnership` (Task 8), `validatePartnershipInput` (Task 7).
- Produces: `ContactPartnership {id: number; contact_id: string; partner_name: string; partner_contact_id: string | null; start_date: string | null; end_date: string | null; notes: string | null}`.
- Produces: `getPartnerships(contactId: string): Promise<ContactPartnership[]>`, `addPartnership(contactId: string, v: PartnershipValues): Promise<boolean>`, `updatePartnership(id: number, v: PartnershipValues): Promise<boolean>`, `deletePartnership(id: number): Promise<boolean>`, con `PartnershipValues = {name: string; partnerContactId: string | null; start: string | null; end: string | null; notes: string | null}`.

- [ ] **Step 1:** `getPartnerships` devuelve `partner_contact_id` solo si ese contacto existe localmente (LEFT JOIN a `contact`), ordenado con `sortPartnerships`. Las escrituras siguen el camino de `addLocation`/`updateLocation`/`deleteLocation`, incluida la marca para el push.
- [ ] **Step 2: Verify** `cd native-client && pnpm typecheck && node --test tests/*.test.mjs` — Expected: PASS.
- [ ] **Step 3: Commit** `feat(native): partnership actions and context`.

---

### Task 10: App — tarjeta "Parejas" y formulario

**Files:**
- Create: `native-client/components/contact/PartnershipsCard.tsx`
- Modify: `native-client/app/contact/[id].tsx` (estado, carga junto a `getRelationships`, tarjeta), `native-client/utils/i18n.tsx` (es/en)

**Interfaces:**
- Consumes: acciones de la Task 9, `partnershipSummary`, `validatePartnershipInput`.

- [ ] **Step 1:** Tarjeta con el estilo de `RelationshipsCard` y `useSharedStyles` (cabecera con "Añadir"; botón de lápiz de 44×44 por fila). Por pareja: nombre (toca para abrir `/contact/{partner_contact_id}` si existe), rango y años, "Aniversario: 12 de marzo" solo si es actual, y la nota. Formulario modal: nombre, selector de contacto (búsqueda en los contactos locales, sin el propio contacto), inicio, fin (con opción "Actual") y nota. Los errores de `validatePartnershipInput` se muestran bajo el campo. Claves i18n iguales a las de la web con prefijo `partnership`.
- [ ] **Step 2: Verify** `cd native-client && pnpm typecheck && node --test tests/*.test.mjs` — Expected: PASS.
- [ ] **Step 3: Verify en el emulador** (APK x86_64 con `-PreactNativeArchitectures=x86_64`, `install -r`): crear una pareja con enlace, otra sin él, otra con fin; abrir el enlace; borrar el contacto enlazado y comprobar que el nombre se queda sin enlace.
- [ ] **Step 4: Commit** `feat(native): partnerships card and form`.

---

### Task 11: App — aniversarios en el calendario

**Files:**
- Modify: `native-client/app/(tabs)/calendar.tsx`, `native-client/utils/contactsActions.records.ts` (`getAnniversaries(month: number): Promise<{contact_id: string; contact_name: string; partner_name: string; start_date: string}[]>`, solo parejas actuales con inicio en ese mes), `utils/contactsTypes.ts`, `utils/context.tsx`, `utils/i18n.tsx`

**Interfaces:**
- Consumes: `anniversaryDay`, `partnershipSummary` (Task 7).

- [ ] **Step 1:** Mapa de aniversarios por día como el de cumpleaños (`birthdayMap`), con el icono de corazón en el día y la lista bajo los cumpleaños: "Nombre y pareja · N años". Años = 0 no se lista.
- [ ] **Step 2: Verify** `cd native-client && pnpm typecheck && node --test tests/*.test.mjs` — Expected: PASS; en el emulador, una pareja actual con inicio en el mes mostrado aparece en su día.
- [ ] **Step 3: Commit** `feat(native): anniversaries in the calendar`.

---

### Task 12: Verificación final y entrega

- [ ] **Step 1:** `cd backend && go build ./... && go vet ./... && go test ./...`; `cd web && pnpm check && node --test src/lib/*.test.js && pnpm build`; `cd native-client && pnpm typecheck && node --test tests/*.test.mjs` — Expected: todo en verde.
- [ ] **Step 2:** Recorrido de punta a punta con sincronización: crear una pareja en la web, sincronizar en el emulador y ver que aparece; crear otra en el emulador, sincronizar y verla en la web; borrar una y comprobar que desaparece en ambos.
- [ ] **Step 3:** Regenerar el APK del teléfono (arm64) y el app de escritorio (`cargo tauri build --no-bundle`, revertir el `Cargo.toml` si el CLI lo modifica) y reinstalar `~/.local/bin/amich`.
- [ ] **Step 4:** Avisar al usuario de que la migración 016 corre en el despliegue del backend y esperar su visto bueno antes del `git push`.
