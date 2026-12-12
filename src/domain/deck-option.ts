export function deckOptionLabel(
  deck: {
    id: string;
    title: string;
    readingTitle?: string;
    total: number;
    createdAt?: string;
    due: number;
  },
  distinguish = false,
) {
  const date = deck.createdAt && new Date(deck.createdAt);
  const parts = [
    deck.title,
    deck.readingTitle && deck.readingTitle !== deck.title
      ? deck.readingTitle
      : undefined,
    deck.total === 1 ? "1 tarjeta" : deck.total + " tarjetas",
    deck.due
      ? deck.due + (deck.due === 1 ? " pendiente" : " pendientes")
      : undefined,
    date && Number.isFinite(date.getTime())
      ? new Intl.DateTimeFormat("es", {
          dateStyle: "medium",
          timeZone: "UTC",
        }).format(date)
      : undefined,
    distinguish ? "Ref. " + deck.id.slice(0, 8) : undefined,
  ];
  return parts.filter(Boolean).join(" · ");
}
