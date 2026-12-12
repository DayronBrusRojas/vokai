# Design

The founder approved **Vokai** in Phase 2 and approved Kokoro perceived audio quality for Phase 3. The tagline is **Read. Learn. Remember.** The Spanish promise is **Convierte lo que lees en lo que aprendes.** The name and repo slug reflect founder approval and the GitHub rename. Commercial and domain clearance remain unverified.

Vokai uses white and warm neutral surfaces, Newsreader display typography, Plus Jakarta Sans interface text, JetBrains Mono for phonetics and a terracotta accent. The workspace opens on **Inicio** alongside **Mazos**, **Lecturas**, **Añadir**, **Estadísticas** and **Ajustes**. **Explorar** opens from a deck.

The Anki-inspired flow puts collections and their three counts first, with a separate deck detail and a focused front/back study session. The front shows the original form, IPA when available, and word audio. The answer presents the contextual sense, visual, evidence and additional examples in one vertical reading order. Sticky controls preview intervals from the scheduler. Space or Enter reveals, 1–4 rate, R plays word audio, S plays the source sentence, E opens the editor and Escape leaves the session.

Estadísticas shows the annual activity grid. The browser supplies its time zone, the server groups saved reviews by date, and the grid retains its cell sizes when it scrolls on mobile. Current and best streaks use all available history within the selected deck filter. The daily average includes inactive days through today in the current year and the full calendar year for earlier years.

The explorer opens the existing editor from a compact row with word and meaning. English is the current target language. Study options and field visibility are stored per deck in the current browser. Practice uses a chosen number of cards and advances without writing review events. US and UK voices remain available when generating or editing audio.

## Phase 6 · Editorial identity

