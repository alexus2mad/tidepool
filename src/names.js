// Generates pseudo-Latin binomial names for newly emerged species.
const ONSETS = ['v', 'l', 'c', 'm', 'th', 'r', 'z', 'n', 'k', 'l', 'ph', 'tr', 'qu', 's', 'dr', 'm', 'x', 'p', 'b', 'g', 'h', 'sc', 'ch', 'cr'];
const VOWELS = ['a', 'e', 'i', 'o', 'u', 'ae', 'y', 'io', 'ia', 'eu'];
const ENDINGS = ['a', 'us', 'is', 'on', 'ia', 'ex', 'ella', 'ops', 'ina', 'ax', 'ys', 'odon'];

const EPITHETS = {
  carnivore: ['ferox', 'vorax', 'rapax', 'dentata', 'lupina', 'cruenta', 'saeva'],
  omnivore: ['varia', 'ambigua', 'versuta', 'mixta', 'callida'],
  herbivore: ['placida', 'mitis', 'lenta', 'pascens', 'serena', 'tranquilla'],
  big: ['magna', 'gigantea', 'grandis', 'colossa'],
  small: ['minima', 'parvula', 'pusilla', 'nana'],
  keen: ['lucida', 'vigilans', 'oculata', 'perspicax'],
  generic: ['undosa', 'pelagica', 'vagans', 'nitens', 'fluitans', 'stellata', 'aurora', 'nocturna'],
};

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

export function makeSpeciesName(rng, genome) {
  const syll = 1 + Math.floor(rng() * 2);
  let genus = '';
  for (let i = 0; i < syll; i++) genus += pick(rng, ONSETS) + pick(rng, VOWELS);
  genus += pick(rng, ONSETS) + pick(rng, ENDINGS);
  genus = genus[0].toUpperCase() + genus.slice(1);

  let pool;
  const r = rng();
  if (r < 0.45) pool = genome.diet > 0.6 ? EPITHETS.carnivore : genome.diet > 0.35 ? EPITHETS.omnivore : EPITHETS.herbivore;
  else if (r < 0.6) pool = genome.size > 6 ? EPITHETS.big : genome.size < 3.5 ? EPITHETS.small : EPITHETS.generic;
  else if (r < 0.7) pool = genome.sense > 120 ? EPITHETS.keen : EPITHETS.generic;
  else pool = EPITHETS.generic;
  return `${genus} ${pick(rng, pool)}`;
}
