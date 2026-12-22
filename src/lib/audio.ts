// Lightweight Web Audio chime synthesizer — zero external audio files required.

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  gainPeak: number,
  type: OscillatorType = 'sine'
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
  gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(gainPeak, ctx.currentTime + startOffset + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffset + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + duration + 0.02);
}

export function isVipOrSpeaker(ticketType: string): boolean {
  const t = ticketType.trim().toLowerCase();
  return t.includes('vip') || t.includes('speaker') || t.includes('keynote') || t.includes('sponsor');
}

export function playCheckInChime(isPriority = false) {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (isPriority) {
    // Warm ascending triad chime for VIP / Speaker arrivals
    playTone(ctx, 523.25, 0, 0.28, 0.09, 'triangle'); // C5
    playTone(ctx, 659.25, 0.09, 0.3, 0.09, 'triangle'); // E5
    playTone(ctx, 783.99, 0.18, 0.42, 0.1, 'sine'); // G5
  } else {
    // Crisp subtle two-note arrival chime
    playTone(ctx, 587.33, 0, 0.18, 0.08, 'sine'); // D5
    playTone(ctx, 880, 0.08, 0.28, 0.075, 'sine'); // A5
  }
}

export function playAlertChime() {
  const ctx = getAudioContext();
  if (!ctx) return;
  playTone(ctx, 293.66, 0, 0.14, 0.07, 'triangle'); // D4
  playTone(ctx, 246.94, 0.11, 0.22, 0.07, 'triangle'); // B3
}
