import type { UiLocale } from "../domain/types";
import { de } from "./messages-de";
import { en } from "./messages-en";
import { fr } from "./messages-fr";
import { nl } from "./messages-nl";

export type TranslationKey = keyof typeof en;

export const MESSAGES: Record<UiLocale, Record<TranslationKey, string>> = {
  "en-GB": en,
  "fr-BE": fr,
  "nl-BE": nl,
  "de-BE": de
};
