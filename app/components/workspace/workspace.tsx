"use client";

import Link from "next/link";
import { useState } from "react";
import type { ActivityReport } from "../../../src/domain/activity";
import type { DeckDetail, StudyCard } from "../../../src/domain/decks";
import type { ReadingLocation } from "../../../src/domain/reading";
import { MazoList } from "../decks/mazos";
import { LearningHome } from "../home/learning-home";
import { ReadingWorkspace } from "../reader/reading-workspace";
import { SettingsView } from "../settings/settings-view";
import { ActivityCalendar } from "../study/activity-calendar";
import { usePreferences } from "../../../src/modules/preferences";
import { StudyView } from "../study/study-view";
import { AddChooser, EmptyDeckForm, ManualCardForm } from "./add-forms";
import { CreateForm } from "./create/create-form";
import { DeckScreen } from "./deck/deck-screen";
import { ExploreView, StatsView, StudyCardEditor } from "./deck/library-views";
import { errorMessage, request } from "./request";
import { scheduledStudyIds } from "./study-session";
import { useDeckData } from "./use-deck-data";
import { useDeckMutations } from "./use-deck-mutations";
import { WorkspaceHeader, type View } from "./workspace-header";

const DAILY_LIMIT_REACHED =
  "Ya alcanzaste el límite de estudio de hoy. Puedes ajustarlo en Opciones o iniciar una práctica.";

