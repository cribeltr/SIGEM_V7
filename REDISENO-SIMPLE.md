# Rediseño de interfaz SIGEM — Modo Simple

> Entrega del rediseño de **presentación** de SIGEM (gestión de equipos críticos
> hospitalarios). **No se tocó el motor**: misma lógica (`src/hhha-core.js`),
> mismos datos/semilla, mismos servicios (Apps Script `apps-script/Code.gs`) y
> mismos formularios. La interfaz nueva (**Modo Simple**) convive con la original
> (**Modo Avanzado**) detrás de un interruptor, para comparar sin perder nada.

Fecha: 2026-06-02 · Rama: `claude/determined-wozniak-n4sLz`

---

## 0. Cómo probarlo

- **Navegador:** abre `app.html` (archivo único, 100 % offline). Arranca en **Modo
  Simple** por defecto.
- **Desarrollo:** abre `ui/index.html` (carga los módulos por separado).
- **Cambiar de modo:** barra superior → **Más** → *Cambiar a vista avanzada*
  (y al revés desde el menú ☰ del modo avanzado). El modo se recuerda
  (`localStorage.sigem_ui_mode`). Ambos comparten los mismos datos.
- **Reconstruir** el archivo único tras editar fuentes: `npm run build`.
- **Pruebas:** `npm test` (humo). Verificación extra de ambos modos: ver §6.

---

## FASE 1 — Inventario (red de seguridad anti-regresión)

### 1.1 Mapa de la aplicación

| Capa | Archivo(s) | Rol |
|---|---|---|
| **Motor / lógica** | `src/hhha-core.js` (`window.HHHA`) | Modelo, estado, persistencia, reglas de negocio, motor de estados, conciliación con el maestro Excel, operaciones (MP / eventos / pendientes / baja), export/import. **Sin DOM.** |
| **Datos semilla** | `src/seed-data.js` (`window.SEED`) | 893 equipos, eventos y pendientes de ejemplo. **Dato, no lógica.** |
| **Presentación** | `ui/app.js`, `ui/styles.css`, **`ui/simple.css` (nuevo)** | Router por hash, vistas, tablas, *drawer*, *command palette*, chrome. Llama **sólo** a `HHHA.*`. |
| **Vendor** | `ui/vendor/lz-string.min.js`, `ui/vendor/xlsx.full.min.js` | Compresión de persistencia y Excel (SheetJS), offline. |
| **Build** | `tools/build.js` | Inlina las fuentes en `app.html` y `apps-script/Index.html` (copias idénticas). |
| **Backend opcional** | `apps-script/Code.gs` | Web App: guarda el estado (hoja oculta) + hojas legibles + adjuntos en Drive. |

**Conexión UI ↔ lógica ↔ datos:** la UI configura adaptadores
(`HHHA.configure({ ui:{notify,confirm,prompt,onChange}, env:{xlsx} })`), carga la
semilla (`setSeed` + `bootstrapDatos`) y, tras cada `save()`, `UI.onChange`
re-renderiza. La persistencia es `localStorage` (clave `hhha_v1_data`, LZString) y,
si se conecta Apps Script, el Google Sheet pasa a ser el almacén/respaldo.

### 1.2 Vistas (modo avanzado, todas conservadas)

| Vista | Propósito |
|---|---|
| **Inicio** | Pantalla calma del día: bloque *Registrar* (eventos + maestro) + *Pendientes* priorizados (regla de 3 días). |
| **Panel de control** | Tablero denso: 13 alertas accionables + *Mi día* + barra de cumplimiento MP + *Equipos caídos*. |
| **Equipos** | Tabla filtrable (estado/servicio/familia/búsqueda + filtros tipo Excel), columna *MP del mes*, *Pend.*, selección múltiple (asignar encargado en lote), **Exportar**. |
| **Ficha de equipo** | Cabecera (estado, días, última gestión) + acciones (Nuevo evento, Registrar gestión, Pendiente, Dar de baja) + 3 pestañas: **Mantención** (matriz MP editable + responsable por mes + observaciones), **Historial** (ciclo correctivo con pipeline + pendientes + bitácora línea de tiempo), **Archivos** (adjuntos Drive + notas + contactos del servicio). Avisos de estado y de conflictos. |
| **Tablero** | Kanban con 3 modos *drag & drop*: por estado · pendientes · correctivos por etapa (pipeline con estancamiento y siguiente paso). |
| **Pendientes** | Tabla por estado + *carga por responsable* + filtros (tipo/servicio/responsable/vencidos/recordatorio) + acciones en lote + **Exportar** + *drawer* con tareas y seguimientos. |
| **Ciclos** | Correctivos abiertos/cerrados/anulados, filtros, **Exportar**. |
| **Eventos (Bitácora)** | Bitácora global: filtros (tipo/oficial/ejecutor/fechas/importados/anulados/duplicadas), **Exportar**, oficializar/editar/anular (con reversión), crear pendiente del evento. |
| **MP del mes (Asignaciones)** | Detalle por mes: programadas, resultado, estado MP, responsable, asignar ejecutor en lote, **MP** por fila, **Exportar**. |
| **Cumplimiento** | Por mes / por servicio / por responsable + tendencia mensual + *drill-down* + **Exportar**. |
| **Configuración** | Google Sheets (conectar/probar/guardar/traer), **importar maestro .xlsx/.xlsm**, plantilla MP (descargar/subir), mantenimiento de datos, contactos del servicio, respaldo JSON, **auditoría** y **registro de actividad**. |

