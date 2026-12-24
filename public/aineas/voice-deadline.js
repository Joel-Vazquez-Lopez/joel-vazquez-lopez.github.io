// A slow or stalled voice must not hold a listening session indefinitely.
export async function boundedSpeech(
  speak,
  cancel,
  {
    timeoutMs = 14000,
    onTimeout = () => {},
    schedule = setTimeout,
    unschedule = clearTimeout,
  } = {},
) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = schedule(() => {
      cancel();
      onTimeout();
      resolve({ timedOut: true, completed: false });
    }, timeoutMs);
  });
  try {
    return await Promise.race([
      Promise.resolve()
        .then(speak)
        .then((completed) => ({ completed: !!completed, timedOut: false })),
      timeout,
    ]);
  } finally {
    unschedule(timer);
  }
}
