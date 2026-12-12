import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameEvent, GameState } from '../engine';
import type { Session } from '../net/session';
import { LEAVE_MS, rollSettled, wakeFromSave, wakeTiles, type Awake } from './board/awake';
import type { DiceRoll } from './Dice3D';
import { bell, bubble, clink, drink, shimmer, thud, whisper } from './sound';
import { theftsIn, type Theft } from './theft';

// In a tab nobody is looking at nothing is drawn, so the dice never land. After this long the roll is shown anyway.
const DICE_GIVE_UP_MS = 7000;
// More positions than this waiting to be shown means the screen was left behind (a tab in the background): it skips to the last.
const BACKLOG = 8;

function playSounds(events: GameEvent[]) {
  const kinds = new Set(events.map((e) => e.kind));
  if (kinds.has('win')) return bell('win');
  if (kinds.has('fogEnd')) return bell('fogEnd');
  if (kinds.has('fogClosed')) bell('fogClosed');
  else if (kinds.has('fogRises')) bell('fogRises');
  if (kinds.has('shadeMoved') || kinds.has('inkTheft') || kinds.has('inkTheftUnseen')) whisper();
  if (kinds.has('build')) thud();
  if (kinds.has('brew')) bubble();
  if (kinds.has('drink')) drink();
  if (kinds.has('playDev') || kinds.has('power') || kinds.has('award')) shimmer();
  if (events.some((e) => (e.kind === 'produce' && e.gains.length > 0) || e.kind === 'setupResources')) clink();
  if (kinds.has('turnStart')) bell('turn');
}

/**
 * Plays the session's positions onto the screen at a pace a person can follow.
 *
 * The session moves on at once; the table should not. A roll waits for its
 * dice to land, a theft for its scene to play out, and each position brings
 * its sounds and wakes the tiles its roll pays. So the position on show trails
 * the session's, and while it does (`busy`) nobody here should move: a move
 * would be made against a position the player has not yet seen.
 *
 * `onRefused` hears the host turn down a move sent from this screen.
 */
export function usePlayback(session: Session, onRefused: (why: string) => void) {
  // The position on show. It trails the session's by the moves in `inbox`, and by a roll whose dice are still falling.
  const [game, setGame] = useState(() => session.state);
  const [inbox, setInbox] = useState<GameState[]>([]);
  const [pending, setPending] = useState<GameState | null>(null); // waiting for the dice to land
  const [roll, setRoll] = useState<DiceRoll | null>(null);

  // Thefts waiting to be played out over the table, the first one playing.
  const [thefts, setThefts] = useState<Theft[]>([]);
  const theftKey = useRef(0);

  // Tiles the roll woke stay at work until the turn ends.
  const [awake, setAwake] = useState<Awake | null>(() => wakeFromSave(session.state));
  const awakeTimer = useRef(0);
  useEffect(() => () => clearTimeout(awakeTimer.current), []);

  /** Puts a new position on show: its sounds, the tiles it wakes, the thefts it plays out. */
  const show = useCallback((prev: GameState, next: GameState) => {
    const fresh = next.log.slice(Math.max(0, next.log.length - (next.logSeq - prev.logSeq)));
    playSounds(fresh);
    // A roll that stands wakes its tiles (after an Omen, only the roll that was kept).
    if (rollSettled(prev, next)) {
      clearTimeout(awakeTimer.current);
      setAwake(wakeTiles(next, fresh));
    } else if (next.turn !== prev.turn) {
      // The turn is over: send the minions home, then let the tiles sleep.
      setAwake((a) => a && { ...a, leaving: true });
      clearTimeout(awakeTimer.current);
      awakeTimer.current = window.setTimeout(() => setAwake(null), LEAVE_MS);
    }
    const scenes = theftsIn(next, fresh);
    if (scenes.length > 0) setThefts((q) => [...q, ...scenes.map((t) => ({ ...t, key: ++theftKey.current }))]);
    setGame(next);
  }, []);

  // Every move made, here or at another screen, arrives as a new position.
  useEffect(() => session.listen({ position: (next) => setInbox((q) => [...q, next]), refused: onRefused }), [session, onRefused]);

  // They are shown one at a time, in order: a roll waits for its dice, a theft for its scene.
  useEffect(() => {
    if (pending || thefts.length > 0 || inbox.length === 0) return;
    if (inbox.length > BACKLOG) {
      const last = inbox[inbox.length - 1];
      clearTimeout(awakeTimer.current);
      setAwake(wakeFromSave(last));
      setGame(last);
      setInbox([]);
      return;
    }
    const next = inbox[0];
    setInbox((q) => q.slice(1));
    if (next.rollCount > game.rollCount && next.dice) {
      setPending(next);
      setRoll({ key: next.rollCount, values: next.dice });
    } else {
      show(game, next);
    }
  }, [inbox, pending, thefts.length, game, show]);

  const onDiceSettled = useCallback(() => {
    if (!pending) return;
    show(game, pending);
    setPending(null);
  }, [pending, game, show]);
  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(onDiceSettled, DICE_GIVE_UP_MS);
    return () => clearTimeout(timer);
  }, [pending, onDiceSettled]);

  const onTheftDone = useCallback(() => setThefts((q) => q.slice(1)), []);

  return {
    /** The position on show. */
    game,
    /** The roll the dice are showing, for Dice3D. */
    roll,
    /** True while the dice of a roll are still falling. */
    rolling: pending !== null,
    /** Thefts still to be played out; the first is playing. */
    thefts,
    /** The tiles a roll has woken, if any. */
    awake,
    /** True while the screen has something still to show: falling dice, a theft, moves not yet drawn. */
    busy: pending !== null || thefts.length > 0 || inbox.length > 0,
    onDiceSettled,
    onTheftDone,
  };
}
