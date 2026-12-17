import { ImagePlus, RefreshCw, Search, Trash2 } from "lucide-react";
import type { StudyCard } from "../../../../src/domain/decks";
import type { CardEditorDraft } from "./draft";
import type { createCardImageActions } from "./images";

export function ImagePanel({
  draft,
  actions,
  busyAction,
  card,
  deckId,
}: {
  draft: Pick<CardEditorDraft, "imageQuery" | "setImageQuery" | "candidates">;
  actions: ReturnType<typeof createCardImageActions>;
  busyAction: string;
  card: StudyCard;
  deckId: string;
}) {
  const { imageQuery, setImageQuery, candidates } = draft;
  const {
    runImageSearch,
    selectImage,
    regenerateImage,
    removeImage,
    uploadImage,
  } = actions;
  return (
    <div className="form">
      {card.visual && (
        <div className="subcard">
          <div className="badge-row">
            <span className="pill">
              Estrategia:{" "}
              {card.visual.visualStrategy === "generate"
                ? "Ilustración IA (concepto/acción)"
                : card.visual.visualStrategy === "none"
                  ? "Sin imagen (gramatical)"
                  : "Búsqueda en internet (objeto concreto)"}
            </span>
            {card.imageResolution && (
              <span
                className={
                  card.imageResolution.outcome === "generated" ||
                  card.imageResolution.outcome === "reused" ||
                  card.imageResolution.outcome === "retrieved"
                    ? "pill pill-verified"
                    : card.imageResolution.outcome === "pending"
                      ? "pill pill-estimate"
                      : "pill"
                }
              >
                {card.imageResolution.outcome === "generated"
                  ? "Generada por IA"
                  : card.imageResolution.outcome === "reused"
                    ? "Reutilizada desde caché"
                    : card.imageResolution.outcome === "fallback_retrieved"
                      ? "Respaldo web (no generada por IA)"
                      : card.imageResolution.outcome === "pending"
                        ? "Generación pendiente"
                        : card.imageResolution.outcome === "retrieved"
                          ? "Recuperada de internet"
                          : card.imageResolution.outcome === "rejected"
                            ? "Rechazada por relevancia"
                            : "Omitida"}
              </span>
            )}
          </div>
          {card.visual.reasoning && <small>{card.visual.reasoning}</small>}
          {card.visual.visualDescription && (
            <small>Escena objetivo: {card.visual.visualDescription}</small>
          )}
          {card.visual.requiredVisualElements?.length ? (
            <small>
              Elementos clave: {card.visual.requiredVisualElements.join(", ")}
            </small>
          ) : null}
          {card.visual.forbiddenAssociations?.length ? (
            <small>
              Excluye: {card.visual.forbiddenAssociations.join(", ")}
            </small>
          ) : null}
        </div>
      )}

      {card.image?.assetKey ? (
        <div className="current-image subcard">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="editor-preview-img"
            src={`/api/decks/${deckId}/media/${card.image.assetKey}`}
            alt={card.visual?.concept || card.image.title}
          />
          <div className="image-meta-col">
            <strong>{card.image.title.replace(/^File:/, "")}</strong>
            <small>
              {card.image.source === "generated"
                ? `Ilustración generada por IA · ${card.image.creator}`
                : card.image.isSemanticFallback
                  ? `Respaldo semántico desde ${card.image.source} (no generada por IA) · Autor: ${card.image.creator}`
                  : `Fuente: ${card.image.source} · Autor: ${card.image.creator}`}
            </small>
            <small>
              Licencia:{" "}
              {card.image.licenseUrl ? (
                <a
                  href={card.image.licenseUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  {card.image.license}
                </a>
              ) : (
                card.image.license
              )}
              {card.image.sourceUrl && (
                <>
                  {" "}
                  ·{" "}
                  <a
                    href={card.image.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Ver página original
                  </a>
                </>
              )}
            </small>
            <div className="action-bar">
              <button
                type="button"
                className="ghost-danger icon-btn"
                disabled={Boolean(busyAction)}
                onClick={() => void removeImage()}
              >
                <Trash2 size={16} />
                <span>Quitar imagen</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="subcard">
          <p className="muted">
            {card.imageStatus === "pending"
              ? "Generación visual pendiente: requiere un generador autorizado sin costo en Ajustes o puedes subir/seleccionar una imagen manualmente."
              : "Esta tarjeta no tiene imagen adjunta todavía. Busca por concepto, regenera o sube una imagen propia."}
          </p>
          {card.imageResolution?.reason && (
            <small>{card.imageResolution.reason}</small>
          )}
          {card.visual?.generationPrompt &&
            card.visual.visualStrategy === "generate" && (
              <small>Prompt sugerido: {card.visual.generationPrompt}</small>
            )}
        </div>
      )}

      <div className="image-search-bar">
        <input
          value={imageQuery}
          onChange={(e) => setImageQuery(e.target.value)}
          placeholder="Buscar escena o concepto en inglés (ej. drawing sword)"
          aria-label="Consulta de imagen en inglés"
          maxLength={120}
        />
        <button
          type="button"
          className="secondary icon-btn"
          disabled={Boolean(busyAction) || !imageQuery.trim()}
          onClick={() => void runImageSearch()}
        >
          <Search size={16} />
          <span>{busyAction === "search-images" ? "Buscando…" : "Buscar"}</span>
        </button>
        <button
          type="button"
          className="secondary icon-btn"
          disabled={Boolean(busyAction)}
          onClick={() => void regenerateImage()}
        >
          <RefreshCw size={16} />
          <span>
            {busyAction === "regen-image" ? "Buscando…" : "Auto-elegir"}
          </span>
        </button>
        <label className="secondary upload-label icon-btn">
          <ImagePlus size={16} />
          <span>
            {busyAction === "upload-image" ? "Subiendo…" : "Subir imagen"}
          </span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => void uploadImage(e)}
            hidden
          />
        </label>
      </div>

      {candidates.length > 0 && (
        <div className="candidates-grid">
          {candidates.map((cand, index) => (
            <button
              key={(cand.imageUrl || cand.title) + index}
              type="button"
              className="candidate-card"
              disabled={Boolean(busyAction)}
              onClick={() => void selectImage(cand)}
            >
              {cand.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={cand.imageUrl} alt={cand.title} loading="lazy" />
              ) : null}
              <span className="candidate-title">
                {cand.title.replace(/^File:/, "")}
              </span>
              <small>
                {cand.source} · {cand.license}
              </small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