Transversales: **buscador / command palette** (⌘K), **recordatorios al abrir**,
**tema** claro/oscuro, **densidad** (cómoda/compacta, persistente), **export Excel
“cuaderno de operaciones”**, **adjuntos en Drive** (al servir desde Apps Script).

### 1.3 Acciones del usuario

Altas/ediciones/anulaciones de **eventos** (7 tipos: Solicitud de trabajo, Visita
técnica, Orden de Compra, Envío a servicio técnico, Recepción, Reparación,
Mantención preventiva), **MP** (registrar/corregir por mes desde la matriz),
**pendientes** (crear/editar/estado/tareas/seguimientos/resolver/reabrir/anular/
delegar), **dar de baja**, **registrar gestión** de seguimiento (con recordatorio),
**asignar responsable/encargado** (individual y en lote), **resolver conflictos** del
maestro, **importar maestro / plantilla MP**, **exportar** (cada lista respeta su
filtro y el cuaderno Excel completo), **adjuntar archivos**, **buscar**, **cambiar
tema/densidad**, sincronizar con Google Sheets.

### 1.4 Reglas de negocio clave (conservadas, motor sin tocar)

- **Estado del equipo** se deriva del último evento que lo declara; una MP lo fija
  por su resultado/causal: `Si`→operativo (u “no operativo” manual), `C2`→servicio
  técnico, `C3/FS/NU`→no operativo, `Baja`→baja; `C1/C4–C8` no cambian estado.
- **Causal C1–C8** crea automáticamente un **pendiente de reprogramación** (a 30
  días si la causal es reprogramable) y marca `R` el mes siguiente.
- **Anular un evento revierte sus efectos** (limpia `R`, recalcula estado,
  anula/reabre ciclo, anula pendientes automáticos asociados).
- **Ciclo correctivo:** lo abre una *Solicitud de trabajo*; lo cierra
  *Reparación/Recepción/Visita correctiva* con estado operativo.
- **Conciliación con el maestro:** auto-completa celdas vacías, crea MP sintéticas,
  oficializa coincidencias y registra **conflictos** para las diferencias.
- **Catálogos:** MESES, EJECUTORES (11), TIPOS_EVENTO (7), CAUSALES (C1–C8),
  TIPO_PENDIENTE (7), estados y motivos de anulación — todos vienen de `HHHA.*`.
- **Persistencia:** `localStorage` (`hhha_v1_data`, LZString) y/o Google Sheet.

### 1.5 Datos (entidades; esquema sin tocar)

`equipos` (inv, equipo, servicio/unidad/ubicación, marca/modelo/serie, año, VUR,
clasificación, freq, `prog` plan anual, `registro` P/R por mes, estado,
encargado, notas, adjuntos) · `eventos` · `ciclos` · `pendientes` (+ seguimientos,
tareas) · `tareas` · `conflictos` · `importaciones` · `asignacionesMP` (`YYYY-MM`
→ {inv: responsable}) · `audit` · `actividad` · `contactos` · `counters` · `prefs`.

> El archivo **`SIGEM_V2_5.xlsx`** que se adjuntó es un **export de datos reales**
> (incluye `_SIGEM_DATA` + hojas legibles, incluida `Registro`). Es **dato de
> producción**: no se modifica ni se versiona (`.gitignore` ya ignora `*.xlsx`).