The Deskathon reference uses paintings at a scale that shapes the page and changes its rhythm between sections. Vokai adapts those principles with warm paper, a forest-green cover, terracotta actions, Newsreader for long reading and Plus Jakarta Sans for controls. The cover layers Jan Vermeulen’s *Still Life with an Open Book* behind an interactive note. Carl Spitzweg’s *The Bookworm* sets the scene for the example study card. Both reproductions are marked as public domain. [Deskathon reference](https://deskathon.deska.dev/#inicio) · [Vermeulen source](https://commons.wikimedia.org/wiki/File:Still_Life_with_an_Open_Book_by_Jan_Vermeulen.jpg) · [Spitzweg source](https://commons.wikimedia.org/wiki/File:Carl_Spitzweg_021.jpg)

The cover stages the headline and form on entry, drifts the artwork slowly and reveals sections during scroll. Reduced-motion preferences render a static composition and the page offers a pause control for active motion. Links, the import form and both glossary disclosures remain native controls.

## Phase 6.1 · Biblioteca de mundos

La portada presenta una sobrecubierta de tres historias, un estante interactivo de cinco géneros y un pliego que transforma una palabra en tarjeta. El texto de la demostración, *El pasaje inundado*, es original. El significado, la grabación y la imagen de *lantern* se sirven con recursos locales. El repaso usa el mismo cálculo de intervalos que la aplicación y los datos del ejemplo viven en memoria durante la visita.

El navegador de Deska identificó **Host Grotesk**, **Newsreader** y **Geist Mono** en la referencia. Vokai conserva Newsreader para titulares y lectura, con Plus Jakarta Sans en la interfaz y JetBrains Mono en anotaciones. Los cambios de composición usan pliegues, bordes irregulares y portadas en diferentes planos. El control de pausa y `prefers-reduced-motion` detienen el movimiento no esencial. [Referencia](https://deskathon.deska.dev/#inicio)

### Portadas aportadas por el fundador

Las cinco imágenes se inspeccionaron en su tamaño original. Sus proporciones son de aproximadamente 3:4. La edición local conserva autores, títulos y composición de las cubiertas. La pila muestra tres y el estante permite ver las cinco por separado.

| Adjunto | Lectura identificada | Dirección |
| --- | --- | --- |
| 1 | 无限模拟：我五十级就是魔王了 | Gato y tejados cálidos para fantasía |
| 2 | 一战军工：开局拯救法兰西 | Escena lluviosa en azules y rojo para historia |
| 3 | 炮火弧线 | Escala y movimiento en ocres y carbón para aventura |
| 4 | 放开那个女巫 | Mecanismos y pátina oliva para invención |
| 5 | 深海余烬 | Composición submarina nocturna para ciencia ficción |

La publicación de esas portadas no cuenta con una licencia de redistribución verificada. En desarrollo, con Next enlazado a `127.0.0.1`, las cinco copias WebP bajo `data/local/editorial-private/` activan la edición del fundador. `/?edicion=publica` permite comparar el resultado distribuible en el mismo equipo. El build de producción excluye las originales incluso si el directorio está presente. [Ficha de Fanqie](https://fanqienovel.com/keyword/7509217280752945191) · [Condiciones de Qidian](https://acts.qidian.com/pact/user_pact.html)

### Recursos de la edición pública

Los títulos de los libros en la edición pública son ficticios. Las fotografías y el grabado se redimensionaron a WebP. La composición aplica recortes de portada y ajustes de tono en CSS. Cada licencia sigue aplicándose a su recurso, con los créditos también accesibles desde el pie de la página.

| Recurso | Autor y derechos | Fuente |
| --- | --- | --- |
| `tejados.webp` | Vid Pogacnik · CC BY 3.0 | [The roofs of Rothenburg](https://commons.wikimedia.org/wiki/File:The_roofs_of_Rothenburg.jpg) |
| `historia.webp` | U.S. Army · Dominio público | [USA infantry Verdun WWI](https://commons.wikimedia.org/wiki/File:USA_infantry_Verdun_WWI.jpg) |
| `travesia.webp` | U.S. Army Signal Corps · Dominio público | [Renault tank](https://commons.wikimedia.org/wiki/File:Renault_tank.jpg) |
| `engranajes.webp` | *Time and Timekeepers*, Willis I. Milham, 1922 · Dominio público en EE. UU. | [Tower clock movement](https://commons.wikimedia.org/wiki/File:Tower_clock_movement.png) |
| `abismo.webp` | NOAA Ocean Exploration & Research · CC BY-SA 2.0, incluida la adaptación visual del recurso | [Jellyfish](https://commons.wikimedia.org/wiki/File:Jellyfish_-_Flickr_-_NOAA_Ocean_Exploration_%5E_Research.jpg) |
| `farol.webp` | Fotografía publicada en dominio público | [Kerosene lantern](https://commons.wikimedia.org/wiki/File:Kerosene_lantern.jpg) |
| `lantern.ogg` | Neskaya · CC BY-SA 3.0 · Grabación sin modificaciones | [Pronunciación](https://commons.wikimedia.org/wiki/File:En-us-lantern.ogg) |

## Phase 6.2 · Mundos entre palabras

La grabación de Vokai conserva la misma jerarquía lateral en 0–7 s, y los cambios de género en 9–15 s solo reemplazan la nota. En 15–25 s la consulta y la tarjeta funcionan dentro de un pliego estático. A los 27–33 s el calendario cambia de fondo sin recoger visualmente la palabra. En 35–40 s reaparecen las portadas y después la biblioteca devuelve un aviso de servicio. La grabación de Deskathon alterna la escala de la pintura, la entrada del título y el cambio de contraste durante 4–12 s, y repite la regla con composiciones distintas para Premios y Pláticas alrededor de 14–20 s. El nombre de la sección permanece accesible mientras cambia la escena. [Referencia](https://deskathon.deska.dev/#inicio)

| Escena | Composición | Paso a la siguiente |
| --- | --- | --- |
| Prólogo | Los tejados iluminados y las profundidades convergen en una sola escena. El formulario se puede usar desde el primer encuadre. | Los planos se separan a velocidades distintas y un borde de página cierra la imagen. |
| Mundos | Una imagen llena el encuadre y sostiene un título sans de gran escala. El índice de géneros cambia imagen, tinta y cita. | La tinta queda atrás mientras un pliego claro entra desde el margen. |
| Descubre | Un folio con capitular presenta la cita original. El subrayado lleva a la consulta y a la ficha de vocabulario. | Al guardar, la palabra cruza el margen antes de que la navegación lleve a la tarjeta. |
| Aprende | La tarjeta se recoge en una página numerada con pronunciación, frase y respuesta. | El marcador y la línea de repaso conducen al registro. |
| Recuerda | El calendario se compone dentro de hojas de un cuaderno. El siguiente intervalo proviene del planificador existente. | Las hojas dan paso a un corte de luz y al formulario de la próxima lectura. |
| Epílogo | Una abertura en papel enmarca los tejados y deja ambos caminos de importación a mano. | Los créditos conservan la procedencia de cada imagen. |

Las cubiertas privadas entran como fragmentos en el panorama y en los cinco encuadres de género. El gato y los tejados admiten una máscara lateral, las figuras de historia y aventura se leen mejor separadas de sus títulos, el reloj sostiene el círculo de la escena de invención y la luz turquesa define el encuadre del abismo. Los recortes se aplican en CSS y la cubierta íntegra sigue disponible en los créditos locales. La edición pública utiliza el conjunto acreditado del apartado anterior con la misma composición.

## Phase 6.3 · El pasaje inundado

La grabación del 11 de diciembre ilustra tres problemas. En los primeros 12 s, los textos de las cubiertas compiten con Vokai y los géneros comparten el mismo encuadre. Entre 15–29 s, Descubre y Aprende repiten la distribución lateral. Cerca de 32 s, la tarjeta y el calendario dejan de compartir la composición. La ruta nueva sigue un solo pasaje con Mara, una ciudad inundada y la luz de un farol.

| Progreso | Encuadre y acción |
| --- | --- |
| 0–12 % | El canal y la biblioteca aparecen en una lámina panorámica. El formulario y el acceso al lector están disponibles desde la entrada. |
| 12–28 % | La cámara se acerca al agua y dos viñetas presentan a Mara y su farol. La cita aparece una sola vez como narración progresiva. |
| 28–43 % | La viñeta de la mano expande sus bordes hasta ocupar el encuadre. La palabra subrayada conserva su posición en la frase y abre la consulta contextual. |
| 43–63 % | La palabra y la luz pasan del pasaje a una tarjeta. El frente permite escuchar o revelar su significado, la frase fuente y otro ejemplo. |
| 63–78 % | El plano se ensancha y muestra palabras del mismo pasaje en un mazo de ejemplo junto a la acción de crear uno propio. |
| 78–90 % | El repaso continúa en un calendario de cuaderno con el intervalo real del planificador. |
| 90–100 % | La luz del portal se extiende sobre la página. El formulario vuelve a aparecer para empezar otra lectura. |

La tipografía usa Newsreader para la portada y la frase en inglés, Plus Jakarta Sans para el producto y JetBrains Mono para el índice y las anotaciones. Son familias distribuidas con SIL OFL 1.1. El papel marfil, el agua turquesa, la tinta petróleo y el acento terracota proceden del mismo pasaje. El titular, los diálogos, los márgenes y las máscaras se componen en HTML y CSS. Las ilustraciones son originales preparadas para esta edición.

### Auditoría previa

| Recurso anterior | Píxeles y formato de la copia usada | Límite visual y decisión |
| --- | --- | --- |
| Cubierta privada de fantasía | 600 × 800 WebP | Gato y tejados útiles como referencia. El título ocupa el tercio superior. Mantener como cubierta vertical privada. |
| Cubierta privada de historia | 600 × 800 WebP | Personaje y lluvia arriba, rotulación debajo. Revisar al tamaño de cubierta, cerca de 600 px. |
| Cubierta privada de aventura | 300 × 400 WebP | Silueta y luces legibles a 300 px. El grano y la falta de detalle son evidentes en panorama. |
| Cubierta privada de invención | 650 × 867 WebP | El reloj permite un recorte vertical. Tipografía y crédito forman parte de su composición. |
| Cubierta privada de ciencia ficción | 960 × 1280 WebP local, original adjunto de 1800 × 2400 | Figura, luz y tensión atmosférica como referencia. La relación 3:4 y los derechos sin verificar mantienen la cubierta en local. |
| Tejados, medusa, historia y aventura públicos | 800 × 600, 850 × 478, 850 × 667 y 820 × 601 WebP | Créditos en la fase anterior. Fotografías de épocas y perspectivas diferentes, aptas para encuadres de 800–850 px. |
| Reloj y farol públicos | 720 × 1259 y 420 × 716 WebP | Detalles verticales. El farol fotográfico de la versión anterior se sustituye por una ilustración del pasaje. |

### Referencia de movimiento

La ficha pública de **Inkwell Scroll Comic**, de Kedhareswer Naidu, indica licencia MIT. La descarga de la fuente independiente se ofrece desde una cuenta. El paquete público de previsualización sí contiene la implementación ejecutable y conserva los nombres de sus funciones auxiliares. Se leyó ese paquete y se probó aislado mediante un servidor local. [Ficha de 21st](https://21st.dev/@kedhareswer/components/inkwell-scroll-comic)

El original calcula un recorte de cobertura centrado en coordenadas focales con `iscCover`. Ajusta el avance en ventanas con `iscSpan`, interpola valores con `iscLerp` y suaviza la llegada mediante curvas cúbicas y amortiguación exponencial. Un primer panel se aleja y abre viñetas de mano y rostro. La del rostro crece hasta ocupar el segundo panel. El tercero acerca las escaleras a un disco rojo que crece hasta cubrir la esquina más lejana. Los subtítulos revelan letras en intervalos distintos de la cámara. Las capturas de escritorio y móvil incluyen una vuelta hacia un encuadre intermedio. En ambas ventanas, el original recorrió 3960 px dentro de su propio contenedor de desplazamiento.

Vokai conserva la continuidad entre capas y el protagonismo del objeto. La entrada al farol tiene su propio encuadre y el traslado de `lantern` conecta dos posiciones medidas en pantalla. El progreso usa el desplazamiento principal de la página. El motor pausa su programación de fotogramas al alcanzar la posición o salir del área visible. La lectura estática mantiene las acciones y el orden de las escenas. La implementación y sus recursos son propios de Vokai.

### Ilustraciones y procedencia

Las cinco ilustraciones se generaron para Vokai con ImageGen. Los originales PNG se conservan en `data/local/phase63/originales/`. El repositorio incluye únicamente las copias WebP destinadas a la web. El farol usa transparencia y su versión publicada se redujo a la resolución indicada. Las otras cuatro conservan los píxeles nativos. Los términos de OpenAI describen la titularidad de la salida entre OpenAI y la persona usuaria, en la medida que permita la ley aplicable. [Términos de OpenAI](https://openai.com/policies/terms-of-use/)

| Archivo | Original | WebP público | Encuadre |
| --- | --- | --- | --- |
| `panorama.webp` | 1536 × 1024 PNG | 1536 × 1024 | Vista baja sobre una biblioteca inundada. Los arcos y los reflejos dan profundidad; Mara aparece hacia el puente. |
| `mara.webp` | 1086 × 1448 PNG | 1086 × 1448 | Retrato vertical de Mara de tres cuartos, con bufanda roja y muro turquesa. |
| `hand.webp` | 1536 × 1024 PNG | 1536 × 1024 | Primer plano de la mano, el asa y la luz del farol. El motivo central sobrevive al paso de viñeta a panel. |
| `passage.webp` | 1536 × 1024 PNG | 1536 × 1024 | Canal, escalinata y arco iluminado que anticipa el siguiente relato. |
| `lantern.webp` | 1024 × 1536 PNG, alfa | 520 × 780, alfa | Farol aislado para la tarjeta y el mazo. |

Las indicaciones de generación pidieron novela gráfica adulta, tinta azul petróleo, líneas de grabado finas, aguadas aguamarina, piedra marfil, ocre y bermellón. Mara conserva el pelo negro corto, la piel morena, la bufanda roja y el abrigo marfil. El farol hexagonal de latón y vidrio ámbar enlaza las escenas. Cada panel se pidió como una ilustración independiente con su punto de vista y sin letras ni firmas. La lámina ancha alcanza 1536 píxeles nativos. El vídeo a 1920 × 1080 mide la interfaz completa, con la ilustración encuadrada según la escena.

## Phase 7 · Estudio cotidiano

Se conserva el papel editorial de Vokai. Las superficies de aprendizaje usan marfil, tinta verde y terracota para la acción principal. Los controles comparten bordes cálidos, radios discretos, foco visible, radio nativo con presentación de lista o segmento y switches con etiqueta persistente. Se conservan los controles nativos de capítulos y formularios que requieren listas largas, entrada de texto o selección de archivos. El selector de voces muestra acento, muestra reproducible y selección independiente.

El anverso presenta la palabra, IPA y reproducción. La superficie de la tarjeta, **Mostrar respuesta** y Espacio revelan el contenido. La pista contextual se activa en Preferencias. El reverso reúne significado e imagen disponible, después separa la cita y el ejemplo por su origen, con traducciones visibles y metadatos lingüísticos desplegables. Las cuatro valoraciones usan el mismo peso visual y presentan el intervalo calculado del planificador. La sesión conserva una indicación de avance y vuelve al mazo o a la lectura vinculada.

En el lector, la consulta es un panel situado al lado del texto ancho y un panel inferior en móvil. Se cierra con Escape o un clic fuera. El vocabulario ofrece filtros de estado, cita, corrección y acceso a la aparición. El estado de lectura se deriva de sus selecciones, los mazos vinculados y los repasos guardados. Los créditos textuales se agrupan en los datos de la lectura y los detalles del mazo. Los créditos de una imagen conservan su vínculo en la tarjeta.

## Fase 7.1 · Controles del producto

Los selectores del espacio de estudio conservan las etiquetas, las teclas de navegación y la validación de formularios de HTML. En navegadores con un selector personalizable, la lista adopta la superficie marfil y se ajusta al espacio disponible. Otros navegadores conservan el selector del sistema. El selector de mazos muestra origen, cantidad, fecha y pendientes cuando están disponibles. Una referencia corta distingue opciones cuyos demás metadatos coinciden. La búsqueda aparece a partir de ocho mazos.

Lecturas y generación comparten la zona de archivos. El nombre, formato y tamaño aparecen al seleccionar un documento. Los estados de arrastre, error, reemplazo y retiro mantienen visible la acción principal. El anverso de estudio conserva su control accesible y los estados de presión. Se retiró la instrucción permanente sobre cómo revelar la tarjeta.

Se comprobó el menú abierto en Chromium entre 320 y 1920 px, con teclado, el árbol de accesibilidad y movimiento reducido. La comprobación manual con lector de pantalla y dispositivos táctiles queda pendiente.
