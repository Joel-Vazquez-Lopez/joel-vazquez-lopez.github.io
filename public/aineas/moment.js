// Infer a direction only from the listener's words. Explicit musical instructions win.
export function readMoment(text, intent) {
  const tired =
    /\b(?:exhaust(?:ed|ing)|worn out|burnt? out|drained|stressed|overwhelmed|tired|rough day|long day|hard day|wind down|decompress|switch off)\b/.test(
      text,
    );
  const lift =
    /\b(?:cheer me up|pick me up|wake me up|need a boost|need some energy|keep me awake|pump me up|get me moving|lift my spirits)\b/.test(
      text,
    );
  const quiet =
    /\b(?:nothing too (?:loud|heavy|intense|fast)|take the edge off|easy on the ears|low key|slow down)\b/.test(
      text,
    );
  if (!intent.activity) {
    if (/\b(?:commut\w*|on (?:my|the) way home|heading home|behind the wheel)\b/.test(text))
      intent.activity = 'drive';
    else if (
      /\b(?:deadline|deep work|concentrate|lock in|writing a paper|finish (?:my|this) (?:essay|report))\b/.test(
        text,
      )
    )
      intent.activity = 'focus';
    else if (/\b(?:going to bed|fall asleep|drift off)\b/.test(text)) intent.activity = 'sleep';
  }
  if (
    /\b(?:no (?:singing|lyrics|words)|without (?:words|lyrics)|lyrics distract me)\b/.test(text)
  ) {
    intent.preferTags.push('instrumental');
    intent.avoidTags.push('vocal');
    if (!intent.activity && !intent.genres.length && !intent.moods.length)
      intent.activity = 'focus';
  }
  const blocked = (name) => intent.avoidTags.includes(name);
  const add = (name) => {
    if (!blocked(name) && !intent.moods.includes(name)) {
      intent.moods.push(name);
      intent.preferTags.push(name);
    }
  };
  if (lift && !quiet && !intent.moods.includes('calm')) add('energetic');
  else if (
    quiet ||
    ((tired || blocked('energetic')) &&
      !intent.moods.length &&
      !['party', 'workout'].includes(intent.activity))
  )
    add('calm');
  if (!intent.moods.length && blocked('calm')) add('energetic');
  if (!intent.moods.length && blocked('melancholic')) add('happy');
}
