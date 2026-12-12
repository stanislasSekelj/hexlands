import { useState } from 'react';
import { AWARD_INFO, COVEN_INFO, DEV_INFO, PACT_INFO, PIECE_INFO, POTION_INFO, RESOURCE_INFO } from '../content';
import { CovenSeal } from './ledger/CovenSeal';
import { PotionVial } from './ledger/PotionVial';
import { Cost, ResourceIcon } from './ResourceIcon';
import {
  bagTotal,
  brewPayments,
  cannotBoil,
  cannotBrew,
  emptyBag,
  hasAll,
  inkTargets,
  mayBargain,
  mayBargainOver,
  mayTradeFor,
  overgrowthOptions,
  pactRules,
  pactsSealed,
  POTIONS,
  RESOURCES,
  scoreBreakdown,
  tradeRatio,
  type Action,
  type CovenId,
  type GameState,
  type PlayerId,
  type Resource,
  type ResourceBag,
} from '../engine';
import { isHere, pactOnShow } from './seats';

type Dispatch = (a: Action) => void;

function Modal({
  title,
  children,
  wide,
  portrait,
}: {
  title: string;
  children: React.ReactNode;
  wide?: boolean;
  portrait?: CovenId;
}) {
  return (
    <div className="modal-backdrop">
      <div className={`modal-holder ${wide ? 'wide' : ''}`}>
        <div className="modal paper" role="dialog" aria-label={title}>
          <h2 className="modal-title">
            {portrait && <CovenSeal coven={portrait} size={40} />}
            {title}
          </h2>
          {children}
        </div>
      </div>
    </div>
  );
}

export function ResourceChip({ r, n, dim }: { r: Resource; n?: number; dim?: boolean }) {
  return (
    <span className={`chip ${dim ? 'dim' : ''}`} title={RESOURCE_INFO[r].name}>
      <ResourceIcon r={r} ink />
      {n !== undefined && <span className="chip-n">{n}</span>}
    </span>
  );
}

