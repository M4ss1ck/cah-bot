import { Composer, InlineKeyboard } from "grammy";
import { gameManager } from "../config/index.js";
import { startRound, sendHandToPlayer } from "../utils/index.js";
import { GameState } from "../game/types.js";
import { bot } from "../config/index.js";

const commands = new Composer();

// Handle /start in private chat - resend hand if user is in a game
commands.command('start', async ctx => {
  if (ctx.chat.type !== 'private') {
    return ctx.reply('This command is for private chats. Use /new in a group to create a game!');
  }

  // Find if user is in any active game
  const userId = ctx.from!.id;
  const games = gameManager.getAllGames();

  for (const game of games) {
    const player = game.players.get(userId);
    if (player && game.state === GameState.PLAYING) {
      // Try to resend their hand
      if (!player.isCzar) {
        const success = await sendHandToPlayer(bot, userId, game);
        if (success) {
          return ctx.reply('Welcome! Your hand has been sent. Good luck! 🎴');
        }
      } else {
        try {
          await ctx.reply(`You are the Czar this round! Wait for players to pick. 👑`);
          player.canReceivePM = true;
          return;
        } catch (e) {
          // Failed to send
        }
      }
    }
  }

  // Not in any game or couldn't send hand
  return ctx.reply('Welcome to Cards Against Humanity Bot! 🃏\n\nAdd me to a group and use /new to start a game!');
});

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
    .text('Leave Game', 'leave_game').row()
    .text('Start Game', 'start_game_button');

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

commands.command('cancel', async ctx => {
  if (ctx.chat.type === 'private') {
    return ctx.reply('This command is for group chats only!');
  }

  const game = gameManager.getGame(ctx.chat.id);
  if (!game) {
    return ctx.reply('No active game found.');
  }

  // Check if the user is the game creator
  if (game.config.creatorId !== ctx.from!.id) {
    return ctx.reply('Only the game creator can cancel the game.');
  }

  gameManager.removeGame(ctx.chat.id);
  await ctx.reply('🚫 Game has been cancelled by the creator.');
});

export default commands;

