import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { COVEN_INFO, RESOURCE_INFO } from '../content';
import {
  bagTotal,
  hasAll,
  isBot,
  legalCities,
  legalRoads,
  legalSettlements,
  legalSetupRoads,
  legalSetupSettlements,
  legalShadeHexes,
  RuleError,
  type Action,
  type GameState,
} from '../engine';
import { Board, type BoardTargets } from './Board';
import { Dice3D } from './Dice3D';
import { AbyssFog, BoardSlab } from './table/AbyssFog';
import {
  CauldronDialog,
  ConjurationDialog,
  DiscardDialog,
  EmptyHandDialog,
  GameOverDialog,
  InkDialog,
  OfferDialog,
  OmenDialog,
  OvergrowthDialog,
  PactsDialog,
  SiphonDialog,
  StealDialog,
  TradeDialog,
} from './Dialogs';
import { Ledger, type BuildMode, type Panel } from './ledger/Ledger';
import type { Session } from '../net/session';
import { askedHere, awaited, fastBots as botsAreFast, isHere, offeredHere, setFastBots as rememberFastBots } from './seats';
import { useRoomStatus } from './useRoom';
import { useLocalBots } from './useLocalBots';
import { usePlayback } from './usePlayback';
import { SeatFan } from './table/Cards';
import { CovenHand } from './table/CovenHand';
import { TheftScene } from './table/TheftScene';
import { cardsOnShow } from './theft';
import { TableCritters } from './table/TableCritters';
import { TableSurface } from './table/TableSurface';
import { startMusic, stopMusic, toggleDrone } from './sound';

