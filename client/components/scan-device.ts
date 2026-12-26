/**
 * The phone's camera: what to ask it for and what it can do. `getUserMedia` with no size gives 640×480 on most phones, so the part
 * under the aim frame was about 512×192 points and a long code, or one held a little away, had too few points per bar (owner,
 * 2026-12-26: "quét kém chính xác và lâu"). Ask for 1920×1080; a phone that cannot gives the nearest it has.
 */
const WANTED: MediaTrackConstraints = {
  facingMode: { ideal: 'environment' },
  width: { ideal: 1920 },
  height: { ideal: 1080 },
};

/** Lamp and focus, which the DOM types do not name yet. */
type Abilities = MediaTrackCapabilities & {
  torch?: boolean;
  focusMode?: readonly string[];
};

const abilitiesOf = (track: MediaStreamTrack): Abilities =>
  track.getCapabilities?.() ?? {};

const apply = (
  track: MediaStreamTrack,
  setting: Record<string, unknown>,
): Promise<boolean> =>
  track.applyConstraints({ advanced: [setting] }).then(
    () => true,
    () => false,
  );

/** A lens that is not the main one: an iPhone's ultra wide (blurred on a small label) or its long lens (too near). */
const SIDE_LENS = /ultra|tele|siêu rộng|chụp xa|超广角|长焦/iu;
const BACK = /back|rear|environment|mặt sau|后置/iu;

/** When the phone picked a side lens, the main back camera by its name; otherwise the stream as it is. */
async function mainLens(stream: MediaStream): Promise<MediaStream> {
  const [track] = stream.getVideoTracks();
  if (!track || !SIDE_LENS.test(track.label)) return stream;
  const devices = await navigator.mediaDevices.enumerateDevices?.();
  const main = devices
    ?.filter(
      (one) =>
        one.kind === 'videoinput' &&
        BACK.test(one.label) &&
        !SIDE_LENS.test(one.label),
    )
    // "Back Camera" before the joined cameras ("Back Dual Wide Camera"), which may still switch lenses by themselves.
    .sort((a, b) => a.label.length - b.label.length)[0];
  if (!main) return stream;
  stream.getTracks().forEach((each) => each.stop());
  return navigator.mediaDevices.getUserMedia({
    video: { ...WANTED, deviceId: { exact: main.deviceId } },
  });
}

/** Opens the back camera, sharp and, where the phone allows it, keeping itself in focus. */
export async function openCamera(): Promise<MediaStream> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: WANTED });
  } catch (error) {
    if ((error as DOMException).name === 'NotAllowedError') throw error;
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' },
    });
  }
  stream = await mainLens(stream).catch(() => stream);
  const [track] = stream.getVideoTracks();
  if (track && abilitiesOf(track).focusMode?.includes('continuous'))
    void apply(track, { focusMode: 'continuous' });
  return stream;
}

/** A tap on the picture: focus again, where the camera lets a page ask. */
export function refocus(track: MediaStreamTrack): void {
  const modes = abilitiesOf(track).focusMode ?? [];
  if (modes.includes('single-shot'))
    void apply(track, { focusMode: 'single-shot' }).then(() => {
      if (modes.includes('continuous'))
        window.setTimeout(
          () => void apply(track, { focusMode: 'continuous' }),
          800,
        );
    });
  else if (modes.includes('continuous'))
    void apply(track, { focusMode: 'continuous' });
}

export const torchOf = (track: MediaStreamTrack): boolean =>
  abilitiesOf(track).torch === true;

/** Lights or puts out the lamp; resolves to what it is now. */
export const setTorch = (
  track: MediaStreamTrack,
  on: boolean,
): Promise<boolean> =>
  apply(track, { torch: on }).then((done) => (done ? on : !on));
