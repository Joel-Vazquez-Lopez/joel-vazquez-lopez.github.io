import { previewMix } from './preview-mix.js';
import { recommend, clean } from './personal-picks.js';
import { parseMusicRequest } from './music-intent.js';
import { trackFromFile } from './local-library.js';
import { setupVoiceInput } from './voice-input.js';
import { composeIntro } from './dj-personality.js';
import { boundedSpeech } from './voice-deadline.js';

const $ = (s) => document.querySelector(s),
  input = $('form input'),
  audio = $('audio'),
  orb = $('#orb');
const key = 'aineas.beta.feedback';
let saved = {};
try {
  saved = JSON.parse(localStorage.getItem(key)) || {};
} catch {}
const state = (type) => (saved[type] ??= { ratings: {}, contexts: {} });
const options = {
  Music: [
    'What fits right now?',
    'A genre, a feeling or a song you love.',
    'Rock for the drive home',
    ['Jazz', '1990s', 'Focus', 'Like Dreams'],
  ],
  Books: [
    'What will you read?',
    'Start with a theme or a favourite title.',
    'A quiet mystery',
    ['Like Piranesi', 'Fantasy', 'Short', 'Mystery'],
  ],
  Movies: [
    'What’s on tonight?',
    'Try a mood, a decade or a director.',
    'Something hopeful',
    ['Sci-fi', 'Comedy', '1990s', 'Mystery'],
  ],
};
let view = 'Music',
  query = '',
  picks = [],
  seed = 7,
  seen = [],
  files = [],
  voice,
  epoch = 0,
  url,
  previous = [];
const status = (text) => ($('#status').textContent = text);
const make = (tag, text) => {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
};
function action(text, fn, label = text) {
  const b = make('button', text);
  b.onclick = fn;
  b.setAttribute('aria-label', label);
  return b;
}
function persist() {
  try {
    localStorage.setItem(key, JSON.stringify(saved));
  } catch {
    status('Feedback is available for this visit only.');
  }
  count();
}
function count() {
  $('#taste span').textContent = Object.values(saved).reduce(
    (n, x) => n + Object.keys(x.ratings).length,
    0,
  );
}
function feedback(item, value) {
  const { ratings, contexts } = state(view);
  if (ratings[item.id] === value) {
    delete ratings[item.id];
    delete contexts[item.id];
  } else {
    ratings[item.id] = value;
    contexts[item.id] = view === 'Music' ? parseMusicRequest(query).activity : '';
  }
  persist();
  draw();
}
function draw() {
  const list = $('ol');
  list.replaceChildren();
  for (const x of picks) {
    const row = make('li', ''),
      info = make('div', x.title);
    info.append(make('span', (x.artist || x.creator) + ' · ' + x.year));
    if (x.description) info.append(make('span', x.description));
    info.append(make('i', x.why || x.reason));
    row.append(info);
    const index = files.findIndex(
      (f) => clean(f.title) === clean(x.title) && clean(f.artist) === clean(x.artist),
    );
    if (view === 'Music' && index >= 0)
      row.append(action('▶', () => play(index), 'Play ' + x.title));
    for (const [vote, label] of [
      ['like', 'Like'],
      ['pass', 'Pass'],
    ]) {
      const b = action(label, () => feedback(x, vote), label + ' ' + x.title);
      b.setAttribute('aria-pressed', String(state(view).ratings[x.id] === vote));
      row.append(b);
    }
    list.append(row);
  }
}
function find(text = '', refresh = false) {
  query = text.trim();
  input.value = query;
  if (!refresh) seen = [];
  const { ratings, contexts } = state(view);
  const run = () =>
    view === 'Music'
      ? previewMix(query, { contexts }, { ratings, seed: ++seed, seen })
      : recommend(view, query, ratings, seen, null, { random: Math.random }).picks;
  picks = run();
  const exhausted = !picks.length && seen.length;
  if (exhausted) {
    seen = [];
    picks = run();
  }
  seen.push(...picks.map((x) => x.id));
  $('.results h2').textContent = query || 'For you';
  $('#kind').textContent = view + ' / ' + String(picks.length).padStart(2, '0');
  status(
    !picks.length
      ? 'No matches in this collection. Try a broader request or undo a pass in My taste.'
      : exhausted
        ? 'You’ve seen all matches. Starting a fresh round.'
        : view === 'Music'
          ? 'Song suggestions only. Add matching files to listen.'
          : 'Like or pass to shape your next suggestions.',
  );
  draw();
}
function interrupt() {
  epoch++;
  voice?.cancel();
  audio.pause();
}
const mic = setupVoiceInput({
  button: orb,
  input,
  getMedia: null,
  onRequest: (text) => find(text),
  onStart: interrupt,
  onStatus: status,
  onFallback: () => input.focus(),
  onState: (active) => {
    orb.classList.toggle('active', active);
    $('#mode').textContent = active ? 'Listening…' : 'Tap to talk';
  },
});
function change(type) {
  mic.cancel();
  interrupt();
  view = type;
  document.body.dataset.view = view;
  const [heading, guide, hint, chips] = options[type];
  $('h1').textContent = heading;
  $('#guide').textContent = guide;
  input.placeholder = hint;
  $('#chips').replaceChildren(...chips.map((x) => action(x, () => find(x))));
  $('details').hidden = type !== 'Music';
  orb.disabled = type !== 'Music';
  $('#mode').textContent =
    type === 'Music' ? 'Tap to talk' : type === 'Books' ? 'Reading room' : 'Screening room';
  for (const b of document.querySelectorAll('nav button'))
    b.setAttribute('aria-pressed', String(b.textContent === view));
  find();
}
for (const b of document.querySelectorAll('nav button')) b.onclick = () => change(b.textContent);
$('form').onsubmit = (e) => {
  e.preventDefault();
  mic.cancel();
  find(input.value);
};
$('#shuffle').onclick = () => find(query, true);
function history() {
  const box = $('#history');
  box.replaceChildren();
  for (const [type, data] of Object.entries(saved))
    for (const [id, vote] of Object.entries(data.ratings)) {
      box.append(
        action(type + ' · ' + id + ' · ' + vote + ' ×', () => {
          delete data.ratings[id];
          delete data.contexts[id];
          persist();
          history();
          find(query);
        }),
      );
    }
  if (!box.children.length) box.textContent = 'No feedback yet.';
  $('#clear').disabled = !box.children.length;
}
$('#taste').onclick = () => {
  history();
  $('dialog').showModal();
};
$('#close').onclick = () => $('dialog').close();
$('#clear').onclick = () => {
  if (confirm('Clear your likes and passes for all three collections?')) {
    saved = {};
    persist();
    history();
    find(query);
  }
};
const tracks = $('#tracks'),
  host = $('#host input');
