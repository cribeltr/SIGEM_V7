# Estructura de datos del Google Sheet (SIGEM)

Cómo SIGEM guarda y organiza los datos en el Google Sheet, vía la Web App de
Apps Script (`Code.gs`). En **cada sincronización** la app envía dos cosas:

1. El **estado completo** (JSON comprimido) → hoja **oculta** `_SIGEM_DATA`.
2. Un conjunto de **hojas legibles** `[{name, rows, hidden, headerRow}]` → hojas
   **visibles** de trabajo (para usar los datos aunque no se tenga la app).

> El **almacén de verdad** es `_SIGEM_DATA`; las hojas legibles son una
> proyección para leer/trabajar. Al traer datos, la app lee `_SIGEM_DATA`.
> **No edites ni borres las hojas que empiezan con `_`.**

---

## 1. Hojas de sistema (ocultas) — no tocar

| Hoja | Contenido |
|---|---|
| **`_SIGEM_DATA`** | Estado completo serializado: JSON → LZString (`compressToUTF16`, prefijo `LZv1:`) → Base64, partido en trozos de **45.000** caracteres, **un trozo por celda** de la columna A (límite de celda de Sheets = 50.000). Al leer se concatenan todas las celdas de A. |
| **`_SIGEM_META`** | Pares clave/valor en columnas A/B. Claves: `updated` (ISO de la última escritura) y `driveRoot` (id de la carpeta raíz de adjuntos en Drive). |

El esquema interno del estado (lo que va dentro de `_SIGEM_DATA`) está en
`REDISENO-SIMPLE.md` §1.5 y en `src/README.md` (entidades `equipos`, `eventos`,
`ciclos`, `pendientes`, `tareas`, `conflictos`, `asignacionesMP`, `contactos`,
`audit`, `actividad`, `counters`, `prefs`).

---

## 2. Hojas legibles (visibles) — en el orden en que se escriben

> La unión entre hojas se hace por **`N° Inv.`** (= `N° Inventario` de *Inventario*,
> y `ID_EQUIPO`). La fila de encabezado va **fija y en negrita** (salvo en *Inicio*
> y *Uso (resumen)*, que no tienen encabezado tabular).

### 2.1 `Inicio` (portada + leyenda)
Texto guía + **leyenda de códigos**: resultados MP (`Si`, `C1`–`C8`, `FS`, `NU`,
`Baja`, `No`) con su descripción y la leyenda de estados
(`operativo`, `no_operativo`, `en_servicio_tecnico`, `baja`, `desconocido`).

### 2.2 `Inventario` — un registro por equipo (clave maestra)
`ID_EQUIPO` · `N° Carpeta` · `N° Inventario` · `Equipo` · `Servicio` · `Unidad` ·
`Ubicación` · `Procedencia` · `Marca` · `Modelo` · `Serie` · `Año Instalación` ·
`Vida Útil Residual` · `Clasificación` · `ENU / Baja` (*En uso* / *Baja*).

### 2.3 `Pendientes`
`ID_PENDIENTE` · `N° Inv.` · `Equipo` · `Tipo` · `Descripción` · `Responsable` ·
`Estado` (No iniciado / En proceso / Resuelto) · `Compromiso`.

### 2.4 `Tareas` (subtareas; tipo/responsable/compromiso se derivan del pendiente padre)
`ID_Tareas` · `N° Inv.` · `Equipo` · `Tipo` · `Descripción` · `Responsable` ·
`Estado` (Hecha / Pendiente) · `Compromiso`.

### 2.5 `Tareas-Pendientes` — tabla puente (relación N:1)
`ID_PENDIENTE` · `ID_TAREAS`. Une cada tarea con su pendiente.

### 2.6 `Bitácora` — todos los eventos vigentes (no anulados), por fecha del evento
`ID_BITACORA` · `Fecha del evento` · `Fecha registro` · `N° Inv.` · `Equipo` ·
`Servicio` · `Tipo` · `Resultado` · `Estado equipo` · `Ejecutor` ·
`N° Informe Folio Solicitud de trabajo` · `N° Envío` · `N° OC` · `N° Cotización` ·
`Empresa` · `Técnico` · `Observación` · `Oficial`.

