import { Composer, InlineKeyboard } from "grammy";
import { gameManager } from "../config/index.js";
import { startRound } from "../utils/index.js";
import { GameState } from "../game/types.js";

const commands = new Composer();

commands.command('new', async ctx => {
  if (ctx.chat.type === 'private') {
    return ctx.reply('Please add me to a group to play!');
  }

  const game = gameManager.createGame(ctx.chat.id, ctx.from!.id);
  if (!game) {
    return ctx.reply('A game is already running in this chat!');
  }

  const keyboard = new InlineKeyboard()
    .text('Join Game', 'join_game')
    .text('Leave Game', 'leave_game');

  await ctx.reply(
    `<b>Cards Against Humanity</b>\n\nA new game has been created! Click below to join.\n\nPlayers:\n(None)`,
    { reply_markup: keyboard, parse_mode: 'HTML' }
  );
});

commands.command('start_game', async ctx => {
  const game = gameManager.getGame(ctx.chat.id);
  if (!game) return ctx.reply('No game found. Use /new to create one.');
  if (game.players.size < 3) return ctx.reply('Need at least 3 players to start.');
  if (game.state !== GameState.LOBBY) return ctx.reply('Game already started.');

  if (game.startGame()) {
    await ctx.reply(`Game starting! Round 1.`);
    await startRound(ctx.chat.id);
  }
});

export default commands;
