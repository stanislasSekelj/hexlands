import { useEffect, useState } from 'react';
import { CONTROLLER_INFO, COVEN_INFO, GAME_TITLE, RULES_URL } from '../content';
import { BOT_LEVELS, COVENS, GAME_LENGTHS, isBot, type Controller, type CovenId, type GameLength } from '../engine';
import type { HostRoom, TableSeat } from '../net/host';
import { copyText, inviteLink, inviteOrigins } from './invite';
import { covenSting, thud } from './sound';
import { Backdrop, RidgeProps, TitleLockup } from './title/Backdrop';
import { CovenPuppet } from './title/CovenPuppet';
import { Critters } from './title/Critters';
import { useRoomStatus } from './useRoom';

export interface SetupResult {
  players: { name: string; color: string; coven: CovenId; controller: Controller }[];
  seed?: number;
  length: GameLength;
}

const LENGTHS: GameLength[] = ['short', 'standard', 'long'];
const LENGTH_KEY = 'hexlands.length';

function savedLength(): GameLength {
  const v = localStorage.getItem(LENGTH_KEY);
  return v === 'short' || v === 'long' ? v : 'standard';
}

// Who can play a seat: a person at this screen, a friend at their own (in a
// room, see src/net), or a bot. A bot level joins BOT_LEVELS when it is built.
const PEOPLE: Controller[] = ['person', 'remote'];
const CONTROLLERS: Controller[] = [...PEOPLE, ...BOT_LEVELS];
const PLAYED_BY_KEY = 'hexlands.playedBy';

/** Who played each coven last time; a person where nothing valid is remembered. */
function savedPlayedBy(): Record<CovenId, Controller> {
  let saved: Partial<Record<CovenId, unknown>> = {};
  try {
    saved = JSON.parse(localStorage.getItem(PLAYED_BY_KEY) ?? '{}') ?? {};
  } catch {
    // An unreadable note is the same as none.
  }
  const of = (coven: CovenId): Controller => CONTROLLERS.find((c) => c === saved[coven]) ?? 'person';
  return { ashen: of('ashen'), drowned: of('drowned'), thorn: of('thorn'), hollow: of('hollow') };
}

// Plain names from old parish registers, not the usual fantasy-novel set.
const DEFAULT_NAMES: Record<CovenId, string> = {
  ashen: 'Grizel',
  drowned: 'Jory',
  thorn: 'Absalom',
  hollow: 'Temperance',
};

function hintFor(n: number): string {
  if (n === 0) return 'Choose two to four covens. They take turns in the order you pick them, and each is dealt a pact in secret as the game begins.';
  if (n === 1) return 'Pick at least one more coven to play.';
  if (n === 4) return 'All four covens are at the table.';
  return 'Ready to start, or add another coven.';
}

/** The hint while seats are set aside for friends: what the table is waiting for. */
function roomHint(open: boolean, live: boolean, waiting: number): string {
  if (!open) return 'A friend plays from their own screen. Open the room to get a link to send them.';
  if (!live) return 'Opening the room…';
  if (waiting === 0) return 'Everyone has sat down. Start when you are ready.';
  return `Waiting for ${waiting === 1 ? 'a friend' : `${waiting} friends`} to sit down. Send them the link below.`;
}

/**
 * The link to send, on a slip above the controls. A computer can have several
 * addresses on a network, not all of which a friend can reach, so the others
 * can be tried.
 */
