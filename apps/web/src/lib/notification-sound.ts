import type { NotificationToneId } from '@cabledesk/shared';

export interface NotificationToneOption {
  id: NotificationToneId;
  label: string;
  tagline: string;
  badge?: string;
}

export const NOTIFICATION_TONE_OPTIONS: NotificationToneOption[] = [
  {
    id: 'chime',
    label: 'Crystal Chime',
    tagline: 'Clean dual-note glass chime for crisp operational alerts',
    badge: 'Recommended Default',
  },
  {
    id: 'aurora',
    label: 'Aurora Pulse',
    tagline: 'Warm 3-note ascending harmonic triad',
    badge: 'Soft',
  },
  {
    id: 'sonar',
    label: 'Modern Sonar',
    tagline: 'Focused radar ping for quiet control-room monitoring',
    badge: 'Subtle',
  },
  {
    id: 'bell',
    label: 'Executive Bell',
    tagline: 'Resonant shimmer bell with rich stereo decay',
    badge: 'Classic',
  },
  {
    id: 'urgent',
    label: 'Priority Alert',
    tagline: 'Distinct two-pulse cadence for critical actions & edit requests',
    badge: 'Priority',
  },
  {
    id: 'cash-register',
    label: 'Collection Chime',
    tagline: 'Bright high-clarity double ring great for payment & wallet credits',
    badge: 'Crisp',
  },
  {
    id: 'loud-chime',
    label: 'Powerhouse Triple Chime',
    tagline: 'High-volume triple strike built to cut through noisy rooms',
    badge: 'Loud',
  },
  {
    id: 'loud-siren',
    label: 'Control Room Beacon',
    tagline: 'Extra-loud high-contrast dual-tone beacon that runs ~1.6s',
    badge: 'Loud · Long',
  },
  {
    id: 'digital-ring',
    label: 'Digital Desk Ringtone',
    tagline: 'Classic long dual-burst telephone ring cadence (~1.8s)',
    badge: 'Long Ring',
  },
  {
    id: 'melody-long',
    label: 'Harmonic Cascade',
    tagline: 'Extended 6-note rising melodic ringtone sequence (~1.8s)',
    badge: 'Long · Melodic',
  },
  {
    id: 'broadcast',
    label: 'Station Broadcast Ring',
    tagline: 'Upbeat 5-note longer chime fanfare (~1.9s) audible across the office',
    badge: 'Loud · Long',
  },
];

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

export async function unlockNotificationAudio(): Promise<void> {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      await ctx.resume();
    }
  } catch {
    // Ignore autoplay restriction errors until next user gesture
  }
}

interface ToneNote {
  freq: number;
  startOffset: number;
  duration: number;
  type: OscillatorType;
  gain: number;
}

