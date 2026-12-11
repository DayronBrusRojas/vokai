import { AgentFailure } from "../domain/agent-runtime.ts";
import { pilotLanguageModel, PilotBusyError } from "../agents/pilot.ts";
import {
  claimReaderTranslations,
  finishReaderTranslations,
} from "../storage/reader-translation.ts";
import { translateReaderSentences } from "./reader-translation.ts";

export async function prepareReaderWindow(
  scope: Parameters<typeof claimReaderTranslations>[0],
  paragraph: number,
  signal: AbortSignal,
  offset?: number,
) {
  const window = await claimReaderTranslations(scope, paragraph, offset);
  if (!window) return;
  const { token, prepared, total, sentences, pending } = window;
  if (!sentences.length) return { prepared, total, added: 0, pending };
  try {
    const provider = await pilotLanguageModel(
      scope.owner,
      {
        readingId: scope.reading,
        operation: offset === undefined ? "reader_prefetch" : "reader_sentence",
      },
      "fast",
    );
    const { entries } = await translateReaderSentences(
      provider,
      sentences,
      signal,
    );
    const results = Array.from(entries, ([id, result]) => ({
      paragraph: sentences[id - 1].paragraph,
      start: sentences[id - 1].start,
      result,
    }));
    const added = await finishReaderTranslations(
      scope,
      token,
      results,
      offset === undefined,
    );
    return {
      prepared: prepared + added,
      total,
      added,
      pending: false,
      agentRequested: true,
    };
  } catch (error) {
    await finishReaderTranslations(scope, token, []);
    if (
      signal.aborted ||
      error instanceof PilotBusyError ||
      (error instanceof AgentFailure && error.kind === "unavailable")
    )
      return { prepared, total, added: 0, pending: true, agentRequested: true };
    throw error;
  }
}
