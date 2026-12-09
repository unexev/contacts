# Historial de parejas — diseño

Fecha: 2026-12-09. Estado: pendiente de aprobación.

## Intención y por qué

El usuario quiere registrar, en cada contacto, con quién ha estado: desde qué
fecha hasta qué fecha, desde cuándo están juntos y su aniversario. Hoy no se
puede: `contact_relationships` solo guarda contacto + contacto relacionado +
tipo (sin fechas), su clave primaria no admite repetir a la misma persona
(una pareja que termina y vuelve), y `relationship_status` es un único valor
(SINGLE / PARTNERED / COHABITING) sin historia.

## Qué ve el usuario

En la ficha del contacto, una tarjeta "Parejas" (web y app), de la más reciente
a la más antigua:

```
Parejas                                   [+ Añadir]
 ● Laura Pérez  → (enlace a su ficha)
   Desde 12 mar 2019 · actual · 6 años
   Aniversario: 12 de marzo
 ○ Camila Ruiz
   2015 – 2018 (3 años)
```

- Cada pareja tiene un nombre (texto libre). Opcionalmente se enlaza a un
  contacto existente; entonces el nombre es un enlace a su ficha.
- Fecha de inicio y fecha de fin. Sin fecha de fin = pareja actual.
- Nota opcional.
- La misma persona puede aparecer varias veces (etapas distintas).
- El aniversario **se calcula desde la fecha de inicio** (decisión del
  usuario, opción A). No hay un campo aparte para la boda.
- El aniversario de las parejas actuales aparece en el calendario junto a los
  cumpleaños.

## Objetivos

- Historial por contacto con nombre, enlace opcional, inicio, fin y nota.
- Años juntos / duración calculados.
- Aniversario en el calendario (web y app).
- Funciona sin conexión y sincroniza como el resto de datos.
- Entra en la exportación y la importación de contactos.

## No objetivos

- Fecha de boda separada (se descartó la opción B).
- Reflejar la pareja en la ficha del otro contacto automáticamente (ver
  "Decisiones mías"). No se crean filas duplicadas.
- Notificaciones push de aniversario (solo calendario).
- Cambiar `relationship_status` ni las relaciones familiares existentes.

## Anti-objetivos

- Que el historial se contradiga con `relationship_status` y confunda: por eso
  no se toca ese campo ni se deriva de la tabla nueva en esta entrega.
- Perder datos por la sincronización: las filas usan borrado lógico y
  `updated_at` como las demás tablas.

## Restricciones

- Backend Go + Postgres (migraciones numeradas en
  `backend/pkg/migrate/migrations/`, la siguiente es la 016).
- Sincronización sin conexión: pull en `store/sync.go`, push en
  `store/sync_push.go` y `app/sync_push.go`, aplicación local en
  `native-client/utils/syncApply.ts`, SQLite local con su propio esquema.
- Todas las filas llevan `user_id`; borrar cuenta debe incluir la tabla nueva
  (`store/delete_account.go`).
- Español e inglés (`i18n`).
- Sin cambiar la clave primaria de `contact_relationships`.

## Enfoques considerados

1. **Tabla nueva `contact_partnerships` (elegido).** Clave propia
   (`partnership_id`), nombre libre, `partner_contact_id` opcional, fechas,
   nota. Admite repeticiones y encaja en el patrón de sync existente. Coste:
   tocar todas las capas (backend, sync, web, app, export/import).
2. **Ampliar `contact_relationships` con fechas y nombre libre.** Descartado:
   la clave primaria no permite repetir a la misma persona, exige un contacto
   relacionado (el usuario quiere solo un nombre) y mezcla familia con pareja.
3. **Guardarlo como texto en las notas o JSON en el contacto.** Descartado: no
   se puede ordenar, calcular años ni mostrar en el calendario, y la
   sincronización pisaría ediciones.

