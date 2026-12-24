import { catalog } from './shelf.js';
export const clean = (s) =>
  s
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const searchIndex = catalog.map((row) => ({
  row,
  title: clean(row.title),
  creator: clean(row.creator),
  genres: row.tags.join(' '),
}));
export function searchLibrary(type, query) {
  const q = clean(query).replace(/sci fi|science fiction/g, 'scifi'),
    terms = q.split(' ');
  return searchIndex
    .filter(
      (x) =>
        x.row.type === type &&
        terms.every((t) =>
          (x.title + ' ' + x.creator + ' ' + x.genres + ' ' + x.row.year).includes(t),
        ),
    )
    .sort((a, b) => Number(b.title.startsWith(q)) - Number(a.title.startsWith(q)))
    .map((x) => x.row);
}
const aliases = {
  action: 'action packed|fight|fighting',
  literary: 'literature',
  classic: 'classics',
  memoir: 'autobiography',
  crime: 'murder|heist',
  fantasy: 'magic|magical',
  scifi: 'science fiction|sci fi|sci-fi|space|futuristic',
  cozy: 'cosy|comforting|warm|comfort|feel good|feelgood',
  funny: 'humour|humor|comedy|comedies|laugh|fun|lighthearted',
  quiet: 'gentle|relaxing|calm|peaceful|relax|chill',
  fast: 'exciting|energetic|fast paced|intense|gripping',
  slow: 'slow burn|unhurried|slow paced',
  hopeful: 'uplifting|happy|positive|inspiring',
  sad: 'melancholy|cry|bittersweet|emotional|heartbreaking',
  romance: 'romantic|love story|love',
  horror: 'scary|creepy|terrifying',
  philosophical: 'thought provoking|deep|thoughtful|reflective',
  nature: 'outdoors|forest|wildlife',
  mystery: 'mysteries|detective|whodunit',
  nonfiction: 'non fiction|true story|real life',
  animation: 'animated|anime',
  music: 'musical|jazz|band',
  short: 'quick|brief',
  atmospheric: 'moody|dreamy',
  strange: 'weird|surreal',
  historical: 'history|period',
  creative: 'art|creativity',
  friendship: 'friends',
  adventure: 'adventurous',
  family: 'families',
  documentary: 'documentaries',
  thriller: 'thrillers|suspense|tense',
  gothic: 'goth',
  dark: 'bleak|disturbing',
};
const tags = [...new Set(catalog.flatMap((x) => x.tags))];
export const label = (t) =>
  ({
    scifi: 'sci-fi',
    nonfiction: 'nonfiction',
    funny: 'humour',
    cozy: 'warmth',
    sad: 'melancholy',
    fast: 'a fast pace',
    slow: 'a slow build',
    quiet: 'quiet moments',
    philosophical: 'big questions',
    hopeful: 'optimism',
    strange: 'surrealism',
    creative: 'creativity',
    dark: 'a darker tone',
    short: 'a shorter pick',
    atmospheric: 'atmosphere',
  })[t] || t;
