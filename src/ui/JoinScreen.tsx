import { useEffect, useState, type ReactNode } from 'react';
import { COVEN_INFO, GAME_TITLE } from '../content';
import { COVENS } from '../engine';
import type { GuestEnd, GuestRoom } from '../net/guest';
import { cleanName, type LobbySeat } from '../net/wire';
import { Backdrop, RidgeProps, TitleLockup } from './title/Backdrop';
import { CovenPuppet } from './title/CovenPuppet';
import { Critters } from './title/Critters';
import { useRoomStatus } from './useRoom';

// The title screen as a friend sees it, having opened a host's link: they give
// a name, are shown to a seat, and wait there until the host starts the game.

// A room's code is set upright in the hint's italics, so that its letters can be told apart.
const code = (text: string) => <b className="room-code">{text}</b>;

const END_TEXT: Record<GuestEnd, (room: string) => ReactNode> = {
  noRoom: (room) => <>No table is open under the code {code(room)}. Your host has to open the room first.</>,
  roomFull: () => 'Too many people are connected to that room already.',
  tableFull: () => 'The game has begun, and every seat at it is taken.',
  shut: () => 'Your host has closed the table.',
};

function hintFor(room: GuestRoom | null, invited: string): ReactNode {
  if (!room) return <>You are invited to table {code(invited)}. Under what name will you sit?</>;
  if (room.phase === 'over' && room.end) return END_TEXT[room.end](invited);
  if (!room.lobby) return 'Looking for the table…';
  if (!room.live) return 'Your host has stepped away. The table is still laid: wait here.';
  const { seats, you, points } = room.lobby;
  if (you === null) return 'Every seat kept for a friend is taken. Your host can set another aside.';
  return `You play ${COVEN_INFO[seats[you].coven].name}, to ${points} points. The game begins when your host starts it.`;
}

/** Who plays a seat, as the line under its name says it. */
function seatNote(seat: LobbySeat, mine: boolean): string {
  if (mine) return 'you';
  if (seat.by === 'host') return 'at the host’s screen';
  if (seat.by === 'bot') return 'a bot';
  return seat.taken ? 'a friend' : 'kept for a friend';
}

export function JoinScreen({
  code: invited,
  room,
  name: savedName,
  onJoin,
  onRename,
  onLeave,
}: {
  code: string;
  /** Null until the guest has given a name. */
  room: GuestRoom | null;
  /** The name this browser sat down under last time. */
  name: string;
  /** Joins the room under a name, or tries again after being turned away. */
  onJoin: (name: string) => void;
  /** Changes the name the table sees, once seated. */
  onRename: (name: string) => void;
  onLeave: () => void;
}) {
  useRoomStatus(room);
  const [name, setName] = useState(savedName);
  const typed = cleanName(name);
  const lobby = room?.phase === 'lobby' ? room.lobby : null;
  const over = room?.phase === 'over';

  // The name the table knows follows the slip once the guest has finished typing it.
  const [sent, setSent] = useState(savedName);
  useEffect(() => {
    if (!lobby || !typed || typed === sent) return;
    const timer = setTimeout(() => {
      setSent(typed);
      onRename(typed);
    }, 700);
    return () => clearTimeout(timer);
  }, [lobby, typed, sent, onRename]);

  const sitDown = () => {
    if (!typed) return;
    setSent(typed);
    onJoin(typed);
  };

  return (
    <div className="title-screen">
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
          {hintFor(room, invited)}
        </p>

        <div className="stage" role="group" aria-label="The table">
          {COVENS.map((coven, i) => {
            const info = COVEN_INFO[coven];
            const index = lobby ? lobby.seats.findIndex((s) => s.coven === coven) : -1;
            const seat = index === -1 ? null : lobby!.seats[index];
            const mine = lobby?.you === index && seat !== null;
            const free = seat !== null && seat.by === 'friend' && !seat.taken;
            const figure = (
              <>
                {seat && <span className="order-seal">{index + 1}</span>}
                <CovenPuppet coven={coven} color={info.color} />
              </>
            );
            return (
              <div key={coven} className={`seat-slot ${seat ? 'in' : ''}`} style={{ ['--c' as string]: info.color, ['--i' as string]: i }}>
                {free ? (
                  <button className="puppet" aria-label={`Sit as ${info.name}`} onClick={() => room?.sit(index)}>
                    {figure}
                  </button>
                ) : (
                  <div className="puppet still">{figure}</div>
                )}
                <div className="plate">
                  {mine ? (
                    <input
                      className="name-slip"
                      value={name}
                      maxLength={16}
                      aria-label="Your name at the table"
                      onChange={(e) => setName(e.target.value)}
                    />
                  ) : seat ? (
                    <span className={`name-slip ${free ? 'awaited' : ''}`}>{free ? 'a free seat' : seat.name}</span>
                  ) : (
                    <span className="name-slip empty" aria-hidden>
                      {info.name}
                    </span>
                  )}
                  <div className={`played-by ${seat ? '' : 'empty'}`} aria-hidden={!seat}>
                    <div>
                      {seat && free && lobby?.you !== null ? (
                        <button onClick={() => room?.sit(index)}>sit here instead</button>
                      ) : (
                        <span className={mine ? 'chosen' : undefined}>{seat ? seatNote(seat, mine) : 'nobody'}</span>
                      )}
                    </div>
                  </div>
                  <h2 className="coven-title">{info.name}</h2>
                </div>
              </div>
            );
          })}
        </div>

        <div className="title-controls">
          {!room && (
            <form
              className="join-name"
              onSubmit={(e) => {
                e.preventDefault();
                sitDown();
              }}
            >
              <input
                className="name-slip"
                value={name}
                maxLength={16}
                autoFocus
                placeholder="your name"
                aria-label="Your name at the table"
                onChange={(e) => setName(e.target.value)}
              />
              <button className="slip-button" disabled={!typed}>
                Sit down
              </button>
            </form>
          )}
          {over && room.end !== 'tableFull' && (
            <button className="slip-button" onClick={sitDown} disabled={!typed}>
              Try again
            </button>
          )}
          <button className="link-button" onClick={onLeave}>
            {room && !over ? 'Leave the table' : 'To the title screen'}
          </button>
        </div>
      </main>
    </div>
  );
}
