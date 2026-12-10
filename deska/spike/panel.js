import { connectPanel } from "./protocol.js";

const form = document.querySelector("form");
const source = document.querySelector("#source");
const status = document.querySelector('[role="status"]');
const list = document.querySelector("ul");

function render(state) {
  const items = (state?.cards ?? []).map((card) => {
    const row = document.createElement("li");
    row.textContent =
      card.lemma + " — " + card.translation + " · " + card.sentence;
    return row;
  });
  list.replaceChildren(...items);
}
if (globalThis.deska) {
  const panel = connectPanel(globalThis.deska, render);
  void panel.ready.catch(() => {
    status.textContent = "El panel no pudo cargar su estado.";
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.submitter;
    button.disabled = true;
    try {
      await panel.offer(source.value);
      status.textContent = "Confirma el envío en la barra de Deska.";
    } catch {
      status.textContent = "No se pudo preparar el envío.";
    } finally {
      button.disabled = false;
    }
  });
} else {
  form.querySelector("button").disabled = true;
  status.textContent = "Abre esta prueba desde Crear un panel en Deska.";
}
