# Vokai · Auditoría y plan de implementación

**19 de diciembre de 2026 · Modo Reader · Base auditada `69a9c57`**

La primera entrega propuesta es que una nueva reproducción en inglés herede la voz elegida en Ajustes, con una excepción explícita por lectura. La segunda es dar a cada conexión una identidad estable y registrar qué cuenta se eligió al crear el trabajo. Ambas decisiones afectan a datos guardados. Conviene resolverlas antes de ampliar el administrador de agentes.

## Qué se verificó

La rama de trabajo inicial apuntaba a `1328e98`. La referencia remota `main` apuntaba a `69a9c57`. Comparten el árbol Git `1e2e08b4f7f29c132c133c1588bcedc09409d982`. La versión que sirve el VPS sigue sin comprobarse. El corte de Deskathon del 12 de diciembre ya pasó. La prioridad continúa siendo completar la lectura, la creación de tarjetas y el repaso sin perder trabajo.

| Comprobación local en `69a9c57` | Resultado |
| --- | --- |
| Node 24.11.1, `npx tsc --noEmit` y `npm test` | Tipos correctos. 154 pruebas aprobadas, 0 fallidas y 0 omitidas. El comando usa `tests/*.test.ts` y excluye las reproducciones históricas de `tests/repro`. |
| `npm run demo` | Recorrido sintético en PGlite. Se validó la cita de *lantern*, se reabrió la tarjeta y se registró un repaso «Bien» con intervalo de un día. |
| Voz con almacenamiento en memoria y solicitudes interceptadas | Tras guardar Emma y leerla de nuevo, el reproductor en inglés pidió Heart. Con George elegido en el reproductor y Michael en Ajustes, pidió George. En español pidió Dora. Una escritura de velocidad desde una copia antigua restauró Heart. |
| Restricciones de cuentas en PGlite desechable | Las 26 migraciones permiten Antigravity y Codex simultáneamente. Un segundo Codex falló con `23505` tanto para el mismo propietario como para otro. Se pudieron insertar dos filas principales de proveedores distintos. |
| `npm run eval:validate` y repetición de las dos muestras sintéticas | 40 casos válidos, 20 de desarrollo y 20 de reserva. Se reprodujeron ambos resúmenes guardados, con 4 y 3 casos sin publicar respectivamente. Es una comprobación del evaluador. |
| Captura experimental simulada y preparación sin ejecución | El capturador aceptó como exitosa una respuesta con hash ensamblado de 64 ceros y datos inesperados. La aplicación compara el hash exacto. El ensayo en seco preparó `combined@v2`. Cero solicitudes reales de inferencia. |

La prueba de voz ejecutó las funciones de guardado, lectura y construcción de la petición con sustitutos de dos hooks. Quedan pendientes la navegación en navegador, la escucha del audio y la verificación de sesiones reales. No se accedió a perfiles privados ni se modificaron datos del usuario.

## Matriz de intervención

P0 protege la integridad del trabajo, el aislamiento o el presupuesto. P1 completa la experiencia y la evidencia pública. P2 queda para estudios posteriores. Los códigos enlazan las dos tablas.

