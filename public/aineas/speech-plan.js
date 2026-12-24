export function speechChunks(text) {
  const clean = String(text || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 600),
    sentences = clean.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [];
  const chunks = [];
  for (const sentence of sentences) {
    const words = sentence.trim().split(/\s+/);
    while (words.length) {
      const size = chunks.length ? 24 : 12;
      chunks.push(words.splice(0, size).join(' '));
    }
  }
  return chunks.filter(Boolean);
}
export function safeNarration(text) {
  if (typeof text !== 'string') return false;
  const s = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  const named = s.split(/[.!?]/).some((sentence) => {
    const words = sentence.trim().match(/[A-Za-z][A-Za-z’'-]*/g) || [];
    return words.slice(1).some((w) => /^[A-Z][a-z]/.test(w) && !/^I(?:’|'|$)/.test(w));
  });
  return (
    !named &&
    s.length >= 8 &&
    s.length <= 220 &&
    s.split(' ').length <= 35 &&
    !/https?:|<|>|\b(?:bpm|lyrics|released|recorded|written by|song called|track called|you always|you love|you liked|your favourite)\b/i.test(
      s,
    )
  );
}
