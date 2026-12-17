# Lecturas

En **Añadir** puedes generar un mazo con IA o importar una lectura para elegir tú el vocabulario. En **Lecturas** puedes recuperar el texto y continuar desde la última posición guardada.

- Importa una URL HTTPS pública, pega texto o elige un EPUB, PDF con texto seleccionable, DOCX o TXT UTF-8. Los archivos tienen un límite de 8 MB, hasta 500 capítulos y 500.000 caracteres de texto. Para las URL, el extractor conserva hasta 60.000 caracteres y señala cobertura parcial cuando trunca o detecta huecos. Si una página está protegida, utiliza el texto o el documento al que tengas acceso legítimo.
- El lector conserva el orden original y presenta los créditos detectados en **Datos de la lectura**. La cobertura completa describe el texto recuperado. El tiempo estimado usa 180 palabras por minuto.
- Pulsa una palabra o selecciona una expresión dentro de un párrafo. En escritorio también puedes pulsar la primera palabra y luego la última con Mayúsculas. El panel distingue la glosa local preliminar, el significado contextual y la traducción. **Escuchar** genera una pronunciación bajo demanda con Kokoro.
- **Guardar palabra** conserva el sentido y su primera cita en el vocabulario de la lectura. Desde **Mi vocabulario** puedes buscar, escuchar, corregir glosas y volver a su aparición. **Crear mazo** prepara el primer mazo. Cuando ya existe, **Añadir palabras nuevas** usa el destino elegido y prepara hasta 100 sentidos pendientes. **Marcar este sentido como conocido** actúa sobre el significado seleccionado. Cada tarjeta conserva un vínculo interno a la posición original.
- El lector restaura capítulo, párrafo y desplazamiento de la palabra. Usa **Lectura** para cambiar tipografía, interlineado y resaltado, o **Concentración** para ocultar la navegación principal.
- **Estadísticas** distingue ocurrencias, formas escritas y sentidos. Las ocurrencias se cuentan por ubicación, incluso si una palabra también aparece dentro de una expresión. El tiempo activo se aproxima entre eventos de lectura. El estado «Aprendiendo» se deriva del primer repaso registrado. El algoritmo actual programa intervalos y carece de un umbral de dominio.
- La generación automática puede omitir sentidos marcados como conocidos que coincidan en lema, categoría gramatical y significado en español. Las selecciones manuales se respetan.

## Datos y operación

La migración `017` conserva el mazo principal y registra vínculos adicionales a partir de trabajos históricos. Cambiar de destino deja el vínculo principal disponible. Una solicitud de ampliación serializa cambios por lectura, excluye los sentidos presentes en el destino y utiliza la voz del mazo. El progreso y los repasos siguen perteneciendo a cada tarjeta y mazo. Una selección repetida conserva el ID y la cita de la primera aparición guardada. Las demás apariciones y sus posiciones siguen en el registro del lector. Una corrección en el vocabulario no sustituye una edición dentro de una tarjeta ya creada.

Las consultas nuevas identifican el sentido por lema, categoría y glosa inglesa normalizada. Reutilizan un identificador histórico cuando coinciden la categoría y la glosa de una consulta anterior. Las tarjetas históricas sin clave estable también se comprueban por su referencia original y metadatos lingüísticos. Las glosas parafraseadas que no coinciden requieren una resolución equivalente para agruparse. Cuando todo el vocabulario de un trabajo ya está preparado, el worker pasa estos registros por las mismas validaciones de publicación. Un ejemplo pendiente o inválido sigue requiriendo el agente autorizado.

Las palabras nuevas requieren confirmación para incorporarse a un mazo. La lectura conserva el mazo principal como destino inicial. Puedes escoger otro mazo para la operación en curso. La coincidencia de sentidos entre lecturas reutiliza la identidad cuando coincide la glosa, y la reutilización de la pronunciación depende de la voz y de la caché disponible. La evidencia y la preparación contextual se mantienen ligadas a cada aparición.

