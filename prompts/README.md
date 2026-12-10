# Prompt versions

Use the six v1 prompts in workflow groups, passing user passages as a separate data payload. Each model sees only the stage inputs it needs. Bind the declared contract using structured output where available and validate with `src/domain/contracts.ts`. The final model result is projected through `deckResultSchema`; provider schemas may require a smaller supported JSON Schema subset. Record prompt version and model for each completed stage. A refusal, malformed result or zero cards is an executor outcome outside the successful deck schema. The result in `fixtures/spike-a.json` came from the authorized Deska task running this phase through a manual JSON handoff.

The individual schema exports in src/domain/stages.ts define language context and vocabulary output, candidate and sense contracts, examples/translation contracts, and visual direction. Validation consumes the request, normalized passage and deck result.

- [Vocabulary v1](vocabulary/v1.md)
- [Context v1](context/v1.md)
- [Examples v1](examples/v1.md)
- [Translation v1](translation/v1.md)
- [Visual direction v1](visual/v1.md)
- [Validation v1](validation/v1.md)
