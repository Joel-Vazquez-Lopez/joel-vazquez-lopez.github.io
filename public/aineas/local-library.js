export function trackFromFile(file) {
  const name = file.name.replace(/\.[^.]+$/, '');
  const parts = name.split(' - ');
  return {
    id: 'local:' + file.name + ':' + file.size + ':' + file.lastModified,
    title: parts.length > 1 ? parts.slice(1).join(' - ') : name,
    artist: parts.length > 1 ? parts[0] : 'Your library',
    genre: 'local',
    source: 'local',
    filename: file.name,
  };
}
export function localQueue(tracks, history, blocked, likes, count = 5) {
  const recent = new Set(history.slice(-12).map((t) => t.id)),
    excluded = new Set(blocked);
  return tracks
    .filter((t) => !recent.has(t.id) && !excluded.has(t.id))
    .sort((a, b) => Number(likes.has(b.id)) - Number(likes.has(a.id)))
    .slice(0, count);
}
export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}