/** +/- steppers for building a bag, capped per resource. */
function BagEditor({ bag, setBag, max }: { bag: ResourceBag; setBag: (b: ResourceBag) => void; max?: ResourceBag }) {
  return (
    <div className="bag-editor">
      {RESOURCES.map((r) => (
        <div key={r} className="bag-cell">
          <ResourceChip r={r} n={bag[r]} dim={bag[r] === 0} />
          <div className="steppers">
            <button disabled={bag[r] === 0} onClick={() => setBag({ ...bag, [r]: bag[r] - 1 })}>
              −
            </button>
            <button disabled={max ? bag[r] >= max[r] : false} onClick={() => setBag({ ...bag, [r]: bag[r] + 1 })}>
              +
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

function ResourceButtons({ onPick, allowed }: { onPick: (r: Resource) => void; allowed?: Resource[] }) {
  return (
    <div className="resource-buttons">
      {RESOURCES.map((r) => (
        <button key={r} disabled={allowed ? !allowed.includes(r) : false} onClick={() => onPick(r)}>
          <ResourceIcon r={r} size={28} ink />
          {RESOURCE_INFO[r].name}
        </button>
      ))}
    </div>
  );
}

/** `player`: the one of those who owe a discard that this screen asks (see seats.ts askedHere). */
export function DiscardDialog({ s, player: pid, dispatch }: { s: GameState; player: PlayerId; dispatch: Dispatch }) {
  const owed = s.pendingDiscards[pid];
  const p = s.players[pid];
  const [bag, setBag] = useState(emptyBag());
  return (
    <Modal title="Wild Surge">
      <p>
        <b style={{ color: COVEN_INFO[p.coven].ink }}>{p.name}</b> holds too much. Discard <b>{owed}</b> cards.
        {/* Only worth saying where several people share the screen. */}
        {s.players.filter(isHere).length > 1 && <span className="faded"> Pass the screen to {p.name}.</span>}
      </p>
      <BagEditor bag={bag} setBag={setBag} max={p.resources} />
      <div className="row">
        <span className="faded">
          {bagTotal(bag)} of {owed} chosen
        </span>
        <button
          className="primary"
          disabled={bagTotal(bag) !== owed}
          onClick={() => {
            dispatch({ type: 'discard', player: pid, resources: bag });
            setBag(emptyBag());
          }}
        >
          Discard
        </button>
      </div>
    </Modal>
  );
}

export function StealDialog({ s, dispatch }: { s: GameState; dispatch: Dispatch }) {
  return (
    <Modal title="Choose a victim">
      {s.stealsLeft > 1 && <p className="faded">Pyre lets you steal from {s.stealsLeft} rivals.</p>}
      <div className="stack">
        {s.stealCandidates.map((pid) => {
          const p = s.players[pid];
          return (
            <button key={pid} className="victim" onClick={() => dispatch({ type: 'steal', victim: pid })}>
              <CovenSeal coven={p.coven} size={26} />
              <span style={{ color: COVEN_INFO[p.coven].ink }}>{p.name}</span>
              <span className="faded">{bagTotal(p.resources)} cards</span>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

export function OmenDialog({ s, dispatch }: { s: GameState; dispatch: Dispatch }) {
  const me = s.players[s.currentPlayer];
  const [a, b] = s.dice!;
  return (
    <Modal title="Omen" portrait="hollow">
      <p>
        The bones show <b>{a}</b> + <b>{b}</b> = <b className="big">{a + b}</b>. Accept fate, or defy it?
      </p>
      <div className="row">
        <button className="primary" onClick={() => dispatch({ type: 'resolveOmen', reroll: false })}>
          Accept
        </button>
        <button onClick={() => dispatch({ type: 'resolveOmen', reroll: true })}>
          Cast again ({me.omensLeft} left)
        </button>
      </div>
    </Modal>
  );
}

export function OvergrowthDialog({ s, player: pid, dispatch }: { s: GameState; player: PlayerId; dispatch: Dispatch }) {
  const p = s.players[pid];
  return (
    <Modal title={PACT_INFO.overgrowth.name} portrait={p.coven}>
      <p>
        The roll gave <b style={{ color: COVEN_INFO[p.coven].ink }}>{p.name}</b> nothing. The thorns take what they are owed:
      </p>
      <ResourceButtons
        allowed={overgrowthOptions(s, pid)}
        onPick={(r) => dispatch({ type: 'claimOvergrowth', player: pid, resource: r })}
      />
    </Modal>
  );
}

/** A pact that pays an empty hand: its holder has ended their turn holding no cards, and takes one before the turn passes. */
export function EmptyHandDialog({ s, dispatch }: { s: GameState; dispatch: Dispatch }) {
  const p = s.players[s.currentPlayer];
  return (
    <Modal title={p.pact ? PACT_INFO[p.pact].name : 'Empty pockets'} portrait={p.coven}>
      <p>
        <b style={{ color: COVEN_INFO[p.coven].ink }}>{p.name}</b> ends the turn with empty pockets. They do not stay empty: take one card.
      </p>
      <ResourceButtons allowed={RESOURCES.filter((r) => s.bank[r] > 0)} onPick={(r) => dispatch({ type: 'fillEmptyHand', resource: r })} />
    </Modal>
  );
}

export function ConjurationDialog({ dispatch, onClose }: { dispatch: Dispatch; onClose: () => void }) {
  const [first, setFirst] = useState<Resource | null>(null);
  return (
    <Modal title={DEV_INFO.conjuration.name}>
      <p>{first ? `First: ${RESOURCE_INFO[first].name}. Choose the second.` : 'Choose the first resource.'}</p>
      <ResourceButtons
        onPick={(r) => {
          if (!first) return setFirst(r);
          dispatch({ type: 'playConjuration', resources: [first, r] });
          onClose();
        }}
      />
      <button className="ghost" onClick={onClose}>
        Cancel
      </button>
    </Modal>
  );
}

export function SiphonDialog({ dispatch, onClose }: { dispatch: Dispatch; onClose: () => void }) {
  return (
    <Modal title={DEV_INFO.siphon.name}>
      <p>Name a resource. Every rival surrenders all of it.</p>
      <ResourceButtons
        onPick={(r) => {
          dispatch({ type: 'playSiphon', resource: r });
          onClose();
        }}
      />
      <button className="ghost" onClick={onClose}>
        Cancel
      </button>
    </Modal>
  );
}

export function CauldronDialog({ s, dispatch, onClose }: { s: GameState; dispatch: Dispatch; onClose: () => void }) {
  const me = s.players[s.currentPlayer];
  const limit = s.config.potionHoldLimit;
  // What the brewer's pact changes here: a potion for one card of its recipe, the scrolls closed by the first potion, a card to boil.
  const pact = pactRules(s, me.id);
  const pactName = me.pact ? PACT_INFO[me.pact].name : '';
  const boil = pact.boil;
  const whyNoBoil = boil ? cannotBoil(s) : null;
  return (
    <Modal title="The Cauldron" wide>
      {s.config.potions && (
        <>
          <p className="faded">
            Brew from what you have spare. You hold {me.potions.length} of {limit} potions, and may drink one each turn.
            {pact.potionsForOneCard && ` Under ${pactName} one card of a recipe is enough: choose which.`}
          </p>
          {pact.potionsEndScrolls && (
            <p className="pact-warning">
              {me.hasBrewed
                ? `You have brewed: ${pactName} lets you buy no more ${PIECE_INFO.devCard.name}s.`
                : `Your first potion closes the ${PIECE_INFO.devCard.name}s to you for the rest of the game.`}
            </p>
          )}
          <ul className="recipes">
            {POTIONS.map((p) => {
              const why = cannotBrew(s, p);
              const single = brewPayments(s, me.id, p);
              return (
                <li key={p} className="recipe">
                  <PotionVial potion={p} size={36} />
                  <b className="recipe-name">{POTION_INFO[p].name}</b>
                  <span className="recipe-buy">
                    {single.length === 0 ? (
                      <>
                        <Cost cost={s.config.potionRecipes[p]} size={18} />
                        <button disabled={why !== null} title={why ?? undefined} onClick={() => dispatch({ type: 'brewPotion', potion: p })}>
                          Brew
                        </button>
                      </>
                    ) : (
                      single.map((r) => {
                        const whyNot = cannotBrew(s, p, r);
                        return (
                          <button
                            key={r}
                            className="brew-for"
                            disabled={whyNot !== null}
                            title={whyNot ?? `Brew it for 1 ${RESOURCE_INFO[r].name}`}
                            aria-label={`Brew ${POTION_INFO[p].name} for 1 ${RESOURCE_INFO[r].name}`}
                            onClick={() => dispatch({ type: 'brewPotion', potion: p, pay: r })}
                          >
                            Brew for <ResourceIcon r={r} size={18} ink />
                          </button>
                        );
                      })
                    )}
                  </span>
                  <span className="recipe-text">{POTION_INFO[p].text}</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {boil && (
        <div className="boil">
          <p>
            <b>Boil a card.</b>{' '}
            <span className="faded">
              It comes out as another kind, not one you choose; {Math.round(boil.loss * 100)} times in 100 it boils away.{' '}
              {whyNoBoil ? `${whyNoBoil}.` : `${pactName} lets you boil one on every ${boil.every === 2 ? 'second' : `${boil.every}th`} turn.`}
            </span>
          </p>
          <ResourceButtons
            allowed={whyNoBoil === null ? RESOURCES.filter((r) => me.resources[r] > 0) : []}
            onPick={(r) => {
              dispatch({ type: 'boil', resource: r });
              onClose();
            }}
          />
        </div>
      )}
      <div className="row end">
        <button onClick={onClose}>Done</button>
      </div>
    </Modal>
  );
}

export function InkDialog({ s, dispatch }: { s: GameState; dispatch: Dispatch }) {
  return (
    <Modal title={POTION_INFO.hexbindingInk.name}>
      <p>The ink reads your rivals’ hands. Choose the card it takes.</p>
      <div className="stack">
        {inkTargets(s).map((pid) => {
          const p = s.players[pid];
          return (
            <div key={pid} className="ink-rival">
              <span className="who-line">
                <CovenSeal coven={p.coven} size={26} />
                <span className="who-name" style={{ color: COVEN_INFO[p.coven].ink }}>
                  {p.name}
                </span>
              </span>
              <span className="ink-hand">
                {RESOURCES.filter((r) => p.resources[r] > 0).map((r) => (
                  <button
                    key={r}
                    title={`Take 1 ${RESOURCE_INFO[r].name}`}
                    onClick={() => dispatch({ type: 'takeWithInk', victim: pid, resource: r })}
                  >
                    <ResourceIcon r={r} size={24} ink />
                    <span>{p.resources[r]}</span>
                  </button>
                ))}
              </span>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

export function TradeDialog({ s, dispatch, onClose }: { s: GameState; dispatch: Dispatch; onClose: () => void }) {
  const me = s.players[s.currentPlayer];
  const [tab, setTab] = useState<'bank' | 'players'>(s.tradeOffer ? 'players' : 'bank');
  const [give, setGive] = useState<Resource | null>(null);
  const [offerGive, setOfferGive] = useState(emptyBag());
  const [offerGet, setOfferGet] = useState(emptyBag());
  const offer = s.tradeOffer;
  // What the player's pact forbids them here: a resource no trade can bring, or any bargain with another player.
  const never = RESOURCES.filter((r) => !mayTradeFor(s, me.id, r));
  // And what it keeps out of every bargain with a player, to give or to take; the bank still trades it.
  const kept = RESOURCES.filter((r) => !mayBargainOver(s, me.id, r));
  const pactName = me.pact ? PACT_INFO[me.pact].name : '';
  const giveCap = Object.fromEntries(RESOURCES.map((r) => [r, kept.includes(r) ? 0 : me.resources[r]])) as ResourceBag;
  const wantCap = Object.fromEntries(RESOURCES.map((r) => [r, never.includes(r) || kept.includes(r) ? 0 : 99])) as ResourceBag;

  return (
    <Modal title="Bargains" wide>
      <div className="tabs">
        <button className={tab === 'bank' ? 'active' : ''} aria-pressed={tab === 'bank'} onClick={() => setTab('bank')}>
          With the bank
        </button>
        <button className={tab === 'players' ? 'active' : ''} aria-pressed={tab === 'players'} onClick={() => setTab('players')}>
          With other players
        </button>
      </div>

      {tab === 'bank' && (
        <>
          <p className="faded">Give</p>
          <div className="resource-buttons">
            {RESOURCES.map((r) => {
              const ratio = tradeRatio(s, me.id, r);
              return (
                <button key={r} className={give === r ? 'selected' : ''} disabled={me.resources[r] < ratio} onClick={() => setGive(r)}>
                  <ResourceIcon r={r} size={28} ink />
                  {ratio} for 1 <span className="faded">you have {me.resources[r]}</span>
                </button>
              );
            })}
          </div>
          <p className="faded">to get one</p>
          <div className="resource-buttons">
            {RESOURCES.map((r) => (
              <button
                key={r}
                disabled={!give || give === r || s.bank[r] === 0 || never.includes(r)}
                onClick={() => give && dispatch({ type: 'bankTrade', give, get: r })}
              >
                <ResourceIcon r={r} size={28} ink />
                {RESOURCE_INFO[r].name}
              </button>
            ))}
          </div>
          {never.length > 0 && (
            <p className="faded">
              {pactName} lets no trade bring you {never.map((r) => RESOURCE_INFO[r].name).join(' or ')}.
            </p>
          )}
        </>
      )}

      {tab === 'players' && !offer && !mayBargain(s, me.id) && <p className="faded">{pactName} forbids you any bargain with another player.</p>}

      {tab === 'players' && !offer && mayBargain(s, me.id) && (
        <>
          <p className="faded">You give</p>
          <BagEditor bag={offerGive} setBag={setOfferGive} max={giveCap} />
          <p className="faded">You want</p>
          <BagEditor bag={offerGet} setBag={setOfferGet} max={wantCap} />
          {kept.length > 0 && (
            <p className="faded">
              {pactName} keeps {kept.map((r) => RESOURCE_INFO[r].name).join(' and ')} out of every bargain with another player. The bank still trades them.
            </p>
          )}
          {never.length > 0 && (
            <p className="faded">
              {pactName} lets no trade bring you {never.map((r) => RESOURCE_INFO[r].name).join(' or ')}.
            </p>
          )}
          <div className="row">
            <button
              className="primary"
              disabled={bagTotal(offerGive) === 0 || bagTotal(offerGet) === 0}
              onClick={() => dispatch({ type: 'proposeTrade', give: offerGive, get: offerGet })}
            >
              Propose to all
            </button>
          </div>
        </>
      )}

      {tab === 'players' && offer && (
        <>
          <p>
            {me.name} offers <Bag bag={offer.give} /> for <Bag bag={offer.get} />
          </p>
          <div className="stack">
            {s.players
              .filter((p) => p.id !== offer.from)
              .map((p) => {
                const status = offer.responses[p.id];
                const able = hasAll(p.resources, offer.get);
                return (
                  <div key={p.id} className="row offer-row">
                    <span className="who-line">
                      <CovenSeal coven={p.coven} size={24} />
                      <span style={{ color: COVEN_INFO[p.coven].ink }}>{p.name}</span>
                    </span>
                    <span className={`status ${status}`}>
                      {status === 'unable' ? 'has none to give' : status === 'barred' ? `bound by ${p.pact && pactOnShow(s, p) ? PACT_INFO[p.pact].name : 'their pact'}` : status}
                    </span>
                    {status === 'accepted' ? (
                      <button className="primary" onClick={() => dispatch({ type: 'confirmTrade', with: p.id })}>
                        Seal the deal
                      </button>
                    ) : (
                      // A bot gives its own answer; a person at the screen is handed these, unless their pact forbids the trade.
                      p.controller === 'person' &&
                      status !== 'barred' && (
                        <span className="row">
                          <button disabled={!able} onClick={() => dispatch({ type: 'respondTrade', player: p.id, accept: true })}>
                            Accept
                          </button>
                          <button onClick={() => dispatch({ type: 'respondTrade', player: p.id, accept: false })}>Decline</button>
                        </span>
                      )
                    )}
                  </div>
                );
              })}
          </div>
          <button className="ghost" onClick={() => dispatch({ type: 'cancelTrade' })}>
            Withdraw offer
          </button>
        </>
      )}

      <div className="row end">
        <button onClick={onClose}>Done</button>
      </div>
    </Modal>
  );
}

/**
 * The pacts this screen may read: put on the table as the game begins, and
 * whenever a player asks to read theirs again. While pacts are sealed that
 * is the pact of each person sitting here, and nobody else's.
 */
export function PactsDialog({ s, onClose }: { s: GameState; onClose: () => void }) {
  const sealed = pactsSealed(s);
  const shown = s.players.filter((p) => pactOnShow(s, p));
  // One person at this screen, reading the one pact that is theirs.
  const own = sealed && shown.length === 1;
  return (
    <Modal title={own ? 'Your pact' : 'The pacts at this table'} wide>
      <p className="faded">
        {own
          ? 'It binds you from the first Tower to the last turn. Every other player holds one too, sealed until the game ends.'
          : sealed
            ? 'Each binds the one player who holds it, from the first Tower to the last turn. The rest stay sealed until the game ends.'
            : 'Each binds the one player who holds it, from the first Tower to the last turn.'}
      </p>
      <ul className="pact-list">
        {(own ? shown : s.players).map((p) => (
          <li key={p.id}>
            <span className="who-line">
              <CovenSeal coven={p.coven} size={26} />
              <span className="who-name" style={{ color: COVEN_INFO[p.coven].ink }}>
                {p.name}
              </span>
            </span>
            {p.pact && pactOnShow(s, p) ? (
              <p>
                <b style={{ color: COVEN_INFO[p.coven].ink }}>{PACT_INFO[p.pact].name}.</b> {PACT_INFO[p.pact].text}
              </p>
            ) : (
              <p className="faded">{sealed ? 'A sealed pact.' : 'No pact.'}</p>
            )}
          </li>
        ))}
      </ul>
      <div className="row end">
        <button onClick={onClose}>{s.turn === 0 ? 'To the table' : 'Done'}</button>
      </div>
    </Modal>
  );
}

/**
 * An offer made from another screen, put to a person at this one. (An offer
 * made here is answered in the proposer's own dialog, above, the screen
 * passing from hand to hand.)
 */
export function OfferDialog({ s, player, dispatch }: { s: GameState; player: PlayerId; dispatch: Dispatch }) {
  const offer = s.tradeOffer;
  if (!offer) return null;
  const from = s.players[offer.from];
  const p = s.players[player];
  const able = hasAll(p.resources, offer.get);
  return (
    <Modal title="A bargain is offered" portrait={from.coven}>
      <p>
        <b style={{ color: COVEN_INFO[from.coven].ink }}>{from.name}</b> offers <Bag bag={offer.give} /> for <Bag bag={offer.get} />
        {s.players.filter(isHere).length > 1 && <span className="faded"> {p.name} answers.</span>}
      </p>
      {!able && <p className="faded">You do not hold what is asked for.</p>}
      <div className="row">
        <button className="primary" disabled={!able} onClick={() => dispatch({ type: 'respondTrade', player, accept: true })}>
          Accept
        </button>
        <button onClick={() => dispatch({ type: 'respondTrade', player, accept: false })}>Decline</button>
      </div>
    </Modal>
  );
}

function Bag({ bag }: { bag: ResourceBag }) {
  return (
    <span className="inline-bag">
      {RESOURCES.filter((r) => bag[r] > 0).map((r) => (
        <ResourceChip key={r} r={r} n={bag[r]} />
      ))}
    </span>
  );
}

export function GameOverDialog({
  s,
  onExport,
  onNewGame,
  closeLabel = 'New game',
}: {
  s: GameState;
  /** Absent where no record of the game is kept: on a guest's screen. */
  onExport?: () => void;
  onNewGame: () => void;
  closeLabel?: string;
}) {
  const tallies = s.players
    .map((p) => ({ p, b: scoreBreakdown(s, p.id) }))
    .sort((x, y) => y.b.total - x.b.total || y.b.academies - x.b.academies);
  const winners = s.winners.map((id) => s.players[id]);
  const top = tallies[0].b.total;
  const tiedOnPoints = tallies.filter((t) => t.b.total === top).length > 1;
  const byFog = s.endReason === 'fog';
  // Points a pact adds when the fog ends the game: a column only in a game where somebody scored them.
  const fogPoints = tallies.some((t) => t.b.fog > 0);

  let why: string;
  if (!byFog) why = `${winners[0].name} reached ${top} points on their own turn.`;
  else {
    why = `After ${s.config.fogTrack} Wild Surges the fog closed and the round played out.`;
    if (winners.length > 1) why += ` Tied on points and on ${PIECE_INFO.city.plural}, they share the valley.`;
    else if (tiedOnPoints) why += ` Tied on ${top} points, more ${PIECE_INFO.city.plural} decided it.`;
  }

  const cell = (n: number, title: string) => (
    <td className={n ? 'num' : 'num nil'} title={title}>
      {n || '–'}
    </td>
  );

  return (
    <Modal title={byFog ? 'The fog has closed' : 'The valley is claimed'} wide>
      <div className="winners">
        {winners.map((w) => (
          <CovenSeal key={w.id} coven={w.coven} size={58} />
        ))}
        <p>
          {winners.map((w, i) => (
            <span key={w.id}>
              {i > 0 && ' and '}
              <b style={{ color: COVEN_INFO[w.coven].ink }}>{w.name}</b>
            </span>
          ))}{' '}
          {winners.length > 1 ? 'share the valley.' : `of ${COVEN_INFO[winners[0].coven].name.replace(/^The /, 'the ')} holds the valley.`}
        </p>
      </div>
      <p className="faded">{why}</p>
      <table className="tally">
        <thead>
          <tr>
            <th className="who" />
            <th>{PIECE_INFO.settlement.plural}</th>
            <th>{PIECE_INFO.city.plural}</th>
            <th>{AWARD_INFO.longestRoad.name}</th>
            <th>{AWARD_INFO.largestArmy.name}</th>
            <th>Relics</th>
            {fogPoints && <th>The fog</th>}
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {tallies.map(({ p, b }, i) => (
            <tr key={p.id} className={s.winners.includes(p.id) ? 'won' : undefined} style={{ ['--i' as string]: i }}>
              <td className="who">
                <CovenSeal coven={p.coven} size={24} />
                <span className="who-name" style={{ color: COVEN_INFO[p.coven].ink }}>
                  {p.name}
                </span>
                {p.pact && (
                  <span className="tally-pact" title={PACT_INFO[p.pact].text}>
                    {PACT_INFO[p.pact].name}
                  </span>
                )}
              </td>
              {cell(b.towers, `${b.towers} ${b.towers === 1 ? PIECE_INFO.settlement.name : PIECE_INFO.settlement.plural}, 1 point each`)}
              {cell(b.academies * 2, `${b.academies} ${b.academies === 1 ? PIECE_INFO.city.name : PIECE_INFO.city.plural}, 2 points each`)}
              {cell(b.longestRoad, AWARD_INFO.longestRoad.text)}
              {cell(b.largestArmy, AWARD_INFO.largestArmy.text)}
              <td className={b.relics ? 'num relics' : 'num nil'} title={`${DEV_INFO.relic.name}s kept hidden until now`}>
                {b.relics || '–'}
              </td>
              {fogPoints && cell(b.fog, p.pact ? `${PACT_INFO[p.pact].name}: points counted because the fog ended the game` : 'Points a pact adds when the fog ends the game')}
              <td className="num total">{b.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row end">
        {onExport && (
          <button onClick={onExport} title="Every move of this game, and what it did to each player's cards, as a JSON file">
            Save the game record
          </button>
        )}
        <button className="primary" onClick={onNewGame}>
          {closeLabel}
        </button>
      </div>
    </Modal>
  );
}