$('#files').onchange = (e) => {
  interrupt();
  if (url) URL.revokeObjectURL(url);
  files = Array.from(e.target.files, (file) => ({ ...trackFromFile(file), file }));
  tracks.replaceChildren(
    new Option('Choose a track…', ''),
    ...files.map((x, i) => new Option(x.artist + ' — ' + x.title, i)),
  );
  tracks.hidden = !files.length;
  audio.hidden = true;
  audio.removeAttribute('src');
  draw();
};
async function play(index) {
  interrupt();
  const ticket = epoch;
  if (url) URL.revokeObjectURL(url);
  tracks.value = String(index);
  audio.hidden = true;
  if (voice?.ready && host.checked && audio.volume && !audio.muted) {
    voice.volume = audio.volume;
    const line = composeIntro(parseMusicRequest(query), { seed: ++seed, previous });
    previous = [...previous, line].slice(-5);
    try {
      await boundedSpeech(
        () => voice.speak(line),
        () => voice.cancel(),
      );
    } catch {
      voice.cancel();
    }
  }
  if (ticket !== epoch) return;
  audio.src = url = URL.createObjectURL(files[index].file);
  audio.hidden = false;
  try {
    await audio.play();
  } catch {
    if (ticket === epoch) status('Press play in the audio controls or choose a supported file.');
  }
}
tracks.onchange = () => (tracks.value === '' ? interrupt() : play(Number(tracks.value)));
audio.onended = () => {
  if (tracks.value === '') return;
  const next = Number(tracks.value) + 1;
  if (next < files.length && view === 'Music') play(next);
};
if (
  ['127.0.0.1', 'localhost'].includes(location.hostname) &&
  document.querySelector('meta[name=local-voice]')
) {
  $('#host').hidden = false;
  host.onchange = async () => {
    if (!host.checked) {
      voice?.cancel();
      return;
    }
    const note = (text) => ($('#voiceInfo').textContent = text);
    try {
      const { NeuralVoice } = await import('./neural-voice.js');
      voice ??= new NeuralVoice({ status: note });
      await voice.load();
      note('Voice ready for the next track.');
    } catch {
      host.checked = false;
      note('Voice unavailable. Run npm run build:voice and check your connection.');
    }
  };
}
for (let i = 0; i < 60; i++) {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const points = [];
  for (let j = 0; j <= 180; j++) {
    const t = (j * Math.PI) / 90,
      r = 66 + i * 0.43 + Math.sin(3 * t + i * 0.079) * 11 + Math.cos(5 * t - i * 0.027) * 6;
    points.push(
      (j ? 'L' : 'M') + (r * Math.cos(t) * 1.25).toFixed(1) + ' ' + (r * Math.sin(t)).toFixed(1),
    );
  }
  path.setAttribute('d', points.join('') + 'Z');
  path.setAttribute('opacity', 0.18 + (0.54 * i) / 60);
  $('svg').append(path);
}
count();
change(view);
