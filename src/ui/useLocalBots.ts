import { useEffect } from 'react';
import { botDelay, botToAct, chooseAction, PRESETS } from '../bots';
import { isBot, type Action, type GameState, type Player } from '../engine';
import type { Session } from '../net/session';

/**
 * Moves the bots of a game played on this screen alone, and returns the bot
 * this screen is to move, if any. That is not always the player whose turn it
 * is: a discard can be anyone's.
 *
 * The host of a room moves its bots itself (net/host.ts), and a guest never
 * does, so for those this is always null. `ready` holds the bots back while
 * the screen has something still to show, or while the pacts are being read.
 */
export function useLocalBots(session: Session, game: GameState, ready: boolean, fast: boolean, dispatch: (action: Action) => void): Player | null {
  const bot = session.kind === 'local' && ready ? botToAct(game) : null;

  // A bot's move: it thinks for a moment, so the table can be followed, then plays through
  // the same door as a person's click.
  useEffect(() => {
    if (!bot || !isBot(bot.controller)) return;
    const preset = PRESETS[bot.controller];
    const timer = window.setTimeout(() => dispatch(chooseAction(game, bot.id, preset, Math.random)), botDelay(game, bot, fast));
    return () => clearTimeout(timer);
  }, [bot, game, fast, dispatch]);

  return bot;
}