El usuario no eligió entre enfoques: habló de resultados, así que el enfoque 1
es decisión mía, expresada en la conversación antes de este documento.

## Diseño

### Datos

Tabla `contact_partnerships`:

| Columna | Tipo | Nota |
|---|---|---|
| `user_id` | TEXT | PK, parte 1 |
| `partnership_id` | TEXT | PK, parte 2; UUID generado en el cliente |
| `contact_id` | TEXT | contacto dueño de la historia |
| `partner_name` | TEXT NOT NULL | texto libre |
| `partner_contact_id` | TEXT NULL | contacto enlazado, si existe |
| `start_date` | TEXT NULL | `YYYY-MM-DD` |
| `end_date` | TEXT NULL | `YYYY-MM-DD`; NULL = actual |
| `notes` | TEXT NULL | |
| `updated_at` | BIGINT | como las demás |
| `deleted` | INT | borrado lógico |

Validación: `partner_name` no vacío; si hay ambas fechas, `end_date >=
start_date`; `partner_contact_id` no puede ser el propio `contact_id`.
Si el contacto enlazado se borra, `partner_contact_id` queda a NULL en la
lectura (el nombre se conserva).

### Backend

- Migración 016 con la tabla y un índice por `(user_id, contact_id)`.
- `model.ContactPartnership`, CRUD en `store.go` (listar por contacto,
  crear, actualizar, borrar lógico) y rutas en `app.go` junto a las de
  relaciones, con los mismos límites de paginación y `requireVerified`.
- Sync: incluir la tabla en el pull (`sync.go`) y aceptar upserts y borrados
  en el push (`sync_push.go`).
- `delete_account.go`, `export.go` e `import.go`: incluir la tabla. En vCard
  se exporta como nota o campo `X-` solo si el formato lo admite; Google y
  Outlook no tienen campo, así que ahí se omite (decisión del builder, marcar
  en el PR).
- Pruebas en Go: validación de fechas, repetición de la misma pareja, sync
  push/pull y borrado de cuenta.

### Cliente web (`web/`)

- Tarjeta "Parejas" en `contacts/[id]/+page.svelte` con alta, edición y
  borrado; el selector de contacto enlazado reutiliza la búsqueda existente.
- Función pura `partnershipSummary(p, today)` en `src/lib/` (duración,
  "actual", aniversario) con tests.
- Aniversarios en la página de calendario.
- i18n es/en.

### App (`native-client/`)

- `PartnershipsCard.tsx` con el estilo de las demás tarjetas, y el modal de
  alta/edición.
- SQLite local: tabla nueva, acciones en `contactsActions.records.ts`, tipos
  en `contactsTypes.ts`, aplicación de sync en `syncApply.ts`.
- La misma función de resumen (copia con tests, como ya se hace con otras
  utilidades).
- Aniversarios en `(tabs)/calendar.tsx`.

### Aniversario

`start_date` → día y mes. Años cumplidos = diferencia en años a la fecha
mostrada. Solo parejas **actuales** (sin `end_date`) aparecen en el
calendario. Si falta `start_date`, no hay aniversario ni duración. Un 29 de
febrero se celebra el 28 en años no bisiestos (mismo criterio que
cumpleaños, comprobar `parseBirthdate`).

## Decisiones mías (a revisar)

- Tabla propia con `partnership_id` UUID (no clave compuesta).
- Una pareja solo se registra en el contacto donde se crea; el enlace
  permite ir a la otra ficha pero no duplica la fila en ella. Mostrar "pareja
  de X" en la ficha enlazada se deja fuera de esta entrega.
- Solo parejas actuales en el calendario.
- Sin notificaciones push.
- Exportación: ver arriba.

## Para quien construya

- Seguir el patrón de `contact_organizations` en todas las capas.
- Orden sugerido: migración y backend con pruebas → sync → web → app →
  calendario → export/import.
- Probar la app en el emulador (hay uno disponible) y la web con Playwright.