export function parseWish(text, type) {
  const want = new Set(),
    avoid = new Set();
  const str = clean(text);
  const ref = searchIndex
    .filter(
      (x) =>
        str === x.title ||
        ['like ', 'similar to ', 'reminds me of ', 'inspired by ', 'based on '].some((prefix) =>
          (' ' + str + ' ').includes(' ' + prefix + x.title + ' '),
        ),
    )
    .sort(
      (a, b) =>
        b.title.length - a.title.length ||
        Number(b.row.type === type) - Number(a.row.type === type),
    )[0]?.row;
  const creator =
    !ref && searchIndex.find((x) => (' ' + str + ' ').includes(' ' + x.creator + ' '))?.row.creator;
  const decade = str.match(/\b((?:19|20)\d0|[5-9]0|00|10|20)s\b/);
  const since = decade
    ? Number(decade[1]) + (decade[1].length === 2 ? (Number(decade[1]) >= 50 ? 1900 : 2000) : 0)
    : null;
  const body = (
    ref ? str.replace(clean(ref.title), ' ') : creator ? str.replace(clean(creator), ' ') : str
  ).replace(/\b(don t want|don t like|do not want|isn t)\b/g, 'avoid');
  for (const tag of tags)
    for (const term of [tag, ...(aliases[tag] || '').split('|').filter(Boolean)]) {
      const found = new RegExp('(?:^| )' + clean(term) + '(?= |$)').exec(body);
      if (!found) continue;
      const before = body
        .slice(0, found.index)
        .split(/\b(?:but|with|instead|yet)\b/)
        .pop();
      (/\b(no|not|without|avoid|nothing|except|never)\b(?: \w+){0,3}$/.test(before.trim())
        ? avoid
        : want
      ).add(tag);
    }

  return { want: [...want].filter((t) => !avoid.has(t)), avoid: [...avoid], ref, creator, since };
}
// Train a small regularized logistic classifier on explicit reactions, independently per shelf.
export function fit(rows, votes) {
  const examples = rows.filter((x) => ['like', 'pass'].includes(votes[x.id])),
    w = new Map();
  for (let epoch = 0; epoch < 32; epoch++) {
    const grad = new Map();
    for (const x of examples) {
      const norm = Math.sqrt(x.tags.length),
        z = x.tags.reduce((s, t) => s + (w.get(t) || 0), 0) / norm;
      const error = (Number(votes[x.id] === 'like') - 1 / (1 + Math.exp(-z))) / norm;
      for (const t of x.tags) grad.set(t, (grad.get(t) || 0) + error);
    }
    for (const [t, g] of grad) {
      const v = w.get(t) || 0;
      w.set(t, v + (0.85 / (1 + examples.length * 0.08)) * (g - 0.18 * v));
    }
  }
  return w;
}
export function recommend(type, text = '', votes = {}, seen = [], anchor = null, options = {}) {
  const { want, avoid, ref, creator, since } = parseWish(text, type),
    seed = anchor || ref,
    rows = catalog.filter((x) => x.type === type),
    weights = fit(rows, votes);
  if (text.trim() && !want.length && !avoid.length && !seed && !creator && !since)
    return { picks: [], unknown: true, want, avoid };
  const ranked = [];
  for (const x of rows) {
    if (
      (creator && x.creator !== creator) ||
      (since && (x.year < since || x.year >= since + 10)) ||
      x.id === seed?.id ||
      votes[x.id] ||
      seen.includes(x.id) ||
      x.tags.some((t) => avoid.includes(t))
    )
      continue;
    const hits = x.tags.filter((t) => want.includes(t)),
      shared = x.tags.filter((t) => seed?.tags.includes(t));
    if (
      (/\bor\b/i.test(text) && !avoid.length
        ? want.length && !hits.length
        : hits.length < want.length) ||
      (seed && !shared.length)
    )
      continue;
    const learned = x.tags
      .filter((t) => weights.get(t) > 0.05)
      .sort((a, b) => weights.get(b) - weights.get(a));
    const matchQuality = shared.length / Math.sqrt(x.tags.length * (seed?.tags.length || 1));
    const history = options.history || [],
      last = history.lastIndexOf(x.id);
    const penalty = last < 0 ? 0 : 1.6 * Math.exp(-(history.length - 1 - last) / 12);
    const jitter = options.random?.() || 0;
    const score =
      hits.length * 4 +
      matchQuality * 7 -
      penalty +
      jitter * 0.17 +
      x.tags.reduce((s, t) => s + (weights.get(t) || 0), 0) / Math.sqrt(x.tags.length);
    ranked.push({ ...x, score, hits, shared, learned });
  }
  const picks = [],
    total = ranked.length;
  while (picks.length < 3 && ranked.length) {
    const value = (x) =>
      x.score -
      picks.reduce(
        (n, y) =>
          n +
          (x.creator === y.creator ? 1.5 : 0) +
          x.tags.filter((t) => y.tags.includes(t)).length * 0.16,
        0,
      );
    ranked.sort((a, b) => value(b) - value(a));
    const x = ranked.shift();
    const traits = (
      x.hits.length ? x.hits : x.shared.length ? x.shared : x.learned.length ? x.learned : x.tags
    )
      .slice(0, 2)
      .map(label)
      .join(' and ');
    x.reason = x.hits.length
      ? 'Matches your request for ' + traits
      : x.shared.length
        ? 'Shares ' + traits + ' with ' + seed.title
        : x.learned.length
          ? 'From your likes · ' + traits
          : 'Try this for ' + traits;
    picks.push(x);
  }
  return { picks, total, unknown: false, want, avoid };
}
