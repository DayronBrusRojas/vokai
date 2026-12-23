export type {
  Accent,
  PhoneticVariant,
  PhoneticsInfo,
} from "./phonetics/tables.ts";
export {
  arpabetToPhonetics,
  ipaToSpanishApprox,
  isHeteronymWord,
  lookupCmuVariants,
  normalizeKokoroPhonemes,
} from "./phonetics/arpabet.ts";
export { resolveWordPhonetics } from "./phonetics/resolver.ts";
