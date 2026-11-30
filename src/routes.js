export const DEFAULT_WINE_PATH = '/bottle';

// Lineup URLs include the vintage only when one is supplied.
export function winePath(wine) {
  const name = wine.name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `/w/${name}${wine.vintage ? `-${wine.vintage}` : ''}`;
}
