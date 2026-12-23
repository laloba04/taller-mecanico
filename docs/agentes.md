# Registro del equipo de agentes

Fallos que Testing detectó en las entregas de Develop y cómo se corrigieron.

| Fecha | Fase | Regla | Fallo detectado por Testing | Corrección de Develop |
|---|---|---|---|---|
| 2026-11-25 | 3 | D14 | En el listado de clientes, el enlace `tel:` del teléfono no tenía clase y le faltaba `min-h-11` (`clientes/page.tsx`). | Se le aplicó `claseEnlace` (`inline-flex min-h-11 …`), igual que al resto de enlaces del listado. |
| 2026-11-25 | 3 | D12 / D03 | `filtroVehiculos` (búsqueda por matrícula normalizada) vivía dentro de `vehiculos/page.tsx` sin tests: quitar la normalización no habría hecho fallar ningún test. | Se movió a `src/lib/vehiculos.ts` con 5 tests (p. ej. `"1234 bcd"` → `matricula.ilike."%1234BCD%"`, vacíos → null, escapado de `,()"` y `%_`). |
| 2026-12-23 | 5 | D14 | En el historial, el aviso de matrícula no válida mostraba el texto buscado sin cortar: con unos 40 caracteres seguidos sin espacios había scroll horizontal a 390 px (`historial/page.tsx`). Aprobado como recomendación. | `[overflow-wrap:anywhere]` en `claseAviso` y test que lo comprueba. También un test de que la ficha del vehículo enlaza a su historial. |
| 2026-12-23 | 5 | D17 | En el panel, las órdenes abiertas y las entregadas del mes se descargaban enteras: por encima del tope de filas de Supabase (1000) las cifras y lo facturado saldrían cortos sin avisar (`panel/page.tsx`). Aprobado como recomendación. | Recuentos con `count: "exact"` (abiertas por HEAD), lista de listas limitada a 50 con aviso, aviso de total incompleto y explicación si la suma se desborda. 7 tests más. |

## Detectados en la prueba manual

Fallos que Testing no detectó: aparecieron al probar la app en el navegador.

| Fecha | Fase | Fallo | Por qué no se detectó | Corrección de Develop |
|---|---|---|---|---|
| 2026-12-20 | 4 | Tras enviar un formulario, los desplegables volvían a su valor inicial. Al guardar un IVA del 10 % se mostraba 21 %, y un segundo guardado lo restauraba. | No había tests que enviaran los formularios y comprobaran el desplegable después. | `key` en el `<select>` de `CampoSelector` y 13 tests de los formularios de órdenes, líneas y vehículos. Testing lo aprobó tras comprobar que 7 fallan sin la corrección. |
| 2026-12-23 | 5 | Tras un conflicto de versión, el desplegable del IVA mostraba el valor rechazado y no el de los totales. | Los tests del conflicto comprobaban justo ese comportamiento: daban por bueno que se conservara el IVA enviado. | El IVA sale de la página cuando hay conflicto. 2 tests nuevos y 3 corregidos; Testing comprobó que los 5 fallan sin la corrección. |
