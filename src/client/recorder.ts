/** A spoken question, ready to send. `levels` says how loud it was over time, from 0 to 1, for drawing it. */
export type Recording = { type: string; data: string; seconds: number; levels: number[] };
export type Recorder = {
  /** Ends the recording and gives it back, or null if nobody spoke */
  finish: () => Promise<Recording | null>;
  /** Throws the recording away. Safe to call at any time. */
  cancel: () => void;
};

/** In seconds. Most questions take ten. */
export const LONGEST = 60;
/** How often the loudness is measured, in milliseconds */
const BEAT = 80;
/** What Chrome, Firefox and Safari can record */
const TYPES = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];

const recordable = () => TYPES.find((type) => MediaRecorder.isTypeSupported(type));
export const canRecord = () =>
  Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder === 'function' && Boolean(recordable());

/**
 * Asks for the microphone and starts recording. `onBeat` gets the loudness and the seconds so far, about twelve times a
 * second. Call it straight from a tap. It fails with a DOMException if there is no microphone or the person says no.
 */
export async function startRecording(onBeat: (levels: number[], seconds: number) => void): Promise<Recorder> {
  // Safari only starts this while it is handling the tap, so it comes before the question about the microphone
  const context = new AudioContext();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch((error: unknown) => {
    void context.close();
    throw error;
  });

  // An iPhone pauses it while the question about the microphone is on the screen
  void context.resume();
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  context.createMediaStreamSource(stream).connect(analyser);
  const wave = new Float32Array(analyser.fftSize);
  const levels: number[] = [];
  let peak = 0;
  const started = performance.now();
  const elapsed = () => (performance.now() - started) / 1000;
  const beat = setInterval(() => {
    analyser.getFloatTimeDomainData(wave);
    let energy = 0;
    for (const sample of wave) {
      energy += sample * sample;
      peak = Math.max(peak, Math.abs(sample));
    }
    // From -55 dB, a quiet room, to -12 dB, a voice close by
    const decibels = 10 * Math.log10(energy / wave.length + 1e-9);
    levels.push(Math.min(1, Math.max(0, (decibels + 55) / 43)));
    onBeat([...levels], elapsed());
  }, BEAT);

  const type = recordable()!;
  const recorder = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32_000 });
  const pieces: Blob[] = [];
  recorder.ondataavailable = (event) => pieces.push(event.data);
  const ended = new Promise<void>((done) => (recorder.onstop = () => done()));
  recorder.start();

  const release = () => {
    clearInterval(beat);
    if (recorder.state !== 'inactive') recorder.stop();
    stream.getTracks().forEach((track) => track.stop());
    if (context.state !== 'closed') void context.close();
  };
  return {
    cancel: release,
    async finish() {
      const seconds = elapsed();
      release();
      await ended;
      // A peak of exactly 0 means that the loudness could not be measured, so then the server decides
      if (seconds < 0.5 || (peak > 0 && peak < 0.015)) return null;
      return { type: type.split(';')[0], data: await toBase64(new Blob(pieces)), seconds, levels };
    },
  };
}

const toBase64 = (blob: Blob) =>
  new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result).split(',')[1]);
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });
