// URLs follow the lineup: /wine-name-vintage, or /wine-name when vintage is absent.
export function winePath(wine) {
  const name = wine.name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `/${name}${wine.vintage ? `-${wine.vintage}` : ''}`;
}