function Invitation({ room }: { room: HostRoom }) {
  const [origins, setOrigins] = useState<string[]>([]);
  const [which, setWhich] = useState(0);
  const [copied, setCopied] = useState(false);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    let gone = false;
    void inviteOrigins().then((found) => !gone && setOrigins(found));
    return () => {
      gone = true;
    };
  }, []);
  // A room that has not opened after a few seconds has no server to open on.
  useEffect(() => {
    if (room.live) return setSlow(false);
    const timer = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(timer);
  }, [room.live]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2200);
    return () => clearTimeout(timer);
  }, [copied]);

  if (!room.live || origins.length === 0) {
    return (
      <p className="invitation" role="status">
        {slow ? 'The room server does not answer. Rooms need the game started with “npm run host”, or served from its Cloudflare worker.' : 'Opening the room…'}
      </p>
    );
  }
  const link = inviteLink(origins[which % origins.length], room.code);
  return (
    <p className="invitation">
      Friends join at
      <span className="invitation-link">{link.replace(/^https?:\/\//, '')}</span>
      <button className="link-button" onClick={() => void copyText(link).then(setCopied)}>
        {copied ? 'copied' : 'copy the link'}
      </button>
      {origins.length > 1 && (
        <button
          className="link-button"
          title="This computer has more than one address on the network. If the link does not open for a friend, try the next one."
          onClick={() => setWhich(which + 1)}
        >
          try another address
        </button>
      )}
    </p>
  );
}

export function SetupScreen({
  onStart,
  onContinue,
  room,
  onOpenRoom,
}: {
  onStart: (r: SetupResult) => void;
  onContinue?: () => void;
  /** The room friends join, once the host has opened it. */
  room: HostRoom | null;
  onOpenRoom: () => void;
}) {
  useRoomStatus(room);
  const [chosen, setChosen] = useState<CovenId[]>([]);
  const [names, setNames] = useState(DEFAULT_NAMES);
  const [seed, setSeed] = useState('');
  const [yanked, setYanked] = useState<CovenId | null>(null);
  const [length, setLength] = useState<GameLength>(savedLength);
  const [playedBy, setPlayedBy] = useState(savedPlayedBy);

  const pickPlayedBy = (coven: CovenId, controller: Controller) => {
    const next = { ...playedBy, [coven]: controller };
    setPlayedBy(next);
    localStorage.setItem(PLAYED_BY_KEY, JSON.stringify(next));
  };

  const pickLength = (l: GameLength) => {
    setLength(l);
    localStorage.setItem(LENGTH_KEY, l);
  };

  const toggle = (coven: CovenId) => {
    if (chosen.includes(coven)) {
      setChosen(chosen.filter((c) => c !== coven));
      thud();
    } else {
      setChosen([...chosen, coven]);
      setYanked(coven);
      covenSting(coven);
    }
  };

  const shuffleOrder = () => {
    const next = [...chosen];
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    setChosen(next);
  };

  // The table as the room is told it. A friend brings their own name.
  const table: TableSeat[] = chosen.map((coven) => ({
    coven,
    name: names[coven].trim() || DEFAULT_NAMES[coven],
    by: playedBy[coven] === 'remote' ? 'friend' : isBot(playedBy[coven]) ? 'bot' : 'host',
  }));
  const points = GAME_LENGTHS[length].victoryPointsToWin;
  const tableKey = JSON.stringify(table);
  useEffect(() => {
    room?.setTable(table, points);
    // `table` is rebuilt on every render; its text says when it has changed.
  }, [room, tableKey, points]);

  /** The friend who has sat down at a coven's seat, if any. */
  const friendAt = (coven: CovenId) => room?.seats.find((s) => s.coven === coven && s.by === 'friend' && s.taken) ?? null;
  const friends = chosen.filter((coven) => playedBy[coven] === 'remote');
  const waiting = friends.filter((coven) => !friendAt(coven)).length;
  const needsRoom = friends.length > 0 && !room;

  const start = () =>
    onStart({
      players: table.map((seat) => ({
        name: friendAt(seat.coven)?.name ?? seat.name,
        color: COVEN_INFO[seat.coven].color,
        coven: seat.coven,
        controller: playedBy[seat.coven],
      })),
      seed: seed ? Number(seed) : undefined,
      length,
    });

  return (
    <div className={`title-screen ${room ? 'room-open' : ''}`}>
      <Backdrop />
      <div className="far-ridge" aria-hidden>
        <RidgeProps />
        <Critters max={4} every={[3, 8]} />
      </div>
      <div className="near-ground" aria-hidden />

      <main className="title-content">
        <h1 className="sr-only">{GAME_TITLE}</h1>
        <TitleLockup title={GAME_TITLE} />
        <p className="title-hint" aria-live="polite">
          {friends.length > 0 && chosen.length >= 2 ? roomHint(!!room, !!room?.live, waiting) : hintFor(chosen.length)}
        </p>

        <div className="stage" role="group" aria-label="Covens">
          {COVENS.map((coven, i) => {
            const info = COVEN_INFO[coven];
            const seat = chosen.indexOf(coven);
            const isIn = seat !== -1;
            return (
              <div
                key={coven}
                className={`seat-slot ${isIn ? 'in' : ''}`}
                style={{ ['--c' as string]: info.color, ['--i' as string]: i }}
              >
                <button
                  className={`puppet ${yanked === coven ? 'yank' : ''}`}
                  aria-pressed={isIn}
                  aria-label={`${info.name}${isIn ? `, plays ${seat + 1}` : ''}`}
                  onClick={() => toggle(coven)}
                  onAnimationEnd={(e) => e.animationName === 'yank' && setYanked(null)}
                >
                  {isIn && <span className="order-seal">{seat + 1}</span>}
                  <CovenPuppet coven={coven} color={info.color} />
                </button>
                <div className="plate">
                  {isIn && playedBy[coven] === 'remote' ? (
                    // A friend's seat carries the name they sit down under.
                    <span className={`name-slip ${friendAt(coven) ? '' : 'awaited'}`}>{friendAt(coven)?.name ?? 'a friend'}</span>
                  ) : isIn ? (
                    <input
                      className="name-slip"
                      value={names[coven]}
                      maxLength={16}
                      aria-label={`Player name for ${info.name}`}
                      onChange={(e) => setNames({ ...names, [coven]: e.target.value })}
                    />
                  ) : (
                    <span className="name-slip empty" aria-hidden>
                      {DEFAULT_NAMES[coven]}
                    </span>
                  )}
                  <div className={`played-by ${isIn ? '' : 'empty'}`} role="radiogroup" aria-label={`Who plays ${info.name}`} aria-hidden={!isIn}>
                    {/* Two lines of one sentence: "played by a person, a friend", "or a bot: easy, medium, hard". */}
                    {[PEOPLE, BOT_LEVELS].map((row, i) => (
                      <div key={i}>
                        {i === 0 ? 'played by' : 'or a bot:'}
                        {row.map((c) => (
                          <button
                            key={c}
                            role="radio"
                            aria-checked={playedBy[coven] === c}
                            aria-label={CONTROLLER_INFO[c].name}
                            className={playedBy[coven] === c ? 'chosen' : undefined}
                            tabIndex={isIn ? undefined : -1}
                            onClick={() => pickPlayedBy(coven, c)}
                          >
                            {CONTROLLER_INFO[c].level ?? CONTROLLER_INFO[c].name}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                  <h2 className="coven-title">{info.name}</h2>
                </div>
              </div>
            );
          })}
        </div>

        <div className="title-controls">
          {room && <Invitation room={room} />}
          {onContinue && (
            <button className="link-button" onClick={onContinue}>
              Continue last game
            </button>
          )}
          {chosen.length >= 2 && (
            <button className="link-button" onClick={shuffleOrder}>
              Shuffle turn order
            </button>
          )}
          <a className="link-button" href={RULES_URL} target="_blank" rel="noopener">
            The rules
          </a>
          <div className="length-choice" role="radiogroup" aria-label="Points to win">
            Play to
            {LENGTHS.map((l) => (
              <button
                key={l}
                role="radio"
                aria-checked={length === l}
                className={length === l ? 'chosen' : undefined}
                title={`The fog closes after ${GAME_LENGTHS[l].fogTrack} Wild Surges`}
                onClick={() => pickLength(l)}
              >
                {GAME_LENGTHS[l].victoryPointsToWin}
              </button>
            ))}
            points
          </div>
          <label className="seed-field">
            Board seed
            <input value={seed} inputMode="numeric" placeholder="random" onChange={(e) => setSeed(e.target.value.replace(/\D/g, ''))} />
          </label>
          {needsRoom ? (
            <button className="slip-button" disabled={chosen.length < 2} onClick={onOpenRoom}>
              Open the room
            </button>
          ) : (
            <button className="slip-button" disabled={chosen.length < 2 || waiting > 0} onClick={start}>
              Start the game
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