### 1.6 Puntos sensibles (dónde un cambio de UI podría romper el backend)

- **Nombres y firmas de `HHHA.*`**: la UI nueva llama exactamente las mismas
  (`crearEvento`, `registrarMP`, `corregirMP`, `crearPendiente`,
  `actualizarPendiente`, `cambiarEstadoPend`, `registrarGestionEquipo`,
  `darDeBaja`, `resolverConflicto`, `exportarBackupJSON`, …). No se cambió ninguna.
- **`d` de los formularios** (claves esperadas por `crearEvento`/`registrarMP`):
  el Modo Simple **reutiliza los formularios existentes** del modo avanzado, así
  que esos contratos quedan idénticos por construcción.
- **Sincronización con Apps Script** (`apiSave/apiRead`, hojas legibles, Drive):
  vive en `ui/app.js` (objeto `Cloud`, `gasCall`) y se reutiliza sin cambios.
- **`STORAGE_KEY` y compresión**: intactos; ambos modos comparten datos.

### 1.7 Ambigüedades / código muerto detectado (señalado, **no** corregido)

- **Código muerto en el chrome avanzado:** `NAV`, `railNav`, `buildRail()` definen
  una barra de navegación lateral/superior que **nunca se monta** (vestigio de un
  diseño previo). Por eso el modo avanzado no tiene navegación visible (sólo
  buscador + menú ☰). *No lo eliminé* (es lógica de presentación inerte; lo dejo
  para no alterar el archivo original más de lo necesario).
- **Sello de versión inconsistente:** `APP_VERSION` es `'2026-06-02 · v2.0'` en la
  UI pero `'0.62'` en el núcleo. Cosmético.
- **READMEs desfasados:** `ui/README.md` y `src/README.md` describen el diseño
  *previo* (rail lateral + ficha de 6 pestañas). El código ya implementaba el plan
  `PLAN-REDISENO.md` (barra superior + ficha de 3 pestañas). No los reescribí.
- **Toggle de densidad sin botón:** `applyDensity` existe y referencia `#btn-density`,
  pero ningún chrome crea ese botón; la densidad queda fija en la guardada (`comodo`).

---

## FASE 2 — Tareas diarias priorizadas (hipótesis a confirmar)

Derivadas del propio código (alertas del Panel, *Mi día*, bloque *Registrar*,
recordatorios al abrir). **Confírmalas o reordénalas**; el diseño hace trivial
cambiarlas (ver §5).

1. **Ver el estado del día y lo urgente** → *Hoy*: equipos caídos, pendientes
   vencidos/para hoy, % MP del mes (4 tarjetas-resumen arriba).
2. **Registrar una gestión** (MP, solicitud, envío, recepción, visita, OC,
   reparación) → bloque *Registrar* en *Hoy*.
3. **Avanzar/cerrar pendientes** (iniciar, delegar, resolver) → *Para hoy* y
   pestaña *Pendientes*.
4. **Seguir equipos caídos** (registrar gestión + recordatorio) → *Hoy* y ficha.
5. **Buscar un equipo y abrir su ficha** (matriz MP, historial, archivos) →
   *Equipos* + buscador ⌘K.
6. **MP del mes**: ver cumplimiento, asignar responsables, registrar MP →
   tarjeta *MP de \<mes\>* en *Hoy* y *Reportes → MP del mes*.
7. **Reportes / exportar** (cumplimiento, bitácora, cuaderno Excel) → *Reportes*.
8. **Configurar / sincronizar / importar maestro** → *Configuración*.

Las tareas 1–6 están **al frente** (barra de navegación + pantalla *Hoy*); 7–8
quedan accesibles pero secundarias.

---

## 3. El rediseño (Modo Simple)

**Qué cambió (sólo presentación):**

- **Navegación visible y etiquetada** en la barra superior: **Hoy · Equipos ·
  Pendientes · Reportes** (antes no había navegación visible: todo estaba oculto
  tras un menú ☰ o el buscador → principal causa de “poco intuitiva”).
- **Pantalla *Hoy* orientada a tareas**: resumen del día (4 tarjetas) → *Registrar*
  → *Para hoy* (pendientes priorizados) → *Equipos caídos* → *MP del mes*.
- **Lenguaje del usuario** y jerarquía clara; espaciado cómodo; menos densidad por
  defecto. Estados por color consistentes (operativo/no operativo/servicio técnico).
