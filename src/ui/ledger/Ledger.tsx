import { useEffect, useMemo, useState } from 'react';
import { AWARD_INFO, CONTROLLER_INFO, COVEN_INFO, DEV_INFO, PACT_INFO, PIECE_INFO, POTION_INFO, RESOURCE_INFO, RULES_URL, STEP_HINT } from '../../content';
import {
  bagTotal,
  canAfford,
  canBuyScroll,
  cannotBoil,
  cannotDrink,
  canPlayDev,
  costOf,
  emptyHandPays,
  mayBuyScrolls,
  pointsToWin,
  isBot,
  isPlayable,
  pactRules,
  pactsSealed,
  RESOURCES,
  victoryPoints,
  type Action,
  type DevCardType,
  type GameState,
  type Player,
} from '../../engine';
import type { Session } from '../../net/session';
import { copyText, inviteLink, inviteOrigins } from '../invite';
import { Cost, ResourceIcon } from '../ResourceIcon';
import { formatEvent } from '../format';
import { handOnShow, isHere, pactOnShow } from '../seats';
import { STAT_TITLES, StatGlyph, type Stat } from '../StatIcon';
import { isMuted, setMuted, toggleDrone } from '../sound';
import { cardsOnShow, resourcesOnShow, type Theft } from '../theft';
import { CovenSeal } from './CovenSeal';
import { FogTally } from './FogTally';
import { Manicule, ToolIcon } from './InkIcons';
import { PotionVial } from './PotionVial';
import { SoundSettings } from './SoundSettings';

export type BuildMode = 'road' | 'settlement' | 'city' | null;
export type Panel = 'trade' | 'conjuration' | 'siphon' | 'cauldron' | 'pacts' | null;

const LEAVE_TEXT: Record<Session['kind'], string> = {
  local: 'Leave this game? It will stay saved.',
  host: 'Leave the table? Your friends will wait where they are, and the game stays saved: “Continue last game” opens it for them again.',
  guest: 'Leave the table? The same link brings you back to your seat.',
};

