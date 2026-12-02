
# Especificación Técnica: Construcción y Conciliación del Libro de Caja (Régimen Art. 14 D N°3 y N°8 a - SII Chile)

## 1. Objetivo y Alcance
Este documento instruye a un Agente de Inteligencia Artificial sobre cómo procesar registros auxiliares de compraventa y cartolas bancarias para generar el **Anexo 3: Libro de Caja** exigido por el Servicio de Impuestos Internos (SII) de Chile para contribuyentes acogidos al Régimen Pro Pyme General (Art. 14 D N°3) y Pro Pyme Transparente (Art. 14 D N°8 letra a).

**Principio Fundamental (Base Percibida):** A diferencia de la contabilidad devengada, en el Libro de Caja **solo se registran operaciones efectivamente pagadas o cobradas** (flujos reales de efectivo/banco). Una factura emitida o recibida en el Registro de Compras/Ventas no entra al Libro de Caja hasta que exista un movimiento bancario o de caja que respalde su pago o cobro.

---

## 2. Arquitectura del Libro de Excel (Esquema de Hojas)
El libro de trabajo consta de **6 pestañas** interconectadas mediante llaves únicas (`🔑`):

1. **`CONFIG`**: Tablas maestras de parametrización (códigos SII, maestro de clientes/proveedores y glosas).
2. **`RC` (Registro de Compras)**: Base de datos importada desde el SII con las facturas y notas recibidas de proveedores.
3. **`RV` (Registro de Ventas)**: Base de datos importada desde el SII con las facturas y notas emitidas a clientes.
4. **`BANCOS`**: Cartola bancaria conciliada donde cada cargo o abono se vincula a un documento tributario mediante su llave única.
5. **`LIBRO-CAJA`**: Reporte final tributario (Anexo 3) que consolida cronológicamente los flujos de ingreso/egreso y calcula su impacto en la Base Imponible.
6. **`CONTROL-DOCS`**: Módulo de auditoría para verificar el saldo pendiente de cobro o pago de un documento específico.

---

## 3. Reglas de Parametrización (`CONFIG`)
Antes de procesar movimientos, el agente debe respetar los siguientes catálogos maestros:

* **Tipos de Documento SII (Columnas `A:B`):**
  * `33`: Factura Electrónica
  * `34`: Factura Electrónica Exenta
  * `56`: Nota de Débito Electrónica
  * `61`: Nota de Crédito Electrónica
* **Maestro Clientes/Proveedores (Columnas `D:E`):** Relación exacta `NOMBRE` $\rightarrow$ `RUT` (formato `XXXXXXXX-X`, sin puntos y con guion).
* **Registro Asociado (Columna `G`):** `RC` (Registro de Compras) o `RV` (Registro de Ventas).
* **Glosas Estándar de Operación (Columnas `J:K`):**
  * `1` $\rightarrow$ `Cobro a clientes` (Flujo de Ingreso)
  * `2` $\rightarrow$ `Pago a Proveedores` (Flujo de Egreso)

---

## 4. Construcción de la Llave Primaria (`🔑`) y Columnas Auxiliares
La integridad referencial del modelo depende de construir exactamente la misma llave compuesta en `RC`, `RV` y `BANCOS`:

$$\text{Llave } (\text{🔑}) = \text{CONCATENAR}(\text{Registro}, \text{Código Tipo Doc}, \text{RUT}, \text{Folio})$$

* **Ejemplo Compra:** `"RC" + "33" + "76406731-2" + "1000"` $\rightarrow$ `RC3376406731-21000`
* **Ejemplo Venta:** `"RV" + "33" + "76296144-K" + "1"` $\rightarrow$ `RV3376296144-K1`

### Procesamiento en `RC` (Columnas `AC:AI`)
A partir de la exportación estándar del SII (columnas `A:AB`), agregar:
* **`AC` (`MES`) y `AD` (`AÑO`):** Periodo tributario del registro.
* **`AE` (`🔑`):** `=CONCATENATE("RC", C2, E2, G2)`
* **`AF` (`Neto`):** Referencia a `Monto Neto` (`=L2`).
* **`AG` (`Exento`):** Referencia a `Monto Exento` (`=K2`).
* **`AH` (`F(Neto+Exento)`):** Base que afecta resultado tributario (`=SUM(AF2:AG2)`). *Nota: El IVA recuperable (`M`) no constituye gasto ni ingreso en la base imponible.*
* **`AI` (`Total`):** Referencia a `Monto Total` (`=P2`).

