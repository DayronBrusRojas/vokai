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