const TONE_PATTERNS: Record<NotificationToneId, ToneNote[]> = {
  chime: [
    { freq: 1046.5, startOffset: 0, duration: 0.22, type: 'sine', gain: 0.18 },
    { freq: 1318.5, startOffset: 0.11, duration: 0.34, type: 'triangle', gain: 0.16 },
  ],
  aurora: [
    { freq: 783.99, startOffset: 0, duration: 0.18, type: 'sine', gain: 0.16 },
    { freq: 987.77, startOffset: 0.09, duration: 0.22, type: 'sine', gain: 0.16 },
    { freq: 1174.66, startOffset: 0.19, duration: 0.36, type: 'sine', gain: 0.17 },
  ],
  sonar: [
    { freq: 880, startOffset: 0, duration: 0.38, type: 'sine', gain: 0.2 },
    { freq: 1760, startOffset: 0.01, duration: 0.24, type: 'sine', gain: 0.08 },
  ],
  bell: [
    { freq: 1318.5, startOffset: 0, duration: 0.45, type: 'sine', gain: 0.18 },
    { freq: 1975.5, startOffset: 0, duration: 0.32, type: 'triangle', gain: 0.09 },
    { freq: 2637.0, startOffset: 0.02, duration: 0.22, type: 'sine', gain: 0.05 },
  ],
  urgent: [
    { freq: 987.77, startOffset: 0, duration: 0.14, type: 'triangle', gain: 0.22 },
    { freq: 1318.5, startOffset: 0.14, duration: 0.16, type: 'triangle', gain: 0.22 },
    { freq: 987.77, startOffset: 0.34, duration: 0.14, type: 'triangle', gain: 0.2 },
    { freq: 1318.5, startOffset: 0.48, duration: 0.24, type: 'triangle', gain: 0.21 },
  ],
  'cash-register': [
    { freq: 1174.66, startOffset: 0, duration: 0.12, type: 'triangle', gain: 0.22 },
    { freq: 1567.98, startOffset: 0.09, duration: 0.22, type: 'sine', gain: 0.24 },
    { freq: 2349.32, startOffset: 0.16, duration: 0.55, type: 'sine', gain: 0.22 },
    { freq: 3135.96, startOffset: 0.16, duration: 0.4, type: 'triangle', gain: 0.09 },
  ],
  'loud-chime': [
    { freq: 1046.5, startOffset: 0, duration: 0.32, type: 'sawtooth', gain: 0.18 },
    { freq: 1567.98, startOffset: 0, duration: 0.35, type: 'triangle', gain: 0.28 },
    { freq: 1318.5, startOffset: 0.32, duration: 0.32, type: 'triangle', gain: 0.28 },
    { freq: 2093.0, startOffset: 0.64, duration: 0.65, type: 'triangle', gain: 0.32 },
    { freq: 1046.5, startOffset: 0.64, duration: 0.65, type: 'sine', gain: 0.24 },
  ],
  'loud-siren': [
    { freq: 880, startOffset: 0, duration: 0.2, type: 'square', gain: 0.16 },
    { freq: 1318.5, startOffset: 0.2, duration: 0.22, type: 'sawtooth', gain: 0.22 },
    { freq: 880, startOffset: 0.48, duration: 0.2, type: 'square', gain: 0.16 },
    { freq: 1318.5, startOffset: 0.68, duration: 0.22, type: 'sawtooth', gain: 0.22 },
    { freq: 1567.98, startOffset: 0.96, duration: 0.55, type: 'triangle', gain: 0.3 },
  ],
  'digital-ring': [
    { freq: 1108.73, startOffset: 0, duration: 0.14, type: 'triangle', gain: 0.24 },
    { freq: 1479.98, startOffset: 0.14, duration: 0.14, type: 'triangle', gain: 0.24 },
    { freq: 1108.73, startOffset: 0.28, duration: 0.14, type: 'triangle', gain: 0.24 },
    { freq: 1479.98, startOffset: 0.42, duration: 0.22, type: 'triangle', gain: 0.26 },
    { freq: 1108.73, startOffset: 0.9, duration: 0.14, type: 'triangle', gain: 0.24 },
    { freq: 1479.98, startOffset: 1.04, duration: 0.14, type: 'triangle', gain: 0.24 },
    { freq: 1108.73, startOffset: 1.18, duration: 0.14, type: 'triangle', gain: 0.24 },
    { freq: 1479.98, startOffset: 1.32, duration: 0.42, type: 'triangle', gain: 0.28 },
  ],
  'melody-long': [
    { freq: 659.25, startOffset: 0, duration: 0.22, type: 'sine', gain: 0.2 },
    { freq: 783.99, startOffset: 0.2, duration: 0.22, type: 'sine', gain: 0.21 },
    { freq: 987.77, startOffset: 0.4, duration: 0.22, type: 'sine', gain: 0.22 },
    { freq: 1174.66, startOffset: 0.6, duration: 0.24, type: 'triangle', gain: 0.22 },
    { freq: 1318.51, startOffset: 0.85, duration: 0.28, type: 'sine', gain: 0.23 },
    { freq: 1567.98, startOffset: 1.12, duration: 0.62, type: 'triangle', gain: 0.24 },
  ],
  broadcast: [
    { freq: 783.99, startOffset: 0, duration: 0.18, type: 'triangle', gain: 0.24 },
    { freq: 987.77, startOffset: 0.18, duration: 0.18, type: 'triangle', gain: 0.25 },
    { freq: 1174.66, startOffset: 0.36, duration: 0.2, type: 'triangle', gain: 0.26 },
    { freq: 1567.98, startOffset: 0.56, duration: 0.35, type: 'triangle', gain: 0.29 },
    { freq: 1174.66, startOffset: 0.96, duration: 0.18, type: 'triangle', gain: 0.24 },
    { freq: 1567.98, startOffset: 1.16, duration: 0.68, type: 'triangle', gain: 0.3 },
    { freq: 783.99, startOffset: 1.16, duration: 0.68, type: 'sine', gain: 0.2 },
  ],
};

export async function playNotificationTone(tone: NotificationToneId = 'chime'): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    // Master limiter ensures louder ringtones stay crystal-clear without digital clipping
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-12, ctx.currentTime);
    compressor.knee.setValueAtTime(12, ctx.currentTime);
    compressor.ratio.setValueAtTime(6, ctx.currentTime);
    compressor.attack.setValueAtTime(0.003, ctx.currentTime);
    compressor.release.setValueAtTime(0.15, ctx.currentTime);
    compressor.connect(ctx.destination);

    const pattern = TONE_PATTERNS[tone] || TONE_PATTERNS.chime;
    const baseTime = ctx.currentTime + 0.015;

    for (const note of pattern) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.type = note.type;
      osc.frequency.setValueAtTime(note.freq, baseTime + note.startOffset);

      gainNode.gain.setValueAtTime(0.0001, baseTime + note.startOffset);
      gainNode.gain.exponentialRampToValueAtTime(note.gain, baseTime + note.startOffset + 0.016);
      gainNode.gain.exponentialRampToValueAtTime(
        0.0001,
        baseTime + note.startOffset + note.duration
      );

      osc.connect(gainNode);
      gainNode.connect(compressor);

      osc.start(baseTime + note.startOffset);
      osc.stop(baseTime + note.startOffset + note.duration + 0.02);
    }

    return true;
  } catch {
    return false;
  }
}
