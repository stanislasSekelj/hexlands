import { useCallback, useEffect, useRef, useState } from 'react';
import { botDelay } from '../bots';
import { createGame, GAME_LENGTHS, upgradeState, type Action, type GameState } from '../engine';
import { GuestRoom } from '../net/guest';
import { HostRoom, type RoomInfo } from '../net/host';
import { localSession, type Session } from '../net/session';
import { relayOrigin } from '../net/wire';
import { GameScreen } from './GameScreen';
import { guestNote, roomInHash, saveGuestNote, savedRoom, saveRoom } from './invite';
import { JoinScreen } from './JoinScreen';
import { SetupScreen } from './SetupScreen';
import { addMove, continues, recordFile, recordMove, recordText, startRecord, type GameRecord, type Move } from './record';
import { fastBots } from './seats';
import { bell, uiClick } from './sound';
import { useRoomStatus } from './useRoom';

const SAVE_KEY = 'hexlands.save.v1';
const RECORD_KEY = 'hexlands.record.v1';

function loadSave(): GameState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    const s = raw ? (JSON.parse(raw) as GameState) : null;
    return s && s.version === 1 && s.step !== 'gameOver' ? upgradeState(s) : null;
  } catch {
    return null;
  }
}

/** The record kept beside a saved game. If none fits it, a new one that begins where the game stands. */
function loadRecord(s: GameState): GameRecord {
  try {
    const raw = localStorage.getItem(RECORD_KEY);
    const record = raw ? (JSON.parse(raw) as GameRecord) : null;
    if (record && continues(record, s)) return record;
  } catch {
    // Unreadable: begin again below.
  }
  return startRecord(s, false);
}

/** Hands the record to the browser as a file to save. */
function download(record: GameRecord, s: GameState): void {
  const text = recordText(recordFile(record, s, new Date().toISOString()));
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `hexlands-game-${s.seed}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

const inRoom = (s: GameState) => s.players.some((p) => p.controller === 'remote');

export function App() {
  // The game on this screen when it runs here: alone, or as the host of a room.
  const [session, setSession] = useState<Session | null>(null);
  const [gameKey, setGameKey] = useState(0);
  // The room this screen hosts: open from the setup screen on, through the game.
  const [room, setRoom] = useState<HostRoom | null>(null);
  // A friend's room, when the page was opened from their link (…#room=CODE).
  const [invited, setInvited] = useState(roomInHash);
  const [guest, setGuest] = useState<GuestRoom | null>(null);
  useRoomStatus(guest);
  const record = useRef<GameRecord | null>(null);
  const saved = loadSave();

  const save = useCallback((s: GameState, move?: Move) => {
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
    if (!record.current) return;
    if (move) addMove(record.current, move, s);
    try {
      localStorage.setItem(RECORD_KEY, JSON.stringify(record.current));
    } catch {
      // The record is an extra. A full store must not stop the game.
    }
  }, []);
  /** Every move made where the game runs, whoever made it, is saved and written into the record. */
  const applied = useCallback((prev: GameState, action: Action, next: GameState) => save(next, recordMove(prev, action, next)), [save]);

  const show = (s: Session) => {
    setSession(s);
    setGameKey((k) => k + 1);
    bell('start');
  };

  /** Opens a room to host: a new one, or the room a saved game was played in. */
  const openRoom = (from: RoomInfo | null = null) =>
    new HostRoom({ relay: relayOrigin(), onApplied: applied, saved: from, onInfo: saveRoom, pace: (s, bot) => botDelay(s, bot, fastBots()) });

  // Every button pressed anywhere gives a small tap of feedback.
  useEffect(() => {
    const tap = (e: MouseEvent) => {
      const b = (e.target as Element | null)?.closest?.('button');
      if (b && !b.disabled) uiClick();
    };
    document.addEventListener('click', tap, true);
    return () => document.removeEventListener('click', tap, true);
  }, []);

  // ── As a guest ────────────────────────────────────────────────────────────

  useEffect(() => {
    const read = () => setInvited(roomInHash());
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  const join = useCallback(
    (name: string) => {
      if (!invited) return;
      const note = { ...guestNote(), name, room: invited };
      saveGuestNote(note);
      guest?.close();
      setGuest(new GuestRoom({ relay: relayOrigin(), code: invited, token: note.token, name }));
    },
    [invited, guest],
  );

  // A link opened again (a reload, a closed tab) goes straight back to the table.
  const rejoined = useRef<string | null>(null);
  useEffect(() => {
    if (!invited || session || rejoined.current === invited) return;
    rejoined.current = invited;
    const note = guestNote();
    if (note.room === invited && note.name) join(note.name);
  }, [invited, session, join]);

  const rename = useCallback(
    (name: string) => {
      saveGuestNote({ ...guestNote(), name });
      guest?.rename(name);
    },
    [guest],
  );

  const leaveRoom = () => {
    guest?.close();
    setGuest(null);
    saveGuestNote({ ...guestNote(), room: null });
    rejoined.current = null;
    history.replaceState(null, '', location.pathname + location.search);
    setInvited(null);
  };

  // ── Screens ───────────────────────────────────────────────────────────────

  if (session) {
    return (
      <GameScreen
        key={gameKey}
        session={session}
        onExport={(s) => record.current && download(record.current, s)}
        onQuit={() => {
          // A game left before its end stays saved, to be continued. A finished one is cleared away.
          const over = session.state.step === 'gameOver';
          if (room) {
            room.close(over);
            setRoom(null);
          }
          if (over) {
            localStorage.removeItem(SAVE_KEY);
            localStorage.removeItem(RECORD_KEY);
            saveRoom(null);
            record.current = null;
          }
          setSession(null);
        }}
      />
    );
  }

  if (invited) {
    // The host sends the game whole again after a lost connection: the screen starts over from it.
    if (guest?.phase === 'game') return <GameScreen key={`guest-${guest.epoch}`} session={guest} onQuit={leaveRoom} />;
    return <JoinScreen code={invited} room={guest} name={guestNote().name} onJoin={join} onRename={rename} onLeave={leaveRoom} />;
  }

  return (
    <SetupScreen
      room={room}
      onOpenRoom={() => setRoom(openRoom())}
      onContinue={
        saved
          ? () => {
              record.current = loadRecord(saved);
              // A room open for a new game is not the saved game's.
              room?.close(true);
              if (!inRoom(saved)) {
                setRoom(null);
                return show(localSession(saved, applied));
              }
              const again = openRoom(savedRoom());
              again.resume(saved);
              setRoom(again);
              show(again);
            }
          : undefined
      }
      onStart={(r) => {
        const s = createGame({ players: r.players, seed: r.seed, rules: GAME_LENGTHS[r.length] });
        record.current = startRecord(s, true);
        save(s);
        if (inRoom(s)) {
          const table = room ?? openRoom();
          table.begin(s);
          setRoom(table);
          return show(table);
        }
        // Nobody plays from another screen: the room, if one was opened, is not needed.
        room?.close(true);
        setRoom(null);
        saveRoom(null);
        show(localSession(s, applied));
      }}
    />
  );
}