La migración `011_reader.sql` guarda lecturas, posición, consultas contextualizadas, vocabulario personal y selecciones por espacio de trabajo. El registro de posición acepta versiones crecientes. Las consultas simultáneas de una misma ubicación tienen un único trabajo activo. Antigravity recibe la forma seleccionada y su oración o fragmento acotado, con el desplazamiento relativo. La importación de una página reconocida es determinista y no inicia generación de tarjetas, imágenes o audio.

El worker recupera las importaciones y mazos pendientes mediante sus registros de trabajo. La escritura lleva la identidad de espacio de trabajo de Vokai. La implementación local usa esa identidad para autorizar el acceso a capítulos y WAV. El piloto compartido de Antigravity sigue siendo de un solo usuario.

Los PDF escaneados requieren OCR antes de subirlos. El lector usa el orden de texto del PDF y su presentación puede ser parcial en diseños de varias columnas. El EPUB sigue el orden de lectura del manifiesto y admite publicaciones sin DRM. Para DOCX se conservan los párrafos y los encabezados principales reconocidos.

## Traducción anticipada

El texto en inglés se abre al terminar la extracción. Con el lector visible, Vokai solicita ventanas de hasta 12 oraciones en el capítulo activo. **Lectura** permite pausar esa preparación. El porcentaje muestra las oraciones preparadas del capítulo. **Datos de la lectura → Traducción y consumo** presenta ejecuciones, consultas atendidas desde la caché y solicitudes agrupadas. Los tokens aparecen como no disponibles cuando el agente no los informa.

Una correspondencia preparada puede dar un significado al instante. Cuando falta o es ambigua aparece la traducción de la oración y **Consultar este significado** permite pedir una segunda resolución. **Mi vocabulario** distingue las selecciones de las tarjetas cuyo ejemplo y traducción ya están preparados. El audio se prepara con Kokoro al guardarlo o al pulsar **Escuchar**. El mazo se publica al confirmarlo.

