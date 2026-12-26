/**
 * The sound of a scan (owner, 2026-12-20: "mỗi lần quét được nó không kêu cái gì à, kiểu tiếng ting"): a short high "ting" when a code
 * is taken, two low notes when it is refused (already scanned, another item, not found, not saved). A phone that can vibrate (Android)
 * also buzzes; Safari on iPhone cannot vibrate, and its ringer switch on silent mutes the sound as it mutes every web page.
 *
 * The tones are made by Web Audio, no sound file. Phones only let a page play sound after a touch, so the first touch or key on a
 * screen that scans wakes the audio (`armScanSound`); the camera is opened by a tap and a hand scanner types, so it is awake
 * before the first code.
 */
let audio: AudioContext | undefined;

function context(): AudioContext | undefined {
  if (audio) return audio;
  const Audio =
    globalThis.AudioContext ??
    (globalThis as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Audio) return undefined;
  try {
    audio = new Audio();
  } catch {
    return undefined;
  }
  return audio;
}

function wake(): void {
  const ready = context();
  if (ready?.state === 'suspended') void ready.resume().catch(() => undefined);
}

let armed = false;

/**
 * Called by a screen that scans (`ScanInput`, the delivery screens): from then on a touch or a key wakes the audio.
 * Not at module load: building the audio took 46 ms of the first click of every session, scan or not
 * (.agents/rules/performance.md).
 */
export function armScanSound(): void {
  if (armed || typeof document === 'undefined') return;
  armed = true;
  document.addEventListener('pointerdown', wake, {
    capture: true,
    passive: true,
  });
  document.addEventListener('keydown', wake, { capture: true, passive: true });
}

function tone(
  ready: AudioContext,
  frequency: number,
  start: number,
  length: number,
  volume: number,
): void {
  const oscillator = ready.createOscillator();
  const gain = ready.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  oscillator.connect(gain).connect(ready.destination);
  oscillator.start(start);
  oscillator.stop(start + length + 0.02);
}

/** Plays the sound of a scan: `ok` for a code taken, `error` for a code refused. Never throws. */
export function scanBeep(kind: 'ok' | 'error'): void {
  try {
    navigator.vibrate?.(kind === 'ok' ? 40 : [90, 60, 90]);
  } catch {
    // A browser that refuses vibration still plays the sound.
  }
  const ready = context();
  if (!ready) return;
  try {
    if (ready.state === 'suspended') void ready.resume().catch(() => undefined);
    const now = ready.currentTime + 0.01;
    if (kind === 'ok') tone(ready, 1760, now, 0.16, 0.25);
    else {
      tone(ready, 330, now, 0.14, 0.3);
      tone(ready, 262, now + 0.17, 0.2, 0.3);
    }
  } catch {
    // No sound is better than a broken scan.
  }
}
