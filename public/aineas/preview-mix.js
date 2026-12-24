import { parseMusicRequest } from './music-intent.js';

import { seededRandom } from './personal-dj.js';

// Handpicked references. These descriptors are editorial, no audio analysis.
const data = `Dreams|Fleetwood Mac|1977|soft rock,rock,classic rock|calm melancholic drive
Go Your Own Way|Fleetwood Mac|1977|rock,classic rock|energetic drive
Under Pressure|Queen & David Bowie|1981|rock,classic rock|energetic drive
Gimme Shelter|The Rolling Stones|1969|classic rock,rock|dark drive
Ramble On|Led Zeppelin|1969|hard rock,classic rock,rock|energetic drive
Rebel Rebel|David Bowie|1974|classic rock,rock|energetic party
Where Is My Mind?|Pixies|1988|alternative rock,rock|melancholic drive
Just Like Heaven|The Cure|1987|alternative rock,rock|romantic happy drive
1979|The Smashing Pumpkins|1995|alternative rock,rock|melancholic drive
Black Hole Sun|Soundgarden|1994|grunge,rock|dark melancholic
Come As You Are|Nirvana|1991|grunge,rock|dark drive
Everlong|Foo Fighters|1997|alternative rock,rock|energetic workout
No Surprises|Radiohead|1997|alternative rock,rock|calm melancholic
Reptilia|The Strokes|2003|indie rock,rock|energetic workout drive
Do I Wanna Know?|Arctic Monkeys|2013|indie rock,rock|dark drive
Float On|Modest Mouse|2004|indie rock,rock|happy drive
Maps|Yeah Yeah Yeahs|2003|indie rock,rock|melancholic romantic
Sweet Disposition|The Temper Trap|2008|indie rock,rock|energetic drive
When the Sun Hits|Slowdive|1993|shoegaze,rock|melancholic
Let It Happen|Tame Impala|2015|psychedelic rock,electronic|energetic drive
Starálfur|Sigur Rós|1999|post rock|calm focus
Your Hand in Mine|Explosions in the Sky|2003|post rock,rock|instrumental focus calm
London Calling|The Clash|1979|punk rock,punk,rock|energetic workout
Basket Case|Green Day|1994|punk rock,punk,rock|energetic workout
Master of Puppets|Metallica|1986|metal,heavy metal|dark energetic workout
The Trooper|Iron Maiden|1983|heavy metal,metal|energetic workout
Ain’t No Sunshine|Bill Withers|1971|soul|melancholic soulful
Move On Up|Curtis Mayfield|1970|soul,funk|happy soulful energetic
I Wish|Stevie Wonder|1976|funk,soul|happy party energetic
September|Earth, Wind & Fire|1978|disco,funk,soul|happy party
Lovely Day|Bill Withers|1977|soul|happy calm soulful
At Last|Etta James|1960|soul,blues|romantic soulful
On & On|Erykah Badu|1997|neo soul,r&b|calm soulful
Untitled (How Does It Feel)|D’Angelo|2000|neo soul,r&b|romantic soulful
Cranes in the Sky|Solange|2016|r&b,neo soul|calm melancholic
Pink + White|Frank Ocean|2016|r&b,soul|calm soulful
Time Moves Slow|BADBADNOTGOOD|2016|jazz,soul|melancholic calm
So What|Miles Davis|1959|jazz|instrumental calm focus
Blue in Green|Miles Davis|1959|jazz|instrumental calm focus sleep
My Favorite Things|John Coltrane|1961|jazz|instrumental focus
Take Five|The Dave Brubeck Quartet|1959|jazz|instrumental focus
Peace Piece|Bill Evans|1958|jazz,piano|instrumental focus calm sleep
The Girl from Ipanema|Stan Getz & João Gilberto|1964|bossa nova,jazz|calm romantic
Águas de Março|Elis Regina & Tom Jobim|1974|bossa nova|calm happy
Teardrop|Massive Attack|1998|trip hop,downtempo,electronic|calm dark
Roads|Portishead|1994|trip hop,downtempo|dark melancholic
A Walk|Tycho|2011|downtempo,electronic|instrumental focus calm
Kerala|Bonobo|2017|electronic,downtempo|focus drive
Avril 14th|Aphex Twin|2001|piano,ambient|instrumental calm focus sleep
1/1|Brian Eno|1978|ambient,piano|instrumental calm focus sleep
#3|Aphex Twin|1994|ambient|instrumental calm focus sleep
Steep Hills of Vicodin Tears|A Winged Victory for the Sullen|2011|ambient,classical|instrumental calm focus sleep
An Ending (Ascent)|Brian Eno|1983|ambient|instrumental calm focus sleep
We Move Lightly|Dustin O’Halloran|2010|piano,classical|instrumental calm focus sleep
Vladimir’s Blues|Max Richter|2004|classical,piano|instrumental focus calm sleep
Merry Christmas Mr. Lawrence|Ryuichi Sakamoto|1983|soundtrack,piano|instrumental melancholic focus
Time|Hans Zimmer|2010|soundtrack|instrumental focus
Luv(sic) Part 3|Nujabes|2005|hip hop,lo-fi|calm soulful
Feather|Nujabes|2005|hip hop,lo-fi|calm focus
Electric Relaxation|A Tribe Called Quest|1993|hip hop|calm drive
Doo Wop (That Thing)|Lauryn Hill|1998|hip hop,soul|soulful energetic
Alright|Kendrick Lamar|2015|hip hop|energetic workout
Ms. Jackson|Outkast|2000|hip hop|melancholic drive
Lose Yourself|Eminem|2002|hip hop|energetic workout
Music Sounds Better With You|Stardust|1998|house,dance|happy party energetic
One More Time|Daft Punk|2000|house,dance,electronic|happy party energetic
Glue|Bicep|2017|electronic,dance|melancholic drive
Inspector Norse|Todd Terje|2012|disco,electronic|instrumental happy party
Show Me Love|Robin S.|1993|house,dance|energetic party
Your Love|Frankie Knuckles|1987|house,deep house|party romantic
Jaguar|DJ Rolando|1999|techno,electronic|energetic instrumental workout
The Bells|Jeff Mills|1996|techno,electronic|energetic instrumental workout
Born Slippy .NUXX|Underworld|1995|techno,electronic|energetic party
Midnight City|M83|2011|synthpop,electronic|energetic drive
Dancing On My Own|Robyn|2010|synthpop,pop,dance|melancholic party
Green Light|Lorde|2017|pop|energetic party
Run Away With Me|Carly Rae Jepsen|2015|pop,synthpop|happy romantic
Levitating|Dua Lipa|2020|pop,disco|happy party
Blinding Lights|The Weeknd|2019|pop,synthpop|energetic drive
BIRDS OF A FEATHER|Billie Eilish|2024|pop|romantic drive
Good Luck, Babe!|Chappell Roan|2024|pop,synthpop|energetic melancholic
Space Song|Beach House|2015|indie pop,indie|calm melancholic
Bags|Clairo|2019|indie pop,indie|romantic calm
The Less I Know the Better|Tame Impala|2015|indie pop,psychedelic rock|melancholic drive
Holocene|Bon Iver|2011|folk,acoustic,indie|calm melancholic
Pink Moon|Nick Drake|1972|folk,acoustic,singer-songwriter|calm sleep
Heartbeats|José González|2003|acoustic,folk|calm romantic
River|Joni Mitchell|1971|folk,singer-songwriter,piano|melancholic calm
Fast Car|Tracy Chapman|1988|folk,acoustic|melancholic drive
Jolene|Dolly Parton|1973|country|energetic melancholic
Three Little Birds|Bob Marley & The Wailers|1977|reggae|happy calm
Could You Be Loved|Bob Marley & The Wailers|1980|reggae|happy party
Ojitos Lindos|Bad Bunny & Bomba Estéreo|2022|latin,reggaeton|romantic calm
Tití Me Preguntó|Bad Bunny|2022|latin,reggaeton|energetic party
La Vida Es un Carnaval|Celia Cruz|1998|salsa,latin|happy party
Todo de Ti|Rauw Alejandro|2021|latin,pop|happy party
Essence|Wizkid & Tems|2020|afropop|romantic calm
Last Last|Burna Boy|2022|afropop|energetic party
Ditto|NewJeans|2022|k-pop,pop|melancholic calm
Dynamite|BTS|2020|k-pop,pop|energetic happy party`;
export const references = data.split('\n').map((line) => {
  const [title, artist, year, styles, traits] = line.split('|');
  return {
    id: title + ' · ' + artist,
    title,
    artist,
    year: +year,
    styles: styles.split(','),
    traits: traits.split(' '),
  };
});
const clean = (s) =>
  s
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
export function previewMix(text, state, { seed = 1, seen = [], ratings = {}, limit = 5 } = {}) {
  const intent = parseMusicRequest(text.replace(/\b(unwind|mellow|relaxing)\b/gi, 'calm')),
    likes = references.filter((t) => ratings[t.id] === 'like'),
    taste = styleWeights(ratings, intent.activity, state.contexts || {});
  const q = clean(text)
    .replace(/^(?:surprise me|choose for me|you choose|anything|random|something random)$/, '')
    .replace(/^(play|more like|like|songs like|similar to|music by|songs by) /, '');
  const ref = references.find(
    (t) => clean(t.title) === q || clean(t.id) === q || clean(t.title + ' by ' + t.artist) === q,
  );
  const artist = q && references.find((t) => clean(t.artist) === q)?.artist;
  const rng = seededRandom(seed),
    period = intent.era ? intent.era.split('-').map(Number) : null;
  const genres = ref || artist || intent.inferredGenres ? [] : intent.genres || [];
  const traits =
    ref || artist
      ? []
      : [...new Set([...(intent.preferTags || []), intent.activity].filter(Boolean))];
  if (
    q &&
    !ref &&
    !artist &&
    !genres.length &&
    !traits.length &&
    !period?.length &&
    !intent.avoidGenres?.length
  )
    return [];
  const excluded = new Set(seen),
    ranked = [];
  for (const t of references) {
    if (
      t === ref ||
      excluded.has(t.id) ||
      ratings[t.id] === 'pass' ||
      (artist && t.artist !== artist)
    )
      continue;
    if (period?.length && (t.year < period[0] || t.year > period[1])) continue;
    if (genres.length && !t.styles.some((g) => genres.includes(g))) continue;
    if (
      t.styles.some(
        (g) =>
          intent.avoidGenres?.includes(g) ||
          (state.styleVotes?.[g] === 'avoid' && !genres.includes(g)),
      )
    )
      continue;
    if (t.traits.some((g) => intent.avoidTags?.includes(g))) continue;
    const overlap = ref ? t.styles.filter((g) => ref.styles.includes(g)) : [],
      matches = t.traits.filter((g) => traits.includes(g));
    if ((ref && !overlap.length) || traits.some((tag) => !t.traits.includes(tag))) continue;

    const affinity = Math.max(...t.styles.map((g) => taste.get(g)?.weight || 0));
    const shared = likes.filter(
      (l) => l !== t && l.styles.some((g) => t.styles.includes(g)),
    ).length;
    const score =
      affinity * 2 +
      Math.min(1.5, shared * 0.5) +
      matches.length * 2 +
      overlap.length +
      (ref ? t.traits.filter((g) => ref.traits.includes(g)).length * 0.6 : 0) +
      rng() * (0.35 + (state.intent?.discovery ?? 0.65));
    const why = ref
      ? 'Like ' + ref.title
      : matches.length
        ? matches.join(' · ')
        : affinity > 0
          ? 'From your taste'
          : shared
            ? 'Related to your likes'
            : t.styles[0];
    ranked.push({ ...t, why, score });
  }
  const picks = [];
  while (ranked.length && picks.length < limit) {
    const value = (t) =>
      t.score -
      picks.filter((p) => p.artist === t.artist).length * 3 -
      picks.filter((p) => p.styles[0] === t.styles[0]).length * 0.28;
    ranked.sort((a, b) => value(b) - value(a));
    picks.push(ranked.shift());
  }
  return picks;
}

// Reward a match in the same listening context while retaining global taste.
export function styleWeights(ratings, activity, contexts) {
  const totals = new Map();
  for (const song of references) {
    const vote = ratings[song.id];
    if (!vote) continue;
    const scale = activity && activity === contexts[song.id] ? 2 : 1;
    for (const style of song.styles) {
      totals.set(
        style,
        (totals.get(style) || 0) +
          (scale * (vote === 'like' ? 1 : -0.35)) / Math.sqrt(song.styles.length),
      );
    }
  }
  return new Map([...totals].map(([style, sum]) => [style, { weight: Math.tanh(sum) }]));
}