| ID | Funcionalidad existente y problema confirmado | Cambio propuesto |
| --- | --- | --- |
| A · P0 | Ajustes escribe `vokai-audio` para mazos nuevos. El reproductor lee `vokai-audiobook-settings` y guarda el objeto completo al cambiar de idioma. La voz predeterminada puede parecer una excepción elegida. | Resolver la voz inglesa por tarea o lectura, luego por propietario y finalmente por defecto. Guardar solo excepciones explícitas. Incorporar «Usar voz de Ajustes». |
| B · P0 | Las preferencias de estudio por mazo vuelven a recibir los valores de audio generales al abrirse. Una copia antigua de Ajustes puede borrar otros cambios. | Unificar la lectura de preferencias, actualizar solo campos modificados y comprobar la revisión. Ante conflicto en un mismo campo, recargar y mostrar la diferencia. |
| C · P0 | El mazo guarda voz y velocidad. La preparación de palabras y el diccionario usan Heart. La consulta preparada guarda una sola clave de audio. | Identificar los clips por voz, idioma, velocidad y plan fonético. Conservar la referencia estadounidense, las ediciones, los audios existentes y la voz de destino al añadir sentidos. |
| D · P1 | El motor de contexto se guarda en el navegador. La consulta específica, el fragmento y el capítulo aplican reglas distintas. Varias tareas fuerzan `fast` aunque se muestre otro modo. | Explicitar la política por tarea. Mostrar el motor y el esfuerzo solicitados y los comunicados. Separar traducción literaria, traducción local del audiolibro y consultas. |
| E · P0 | La clave primaria es el proveedor. Hay una URL, un perfil y un volumen por servicio. Desconectar conserva la sesión oficial. | Asignar ID por conexión y referencia opaca a un perfil aislado. Mantener los límites por proveedor hasta confirmar que admite cuentas independientes. |
| F · P0 | Al vincular Codex puede cambiar la cuenta principal. El worker vuelve a elegir al tomar o reanudar un trabajo. El historial guarda `isolated-profile` y puede carecer de la razón de selección. | Fijar conexión, modelo solicitado, modo, revisión y razón al encolar. Revalidar permisos al ejecutar. Pausar por cuota, autorización perdida o envío incierto. |
| G · P0 | Claude Code figura en el catálogo. No hay adaptador funcional. | Evaluar la CLI oficial sin modificar, gestionada por el propietario, con inicio de sesión directo en Anthropic y tareas lingüísticas acotadas. Mantenerla desactivada hasta verificar permisos, coste y funcionamiento. |
| H · P1 | «Tus agentes» permite vincular, renombrar, verificar, reconectar, desconectar y elegir principal y modo. Un fallo de Codex se puede mostrar como servicio desactivado. | Presentar cada conexión por separado. Añadir orden, reglas por tarea, modelo compatible, disponibilidad y fecha del dato. Distinguir sesión, actividad, cuota y renovación. |
| I · P0 | Evals tiene rúbrica, capturas, datos sintéticos y contador persistente. La CLI apunta a un servicio. El contador carece de exclusión entre procesos y la captura acepta hashes con formato válido pero erróneos. | Extender el mismo ejecutor con un único coordinador, validación exacta de traza, selección exclusiva de desarrollo y un presupuesto común. Separar captura, validación y evaluación humana. |
| J · P1 | El README anuncia 145 pruebas y centra la instalación en Antigravity. Las 96 citas históricas coinciden con sus posiciones de origen. | Actualizar la presentación al cerrar la implementación, con fecha, commit, pruebas, demo, límites y estados. Separar evidencia textual, evaluación semántica y herramientas de desarrollo. |
| K · P2 | El estudio de ablación sigue pendiente. | Comparar por separado modelo, razonamiento, entorno de ejecución, prompt, generación combinada o separada, validadores y reparaciones. |

