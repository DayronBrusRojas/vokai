/** Names the bounded learning task that an output schema asks an agent for. */
export function learningTask(outputSchema: Record<string, unknown>) {
  const properties = outputSchema.properties as Record<
    string,
    { items?: { properties?: object } }
  >;
  return properties.paragraphs
    ? "readerChapter"
    : properties.fragmentMeaning
      ? "readerFragment"
      : properties.sentences
        ? "readerSentences"
        : properties.lookup
          ? "readerLookup"
          : properties.englishExample
            ? "example"
            : properties.gloss
              ? "meaning"
              : properties.spanishMeaning
                ? "translation"
                : properties.spanishExample
                  ? "exampleTranslation"
                  : properties.blocks
                    ? "document"
                    : properties.candidates
                      ? "vocabulary"
                      : properties.entries?.items?.properties &&
                          "spanishMeaning" in
                            properties.entries.items.properties
                        ? "gloss" in properties.entries.items.properties
                          ? "combined"
                          : "translations"
                        : "meanings";
}