### Procesamiento en `RV` (Columnas `AS:AY`)
A partir de la exportación estándar del SII (columnas `A:AR`), agregar:
* **`AS` (`MES`) y `AT` (`AÑO`):** Periodo tributario del registro.
* **`AU` (`🔑`):** `=CONCATENATE("RV", C2, E2, G2)`
* **`AV` (`Neto`):** Referencia a `Monto Neto` (`=M2`).
* **`AW` (`Exento`):** Referencia a `Monto Exento` (`=L2`).
* **`AX` (`F(Neto+Exento)`):** Base que afecta resultado tributario (`=AV2+AW2`). *Nota: El IVA débito (`N`) no constituye ingreso tributable.*
* **`AY` (`Total`):** Referencia a `Monto total` (`=O2`).

---

## 5. Conciliación Bancaria (`BANCOS`)
Cada fila representa una transacción de la cartola bancaria (`índice` correlativo en columna `A`). El agente debe completar y calcular:

1. **Datos de Cartola (`B:M`):** Fecha, Sucursal, N° Cuenta, Alias, N° Cartola, N° Operación, Descripción, `Cheques / Cargos` (`I`), `Depósitos / Abonos` (`J`), `Saldo` (`K`), `MES`, `AÑO`.
2. **Clasificación de Conciliación (`N:S`):**
   * `N` (`Tipo Registro`): Asignar `"RV"` si es un cobro de venta o `"RC"` si es un pago de compra.
   * `O` (`Tipo de Doc`): Nombre exacto según `CONFIG!A:A` (ej. `Factura Electrónica`).
   * `P` (`Cod. Doc`): Búsqueda en `CONFIG` $\rightarrow$ `=IFERROR(VLOOKUP(O2, CONFIG!A:B, 2, FALSE), "")`
   * `Q` (`Nombre_CL/PR`): Razón social normalizada según `CONFIG!D:D`.
   * `R` (`RUT`): Búsqueda en `CONFIG` $\rightarrow$ `=IFERROR(VLOOKUP(Q2, CONFIG!$D:$E, 2, FALSE), "")`
   * `S` (`Folio`): Número de folio del documento pagado o cobrado.
3. **Cálculos de Flujo y Base Imponible (`T:W`):**
   * **`T` (`🔑`):** `=CONCATENATE(N2, P2, R2, S2)`
   * **`U` (`Aux(Flujo)`):** Flujo de caja con signo (`+` para ingresos/abonos, `-` para egresos/cargos):
     `=IF(J2="", -I2, J2)`
   * **`W` (`Signo`):** Multiplicador de dirección (`1` para ingreso, `-1` para egreso):
     `=IF(U2=0, 0, (U2/ABS(U2)))`
   * **`V` (`Aux(Neto+Exento)`):** Busca el monto `Neto + Exento` en `RV` o `RC` usando la llave `T2` y le aplica el signo de flujo `W2`:
     ```excel
     =IFERROR(
       IF(N2="RV",
          INDEX(RV!$AU:$AX, MATCH(T2, RV!$AU:$AU, 0), 4),
          INDEX(RC!$AE:$AH, MATCH(T2, RC!$AE:$AE, 0), 4)
       ) * W2,
     "")
     ```

---

## 6. Generación del Reporte Final (`LIBRO-CAJA`)
La hoja `LIBRO-CAJA` se alimenta **exclusivamente** desde `BANCOS` mediante el `N° CORRELATIVO` (columna `B`, enlazado al `índice` `A` de `BANCOS`) y desde `CONFIG`:

