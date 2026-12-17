import type { ChangeEvent } from "react";
import type { ImageAsset } from "../../../../src/domain/contracts";
import type { StudyCard } from "../../../../src/domain/decks";
import { apiJson, type CardEditorRequest } from "./requests";

type CandidateWithMeta = ImageAsset & { score?: number; reason?: string };

export function createCardImageActions({
  deckId,
  card,
  onUpdated,
  draft,
  setBusyAction,
  setError,
  setNotice,
}: CardEditorRequest) {
  const { imageQuery, setCandidates, syncFromCard } = draft;

  async function runImageSearch() {
    setBusyAction("search-images");
    setError("");
    setNotice("");
    try {
      const res = await apiJson<{ candidates: CandidateWithMeta[] }>(
        `/api/decks/${deckId}/cards/${card.id}`,
        "POST",
        { action: "searchImages", query: imageQuery },
      );
      setCandidates(res.candidates);
      if (!res.candidates.length) {
        setNotice(
          "No encontramos candidatos con licencia libre para esa consulta.",
        );
      }
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Error buscando imágenes.",
      );
    } finally {
      setBusyAction("");
    }
  }

  async function selectImage(asset: ImageAsset) {
    setBusyAction("select-image");
    setError("");
    setNotice("");
    try {
      const res = await apiJson<{ card: StudyCard }>(
        `/api/decks/${deckId}/cards/${card.id}`,
        "POST",
        { action: "selectImage", asset },
      );
      syncFromCard(res.card);
      await onUpdated();
      setNotice("Imagen conceptual actualizada.");
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "No se pudo asignar la imagen.",
      );
    } finally {
      setBusyAction("");
    }
  }

  async function regenerateImage() {
    setBusyAction("regen-image");
    setError("");
    setNotice("");
    try {
      const res = await apiJson<{ card: StudyCard }>(
        `/api/decks/${deckId}/cards/${card.id}`,
        "POST",
        { action: "regenerateImage" },
      );
      syncFromCard(res.card);
      await onUpdated();
      setNotice(
        res.card.imageStatus === "attached"
          ? "Nueva imagen asignada."
          : "Ningún candidato alcanzó el umbral de relevancia. Puedes elegir manualmente abajo.",
      );
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Error regenerando imagen.",
      );
    } finally {
      setBusyAction("");
    }
  }

  async function removeImage() {
    setBusyAction("remove-image");
    setError("");
    setNotice("");
    try {
      const res = await apiJson<{ card: StudyCard }>(
        `/api/decks/${deckId}/cards/${card.id}`,
        "POST",
        { action: "removeImage" },
      );
      syncFromCard(res.card);
      await onUpdated();
      setNotice("Imagen eliminada de la tarjeta.");
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "No se pudo quitar la imagen.",
      );
    } finally {
      setBusyAction("");
    }
  }

  async function uploadImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusyAction("upload-image");
    setError("");
    setNotice("");
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch(
        `/api/decks/${deckId}/cards/${card.id}/image-upload`,
        { method: "POST", body: form },
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "No se pudo subir la imagen.");
      }
      syncFromCard(data.card);
      await onUpdated();
      setNotice("Imagen propia guardada.");
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Error subiendo imagen.",
      );
    } finally {
      setBusyAction("");
      event.target.value = "";
    }
  }

  return {
    runImageSearch,
    selectImage,
    regenerateImage,
    removeImage,
    uploadImage,
  };
}
