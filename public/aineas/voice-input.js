export function setupVoiceInput({
  button,
  input,
  onRequest,
  selectTranscript = heardRequest,
  onStatus,
  onStart,
  onEnd,
  onState = () => {},
  onFallback = () => {},
  onStream = () => {},
  getMedia = typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia
    ? navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    : null,
  Recognition = Reflect.get(window, 'SpeechRecognition') ||
    Reflect.get(window, 'webkitSpeechRecognition'),
}) {
  let recognition = null,
    submitted = false,
    starting = false,
    failed = false,
    startTimer = null,
    capture = null,
    captureEpoch = 0,
    request = 0;
  const pressed = (value) => {
    button.setAttribute('aria-pressed', String(value));
    onState(value);
  };
  const stop = () => {
    if (recognition) {
      if (starting && recognition.abort) recognition.abort();
      else recognition.stop();
    }
  };
  async function toggle() {
    if (recognition) {
      stop();
      return;
    }
    if (starting) return;
    if (!Recognition) {
      input.focus();
      onStatus(
        'Voice input isn’t available in this browser. Type below, or open AIneas in Chrome.',
      );
      onFallback();
      return;
    }
    starting = true;
    const ticket = ++request;
    try {
      await onStart?.();
      if (ticket !== request) return;
      const r = (recognition = new Recognition());
      r.lang = navigator.language || 'en-US';
      r.maxAlternatives = 3;
      r.interimResults = true;
      r.continuous = false;
      submitted = false;
      failed = false;
      const end = () => {
        if (recognition !== r) return;
        captureEpoch++;
        capture?.getTracks().forEach((t) => t.stop());
        capture = null;
        onStream(null);
        clearTimeout(startTimer);
        recognition = null;
        starting = false;
        pressed(false);
        onEnd?.({ submitted });
        if (!submitted && !failed) onStatus('Ready when you are. Tap the circle or type below.');
      };
      r.onstart = () => {
        if (recognition !== r) return;
        const epoch = ++captureEpoch;
        if (getMedia)
          getMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false })
            .then((stream) => {
              if (epoch !== captureEpoch || recognition !== r) {
                stream.getTracks().forEach((t) => t.stop());
                return;
              }
              capture = stream;
              return onStream(stream);
            })
            .catch(() => {});
        clearTimeout(startTimer);
        starting = false;
        pressed(true);
        onStatus('I’m listening. What are you in the mood for?');
      };
      r.onresult = (e) => {
        if (recognition !== r) return;
        const text = selectTranscript(e.results);
        input.value = text;
        if (text && e.results[e.results.length - 1].isFinal && !submitted) {
          submitted = true;
          try {
            r.stop();
          } finally {
            end();
            onRequest(text);
          }
        }
      };
      r.onerror = (e) => {
        if (recognition !== r) return;
        failed = true;
        pressed(false);
        onStatus(
          e.error === 'not-allowed'
            ? 'Microphone access wasn’t granted. Allow it in browser settings, or type below.'
            : e.error === 'no-speech'
              ? 'I didn’t catch that. Tap the circle to try again.'
              : 'Couldn’t hear that clearly. Try again or type your request.',
        );
        end();
      };
      r.onend = end;
      onStatus('Waiting for microphone access…');
      startTimer = setTimeout(() => {
        if (recognition !== r || !starting) return;
        failed = true;
        end();
        try {
          r.abort?.();
        } catch {}
        onStatus('The microphone didn’t start. Check browser access, try Chrome, or type below.');
        input.focus();
      }, 12000);
      r.start();
    } catch {
      clearTimeout(startTimer);
      recognition = null;
      starting = false;
      pressed(false);
      onEnd?.({ submitted: false });
      onStatus('Microphone could not start. Check your browser permissions.');
    }
  }
  button.onclick = toggle;
  if (!Recognition) button.title = 'Type a request here, or use Chrome for voice input.';
  function cancel() {
    if (!recognition && !starting) return;
    request++;
    captureEpoch++;
    clearTimeout(startTimer);
    const old = recognition;
    recognition = null;
    starting = false;
    try {
      old?.abort?.();
    } catch {}
    capture?.getTracks().forEach((t) => t.stop());
    capture = null;
    onStream(null);
    pressed(false);
    onEnd?.({ submitted: false });
  }
  return {
    stop,
    cancel,
    toggle,
    get listening() {
      return !!recognition;
    },
  };
}

// Prefer an already confirmed pronunciation over a speculative second search.
export function heardRequest(results, aliases = []) {
  const top = Array.from(results, (r) => r[0].transcript.trim())
    .join(' ')
    .trim();
  if (results.length !== 1 || !aliases.length) return top;
  const key = (s) =>
    String(s)
      .toLowerCase()
      .replace(/^(?:play|put on) /, '')
      .replace(/[^\p{L}\p{N}]+/gu, '');
  const known = new Set(aliases.map((a) => key(a.heard)));
  return (
    Array.from(results[0])
      .slice(0, 3)
      .find((a) => known.has(key(a.transcript)))
      ?.transcript.trim() || top
  );
}
