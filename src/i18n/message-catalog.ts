import type { UiLocale } from "../domain/types";
import type { TranslationKey } from "./messages";

type MessageCatalog = Readonly<Record<TranslationKey, string>>;

const catalogs = new Map<UiLocale, MessageCatalog>();
const loaders: Record<UiLocale, () => Promise<MessageCatalog>> = {
  "en-GB": () => import("./messages-en").then((module) => module.en),
  "fr-BE": () => import("./messages-fr").then((module) => module.fr),
  "nl-BE": () => import("./messages-nl").then((module) => module.nl),
  "de-BE": () => import("./messages-de").then((module) => module.de)
};

export async function loadMessageCatalog(locale: UiLocale): Promise<void> {
  if (catalogs.has(locale)) return;
  catalogs.set(locale, await loaders[locale]());
}

export async function loadAllMessageCatalogs(
  locales: readonly UiLocale[]
): Promise<void> {
  await Promise.all(locales.map(loadMessageCatalog));
}

export function messageCatalog(locale: UiLocale): MessageCatalog {
  const catalog = catalogs.get(locale) ?? catalogs.get("en-GB");
  if (!catalog) throw new Error("The interface language catalog is unavailable");
  return catalog;
}
