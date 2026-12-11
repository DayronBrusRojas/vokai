# Deskathon delivery

**Internal deadline:** Saturday, December 12, 2026 at 12:00 p.m. Peru time (UTC−5).

**Organizer deadline:** December 12 at 12:00 p.m. Mexico time (UTC−6), equivalent to 1:00 p.m. in Peru. Keep a 60-minute delivery buffer. The team video limit is two minutes. [Official agenda](https://deskathon.deska.dev/agenda) · [Judging criteria](https://deskathon.deska.dev/premios) · [Event FAQ](https://deskathon.deska.dev/preguntas)

Las reglas permiten llegar con la idea y exigen empezar el código durante el evento. El primer commit visible de Vokai es `28e17cc`, del 10 de diciembre a las 13:50:23 en Guadalajara. El inicio oficial fue a las 13:00 de esa zona. El historial es compatible con la regla y deja sin verificar el trabajo que pudo ocurrir antes del primer commit. [Reglas y entrega](https://deskathon.deska.dev/en-vivo)

| Criterion | Points | Evidence to show |
| --- | ---: | --- |
| End-to-end outcome | 30 | Submit a real passage, open the generated deck and complete a review. Record from the public commit. |
| Agents do the work | 25 | Show automated selection, meaning resolution and validation. Explain what the app does with tools and what the models decide. |
| Consumer product | 20 | Keep source input, level, edit and review understandable without a walkthrough. |
| Originality | 15 | Demonstrate two senses of one word with exact source context and explain the founder's workflow. |
| Video and description | 10 | Tell the problem, outcome and agent contribution in under two minutes. |
| Deska bonus | 10 | Consider up to seven points for a working community panel, and up to three for agent-callable actions. Show it in the video and document installation if delivered. |

## Demo and video

Choose a short team-written or otherwise rights-cleared English text with two senses of the same word. Keep a verified public article as an alternative source, and practice both URL and paste. Show a few strong cards, one edit, and one review. Make visible whether audio and other assets are available.

| Tiempo | Pantalla y narración |
| --- | --- |
| 0:00–0:14 | Portada. «Aprendí inglés leyendo novelas. Preparar una sola palabra me pedía buscar su sentido, traducirla y grabar cómo se pronuncia. Con Vokai empiezo por algo que quiero leer». |
| 0:14–0:32 | Pegar un enlace o un pasaje autorizado, elegir nivel y pulsar **Crear mi mazo**. «Vokai recupera el texto y Antigravity decide qué vocabulario conviene estudiar en ese contexto». |
| 0:32–0:51 | Mostrar progreso real. Rotular el salto en el tiempo. «Vokai comprueba que las expresiones aparezcan en el pasaje. Publica las tarjetas con sus ejemplos mientras prepara el audio y busca ilustraciones con licencia». |
| 0:51–1:14 | Abrir el mazo generado, escuchar la palabra, revelar significado y guardar **Bien**. Mostrar la próxima fecha y el calendario. «El próximo repaso se adapta a cuánto recordé». |
| 1:14–1:41 | En el lector, tocar un sustantivo, mostrar su traducción contextual y guardarlo. Abrir una tarjeta de la prueba del lector y mostrar la imagen con su crédito. «También puedo elegir mis palabras a medida que avanzo». |
| 1:41–1:55 | Mostrar el inicio personal y el repo público. «Tu próxima lectura puede convertirse en la próxima lección. Vokai, inglés a partir de lo que ya te gusta leer». |

### Descripción para la entrega

Vokai ayuda a hispanohablantes a aprender inglés con novelas, artículos y documentos que les interesan. La persona pega un enlace o sube una lectura, y Antigravity selecciona vocabulario, resuelve significados en contexto y prepara ejemplos en un mazo listo para repasar. También puede guardar sus propias palabras mientras lee. Las tarjetas conservan la frase original, incluyen pronunciación y programan el siguiente repaso según el recuerdo. Vokai busca ilustraciones con licencia y deja pendientes los sentidos cuyo recurso visual aún requiere revisión.

## Submission checklist

- [ ] Public GitHub or GitLab repository with the reviewed commit and accurate setup instructions.
- [ ] Video of no more than two minutes accessible in a signed-out window.
- [ ] Description of who it helps, how to use it, and what the agents do.
- [ ] Optional test URL, verified from a fresh session if submitted.
- [ ] Optional Deska installation instructions and panel evidence if submitted.
- [ ] Submission links opened independently and delivery confirmed by the internal deadline.

## Contingency

Unreliable extraction → use a verified public fixture and show paste if the live page fails. Model limits → use the tested adapter and bounded input. Keep a real recorded successful run, and identify any saved demo result as such. Speech failure → test a supported browser and device and keep all text available. Provider media or deployment delays → drop image generation and public app hosting before cutting the study loop. GitHub credentials → restore approved access before publication. Panel approval or timing → submit the standalone experience.

For a panel spike, reuse the same app contracts and keep its scope to creating a job and opening the deck. Candidate agent-callable actions are `create_deck` and `get_generation_status`. Keep session access narrow. Use official panel installation and review procedures if the integration ships. [Deska panel documentation](https://www.deska.dev/docs/community-panels)
