import { readMoment } from './moment.js';
// Interpret the listener's words before performing any catalog lookup.
const definitions = [
  ['alternative rock', ['alternative rock', 'alt rock']],
  ['classic rock', ['classic rock']],
  ['hard rock', ['hard rock']],
  ['indie rock', ['indie rock']],
  ['progressive rock', ['progressive rock', 'prog rock']],
  ['psychedelic rock', ['psychedelic rock']],
  ['punk rock', ['punk rock']],
  ['soft rock', ['soft rock']],
  ['rock', ['rock']],
  ['heavy metal', ['heavy metal']],
  ['death metal', ['death metal']],
  ['black metal', ['black metal']],
  ['metal', ['metal']],
  ['punk', ['punk']],
  ['grunge', ['grunge']],
  ['shoegaze', ['shoegaze']],
  ['post rock', ['post rock']],
  ['hip hop', ['hip hop', 'hiphop', 'rap']],
  ['r&b', ['r&b', 'rnb', 'rhythm and blues']],
  ['neo soul', ['neo soul']],
  ['soul', ['soul', 'soulful']],
  ['funk', ['funk', 'funky']],
  ['jazz', ['jazz', 'jazzy']],
  ['blues', ['blues', 'bluesy']],
  ['gospel', ['gospel']],
  ['synthpop', ['synthpop', 'synth pop']],
  ['indie pop', ['indie pop']],
  ['k-pop', ['k pop', 'kpop']],
  ['j-pop', ['j pop', 'jpop']],
  ['pop', ['pop']],
  ['indie', ['indie']],
  ['deep house', ['deep house']],
  ['house', ['house']],
  ['techno', ['techno']],
  ['trance', ['trance']],
  ['drum and bass', ['drum and bass', 'dnb', 'd&b']],
  ['dubstep', ['dubstep']],
  ['disco', ['disco']],
  ['electronic', ['electronic', 'electronica', 'edm']],
  ['dance', ['dance']],
  ['trip hop', ['trip hop', 'triphop']],
  ['downtempo', ['downtempo']],
  ['ambient', ['ambient']],
  ['chillout', ['chillout', 'chill out']],
  ['lo-fi', ['lo fi', 'lofi']],
  ['classical', ['classical', 'orchestral']],
  ['opera', ['opera']],
  ['soundtrack', ['soundtrack', 'film scores', 'cinematic']],
  ['piano', ['piano']],
  ['acoustic', ['acoustic']],
  ['folk', ['folk']],
  ['singer-songwriter', ['singer songwriter']],
  ['country', ['country']],
  ['bluegrass', ['bluegrass']],
  ['reggae', ['reggae']],
  ['ska', ['ska']],
  ['reggaeton', ['reggaeton', 'reggaetón']],
  ['salsa', ['salsa']],
  ['bachata', ['bachata']],
  ['bossa nova', ['bossa nova']],
  ['samba', ['samba']],
  ['afrobeat', ['afrobeat', 'afrobeats']],
  ['afropop', ['afropop']],
  ['latin', ['latin']],
  ['flamenco', ['flamenco']],
  ['fado', ['fado']],
  ['bollywood', ['bollywood']],
  ['world', ['world music']],
];
const normalize = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’]/g, "'")
    .replace(/[-–]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const GENRES = definitions.map(([name]) => name);
export function parseMusicRequest(text, previous = {}) {
  const raw = String(text || '')
      .trim()
      .slice(0, 300),
    t = normalize(raw);
  const base = {
    query: raw,
    kind: 'search',
    genres: [],
    avoidGenres: [],
    moods: [],
    activity: '',
    era: '',
    energy: previous.energy ?? 0.45,
    discovery: previous.discovery ?? 0.65,
    preferTags: [],
    avoidTags: [],
    energyDirection: 0,
    clarification: '',
    explicit: false,
  };
  // A quoted title, "called", "by" or "songs by" has precedence over genre words inside a name.
  const quoted = raw.match(/["“]([^"”]+)["”]/),
    called = raw.match(/(?:song|track)\s+(?:called|named)\s+["“]?(.+?)["”]?$/i);
  const by = raw
    .replace(
      /^(?:(?:hey michael|michael|please|can you|could you|would you|i want to hear|i want to listen to|put on|play me|play)[, ]+)+/i,
      '',
    )
    .match(/^(?:please\s+)?(?:play\s+)?(.+?)\s+by\s+(.+?)[.!?]*$/i);
  if (by && !/^(?:some\s+)?(?:music|songs?|tracks?)$/i.test(by[1]))
    return {
      ...base,
      kind: 'track',
      query: `track:"${by[1].replace(/^the (?:song|track)\s+/i, '').replace(/"/g, '')}" artist:"${by[2].replace(/"/g, '')}"`,
      explicit: true,
    };
  if (quoted || called)
    return {
      ...base,
      kind: 'track',
      query: `track:"${(quoted?.[1] || called[1]).replace(/"/g, '')}"`,
      explicit: true,
    };
  const artist = raw.match(/(?:songs?|music|tracks?)\s+(?:by|from)\s+(.+)/i);
  if (artist)
    return {
      ...base,
      kind: 'artist',
      query: `artist:"${artist[1].replace(/"/g, '')}"`,
      explicit: true,
    };
  let mask = t;
  const genres = [],
    avoid = [],
    positions = new Map();
  for (const [name, aliases] of [...definitions].sort(
    (a, b) => Math.max(...b[1].map((s) => s.length)) - Math.max(...a[1].map((s) => s.length)),
  )) {
    for (const alias of aliases) {
      const re = new RegExp('(^|[^a-z0-9])(' + escape(normalize(alias)) + ')(?=$|[^a-z0-9])', 'g');
      let match;
      while ((match = re.exec(mask))) {
        const start = match.index + match[1].length,
          end = start + match[2].length;
        const prefix = t.slice(Math.max(0, start - 45), start);
        const negative =
          /(?:\bno|\bnothing|\bnot|\bwithout|\bavoid|\bexcept|\bbut not|\banything but)\s+(?:(?:any|the|heavy|too much)\s+)?$/.test(
            prefix,
          ) || /\b(?:no|without|avoid)\b[^,.!?;]*\b(?:and|or)\s*$/.test(prefix);
        (negative ? avoid : genres).push(name);
        if (!positions.has(name)) positions.set(name, start);
        mask = mask.slice(0, start) + ' '.repeat(end - start) + mask.slice(end);
      }
    }
  }
  base.genres = [...new Set(genres)]
    .sort((a, b) => positions.get(a) - positions.get(b))
    .filter((g) => !avoid.includes(g))
    .slice(0, 4);
  base.avoidGenres = [...new Set(avoid)].slice(0, 4);
  base.avoidTags = [...base.avoidGenres];
  const era = t.match(/\b((?:19|20)\d0)s\b|\b(50|60|70|80|90|00|10|20)s\b/);
  if (era) {
    const y = era[1]
      ? Number(era[1])
      : Number(era[2]) >= 50
        ? 1900 + Number(era[2])
        : 2000 + Number(era[2]);
    base.era = `${y}-${y + 9}`;
  }
  const moods = [
    ['happy', /\bhappy|joyful|cheerful|uplifting\b/],
    ['melancholic', /\bsad|melanchol|heartbreak|bittersweet|wistful\b/],
    ['calm', /\bcalm|relax|chill|peaceful|gentle|mellow|soothing|unwind\b/],
    ['energetic', /\benergetic|upbeat|high energy|powerful\b/],
    ['romantic', /\bromantic|love songs\b/],
    ['dark', /\bdark|moody|brooding\b/],
    ['soulful', /\bsoulful|warm\b/],
  ];
  for (const [name, re] of moods) {
    const match = re.exec(t);
    if (!match) continue;
    const prefix = t.slice(Math.max(0, match.index - 18), match.index);
    if (/(?:not|no|nothing|without|avoid|anything but)\s+(?:too\s+)?$/.test(prefix)) {
      base.avoidTags.push(name);
      continue;
    }
    base.moods.push(name);
    base.preferTags.push(name);
  }
  if (/\b(?:not|without|avoid)\s+(?:too\s+)?depress(?:ing|ive)\b/.test(t))
    base.avoidTags.push('depressive');
  const activities = [
    ['focus', /\bfocus|stud(?:y|ying)|concentrat|reading|coding|work music\b/],
    ['workout', /\bworkout|gym|running|exercise|training\b/],
    ['sleep', /\bsleep|bedtime|meditat\b/],
    ['party', /\bparty|dancing\b/],
    ['drive', /\bdriv(?:e|ing)|road trip\b/],
  ];
  base.activity = activities.find(([, re]) => re.test(t))?.[0] || '';
  readMoment(t, base);
  if (/\b(?:something new|less familiar|new artists|more adventurous)\b/.test(t))
    base.discovery = Math.min(1, base.discovery + 0.3);
  if (base.moods.includes('energetic') || ['workout', 'party'].includes(base.activity)) {
    base.energy = 0.8;
    base.energyDirection = 1;
  } else if (base.moods.includes('calm') || ['focus', 'sleep'].includes(base.activity)) {
    base.energy = 0.25;
    base.energyDirection = -1;
  }
  if (/\binstrumental|no vocals|without vocals\b/.test(t)) base.preferTags.push('instrumental');
  // Explicit "<style> music" remains a genre filter even for styles outside the alias list.
  if (!base.genres.length && !base.moods.length && !base.activity) {
    const custom = t.match(
      /^(?:(?:please|can you|could you|i want|i'd like|give me|play|some|listen to|put on)\s+)*([a-z][a-z &-]{1,35})\s+music[.!?]*$/,
    );
    if (custom && !/^(?:some|good|nice|different|my|any)$/.test(custom[1]))
      base.genres = [custom[1]];
  }
  if (!base.genres.length && (base.activity || base.moods.length)) {
    base.inferredGenres = true;
    const defaults = {
      focus: ['ambient', 'classical'],
      sleep: ['ambient'],
      workout: ['rock', 'electronic'],
      party: ['dance', 'funk'],
      drive: ['indie rock', 'soul'],
    };
    base.genres =
      (base.activity === 'drive' && base.moods.includes('calm')
        ? ['acoustic', 'soul']
        : base.activity === 'drive' && base.moods.includes('energetic')
          ? ['rock', 'funk']
          : defaults[base.activity]) ||
      (base.moods.includes('melancholic')
        ? ['indie folk', 'soul']
        : base.moods.includes('energetic')
          ? ['rock', 'dance']
          : base.moods.includes('calm')
            ? ['ambient', 'acoustic']
            : base.moods.includes('romantic')
              ? ['soul', 'jazz']
              : base.moods.includes('dark')
                ? ['trip hop', 'post rock']
                : ['soul', 'funk']);
  }
  if (base.genres.length || base.era) {
    base.kind = 'theme';
    base.explicit = true;
    return base;
  }
  if (base.avoidGenres.length || /^(?:play\s+)?(?:some |any |good |nice )?music[.!?]*$/.test(t))
    return {
      ...base,
      kind: 'clarify',
      query: '',
      clarification: 'What kind of music feels right: a style, a mood, or an artist?',
    };
  // Strip conversational wrappers only after checking genre, mood and explicit-title intent.
  base.query = raw
    .replace(
      /^(?:(?:please|can you|could you|i want to hear|i want to listen to|i want|i'd like|give me|play|put on|listen to)\s+)+/i,
      '',
    )
    .trim();
  return base;
}