Aplica las migraciones `012` a `014` y actualiza el piloto privado antes de iniciar el worker. La caché se identifica por lectura, capítulo, párrafo, desplazamiento y versión. Los lotes con concesión vencida quedan disponibles después de un reinicio. La cola del worker sirve las pronunciaciones interactivas primero. [Mediciones](PERFORMANCE.md#phase-51--smart-reader)

## Medición de la prueba personal

Las migraciones `015` y `016` guardan mediciones por lectura para la sesión del fundador. Se registran desde la primera importación real. Las consultas guardan únicamente su tipo, si solicitaron al agente y el tiempo transcurrido en el navegador, incluidas las esperas entre reintentos. Los registros distinguen significado preparado, significado en caché, oración sin significado específico, significado solicitado al agente, consulta fallida y consulta abandonada.

- La importación se mide desde que llega la solicitud hasta que el texto está disponible para el lector. Para una URL esto incluye la cola y la apertura del capítulo.
- Las oraciones preparadas en segundo plano se distinguen de las solicitadas al pulsar una palabra. Las selecciones, fichas preparadas y WAV disponibles se leen de sus registros existentes. El worker actualizado distingue síntesis nueva y reutilización de audio del lector.
- Para cada mazo nuevo de la lectura se registran la primera publicación, el fin lingüístico y el fin multimedia desde la creación del trabajo. El progreso conserva los audios reutilizados y los resultados de búsqueda visual. Los registros del agente distinguen los intentos reales de las consultas del lector. **Ajustes → Tus agentes → Uso restante** muestra la cuota que informa el proveedor.
- La sesión se revisa al terminar la lectura. Los registros históricos conservan sus métricas originales. Las mediciones que faltan quedan sin valor.

## Fase 7.1 · Compatibilidad de importación

**Lecturas** admite EPUB, PDF con texto seleccionable, DOCX y TXT de hasta 8 MB. Arrastra un archivo o usa **Elegir archivo**. Puedes reemplazarlo, quitarlo o escribir un título. Si el documento tiene título y autor, se reutilizan cuando el formato permite extraerlos. Vokai compara el contenido y el formato de los archivos importados desde esta versión dentro del mismo espacio. Si encuentra una coincidencia, puedes abrir la lectura existente o importar una copia. La copia empieza con posición propia y vocabulario vacío. Las lecturas anteriores conservan sus IDs.

| Entrada | Verificado en Chromium y PostgreSQL | Límites actuales |
| --- | --- | --- |
| EPUB | Dos ediciones de *Alice’s Adventures in Wonderland*, con 13 y 14 secciones del índice respectivamente. Una muestra original de 80 capítulos conservó el orden y reabrió el capítulo 80. El EPUB protegido mostró el aviso de DRM. | El índice se deriva del orden de lectura y los encabezados. Cursivas, imágenes, portadas y la jerarquía del índice editorial se aplanan. |
| PDF | Documento original de dos páginas con comillas tipográficas y una sección a dos columnas. El parser separó párrafos según el espacio vertical. Un PDF sin texto devolvió el aviso de OCR. | Hasta 250 páginas. El orden sigue el PDF. Las columnas pueden juntarse y encabezados, pies y palabras cortadas se conservan según el texto recuperado. |
| DOCX | Documento original con título, autor y dos capítulos marcados con encabezados de primer nivel. El texto de los fragmentos en cursiva y negrita se conserva. Un archivo corrupto mostró un error. | DOC antiguo queda fuera. Estilos tipográficos y jerarquía de listas se convierten en texto. |
| TXT | UTF-8 y UTF-16 con marca, comillas tipográficas y párrafos separados por líneas en blanco. | Las codificaciones heredadas requieren conversión. |
| Texto pegado | Entrada original de 851 párrafos. Se conservaron todos en el lector. | Hasta 500.000 caracteres. |
| HTTPS | El HTML oficial de Gutenberg conservó autor y fuente. La prueba abrió 226 párrafos y 11.354 palabras, con cobertura parcial indicada. Se comprobó la recuperación tras un enlace fallido. | Hasta 60.000 caracteres analizados. El marcado de otras páginas puede necesitar un agente. Páginas privadas, bloqueadas o dependientes de JavaScript pueden requerir pegar texto. |

Para cada tipo de entrada de la tabla se hizo un recorrido con consulta contextual controlada, audio real de Kokoro, guardado en vocabulario, tarjeta en el mazo, valoración y comprobación tras recargar. Los significados y ejemplos controlados permiten repetir el recorrido sin consumir la cuota de un proveedor. La importación de archivo se hace localmente. Las traducciones anticipadas se solicitan desde el tramo activo cuando están habilitadas.

El límite de 8 MB se aplica en el cliente, en las rutas de subida y en el parser. La extracción de ZIP limita el número de entradas, el tamaño descomprimido por entrada y el total de las entradas leídas. El parser aplica además el límite de 500 capítulos y 500.000 caracteres y la API impone un plazo de procesamiento. La fase conserva el tope de 8 MB hasta contar con mediciones de memoria y del proxy en el despliegue. El formulario de generación directa de mazos usa los primeros 60.000 caracteres del documento, mientras que **Lecturas** conserva el texto completo dentro de sus límites.

Las ediciones EPUB verificadas se descargaron de [Project Gutenberg](https://www.gutenberg.org/ebooks/11). Los documentos de prueba, capturas y grabaciones se mantuvieron fuera de Git.

## Fase 8 · Novelas web multicapítulo, diccionario contextual e interfaz de lectura

- **Series y capítulos por enlace**: al pegar la URL del índice (tabla de contenidos) de una novela web o la URL de un capítulo, Vokai detecta los enlaces del mismo dominio (`rel="next"`, botones de «Next Chapter» / «Siguiente» e índices de capítulos ordenados hasta 500 capítulos). El primer capítulo se abre al instante y los siguientes se descargan y guardan en PostgreSQL al avanzar con **Capítulo siguiente →** o al elegirlos en el índice, con precarga automática al superar el 70 % del capítulo actual.
- **Diccionario inglés–español propio en contexto**: la migración `018_english_dictionary.sql` añade `vokai_dictionary_entry` y precarga 62.409 lemas y 82.425 sentidos de FreeDict+WikDict (CC BY-SA 4.0). Al pulsar una palabra en el lector, el motor morfológico + detector de *phrasal verbs* + desambiguador contextual selecciona al instante la categoría gramatical y el sentido más probable en esa oración, adjunta la fonética IPA de CMUdict y permite guardar en **Mi vocabulario** y compilar mazos completos con audio Kokoro incluso sin un agente de IA conectado.
- **Interfaz de lectura personalizable**: el panel **Lectura** ofrece 5 estilos completos (`Papel`, `Claro`, `Sepia`, `Noche` y `OLED`), 5 tipografías (`Editorial`, `Literaria`, `Moderna`, `Legible` y `Mono`), controles de tamaño (`15–34 px`), atenuación de brillo (`40–100 %`), filtro cálido nocturno (`0–40 %`), interlineado, ancho de columna y alineación.
- **Audiolibro traducido al español**: el botón **Escuchar (ES)** traduce localmente cada párrafo con `Xenova/opus-mt-en-es` (caché en PostgreSQL mediante la migración `019_spanish_audiobook.sql`) y lo narra con las voces en español de Kokoro (`ef_dora`, `em_alex`, `em_santa`) usando `espeak-ng -v es-419` en producción, con precarga de los siguientes párrafos, velocidad ajustable, subtítulo en español en vivo, controles de pantalla bloqueada (`MediaSession`) y avance automático al siguiente capítulo.
- **Reproductor flotante del audiolibro**: al pulsar **Escuchar** aparece una píldora sobre la barra inferior del lector con párrafo anterior/siguiente, reproducir o pausar (con estado de carga), la etiqueta «Escuchar este capítulo» y el estado («Español · Kokoro · párrafo 3 de 40»), además de los botones de ajustes y cerrar (cerrar detiene el audio). Los ajustes se abren en un popover (en móvil, una hoja inferior) con **Voz**, **Idioma** (español traducido o inglés original), **Velocidad** (0,75×–1,50×, se aplica al soltar el control), **Resaltar y seguir el texto** y **Pasar al siguiente capítulo**; una nota aclara que el audio lo genera el servidor de Vokai y se guarda en caché, sin descargar modelos. Atajos: Espacio alterna reproducción con el foco en el reproductor y Esc cierra los ajustes. Los colores salen de las variables del tema del lector (`--product-paper`, `--ink`, `--brand`…) y la posición usa `--reader-bottom-bar-height` (64 px por defecto). El estado vive en `ReadingPage` (`showAudioBar`); la lógica está en `useReaderAudiobook` (`app/components/reader-audiobook.ts`) y la interfaz en `ReaderAudioPlayer` (`app/components/reader-audio-player.tsx`). El ajuste `follow` (resaltar y seguir) se guarda junto al resto en `vokai-audiobook-settings`.

## Portadas, título de la novela e ilustraciones

Al importar una novela web (URL de un capítulo o del índice), Vokai conserva el **título real de la novela**, su **portada** y las **ilustraciones** que aparecen dentro de cada capítulo. Antes, importar un capítulo producía una lectura llamada «Chapter 27».

- **Título.** Se combinan señales de la página: JSON-LD (`Book`/serie), el encabezado del índice, `og:title`, migas de pan y patrones de `<title>` como «Chapter 27 - Novela | Sitio». Se descartan el nombre del sitio y las partes que parecen un capítulo. La señal ganadora se guarda en `metadata.novel.titleSource` (`jsonld`, `toc`, `og`, `breadcrumb`, `title-pattern` o `chapter` si no hubo nada mejor) junto con `pageUrl`. Si la página de un capítulo enlaza su índice, Vokai lo abre para obtener el título y la portada. El `title` de la lectura es el de la novela.
- **Portada.** Se toma de la página del índice (JSON-LD, `og:image`, `.cover img`…) y se descarga una sola vez. Nunca se enlaza la imagen original.
- **Ilustraciones.** Cada imagen dentro de la prosa se guarda en `chapter.illustrations` con su posición (`paragraph`: se muestra justo antes de ese párrafo; igual a la cantidad de párrafos significa «al final»), `alt`, `caption`, `sourceUrl` y tamaño. Se admiten atributos de carga diferida (`data-src`, `srcset`). Hay un máximo de 12 por capítulo. Se descartan píxeles de seguimiento, logotipos, iconos, avatares y anuncios por URL, por tamaño declarado y por tamaño real.
- **Almacenamiento.** Las imágenes usan el almacén de medios por contenido (`<sha256>.jpeg|png|webp`, máximo 2 MB, formato comprobado por sus primeros bytes). Se descargan hasta 8 MB, porque muchas portadas son PNG de 3 a 5 MB. Si superan 1,5 MB o 1600 px por lado, `sharp` las convierte a WebP de hasta 1600 px antes de guardarlas. Se sirven con `GET /api/readings/[id]/media/[key]`, que solo devuelve la portada o una ilustración de esa lectura a su propietario.
- **Errores.** Si una imagen falla, la importación continúa y la lectura recibe un aviso en **Datos de la lectura**. Los capítulos que se cargan después (`load`/`next`) extraen también sus ilustraciones.
- **Subtítulo.** Cuando la página muestra un segundo encabezado como «Epilogue 1» junto a «Chapter 270», se guarda en `chapter.subtitle`.

### Actualizar lecturas anteriores

Para recuperar el título y la portada de una lectura importada antes de este cambio, envía desde la propia aplicación (mismo origen):

```http
POST /api/readings/{id}/chapters
Content-Type: application/json

{ "action": "refresh-novel" }
```

Usa `metadata.series.tocUrl` o el `tocUrl` de un capítulo. Se puede indicar otro con `"tocUrl": "https://…"`. Sin índice conocido, analiza el primer capítulo con URL. La respuesta es `{ title, novel, changed, warnings }`. La acción es idempotente: no sustituye una fuente de título mejor ni una portada existente, y solo cambia el título cuando era automático («Chapter 27», un dominio o el título de un capítulo). No vuelve a descargar las ilustraciones de capítulos ya guardados.

## Fase 8.1 · Interfaz de novela

El lector sigue la estructura de una aplicación de novelas web, con la identidad visual de Vokai. Estado verificado: la interfaz se revisó en Edge (escritorio y 390 px, temas claro y oscuro) con datos simulados. La API de imágenes (`/api/readings/:id/media/:clave`) y la extracción de portada pertenecen a otro trabajo; mientras no existan, se muestran el marcador de portada y el aviso «Ilustración no disponible».

- **Cabecera del capítulo**: nombre de la novela (con miniatura de portada si existe), título del capítulo, subtítulo atenuado y una línea con autor, capítulo y porcentaje leído. Debajo hay accesos a **Mi vocabulario**, **Datos de la lectura** y **Concentración**. En concentración la barra inferior se oculta y aparece **Salir de concentración**.
- **Barra inferior fija**: ‹ capítulo anterior, inicio (vuelve a **Lecturas**), novela y capítulo en dos líneas y, a la derecha, audiolibro (muestra u oculta el reproductor), capítulos, ajustes de lectura (**T**) y › capítulo siguiente. El reproductor flotante se coloca encima de la barra.
- **Capítulos**: panel lateral con la portada y el nombre de la novela. **Buscar capítulos** filtra por título, subtítulo o número, sin distinguir mayúsculas ni tildes. El capítulo actual se resalta y se centra al abrir. Los capítulos aún sin descargar se atenúan y llevan una flecha ↓. `Esc` lo cierra, el foco queda dentro mientras está abierto y vuelve al botón al cerrarlo.
- **Ajustes de lectura** (ventana sobre la barra; hoja inferior en pantallas estrechas): Restablecer; temas en **Según el sistema** (sigue `prefers-color-scheme`), **Claros** (Papel, Claro, Sepia, Bruma, Menta) y **Oscuros** (Noche, Grafito, Bosque, Cacao, Negro); tamaño (14–40 px); fuente; interlineado (Compacto/Normal/Amplio); ancho (Auto/Estrecho/Medio/Ancho); alineación (Izquierda/Centro/Derecha/Justificado); **Mantener pantalla encendida** (Screen Wake Lock, se desactiva si el navegador no lo admite y se recupera al volver a la pestaña); **Barra de progreso** (línea fina superior con el avance del capítulo); **Desplazamiento automático** con velocidad (se pausa unos segundos tras usar rueda, tacto o teclado, mientras hay texto seleccionado o un panel abierto, y se detiene al final); **Resaltar vocabulario**; **Preparar traducciones mientras leo**; y el bloque **Más** con interlineado en px, espaciado entre párrafos (em), espaciado entre letras (px), margen lateral, brillo, filtro cálido y peso (400–700).
- **Persistencia**: los ajustes se guardan en `localStorage` (`vokai-reader-settings`, versión 2). Los ajustes anteriores se migran: se conserva el tema elegido, `normal` pasa a `Medio` y los valores desconocidos vuelven a los predeterminados. El desplazamiento automático no se activa solo al abrir una lectura; solo se recuerda su velocidad.
- **Ilustraciones**: las figuras del capítulo se muestran entre párrafos con texto alternativo, pie, enlace **Fuente** (solo http/https) y carga diferida. Al pulsar se amplían en un cuadro de diálogo. No llevan `data-paragraph`, por lo que la consulta de palabras, el resaltado del audio y la posición guardada siguen usando solo los índices de los párrafos.
- **Biblioteca**: cada lectura muestra la portada de la novela (o la letra de respaldo), el título de la novela, «Continúas en» el capítulo actual, progreso y fecha de última lectura.

Límites conocidos: el desplazamiento automático y el bloqueo de pantalla no se probaron en un dispositivo táctil real; la ordenación de capítulos sigue el orden del índice.

## Fase 8.2 · Sentido contextual y traducción de pasajes

- **Doble clic o doble toque en una palabra (`specific: true`)**: fuerza la resolución en el contexto completo de la oración y marca la palabra con subrayado ondulado (`data-context`). Si hay un agente conectado permitido por la preferencia del usuario, lo consulta en modo rápido; en caso contrario o en producción sin piloto, usa el traductor neuronal local (`Xenova/opus-mt-en-es`) para alinear la traducción de la oración con los sentidos del diccionario (`src/domain/contextual-sense.ts` + `src/workflow/contextual-lookup.ts`), dejando los sentidos del diccionario en «Más significados en el diccionario».
- **Traducción de pasajes seleccionados (`action: "translate"`)**: seleccionar un fragmento en ratón o pantalla táctil (chip flotante «Significado» / «Traducir») permite traducir hasta 6 párrafos (máximo 1500 caracteres) con la IA local y mostrar el pasaje resaltado como un continuo. Al guardar una palabra consultada por diccionario (`action: "save"`), Vokai sustituye el marcador preliminar por la traducción real de su oración para preservar el contexto en el mazo.
- **Preferencia de motor (`Ajustes → Sentido en contexto`)**: permite elegir entre `Automático (recomendado)`, `IA local de Vokai` y `Agente conectado` (almacenado en `localStorage` bajo `vokai-context-engine`).
- **Base de datos**: la migración `db/020_contextual_lookup.sql` amplía `vokai_reader_lookup_measurement` con el resultado `context_meaning`.

## Anotaciones y consultas

Al seleccionar un pasaje, el original queda marcado en la página y la consulta muestra la traducción en primer plano. Al tocar una palabra aparecen el significado, el audio y la acción de vocabulario. **Más opciones** agrupa la revisión en contexto, las acepciones, las variantes de pronunciación y la acción de marcar como conocido.

- Selecciona un fragmento y elige un color y una herramienta para resaltar, subrayar, tachar o escribir una nota adhesiva. En pantallas táctiles, **Anotar** abre directamente el editor.
- En el editor, **Dibujar** permite añadir trazos a la nota y deshacer el último. Las notas se abren desde el margen. **Anotaciones** en la cabecera reúne las marcas del capítulo y permite volver al pasaje, editar y eliminar con confirmación.
- **Datos de la lectura → Datos editoriales iniciales** conserva el bloque detectado al comienzo del capítulo. La detección se detiene al llegar a la narración. Se mantienen los separadores internos y la numeración original de párrafos para las citas, el audio y el progreso.

La migración `db/022_reader_annotations.sql` guarda cada marca por propietario, lectura y capítulo. El servidor valida los extremos de la selección sobre el texto original en unidades UTF-16. Se admiten hasta 100 párrafos por marca, 2000 caracteres de nota y 5000 puntos repartidos en hasta 100 trazos. Las coordenadas pertenecen al lienzo de la nota. La lectura puede cambiar de tamaño, fuente y ancho sin desplazar la marca a otra frase.