| ID | Archivos principales | Dependencia y riesgo | Prueba de aceptación |
| --- | --- | --- | --- |
| A | `settings-view.tsx`, `maze-options.tsx`, `audiobook-options.ts`, `reader-audiobook.ts`, `use-audiobook-meta.ts` | Confirmar alcance y migración. Riesgo de convertir valores antiguos en excepciones permanentes. | Emma llega a la siguiente solicitud inglesa tras recarga. George solo prevalece en el documento elegido. Al restablecer se hereda Emma. Dora permanece independiente. |
| B | `use-stored-state.ts`, `study-prefs.tsx`, `study-view.tsx`, nuevo `src/modules/preferences` | A y persistencia por propietario. Riesgo de sobrescritura o mezcla de propietarios. | Dos pestañas cambian voz y pausa sin perder datos. Probar historial, regreso desde estudio, almacenamiento bloqueado y cierre de sesión. |
| C | `reader-preparation.ts`, `deck-plan.ts`, `generate.ts`, `media-audio.ts`, `kokoro.ts` | A y B. Riesgo de audio con acento incorrecto o regeneración masiva. | Mazo nuevo, vacío, anexado y reanudado. Contar síntesis, comprobar IPA, WAV, claves existentes, ediciones y repasos intactos. |
| D | `context-engine-settings.tsx`, `vocabulary/route.ts`, `selection-meaning`, `chapter-translation`, `reader-prefetch.ts` | A y política F. Riesgo de consulta externa al elegir local o de cambio silencioso. | Cruce de motor y tipo de selección con caché fría y caliente. Comprobar capítulo, fragmento, palabra, traducción para audio y ausencia de llamadas externas en modo local aplicable. |
| E | `db/007_agent_pilot.sql`, `010_agent_preference.sql` y `026_codex_agent.sql` como antecedentes, nueva migración, `pilot-service.ts`, `compose.yaml` | Método oficial permitido y perfiles separados. Riesgo de compartir sesión. | Dos perfiles simulados, un propietario ajeno, intentos simultáneos, revocación aislada y rechazo de referencias duplicadas. |
| F | `pilot.ts`, `runtime.ts`, `providers.ts`, `scripts/worker.ts`, `agent-usage.ts` | E. Riesgo de cambio de cuenta en mitad de una tarea o de duplicar publicación. | Encolar con A, elegir B, reanudar A y crear otro trabajo en B. Simular cuota, cancelación, caída y pérdida de autorización sin duplicar tarjetas. |
| G | `deploy/shared/pilot-handler.mjs`, `prompts/registry.mjs`, futuro adaptador privado | E y F, condiciones de Anthropic y aprobación del fundador. Riesgo de coste o herramientas no deseadas. | Simular autenticación, JSON inválido, uso de herramientas, sesión vencida, timeout, cancelación y telemetría ausente. Verificación real posterior y autorizada. |
| H | `agent-manager.tsx`, `codex-account.tsx`, `app/api/agents/route.ts`, `generation-usage.tsx` | E y F. Riesgo de ocultar errores, mezclar cuotas o mostrar datos antiguos. | Probar teclado y móvil, una conexión caída, renovación desconocida, cuota cero, caché caducada y cambio de principal sin recargar. |
| I | `evals/runners/live-pilot*.ts`, `evals/schemas/run.ts`, `evals/metrics`, `tests/live-pilot.test.ts` | G verificado antes de inferir. Riesgo de medir otro prompt, exceder el máximo o contaminar la reserva. | Rechazar hash incorrecto, proceso competidor y solicitud 13 tras reinicio. Una petición de cuatro casos cuenta una vez. |
| J | `README.md`, `docs/engineering`, `docs/AGENT_USAGE.md`, `CONTEXT.md` | Evidencia de cada bloque. Riesgo de atribuir resultados sintéticos a modelos reales. | Repetir demo y pruebas en el commit de entrega. Revisar enlaces, separar limitaciones y eliminar información privada. |
| K | `evals/experiments/ablation-v1.json`, `evals/rubrics/v1.json` | I y autorización independiente. Riesgo de confundir varias causas. | Fijar las demás variables y declarar cualquier diferencia inevitable. |

## Orden de implementación y revisión

