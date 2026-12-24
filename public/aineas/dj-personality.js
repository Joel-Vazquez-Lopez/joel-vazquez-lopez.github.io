import { seededRandom } from './personal-dj.js';
export function sessionBrief(intent = {}) {
  return {
    genres: (intent.genres || []).slice(0, 4),
    moods: (intent.moods || []).slice(0, 4),
    activity: intent.activity || '',
    discovery: Math.max(0, Math.min(1, intent.discovery ?? 0.65)),
    era: intent.era || '',
    direction: intent.energyDirection || 0,
  };
}
// Only the listener's preferences enter narration. Catalog metadata never enters a language model.
export function composeIntro(intent, { seed = 1, previous = [] } = {}) {
  const b = sessionBrief(intent),
    rng = seededRandom(seed),
    style = b.genres[0];
  const calm = b.direction < 0,
    lift = b.direction > 0;
  const scene = {
    drive: calm
      ? [
          'Long drive or short, let’s take it easy.',
          'Something mellow for the ride.',
          'Let’s ease into the drive.',
        ]
      : lift
        ? ['A little more kick for the drive.', 'Let’s put some energy into the ride.']
        : ['Here’s one for the road.', 'Let’s get the drive started.'],
    focus: ['I’ll keep it out of your way.', 'Time to settle in.', 'I’ll let you concentrate.'],
    sleep: ['Let’s wind down.', 'Something soft to end the day.', 'I’ll leave you with the music.'],
    workout: ['Let’s get moving.', 'Here’s a little push.', 'Time to pick up the pace.'],
    party: ['Let’s get the room moving.', 'A little bounce to start us off.'],
  };
  const mood = calm
    ? ['Let’s take it down a notch.', 'A softer start.']
    : lift
      ? ['Let’s bring the energy up.', 'A bit more bounce.']
      : b.moods.includes('melancholic')
        ? ['A little room for reflection.', 'Let’s sit with that feeling.']
        : b.moods.includes('happy')
          ? ['Something bright to start.', 'Let’s lift the mood.']
          : [];
  const openings = scene[b.activity] || mood;
  const lines = style
    ? [
        `Let’s open with ${style}.`,
        `I’m thinking ${style}.`,
        `How about a little ${style}?`,
        `First up, ${style}.`,
      ]
    : ['Let’s start here.', 'I’ll build from that.', 'Here’s our starting point.'];
  const discovery =
    b.discovery > 0.7
      ? [
          'I’ll take a few chances.',
          'Let’s try a less familiar turn.',
          'I’ll leave room for surprises.',
        ]
      : b.discovery < 0.35
        ? ['I’ll stay close to home.', 'Let’s keep it familiar.']
        : ['Let’s see where it goes.', 'I’ll follow your lead.'];
  const simple = ['focus', 'sleep'].includes(b.activity);
  const pool = openings.length
    ? simple
      ? [...openings, ...lines]
      : openings.flatMap((x) => [x, ...lines.map((y) => x + ' ' + y)])
    : lines.flatMap((x) => [x, ...discovery.map((y) => x + ' ' + y)]);
  const recent = previous.slice(-5);
  const fresh = pool.filter((x) => !recent.includes(x));
  const varied = fresh.filter(
    (x) => !recent.slice(-2).some((y) => String(y).split(/[.?!]/)[0] === x.split(/[.?!]/)[0]),
  );
  const choices = varied.length ? varied : fresh.length ? fresh : pool;
  return choices[Math.floor(rng() * choices.length)];
}

export function canComment({ enabled, voice, volume, activity, now, last, ready }) {
  return (
    enabled &&
    voice &&
    volume > 0 &&
    ready &&
    !['focus', 'sleep'].includes(activity) &&
    now - last >= 180000
  );
}

// Start generating during retrieval. A slow model never holds up a ready song.
export function planIntro(fallback, generate, prepare) {
  let chosen = fallback,
    closed = false;
  if (generate)
    Promise.resolve()
      .then(generate)
      .then((line) => {
        if (!closed && line) {
          chosen = line;
          prepare(line);
        }
      })
      .catch(() => {});
  else prepare(fallback);
  return () => {
    closed = true;
    return chosen;
  };
}