export function GameScreen({
  session,
  onExport,
  onQuit,
}: {
  /**
   * The game this screen shows and plays into. It may run here, for this
   * screen alone or as the host of a room, or on a friend's computer
   * (src/net/session.ts).
   */
  session: Session;
  /** Saves the record of the game as a file. Offered once the game is over, where a record is kept. */
  onExport?: (s: GameState) => void;
  onQuit: () => void;
}) {
  useRoomStatus(session);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef(0);
  const say = useCallback((text: string) => {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  // The table shows the session's moves one at a time, at a pace a person can follow (usePlayback.ts).
  const { game, roll, rolling, thefts, awake, busy, onDiceSettled, onTheftDone } = usePlayback(session, say);
  const theft = thefts[0] ?? null;
  // What a boiled card becomes is chance: the person who boiled it is told at once, as well as in the chronicle.
  const boiled = game.log[game.log.length - 1];
  const boiledHere = boiled?.kind === 'boil' && isHere(game.players[boiled.player]) ? boiled : null;
  useEffect(() => {
    if (!boiledHere) return;
    const card = RESOURCE_INFO[boiledHere.resource].name;
    say(boiledHere.into === null ? `Your ${card} boiled away.` : `Your ${card} came out as ${RESOURCE_INFO[boiledHere.into].name}.`);
    // Once for each boil: the count of events names it.
  }, [game.logSeq]);

  const [buildMode, setBuildMode] = useState<BuildMode>(null);
  // A game opens on its pacts: each player reads theirs before the first Tower is placed.
  const [panel, setPanel] = useState<Panel>(() => (game.turn === 0 && game.setup.index === 0 && game.players.some((p) => p.pact) ? 'pacts' : null));
  const [fastBots, setFastBots] = useState(botsAreFast);
  // The music plays for as long as the table is on show.
  useEffect(() => {
    startMusic();
    return () => {
      stopMusic();
      toggleDrone(false);
    };
  }, []);

  const s = game;
  const me = s.players[s.currentPlayer];

  const dispatch = useCallback(
    (action: Action) => {
      // Nobody moves while the screen has something still to show: a move would be made against a position not yet seen.
      if (busy) return;
      try {
        // Where the game runs here the move is made at once; a guest's goes to the host, who answers with a position or a refusal.
        session.play(action);
      } catch (e) {
        if (!(e instanceof RuleError)) throw e;
        say(e.message);
      }
    },
    [session, busy, say],
  );

  // The bots wait while the pacts are being read.
  const bot = useLocalBots(session, s, !busy && panel !== 'pacts', fastBots, dispatch);
  // Whoever the game waits for that is not at this screen: a bot, or in a room a person at another.
  const elsewhere = bot ?? awaited(s);

  // In a room each player sits at the near corner of their own screen, the others following round in turn order.
  const nearest = session.kind === 'local' ? 0 : (s.players.find(isHere)?.id ?? 0);
  const seated = [...s.players.slice(nearest), ...s.players.slice(0, nearest)];

  // The number rolled stays marked for the whole turn (the dice are cleared when it ends).
  const rolled = !rolling && s.dice ? s.dice[0] + s.dice[1] : null;
  const highlight = rolled === 7 ? null : rolled;

  // Leave build mode when the step changes.
  useEffect(() => {
    if (s.step !== 'actions') setBuildMode(null);
  }, [s.step]);

  const targets: BoardTargets = useMemo(() => {
    if (rolling || elsewhere) return {};
    switch (s.step) {
      case 'setupSettlement':
        return { vertices: legalSetupSettlements(s) };
      case 'setupRoad':
        return { edges: legalSetupRoads(s) };
      case 'moveShade':
        return { hexes: legalShadeHexes(s) };
      case 'freeRoads':
        return { edges: legalRoads(s, me.id) };
      case 'actions':
        if (buildMode === 'road') return { edges: legalRoads(s, me.id) };
        if (buildMode === 'settlement') return { vertices: legalSettlements(s, me.id) };
        if (buildMode === 'city') return { vertices: legalCities(s, me.id), preview: 'city' };
        return {};
      default:
        return {};
    }
  }, [s, me.id, buildMode, rolling, elsewhere]);

  const onPick = useCallback(
    (kind: 'vertex' | 'edge' | 'hex', id: number) => {
      if (kind === 'hex') return dispatch({ type: 'moveShade', hex: id });
      if (s.step === 'setupSettlement') return dispatch({ type: 'placeSetupSettlement', vertex: id });
      if (s.step === 'setupRoad') return dispatch({ type: 'placeSetupRoad', edge: id });
      if (kind === 'edge') dispatch({ type: 'buildRoad', edge: id });
      else if (buildMode === 'city') dispatch({ type: 'buildCity', vertex: id });
      else dispatch({ type: 'buildSettlement', vertex: id });
      setBuildMode(null);
    },
    [dispatch, s.step, buildMode],
  );

  // A bot answers its own questions, and a friend theirs on their own screen, so those dialogs stay closed here.
  const showDialogs = !rolling && !elsewhere && thefts.length === 0;
  // Of those asked for the same thing at once, the first who is at this screen.
  const discarder = s.step === 'discard' ? askedHere(s, Object.keys(s.pendingDiscards).map(Number)) : null;
  const claimer = s.step === 'overgrowth' ? askedHere(s, s.pendingOvergrowth) : null;
  const offered = !rolling && thefts.length === 0 ? offeredHere(s) : null;
  // A bot's offer for cards the person here does not hold leaves them nothing to decide. Bots offer often, so the screen answers
  // for them, with the answer a bot gives: none to give. The bot then asks for another card, and not for the same one at a better price.
  const cannotTake = offered !== null && !!s.tradeOffer && isBot(s.players[s.tradeOffer.from].controller) && !hasAll(s.players[offered].resources, s.tradeOffer.get);
  useEffect(() => {
    if (cannotTake && offered !== null) dispatch({ type: 'respondTrade', player: offered, accept: false, unable: true });
  }, [cannotTake, offered, dispatch]);

  return (
    <div className="game" style={{ ['--player' as string]: me.color, ['--player-ink' as string]: COVEN_INFO[me.coven].ink }}>
      <TableSurface />
      <main className="board-area">
        <TableCritters session={session} seat={session.kind === 'local' ? null : (s.players.find(isHere)?.id ?? null)} players={s.players} />
        <div className={`seats seats-${s.players.length}`} aria-hidden>
          {seated.map((p) => (
            <div
              key={p.id}
              data-seat={p.id}
              // A hand that is out over the table in a theft scene leaves its seat empty.
              className={`seat ${p.id === s.currentPlayer ? 'active' : ''} ${theft && p.id === (theft.mode === 'draw' ? theft.victim : theft.thief) ? 'away' : ''}`}
              style={{ ['--c' as string]: p.color }}
            >
              <div className="hand-arm">
                <SeatFan count={cardsOnShow(bagTotal(p.resources), p.id, thefts)} />
                <CovenHand coven={p.coven} color={p.color} />
              </div>
              <span className="seat-name">{p.name}</span>
            </div>
          ))}
        </div>
        <div className="board-stack">
          <BoardSlab />
          <AbyssFog doom={s.config.fogClock ? s.fogMarks / s.config.fogTrack : 0} />
          <Board state={s} targets={targets} onPick={onPick} highlightNumber={highlight} awake={awake} />
        </div>
        <Dice3D roll={roll} onSettled={onDiceSettled} />
        {theft && <TheftScene key={theft.key} theft={theft} thief={s.players[theft.thief]} victim={s.players[theft.victim]} onDone={onTheftDone} />}
        {toast && <div className="toast paper" role="status">{toast}</div>}
        {showDialogs && discarder !== null && <DiscardDialog key={discarder} s={s} player={discarder} dispatch={dispatch} />}
        {showDialogs && s.step === 'steal' && <StealDialog s={s} dispatch={dispatch} />}
        {showDialogs && s.step === 'omen' && <OmenDialog s={s} dispatch={dispatch} />}
        {showDialogs && claimer !== null && <OvergrowthDialog s={s} player={claimer} dispatch={dispatch} />}
        {offered !== null && !cannotTake && <OfferDialog key={offered} s={s} player={offered} dispatch={dispatch} />}
        {showDialogs && s.step === 'ink' && <InkDialog s={s} dispatch={dispatch} />}
        {showDialogs && s.step === 'emptyHand' && <EmptyHandDialog s={s} dispatch={dispatch} />}
        {showDialogs && s.step === 'gameOver' && (
          <GameOverDialog
            s={s}
            onExport={onExport && (() => onExport(s))}
            onNewGame={onQuit}
            closeLabel={session.kind === 'guest' ? 'Leave the table' : 'New game'}
          />
        )}
        {panel === 'trade' && <TradeDialog s={s} dispatch={dispatch} onClose={() => setPanel(null)} />}
        {panel === 'conjuration' && <ConjurationDialog dispatch={dispatch} onClose={() => setPanel(null)} />}
        {panel === 'siphon' && <SiphonDialog dispatch={dispatch} onClose={() => setPanel(null)} />}
        {panel === 'cauldron' && <CauldronDialog s={s} dispatch={dispatch} onClose={() => setPanel(null)} />}
        {panel === 'pacts' && <PactsDialog s={s} onClose={() => setPanel(null)} />}
      </main>

      <Ledger
        session={session}
        s={s}
        thefts={thefts}
        rolling={rolling}
        elsewhere={elsewhere}
        buildMode={buildMode}
        onBuild={(mode) => setBuildMode((m) => (m === mode ? null : mode))}
        onPanel={setPanel}
        dispatch={dispatch}
        fastBots={fastBots}
        onFastBots={(fast) => {
          rememberFastBots(fast);
          setFastBots(fast);
        }}
        onQuit={onQuit}
      />
    </div>
  );
}