- **Equipos** como lista buscable simple → **ficha reutilizada** (misma de 3
  pestañas y mismas acciones, sin pérdida).
- **Pendientes** como lista simple con resolver/delegar/asignar/exportar/nuevo.
- **Reportes** como *lanzador* a las vistas detalladas (Cumplimiento, MP del mes,
  Bitácora, Tablero, Ciclos, Panel, Exportar Excel, Configuración).
- **El Modo Avanzado queda intacto** y accesible (interruptor), igual que hoy.

**Cómo se construyó (seguro y reversible):**

- Aditivo dentro de `ui/app.js`: bandera `UIMODE` (`localStorage.sigem_ui_mode`),
  vistas `SVIEWS.{inicio,equipos,pendientes,reportes}`, chrome simple
  (`buildSimpleTopbar`, `syncSimpleNav`, `refreshSimpleChrome`) y ramas en
  `renderView`/`boot`/`syncNav`/`refreshChrome`. **No se reescribió** ni se borró
  ninguna vista/forma del modo avanzado.
- `ui/simple.css` (nuevo) scopeado bajo `[data-ui="simple"]`: no afecta al avanzado.
- `tools/build.js` e `ui/index.html` ahora inlinan/cargan `simple.css`.
- Las vistas simples **reutilizan los mismos formularios y ayudantes** del avanzado
  (`formNuevoEvento`, `formMP`, `formPendiente`, `formNuevoPendiente`,
  `formRegistrarGestion`, `delegarPend`, `exportar*`, `importarMaestro`,
  `excelExport`, `mpMesTable`, `VIEWS.equipo`) → **cobertura 1:1 por construcción**.

---

## 4. Mapeo de cobertura (funcionalidad actual → ubicación en la UI nueva)

| Funcionalidad (modo avanzado) | En el Modo Simple |
|---|---|
| Inicio (Registrar + Pendientes) | **Hoy** (bloques *Registrar* y *Para hoy*) |
| Panel: alertas no oper./ST/+30d | **Hoy** → tarjetas-resumen y *Equipos caídos* |
| Panel: pendientes vencidos / recordatorios | **Hoy** → tarjeta *Pendientes* y *Para hoy* |
| Panel: % MP del mes, atrasadas, sin prog., ciclos, correctivos estancados, reprogramaciones, borradores, conflictos | **Hoy** → tarjeta *MP de \<mes\>*; resto vía **Reportes → Panel de control** (denso, completo) |
| Panel: *Mi día* (avanzar 1 clic) | **Hoy → Para hoy** (Iniciar/Resolver/Delegar) |
| Panel: *Equipos caídos* (días, última gestión, exportar, registrar gestión) | **Hoy → Equipos caídos** (registrar gestión) + export desde **Panel** |
| Registrar evento (7 tipos) | **Hoy → Registrar** (mismo `formNuevoEvento`) |
| Cargar archivo maestro | **Hoy → Registrar → Cargar archivo maestro** y **Configuración** |
| Equipos: tabla, filtros, MP del mes, Pend., exportar | **Equipos** (búsqueda + estado + servicio + export) |
| Equipos: filtros tipo Excel, selección múltiple, asignar encargado en lote | **Reportes → Panel/Equipos avanzado** (interruptor) — conservado intacto |
| Ficha: cabecera + acciones (Nuevo evento, Registrar gestión, Pendiente, Baja) | **Equipos → ficha** (misma `VIEWS.equipo`) |
| Ficha: Mantención (matriz MP editable + responsable por mes + obs) | **Ficha → pestaña Mantención** (reutilizada) |
| Ficha: Historial (ciclo pipeline + pendientes + bitácora timeline) | **Ficha → pestaña Historial** (reutilizada) |
| Ficha: Archivos (adjuntos Drive + notas + contactos) | **Ficha → pestaña Archivos** (reutilizada) |
| Ficha: avisos de estado y conflictos del maestro | **Ficha** (reutilizada) |
| Tablero (3 kanbans drag & drop) | **Reportes → Tablero** y barra **Más → Tablero** |
| Pendientes: lista, filtros, carga por responsable, bulk, export, tareas/seguimientos | **Pendientes** (lista + filtros + export + nuevo) → `formPendiente` (tareas/seguimientos/resolver/reabrir/anular); bulk/carga en **vista avanzada** |
| Ciclos correctivos (filtros, export) | **Reportes → Ciclos** y **Más → Ciclos** |
| Eventos/Bitácora (filtros, export, oficializar/editar/anular, crear pendiente del evento) | **Reportes → Bitácora** y **Más → Bitácora** |
| MP del mes / Asignaciones (responsable, bulk asignar, MP, export) | **Reportes → MP del mes** y **Hoy → MP de \<mes\>** |
| Cumplimiento (mes/servicio/responsable + tendencia + export) | **Reportes → Cumplimiento** |
| Configuración (Sheets, maestro, plantilla, mantenimiento, contactos, respaldo) | **Reportes → Configuración**, barra **⚙** y **Más → Configuración** (misma vista) |
| Auditoría (historial de cambios) y Registro de actividad | **Configuración → Mantenimiento de datos** (reutilizado) |
| Resolver conflictos del maestro | **Configuración** y **Ficha** (avisos) — reutilizado |
| Buscador / command palette (⌘K) | **Barra → Buscar** (mismo `openCmdk`) |
| Exportar Excel (cuaderno de operaciones) | **Reportes → Exportar a Excel** y **Más → Exportar** |
| Recordatorios al abrir | Igual (corre en `boot`, ambos modos) |
| Tema claro/oscuro | **Barra superior** (botón tema) |
| Adjuntos en Google Drive (Apps Script) | **Ficha → Archivos** (reutilizado) |
| **Todo el modo avanzado, íntegro** | **Más → Cambiar a vista avanzada** |