| Columna | Campo | Regla / Fórmula de Poblamiento |
| :--- | :--- | :--- |
| **`B`** | `N° CORRELATIVO` | Entero secuencial (`1, 2, 3...`) vinculado a `BANCOS!$A:$A`. |
| **`C`** | `TIPO OPERACIÓN` | `1` si es Flujo de Ingreso (`Depósitos/Abonos` no vacío), `2` si es Flujo de Egreso:<br>`=IF(VLOOKUP(B12, BANCOS!$A:$J, 10, FALSE)="", 2, 1)` |
| **`D`** | `N° DE DOCUMENTO` | Folio desde `BANCOS` (Col 19 / `S`):<br>`=VLOOKUP(B12, BANCOS!$A:$T, 19, FALSE)` |
| **`E`** | `TIPO DOCUMENTO` | Nombre documento desde `BANCOS` (Col 15 / `O`):<br>`=VLOOKUP(B12, BANCOS!$A:$T, 15, FALSE)` |
| **`F`** | `RUT EMISOR` | RUT contraparte desde `BANCOS` (Col 18 / `R`):<br>`=VLOOKUP(B12, BANCOS!$A:$T, 18, FALSE)` |
| **`G`** | `FECHA OPERACIÓN` | Fecha efectiva del pago/cobro en banco (`BANCOS` Col 2 / `B`):<br>`=VLOOKUP(B12, BANCOS!$A:$B, 2, FALSE)` |
| **`H`** | `GLOSA DE OPERACIÓN` | Descripción desde `CONFIG` según `TIPO OPERACIÓN` (`C12`):<br>`=VLOOKUP(C12, CONFIG!$J:$K, 2, FALSE)` |
| **`I`** | `MONTO TOTAL FLUJO` | Monto bruto pagado/cobrado con IVA (`BANCOS` Col 21 / `U`):<br>`=VLOOKUP(B12, BANCOS!$A:$U, 21, FALSE)` |
| **`J`** | `MONTO BASE IMPONIBLE` | Monto `Neto + Exento` que afecta resultado (`BANCOS` Col 22 / `V`):<br>`=VLOOKUP(B12, BANCOS!$A:$W, 22, FALSE)` |

### Cuadro Resumen de Saldos y Totales (Filas `39:40`)
* **Total Flujo de Ingresos (`B40`):** `=SUMIF($C$12:$C$34, 1, $I$12:$I$34)`
* **Total Flujo de Egresos (`C40`):** `=SUMIF($C$12:$C$34, 2, $I$12:$I$34)` *(valor negativo)*
* **Saldo Flujo de Caja (`D40`):** `=B40+C40`
* **Ingresos Base Imponible (`E40`):** `=SUMIF($C$12:$C$34, 1, $J$12:$J$34)`
* **Egresos Base Imponible (`F40`):** `=SUMIF($C$12:$C$34, 2, $J$12:$J$34)` *(valor negativo)*
* **Resultado Neto Tributario (`G40`):** `=E40+F40`

---

## 7. Auditoría y Control de Saldos (`CONTROL-DOCS`)
Para verificar si un documento específico fue pagado/cobrado total o parcialmente, el agente debe evaluar:
1. Construir la llave `🔑`: `=CONCATENATE(Registro, TD, RUT, Folio)`.
2. Obtener el **Monto Total Facturado** desde `RV` (Col `AY`) o `RC` (Col `AI`).
3. Sumar todos los abonos/cargos asociados a esa llave en `BANCOS`:
   `Cobros/Pagos = SUMIF(BANCOS!$T:$T, Llave, BANCOS!$U:$U)`
4. Calcular el **Saldo Pendiente**:
   `Saldo = Monto_Total - ABS(Cobros_Pagos)`
   * Si `Saldo = 0`: Documento 100% conciliado.
   * Si `Saldo > 0`: Documento con pago/cobro parcial o pendiente.

---

## 8. Checklist de Validación para el Agente de I.A.
Antes de dar por finalizado el Libro de Caja de un periodo, ejecuta estas 5 verificaciones obligatorias:
1. **Integridad de Llaves:** Verificar que ningún movimiento en `BANCOS` con `Tipo Registro` (`RC`/`RV`) arroje `#N/A` en la columna `Aux(Neto+Exento)`. Si ocurre, revisar diferencias en el formato del RUT, código de documento o número de folio.
2. **Separación de IVA:** Confirmar que para facturas afectas (Código `33`), el `MONTO BASE IMPONIBLE` (`Col J`) sea menor al `MONTO TOTAL FLUJO` (`Col I`) en exactamente el factor del IVA ($19\%$), mientras que para facturas exentas (Código `34`) ambos montos sean idénticos.
3. **Consistencia de Signos:** Todos los registros con `TIPO OPERACIÓN = 1` deben tener montos positivos en `I` y `J`; todos los registros con `TIPO OPERACIÓN = 2` deben tener montos negativos en `I` y `J`.
4. **Criterio de Fecha:** La `FECHA OPERACIÓN` en `LIBRO-CAJA` debe corresponder a la fecha de la cartola bancaria (`BANCOS`), **nunca** a la fecha de emisión de la factura (`RC`/`RV`), salvo que coincidan el mismo día.
5. **Cuadratura Bancaria:** La variación neta del saldo bancario del periodo debe coincidir con el `SALDO FLUJO DE CAJA` (`D40`), descontando movimientos bancarios no tributarios si los hubiere.