1. **Preferencias y regresiones.** Empezar por A–C y caracterizar D. Crear una política pura y validada con la precedencia «excepción explícita → preferencia personal → valor del sistema». Mantener locales el tema y los controles del dispositivo. Diferenciar velocidad de reproducción y velocidad de síntesis. Probar primero en perfiles y lecturas ficticios.
2. **Conexiones y selección.** Implementar E–F y cerrar D. Migrar de forma aditiva con PostgreSQL y los repositorios existentes. Cada perfil tendrá su propio servicio o aislamiento equivalente, volumen, sesión, bloqueo y caché. Conservar los perfiles actuales sin mover credenciales. Filtrar por capacidad, autorización, disponibilidad y coste. Permitir como máximo una alternativa explícita ante un fallo temporal previo al envío. Nunca rotar cuentas para sortear límites. Conservar el plan al pausar.
3. **Claude Code.** Implementar G primero con dobles de prueba. La CLI personal, el SDK y la API de Claude tienen condiciones y superficies distintas. El fundador completaría el flujo oficial de `claude auth login` en su perfil aislado. Vokai solo necesita el estado normalizado. No ofrecer OAuth propio, capturar sesiones ni habilitar una API de pago. Verificar que no haya cargos por excedentes. Fuentes consultadas el 19 de diciembre de 2026 en [condiciones de Anthropic](https://code.claude.com/docs/en/legal-and-compliance), [autenticación](https://code.claude.com/docs/en/authentication), [uso programático](https://code.claude.com/docs/en/headless) y [consumo del plan](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan).
4. **Administrador.** Implementar H con una vista compacta por conexión y detalle desplegable. Incluir alias, proveedor, sesión, disponibilidad, último control, modelo, razonamiento compatible, cuota, renovación y actualización. Mostrar «No disponible» cuando el proveedor no comunique un dato. Antigravity conserva una caché de uso de cinco minutos. El adaptador actual de Codex no aporta cuota ni modelo efectivo. Separar desactivar en Vokai de revocar en el proveedor.
5. **Experimentos y documentación.** Ejecutar primero las pruebas simuladas de I. Publicar J con evidencia verificable aunque el ensayo real siga pendiente. Mantener K separado. Conservar las instrucciones de uso en español y los informes técnicos en inglés.

Cada bloque requiere revisión de resultados antes de cualquier despliegue. Los módulos nuevos separarán reglas puras en `policy.ts`, casos de servidor en `server.ts` y componentes en `index.ts`. Las lecturas y mutaciones validarán al propietario, sin exponer credenciales ni consultas internas entre módulos. Las migraciones conservarán los registros anteriores y permitirán desactivar el comportamiento nuevo.

## Primer experimento propuesto

**Estado pendiente.** Reutilizar los ocho casos de `pilot-a-dev-8.json`, con tres de polisemia, dos verbos compuestos y tres heterónimos. Mantener idénticos candidatos, orden, textos, nivel B2, esquema, instrucciones `combined@v2` y rúbrica v1. Los sentidos en español aún requieren revisión. Los casos de reserva quedan fuera del ensayo.

| Proveedor | Entorno de ejecución | Solicitudes previstas |
| --- | --- | --- |
| Google | Antigravity ACP | 2 lotes de 4 |
| OpenAI | Codex CLI | 2 lotes de 4 |
| Anthropic | Claude Code CLI, una vez verificado | 2 lotes de 4 |

**Seis solicitudes previstas y doce como máximo total.** El margen incluye comprobaciones con inferencia, repeticiones, fallos y reparaciones. No se suma a presupuestos históricos. Si un entorno puede generar llamadas internas imposibles de contabilizar y el límite alcanza esas llamadas, detener la prueba. Aislar los perfiles, el registro de presupuesto y las capturas de los trabajos reales.

Registrar por intento fecha UTC, commit, proveedor, entorno y versión, modelo y esfuerzo solicitados y comunicados, identificador y versión de prompt, hashes, conjunto y subconjunto, configuración, respuesta privada, latencia, tokens verificables, error y relación con intentos anteriores. Conservar como desconocidos los datos que falten.

Comparar por separado sentido contextual, traducción, coherencia del ejemplo y naturalidad con revisión humana a ciegas. Informar integridad de la cita, posiciones UTF-16, rechazos, cobertura, tarjetas útiles por petición, latencias y tokens con denominadores y datos ausentes. Separar primera pasada y reparaciones. Ocho casos solo ofrecen una señal exploratoria.

## Decisiones que requieren al fundador

- **Alcance de la voz.** Confirmar si la voz inglesa debe heredarse también en la preparación de palabras y el audiolibro. Se propone mantener la referencia estadounidense y las voces españolas independientes. Los valores históricos ambiguos deben conservarse hasta poder elegir entre heredar y mantener.
- **Preferencias personales.** Confirmar sincronización entre dispositivos y qué excepciones por lectura o mazo se conservarán. Se propone sincronizar voz y motor, y dejar apariencia y controles físicos en el dispositivo.
- **Autorización de conexiones.** Confirmar los perfiles permitidos, si vincular Codex debe seguir cambiando el principal y si se desea alguna alternativa por tarea. La opción inicial más conservadora es pausar. El consentimiento del propietario no sustituye las condiciones del proveedor.
- **Ensayo real.** Confirmar las tres conexiones funcionales, disponibilidad, aislamiento, ausencia de cargos adicionales, revisión de etiquetas y unidad del límite de doce. Si se requiere iniciar sesión, se detendrá el proceso para que el fundador lo haga directamente con el proveedor.

## Evidencia para revisión

Los informes técnicos del repositorio se encuentran en `docs/engineering/reader-audit/`. `preferences.md` incluye la reproducción ejecutable de voz, `connections.md` recorre la selección y persistencia, `claude.md` contrasta las vías oficiales y `experiments.md` conserva las referencias históricas, los hashes y el protocolo. Esta entrega solo añade documentación. La implementación, la actualización pública del README y el despliegue quedan para sus fases correspondientes.
