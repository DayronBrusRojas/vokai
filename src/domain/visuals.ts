export {
  sharesVisualSubject,
  type VisualOutcome,
  type VisualStrategy,
} from "./visuals/lexicon.ts";
export {
  classifyVisualStrategy,
  isApprovedVisualCompatible,
  scoreVisualCandidate,
  type VisualScore,
} from "./visuals/scoring.ts";
export {
  resolveVisual,
  searchVisualCandidates,
  type ResolveVisualOptions,
  type ResolveVisualResult,
} from "./visuals/resolver.ts";
