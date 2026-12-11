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
