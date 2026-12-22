/**
 * Dogovor izmedju zavjese (`HoneyTransition`) i ulaska elemenata (`HoneyFlow`).
 *
 * Dok zavjesa pokriva kadar, na `<html>` stoji `data-honey`. Kad med krene da
 * otice, atribut se skida i javlja se dogadjaj — pa prvi ekran nove strane
 * krece iza ruba meda, a ne neopazeno ispod njega.
 */
export const HONEY_EVENT = 'honey:reveal';

export function honeyCover() {
  document.documentElement.dataset.honey = 'cover';
}

export function honeyLeave() {
  if (!document.documentElement.dataset.honey) return;
  delete document.documentElement.dataset.honey;
  window.dispatchEvent(new Event(HONEY_EVENT));
}
