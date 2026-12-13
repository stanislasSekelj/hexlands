// Dark, synthesized sound design: low bells, whispers, bone-on-stone dice
// clacks and an optional ambient drone (recipes in sfx.ts), plus the music.

import { DRONE, droneSynth, HALL, SOUNDS, type Preset, type SoundId } from './sfx';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let echoSend: GainNode | null = null;
let musicBus: GainNode | null = null;
let muted = localStorage.getItem('hexlands.muted') === '1';
let drone: { stop: () => void } | null = null;

/** How loud the music (with the ambient hum) and the sound effects play, each 0 to 1. Kept in this browser. */
export type Volumes = { music: number; sfx: number };
const SFX_LEVEL = 0.7; // the effects' own mix level at full volume
let volumes: Volumes = readVolumes();

function readVolumes(): Volumes {
  try {
    const v = JSON.parse(localStorage.getItem('hexlands.volume') ?? '{}');
    const clamp = (x: unknown, d: number) => (typeof x === 'number' && x >= 0 && x <= 1 ? x : d);
    return { music: clamp(v.music, 0.5), sfx: clamp(v.sfx, 1) };
  } catch {
    return { music: 0.5, sfx: 1 };
  }
}

export function getVolumes(): Volumes {
  return volumes;
}

export function setVolume(kind: keyof Volumes, value: number) {
  volumes = { ...volumes, [kind]: value };
  localStorage.setItem('hexlands.volume', JSON.stringify(volumes));
  if (master) master.gain.value = SFX_LEVEL * volumes.sfx;
  if (musicBus) musicBus.gain.value = volumes.music * 2; // the hum was mixed for the halfway setting
  if (kind === 'music') {
    if (track) track.volume = volumes.music;
    if (wantMusic && volumes.music > 0) playTrack();
    else track?.pause();
  }
}

function audio(): { ctx: AudioContext; out: GainNode; send: GainNode } | null {
  if (muted) return null;
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = SFX_LEVEL * volumes.sfx;
    musicBus = ctx.createGain();
    musicBus.gain.value = volumes.music * 2;
    musicBus.connect(ctx.destination);
    // The stone hall: a feedback delay that each effect sends its own share into.
    echoSend = ctx.createGain();
    const delay = ctx.createDelay();
    delay.delayTime.value = HALL.delay;
    const fb = ctx.createGain();
    fb.gain.value = HALL.feedback;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = HALL.lowpass;
    const wet = ctx.createGain();
    wet.gain.value = HALL.wet;
    master.connect(ctx.destination);
    echoSend.connect(delay);
    delay.connect(lp);
    lp.connect(fb);
    fb.connect(delay);
    lp.connect(wet).connect(master);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return { ctx, out: master!, send: echoSend! };
}

export function isMuted() {
  return muted;
}

export function setMuted(m: boolean) {
  muted = m;
  localStorage.setItem('hexlands.muted', m ? '1' : '0');
  if (m) {
    drone?.stop();
    drone = null;
    track?.pause();
    void ctx?.suspend();
  } else {
    void ctx?.resume();
    if (wantMusic) playTrack();
  }
}

// The game's music: one long track, looped, played straight to the speakers (it has its own reverb).
const TRACK_URL = new URL('./music/the-sleeping-cathedral.mp3', import.meta.url).href;
let track: HTMLAudioElement | null = null;
let wantMusic = false;
let fade = 0;

function playTrack() {
  if (muted || volumes.music === 0) return;
  if (!track) {
    track = new Audio(TRACK_URL);
    track.loop = true;
    track.preload = 'auto';
    track.volume = 0;
  }
  if (!track.paused) return;
  const t = track;
  t.play().then(
    () => {
      // Left the table while the track was starting: it must not play on.
      if (!wantMusic) return t.pause();
      // Fade in over three seconds rather than starting at full volume.
      clearInterval(fade);
      const start = performance.now();
      fade = window.setInterval(() => {
        const k = Math.min(1, (performance.now() - start) / 3000);
        t.volume = volumes.music * k;
        if (k === 1) clearInterval(fade);
      }, 50);
    },
    () => {
      // The browser wants a click or key press first: try again on the next one.
      const retry = () => wantMusic && playTrack();
      window.addEventListener('pointerdown', retry, { once: true });
      window.addEventListener('keydown', retry, { once: true });
    },
  );
}

/** Starts the music, if it is turned up and sound is on. */
export function startMusic() {
  wantMusic = true;
  playTrack();
}

/** Stops the music and rewinds it, for the next game. */
export function stopMusic() {
  wantMusic = false;
  clearInterval(fade);
  if (track) {
    track.pause();
    track.currentTime = 0;
  }
}

// ── Sound effects ───────────────────────────────────────────────────────────
// The recipes and their settings live in sfx.ts; here they are played into the hall.

/** Plays one effect: dry into the hall, with its own share sent into the echo. */
function fire(id: SoundId, extra?: Partial<Preset>) {
  const a = audio();
  if (!a) return;
  const { synth, p } = SOUNDS[id];
  const preset: Preset = extra ? { ...p, ...extra } : p;
  const input = a.ctx.createGain();
  input.connect(a.out);
  if (preset.echo > 0) {
    const send = a.ctx.createGain();
    send.gain.value = preset.echo;
    input.connect(send).connect(a.send);
  }
  synth(a.ctx, input, a.ctx.currentTime + 0.005, preset);
}

/** Bone dice hitting stone, as hard as the dice's physics says. */
export const diceHit = (intensity: number) => fire('dice', { intensity });

/** The bells: a turn, the game opening, the fog's marks, and the two endings. */
export type BellKind = 'turn' | 'start' | 'fogRises' | 'fogClosed' | 'fogEnd' | 'win';
const BELLS: Record<BellKind, SoundId> = {
  turn: 'bellTurn',
  start: 'bellStart',
  fogRises: 'bellFogRises',
  fogClosed: 'bellFogClosed',
  fogEnd: 'bellFogEnd',
  win: 'bellWin',
};
export const bell = (kind: BellKind = 'turn') => fire(BELLS[kind]);

/** The Shade's voice: when it moves, or Hexbinding Ink steals. */
export const whisper = () => fire('whisper');
/** A card slid out of a hand. */
export const flick = () => fire('flick');
/** A piece set down on the board. */
export const thud = () => fire('thud');
/** A scroll cast, a coven power used, an award won. */
export const shimmer = () => fire('shimmer');
/** The Cauldron bubbling, for brewing. */
export const bubble = () => fire('bubble');
/** A potion drunk. */
export const drink = () => fire('drink');
/** Resources gained from a roll. */
export const clink = () => fire('clink');
/** A button pressed. */
export const uiClick = () => fire('click');
/** A creature on the table squashed under a palm: a soft pat, and its squeal. */
export const squeal = (kind: 'rat' | 'beetle') => {
  fire('thud', { vol: 0.022, click: 0.15, f1: 90 });
  fire(kind === 'rat' ? 'squeak' : 'chirp');
};

/** A short sting when a coven joins the table. */
export const covenSting = (coven: 'ashen' | 'drowned' | 'thorn' | 'hollow') => fire(coven);

/** The ambient hum: it plays dry on the music bus and follows the music volume. */
export function toggleDrone(on: boolean) {
  if (!on) {
    drone?.stop();
    drone = null;
    return;
  }
  const a = audio();
  if (!a || drone || !musicBus) return;
  const level = a.ctx.createGain();
  level.gain.value = SFX_LEVEL; // the lab heard it at the hall's level
  level.connect(musicBus);
  drone = { stop: droneSynth(a.ctx, level, a.ctx.currentTime, DRONE) };
}