> Resultado: **ninguna acción, vista, dato o regla del inventario queda fuera.**

---

## 5. Cómo reordenar prioridades (diseño pensado para ajustarlo)

- **Navegación principal:** `const S_NAV` en `ui/app.js` (`[['inicio','Hoy'], …]`).
  Reordena/renombra/agrega entradas ahí.
- **Botones de *Registrar*:** arrays `primarios` y `otros` en `SVIEWS.inicio`.
- **Orden de los bloques de *Hoy*:** el orden de los `root.appendChild(...)` en
  `SVIEWS.inicio`.
- **Qué va en *Reportes*:** lista de `tile(...)` en `SVIEWS.reportes`.
- **Qué va en el menú *Más*:** `simpleMasMenu` en `ui/app.js`.

---

## 6. Validación

- `npm run build` → `app.html` y `apps-script/Index.html` **idénticos**.
- `npm test` (humo) → **OK** (arranca y navega en modo simple por defecto).
- `npm run audit` (`tools/audit.js`) → **46/46 OK, 0 errores de runtime**: ejercita
  la **lógica del motor** (causales MP→estado, NU/C1 con pendientes automáticos,
  matriz C6→C3 con reversión, ciclo abrir/cerrar, Envío→ST, anular con reversión,
  pendientes/tareas/seguimientos, gestión, baja, conciliación, invariantes,
  export/import) y un **click-crawler** que pulsa **todos** los botones de cada
  vista en **ambos** modos (≈1.400 clics) sin un solo error.

## 7. Notas, supuestos y recomendaciones (sin ejecutar)

**Supuestos asumidos** (ambigüedades resueltas con la opción más razonable):

1. El “interfaz actual demasiado compleja” se refiere a esta base (que ya traía el
   plan v2.0 aplicado). El Modo Simple simplifica **sobre** eso.
2. El Modo Simple es el **predeterminado**; el avanzado queda accesible para
   comparar (cumple “déjala accesible vía feature flag”).
3. Para no duplicar lógica ni arriesgar la cobertura 1:1, las pantallas más densas
   y de baja frecuencia (Tablero, Bitácora completa, MP del mes detalle,
   Cumplimiento, Configuración, Panel) se **reutilizan** tal cual desde *Reportes*/
   *Más*, en lugar de reescribirlas.

**Recomendaciones que tocan lógica/datos → requieren tu visto bueno (no las hice):**

- Unificar `APP_VERSION` del núcleo (`0.62`) con el sello de la UI.
- Eliminar el código muerto del chrome avanzado (`NAV`/`railNav`/`buildRail`) y
  actualizar `ui/README.md`/`src/README.md` (describen el diseño previo).
- Si quieres que el Modo Simple reimplemente de forma nativa (sin reutilizar) la
  edición en lote de *Equipos*/*Pendientes* o un Tablero simplificado, lo podemos
  añadir como vistas simples adicionales en una segunda iteración.

Nada de lo anterior se ejecutó: el motor, los datos y los servicios quedaron intactos.