### 2.7 `Registro` — los mismos eventos, ordenados por **fecha/hora de CREACIÓN** (lo último arriba)
`Creado` (fecha y hora) · `ID_BITACORA` · `N° Inv.` · `Equipo` · `Tipo` ·
`Resultado` · `Estado equipo` · `Ejecutor` · `N° Informe / Folio` · `Observación`.

### 2.8 `Equipos en servicio técnico` / 2.9 `Equipos no operativos` (seguimiento de caídos)
`N° Inv.` · `Equipo` · `Servicio` · `Unidad` · `Ubicación` · `Marca` · `Modelo` ·
`Días en estado` · `Desde` · `Última gestión` · `Días s/gestión` · `Detalle gestión` ·
`Encargado` · `Pend. abiertos` · `N° Informe / Folio` · `Apertura ciclo`.

### 2.10 `Contactos` (por servicio clínico)
`Servicio` (o *(todos)*) · `Cargo` · `Nombre` · `Apellido` · `Anexo` · `Correo electrónico`.

### 2.11 `Actividad` (telemetría de uso; últimas 3.000, más reciente arriba)
`Fecha y hora` · `Sesión` · `Vista` · `N° Inv.` · `Categoría` · `Acción` · `Δ s`
(segundos desde el clic anterior de la sesión) · `Usuario`.

### 2.12 `Uso (resumen)` (métricas derivadas de *Actividad*: por vista, por categoría y por sesión).

---

## 3. Relaciones entre hojas

```
Inventario.ID_EQUIPO  ─┐ (= "N° Inv." en todas las demás)
                       ├─ Pendientes.N° Inv.
                       ├─ Tareas.N° Inv.
                       ├─ Bitácora.N° Inv. / Registro.N° Inv.
                       ├─ Equipos en servicio técnico / no operativos.N° Inv.
                       └─ Contactos (por Servicio, no por equipo)

Pendientes.ID_PENDIENTE ──< Tareas-Pendientes >── Tareas.ID_Tareas
```

---

## 4. Reglas de organización del libro (las aplica `Code.gs` en cada sync)

- Las **hojas de trabajo** se escriben visibles y se ordenan **al frente**, en el
  orden de envío, con encabezado fijo y en negrita; se recortan filas/columnas
  sobrantes.
- Las **hojas de sistema** (`_…`) se **ocultan** siempre.
- Se borra la hoja por defecto vacía (`Hoja 1`/`Sheet1`).
- **Hojas SIGEM retiradas** (de versiones previas) que ya no se envían se eliminan:
  `Correctivos`, `MP por mes`, `En servicio técnico`, `No operativos`, y por prefijo
  `Plan anual MP…`, `Hoja de ruta…`. **Cualquier hoja creada por el usuario (con otro
  nombre) NUNCA se borra.** Siempre queda ≥1 hoja visible.

---

## 5. Contrato de sincronización (UI ↔ Apps Script)

**Servido desde Apps Script** (recomendado, sin CORS) — vía `google.script.run`:

| Función (`Code.gs`) | Entrada | Salida |
|---|---|---|
| `apiSave(payload)` | `{dataB64?, sheets?}` | `{ok, ts}` — guarda estado + hojas (**la que usa la app**). |
| `apiRead()` | — | `{ok, dataB64, updated}` — trae el estado. |
| `apiSaveData(dataB64)` / `apiSaveSheets(sheets)` | … | guardado parcial. |
| `apiSubirArchivo({inv,nombre,mime,dataB64})` | archivo | `{ok, archivo:{id,name,url,fecha,size}}` |
| `apiArchivosDe(inv)` / `apiEliminarArchivo({id})` | … | adjuntos en Drive. |

**Hospedada aparte** (`file://` o servidor externo) — vía HTTP a la URL `…/exec`:

- `GET ?api=read&token=…` → `{ok, dataB64, updated}`.
- `POST {token, dataB64, sheets}` → `{ok, ts}`.
- `token` opcional: debe coincidir con `SHARED_TOKEN` (vacío = acceso abierto).
- `doGet` sin `?api=read` **sirve la app** (archivo `Index.html`).

**Adjuntos en Drive:** carpeta raíz *“Gestión Equipos Críticos HHHA · Archivos”*
(su id queda en `_SIGEM_META.driveRoot`) con **una subcarpeta por equipo**
(nombre = N° de inventario).

`sheets` = `[{ name, rows: Array<Array<celda>>, hidden:boolean, headerRow:number }]`
(las genera la app en `cuadernoSheets()`; este documento las describe).