/** "Jory", "Jory and Absalom", "Jory, Absalom and Grizel". */
function listNames(names: string[]): string {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * The sheet beside the table: whose turn it is and what they may do, the hand
 * of the player at this screen, the scores, and what has happened. It reads
 * the position on show, not the session's, so it never runs ahead of the board.
 */
export function Ledger({
  session,
  s,
  thefts,
  rolling,
  elsewhere,
  buildMode,
  onBuild,
  onPanel,
  dispatch,
  fastBots,
  onFastBots,
  onQuit,
}: {
  session: Session;
  /** The position on show. */
  s: GameState;
  /** Thefts still to be played out: a card on its way has not left its hand yet. */
  thefts: Theft[];
  /** True while the dice of a roll are still falling. */
  rolling: boolean;
  /** Whoever the game waits for that is not at this screen, if anyone. */
  elsewhere: Player | null;
  buildMode: BuildMode;
  onBuild: (mode: BuildMode) => void;
  onPanel: (panel: Panel) => void;
  dispatch: (action: Action) => void;
  fastBots: boolean;
  onFastBots: (fast: boolean) => void;
  onQuit: () => void;
}) {
  const [muted, setMutedState] = useState(isMuted());
  const [droneOn, setDroneOn] = useState(false);
  const [soundOpen, setSoundOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2200);
    return () => clearTimeout(timer);
  }, [copied]);

  const me = s.players[s.currentPlayer];
  const myTurn = isHere(me);
  const viewer = handOnShow(s);
  // The viewer's cards as the table shows them: a theft still playing out has not moved its card yet.
  const held = viewer && resourcesOnShow(viewer.resources, viewer.id, thefts);
  // The pace of the bots is set where they are moved, which is not a guest's screen.
  const hasBots = session.kind !== 'guest' && s.players.some((p) => isBot(p.controller));

  const playScroll = (type: DevCardType) => {
    if (type === 'banish') dispatch({ type: 'playBanish' });
    else if (type === 'leyWeaving') dispatch({ type: 'playLeyWeaving' });
    else if (type === 'conjuration') onPanel('conjuration');
    else if (type === 'siphon') onPanel('siphon');
  };

  // Group the scrolls on show by type.
  const scrolls = useMemo(() => {
    const m = new Map<DevCardType, { total: number; playable: number }>();
    for (const c of viewer?.devCards ?? []) {
      const e = m.get(c.type) ?? { total: 0, playable: 0 };
      e.total++;
      if (isPlayable(s, c)) e.playable++;
      m.set(c.type, e);
    }
    return [...m.entries()];
  }, [viewer?.devCards, s]);

  const coven = COVEN_INFO[me.coven];
  /** The price list as the player to move reads it: a pact can change what they pay. */
  const priceOf = (item: 'road' | 'settlement' | 'city' | 'devCard') => costOf(s, me.id, item);
  const STATS: Stat[] = s.config.potions
    ? ['points', 'cards', 'scrolls', 'potions', 'banishes', 'ley']
    : ['points', 'cards', 'scrolls', 'banishes', 'ley'];
  const hint = elsewhere
    ? isBot(elsewhere.controller)
      ? `${elsewhere.name} is thinking…`
      : `Waiting for ${elsewhere.name}.`
    : s.step === 'moveShade' && s.shadeQuiet
      ? `${POTION_INFO.graveSalt.name}: move the Shade. Nobody is robbed.`
      : STEP_HINT[s.step];

  // What there is to say about the room: nothing while all is well.
  const awayNames = session.away.filter((id) => !isHere(s.players[id])).map((id) => s.players[id].name);
  const roomNote = session.lost
    ? 'This game is now open in another tab or window. This one has stopped.'
    : !session.live && session.kind === 'host'
      ? 'The room cannot be reached. Trying again…'
      : !session.live && session.kind === 'guest'
        ? 'The host cannot be reached. The game goes on when they are back.'
        : awayNames.length > 0
          ? `${listNames(awayNames)} ${awayNames.length === 1 ? 'is' : 'are'} away.`
          : null;
  const copyInvite = async () => {
    if (!session.code) return;
    const [origin] = await inviteOrigins();
    setCopied(await copyText(inviteLink(origin, session.code)));
  };

  return (
    <aside className="ledger-wrap">
      <div className="ledger paper">
        <div className="ledger-top">
          <span className="folio">
            {s.turn === 0 ? 'Setting up' : `Turn ${s.turn}`}
            {s.config.fogClock && s.turn > 0 && (
              <span
                className="fog-count"
                title={`Every rolled 7 adds a mark. At ${s.config.fogTrack} the fog closes: the round plays out and the highest score wins.`}
              >
                <span className="sr-only">
                  Fog track: {s.fogMarks} of {s.config.fogTrack}.
                </span>
                <span aria-hidden>Fog</span>
                <FogTally marks={s.fogMarks} of={s.config.fogTrack} />
              </span>
            )}
          </span>
          <div className="tools">
            <button
              className="tool"
              aria-expanded={soundOpen}
              aria-label="Sound settings"
              title="Music and effects volume"
              onClick={() => setSoundOpen(!soundOpen)}
            >
              <ToolIcon tool="sound" />
            </button>
            <button
              className="tool"
              aria-pressed={!muted}
              aria-label="Sound"
              title={muted ? 'Turn sound on' : 'Turn sound off'}
              onClick={() => {
                setMuted(!muted);
                setMutedState(!muted);
                if (!muted) setDroneOn(false);
              }}
            >
              <ToolIcon tool={muted ? 'bellOff' : 'bell'} />
            </button>
            {hasBots && (
              <button
                className="tool"
                aria-pressed={fastBots}
                aria-label="Fast bots"
                title={fastBots ? 'Let the bots take their time' : 'Make the bots play fast'}
                onClick={() => onFastBots(!fastBots)}
              >
                <ToolIcon tool={fastBots ? 'paceFast' : 'pace'} />
              </button>
            )}
            <a className="tool" href={RULES_URL} target="_blank" rel="noopener" aria-label="The rules, in a new tab" title="The book of rules (opens in a new tab)">
              <ToolIcon tool="rules" />
            </a>
            <button className="tool" aria-label="Leave the table" title="Leave the table" onClick={() => confirm(LEAVE_TEXT[session.kind]) && onQuit()}>
              <ToolIcon tool="leave" />
            </button>
          </div>
        </div>

        {soundOpen && (
          <SoundSettings
            muted={muted}
            droneOn={droneOn}
            onDrone={(on) => {
              toggleDrone(on);
              setDroneOn(on);
            }}
          />
        )}

        {(session.kind === 'host' || roomNote) && (
          <p className="room-line" role="status">
            {session.kind === 'host' && (
              <>
                Room{' '}
                <button title="Copy the link your friends join by" onClick={copyInvite}>
                  {session.code}
                </button>
                {copied ? ', link copied. ' : '. '}
              </>
            )}
            {roomNote}
          </p>
        )}

        <section className="turn-head">
          <CovenSeal coven={me.coven} size={54} />
          <div className="turn-who">
            <h2 style={{ color: coven.ink }}>{me.name}’s turn</h2>
            <div className="turn-coven">
              {coven.name}
              {!myTurn && `, played by ${CONTROLLER_INFO[me.controller].name}`}
            </div>
          </div>
          <div className="turn-points" title={myTurn ? 'Your points, counting hidden relics' : 'Points on the table'}>
            <b>{victoryPoints(s, me.id, myTurn)}</b>
            {/* A pact can ask its holder for more: said only where their pact may be read. */}
            <span>of {pactOnShow(s, me) ? pointsToWin(s, me.id) : s.config.victoryPointsToWin}</span>
          </div>
        </section>
        {s.lastTurnOf !== null && s.step !== 'gameOver' && (
          <p className="fog-closed">
            The fog has closed.{' '}
            {s.lastTurnOf === me.id ? 'This is the last turn.' : `${s.players[s.lastTurnOf].name} has the last turn.`}
          </p>
        )}
        <p className="hint">{rolling ? 'The bones are falling…' : hint}</p>

        {myTurn && s.step === 'roll' && (
          <div className="ledger-actions">
            <button className="primary big" disabled={rolling} onClick={() => dispatch({ type: 'rollDice' })}>
              Cast the dice
            </button>
            {canPlayDev(s, 'banish') && (
              <button onClick={() => dispatch({ type: 'playBanish' })}>Cast a {DEV_INFO.banish.name} first</button>
            )}
          </div>
        )}

        {myTurn && s.step === 'freeRoads' && (
          <p className="hint">
            {s.freeRoadsLeft} free {PIECE_INFO.road.name}
            {s.freeRoadsLeft === 1 ? '' : 's'} left to weave.
          </p>
        )}

        {myTurn && s.step === 'actions' && (
          <>
            <div className="price-list" role="group" aria-label="Build">
              {(['road', 'settlement', 'city'] as const).map((piece) => (
                <button
                  key={piece}
                  className={`price-row ${buildMode === piece ? 'selected' : ''}`}
                  aria-pressed={buildMode === piece}
                  disabled={!canAfford(s, me.id, piece)}
                  onClick={() => onBuild(piece)}
                >
                  <span className="price-name">{PIECE_INFO[piece].name}</span>
                  <span className="leader" />
                  <Cost cost={priceOf(piece)} />
                </button>
              ))}
              <button
                className="price-row"
                disabled={!canBuyScroll(s, me.id)}
                title={mayBuyScrolls(s, me.id) ? undefined : 'Your pact closed the scrolls to you when you brewed your first potion'}
                onClick={() => dispatch({ type: 'buyDevCard' })}
              >
                <span className="price-name">
                  {PIECE_INFO.devCard.name} <span className="faded">({mayBuyScrolls(s, me.id) ? `${s.devDeck.length} left` : 'closed by your pact'})</span>
                </span>
                <span className="leader" />
                <Cost cost={priceOf('devCard')} />
              </button>
              {s.config.potions && (
                <button className="price-row" onClick={() => onPanel('cauldron')}>
                  <span className="price-name">
                    Brew a potion{' '}
                    <span className="faded">
                      ({me.potions.length} of {s.config.potionHoldLimit} held)
                    </span>
                  </span>
                  <span className="leader" />
                  <span className="cost">
                    {(Object.keys(POTION_INFO) as (keyof typeof POTION_INFO)[]).map((p) => (
                      <PotionVial key={p} potion={p} size={17} />
                    ))}
                  </span>
                </button>
              )}
              {/* A pact that boils cards does it at the Cauldron, with or without potions in the game. */}
              {pactRules(s, me.id).boil && (
                <button className="price-row" disabled={cannotBoil(s) !== null} title={cannotBoil(s) ?? undefined} onClick={() => onPanel('cauldron')}>
                  <span className="price-name">
                    Boil a card <span className="faded">({pactRules(s, me.id).boil!.every === 2 ? 'every second turn' : 'every few turns'})</span>
                  </span>
                  <span className="leader" />
                  <span className="cost faded">1 card</span>
                </button>
              )}
            </div>
            <div className="ledger-actions">
              <button onClick={() => onPanel('trade')}>{s.tradeOffer ? 'Bargain (offer open)' : 'Bargain'}</button>
              <button className="primary" onClick={() => dispatch({ type: 'endTurn' })}>
                {emptyHandPays(s, me.id) ? 'End turn, and take a card' : 'End turn'}
              </button>
            </div>
          </>
        )}

        {viewer && (
          <section className="holdings">
            <h3>{viewer.name} holds</h3>
            <ul className="hand-line">
              {RESOURCES.map((r) => (
                <li key={r} className={held![r] === 0 ? 'none' : ''} title={RESOURCE_INFO[r].name}>
                  <ResourceIcon r={r} size={22} ink />
                  <span>{held![r]}</span>
                </li>
              ))}
            </ul>
            {scrolls.length > 0 && (
              <ul className="scroll-list">
                {scrolls.map(([type, { total, playable }]) => (
                  <li key={type} title={DEV_INFO[type].text}>
                    <span className="qty">{total}</span>
                    <span className="scroll-name">{DEV_INFO[type].name}</span>
                    {type === 'relic' ? (
                      <span className="faded">hidden point</span>
                    ) : (
                      myTurn && (
                        <button disabled={playable === 0 || !canPlayDev(s, type) || rolling} onClick={() => playScroll(type)}>
                          cast
                        </button>
                      )
                    )}
                  </li>
                ))}
              </ul>
            )}
            {viewer.potions.length > 0 && (
              <ul className="scroll-list potion-list">
                {viewer.potions.map((p, i) => {
                  // Scrolls and potions can only be used on one's own turn.
                  const why = myTurn ? cannotDrink(s, p) : null;
                  return (
                    <li key={`${p}-${i}`} title={POTION_INFO[p].text}>
                      <PotionVial potion={p} size={22} />
                      <span className="scroll-name">{POTION_INFO[p].name}</span>
                      {myTurn && (
                        <button disabled={why !== null || rolling} title={why ?? undefined} onClick={() => dispatch({ type: 'drinkPotion', potion: p })}>
                          drink
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {(viewer.warded || (myTurn && s.gallActive)) && (
              <p className="effects">
                {viewer.warded && 'Warded: nothing can be taken from you until your next turn. '}
                {myTurn && s.gallActive && `${POTION_INFO.ravensGall.name}: bank trades are ${s.config.gallRatio}:1 until you end your turn.`}
              </p>
            )}
            {viewer.pact && (
              <p className="power">
                <b style={{ color: COVEN_INFO[viewer.coven].ink }}>{PACT_INFO[viewer.pact].name}.</b> {PACT_INFO[viewer.pact].text}
                {pactRules(s, viewer.id).rerolls !== undefined && (
                  <span className="faded">
                    {' '}
                    {viewer.omensLeft === 0 ? 'No omens left.' : viewer.omensLeft === 1 ? 'One omen left.' : `${viewer.omensLeft} omens left.`}
                  </span>
                )}
              </p>
            )}
          </section>
        )}

        <section>
          <h3>Players</h3>
          <table className="scoresheet">
            <thead>
              <tr>
                <th className="hand-col">
                  <span className="sr-only">Whose turn</span>
                </th>
                <th className="who">
                  <span className="sr-only">Player</span>
                </th>
                {STATS.map((st) => (
                  <th key={st} title={STAT_TITLES[st]}>
                    <StatGlyph stat={st} />
                    <span className="sr-only">{STAT_TITLES[st]}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.players.map((p) => {
                const values: Record<Stat, number> = {
                  points: victoryPoints(s, p.id, false),
                  cards: cardsOnShow(bagTotal(p.resources), p.id, thefts),
                  scrolls: p.devCards.length,
                  potions: p.potions.length,
                  banishes: p.banishesCast,
                  ley: s.longestRoad.lengths[p.id],
                };
                const active = p.id === s.currentPlayer;
                return (
                  <tr key={p.id} className={active ? 'active' : ''}>
                    <td className="hand-col">{active && <Manicule />}</td>
                    <td className="who">
                      <span className="who-line">
                        <CovenSeal coven={p.coven} size={26} />
                        <span className="who-name" style={{ color: COVEN_INFO[p.coven].ink }}>
                          {p.name}
                        </span>
                      </span>
                      {p.pact && pactOnShow(s, p) ? (
                        <button className="pact-note" title={PACT_INFO[p.pact].text} onClick={() => onPanel('pacts')}>
                          {PACT_INFO[p.pact].name}
                        </button>
                      ) : (
                        pactsSealed(s) && (
                          <span className="pact-note sealed" title="Only its holder reads it, until the game ends">
                            a sealed pact
                          </span>
                        )
                      )}
                      {(CONTROLLER_INFO[p.controller].note || session.away.includes(p.id) || s.longestRoad.holder === p.id || s.largestArmy === p.id || p.warded) && (
                        <span className="awards">
                          {[
                            CONTROLLER_INFO[p.controller].note,
                            session.away.includes(p.id) ? 'away' : null,
                            s.longestRoad.holder === p.id ? AWARD_INFO.longestRoad.name : null,
                            s.largestArmy === p.id ? AWARD_INFO.largestArmy.name : null,
                            p.warded ? 'warded' : null,
                          ]
                            .filter(Boolean)
                            .join(', ')}
                        </span>
                      )}
                    </td>
                    {STATS.map((st) => (
                      <td key={st} className="num">
                        {values[st]}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <section>
          <h3>What happened</h3>
          <ol className="log">
            {[...s.log]
              .reverse()
              .slice(0, 40)
              .map((e, i) => {
                const text = formatEvent(s, e);
                return text ? (
                  <li key={s.logSeq - i} className={`log-line ${e.kind}`}>
                    {text}
                  </li>
                ) : null;
              })}
          </ol>
        </section>
      </div>
    </aside>
  );
}
