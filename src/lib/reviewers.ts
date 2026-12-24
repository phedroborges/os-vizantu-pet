// As pessoas que respondem pelo cliente. "joao" e "João" são a mesma pessoa.

export const MAX_REVIEWER_NAME = 60;
/** Passou disso, o link vazou ou alguém está brincando: para de guardar. */
export const MAX_REVIEWERS = 40;

export const cleanReviewerName = (name: string) => name.trim().replace(/\s+/g, " ").slice(0, MAX_REVIEWER_NAME);

const key = (name: string) => cleanReviewerName(name).normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function findReviewer(names: string[], name: string): string | undefined {
  return names.find((known) => key(known) === key(name));
}