export function Workspace({
  urlEnabled,
  entry,
}: {
  urlEnabled: boolean;
  entry: "home" | "create" | "readings";
}) {
  const { forScope } = usePreferences();
  const [view, setView] = useState<View>(entry);
  const [readingImport, setReadingImport] = useState(entry === "readings");
  const [readingId, setReadingId] = useState("");
  const [passage, setPassage] = useState<ReadingLocation>();
  const [busy, setBusy] = useState(false);
  const [addTarget, setAddTarget] = useState("");
  const [editingCard, setEditingCard] = useState("");
  const [editingStudy, setEditingStudy] = useState("");
  const [studySession, setStudySession] = useState<{
    ids: string[];
    practice: boolean;
  }>();
  const data = useDeckData(view);
  const { library, deck, deckId, error, setError, refreshDeck } = data;

  function navigate(next: View) {
    setError("");
    setView(next);
  }

  /** Runs a mutation with the shared busy flag and error banner. */
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  function openDeck(id: string, startStudy = false) {
    data.setDeck(undefined);
    data.setDeckId(id);
    if (!startStudy) return navigate("deck");
    void refreshDeck(id)
      .then((result) => startSession(result))
      .catch((failure) => setError(errorMessage(failure)));
  }

  function startSession(selected: DeckDetail, practiceCount?: number) {
    return run(async () => {
      const practice = practiceCount !== undefined;
      let ids = selected.cards.slice(0, practiceCount).map((card) => card.id);
      if (!practice) {
        const query = new URLSearchParams({
          zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          deck: selected.id,
        });
        const activity = await request<ActivityReport>(
          `/api/activity?${query}`,
        );
        const scheduled = scheduledStudyIds(
          selected,
          forScope(`deck:${selected.id}`),
          activity,
        );
        if (!scheduled) return setError(DAILY_LIMIT_REACHED);
        ids = scheduled;
      }
      setEditingStudy("");
      setStudySession({ ids, practice });
      navigate("study");
    });
  }

  function openReading(id: string, reference?: StudyCard["readingReference"]) {
    setReadingId(id);
    setReadingImport(false);
    setPassage(
      reference && {
        chapter: reference.chapter,
        paragraph: reference.paragraph,
        start: reference.offset,
        end: reference.offset + 1,
      },
    );
    navigate("readings");
  }

  function importReading() {
    setReadingId("");
    setReadingImport(true);
    navigate("readings");
  }

  function openAdd(next: "create" | "manual", target = "") {
    setAddTarget(target);
    navigate(next);
  }

  function explore(id: string) {
    if (id !== deckId) data.setDeck(undefined);
    data.setDeckId(id);
    setEditingCard("");
    navigate("explore");
  }

  const toLibrary = () => navigate("library");
  const mutations = useDeckMutations({
    data,
    run,
    openDeck,
    onManualCard: (cardId) => {
      setEditingCard(cardId);
      navigate("explore");
    },
  });

  return (
    <div className="shell workspace-editorial">
      <WorkspaceHeader
        view={view}
        onHome={() => navigate("home")}
        onNavigate={(destination) => {
          setAddTarget("");
          setReadingImport(false);
          setReadingId("");
          navigate(destination);
        }}
      />
      <main>
        {view === "home" && (
          <LearningHome
            decks={library}
            loading={data.loading}
            error={error}
            onCreate={() => openAdd("create")}
            onImport={importReading}
            onRead={openReading}
            onDeck={openDeck}
            onLibrary={toLibrary}
          />
        )}
        {view === "add" && (
          <AddChooser
            onGenerate={() => navigate("create")}
            onImport={importReading}
          />
        )}
        {view === "readings" && (
          <ReadingWorkspace
            urlEnabled={urlEnabled}
            initialImport={readingImport}
            initialReading={readingId}
            initialPassage={readingId ? passage : undefined}
            decks={library}
            onDeck={openDeck}
          />
        )}
        {view === "library" && (
          <>
            <MazoList
              library={library}
              loading={data.loading}
              error={error}
              onOpen={openDeck}
              onCreate={() => navigate("empty")}
              onGenerate={() => openAdd("create")}
              onManual={() => openAdd("manual")}
              onDelete={mutations.removeDeck}
              onExplore={explore}
              onDetails={openDeck}
            />
            <ActivityCalendar />
          </>
        )}
        {view === "empty" && (
          <EmptyDeckForm
            busy={busy}
            error={error}
            onSubmit={mutations.createEmpty}
            onBack={toLibrary}
          />
        )}
        {view === "manual" && (
          <ManualCardForm
            library={library}
            target={addTarget}
            onTarget={setAddTarget}
            busy={busy}
            error={error}
            onSubmit={mutations.addManual}
            onBack={toLibrary}
          />
        )}
        {view === "stats" && <StatsView library={library} />}
        {view === "explore" && (
          <ExploreView
            library={library}
            deck={deck}
            deckId={deckId}
            error={error}
            editingCard={editingCard}
            onSelect={explore}
            onRefresh={refreshDeck}
          />
        )}
        {view === "create" && (
          <CreateForm
            library={library}
            targetDeckId={addTarget}
            onTarget={setAddTarget}
            urlEnabled={urlEnabled}
            busy={busy}
            onSubmit={mutations.createDeck}
            error={error}
            onBack={toLibrary}
            onAgentSettings={() => navigate("settings")}
          />
        )}
        {view === "settings" && <SettingsView library={library} />}
        {view === "deck" && (
          <DeckScreen
            deck={deck}
            error={error}
            busy={busy}
            onBack={toLibrary}
            onOpenDeck={openDeck}
            onStudy={(selected, count) => void startSession(selected, count)}
            onGenerate={(target) => openAdd("create", target)}
            onManual={(target) => openAdd("manual", target)}
            onExplore={explore}
            onRead={openReading}
            onRefresh={refreshDeck}
            onGeneration={mutations.updateGeneration}
            onCreateNew={() => navigate("create")}
          />
        )}
        {view === "study" && deck && studySession && (
          <StudyView
            key={deck.id}
            deck={deck}
            ids={studySession.ids}
            practice={studySession.practice}
            onReadSource={openReading}
            onBack={() => {
              void refreshDeck(deck.id);
              navigate("deck");
            }}
            onCompleted={() => refreshDeck(deck.id)}
            onEdit={deck.stage === "completed" ? setEditingStudy : undefined}
            editing={Boolean(editingStudy)}
          />
        )}
        {view === "study" && deck && editingStudy && (
          <StudyCardEditor
            deck={deck}
            cardId={editingStudy}
            onRefresh={refreshDeck}
            onClose={() => setEditingStudy("")}
          />
        )}
      </main>
      <footer hidden={view === "study"}>
        <Link href="/">Portada de Vokai</Link>
        <span>READ. DISCOVER. REMEMBER.</span>
        <span>Vokai</span>
      </footer>
    </div>
  );
}
