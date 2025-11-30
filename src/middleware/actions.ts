import { Composer } from "grammy";
import { gameManager } from "../config/index.js";
import { startJudging, startRound, getPlayerList, announceWinner } from "../utils/index.js";
import { GameState } from "../game/types.js";

const actions = new Composer();

actions.callbackQuery(/^pick_card:(-?\d+):(\d+)$/, async ctx => {
  const gameId = parseInt(ctx.match[1]);
  const cardIndex = parseInt(ctx.match[2]);
  const game = gameManager.getGame(gameId);

  if (!game) return ctx.answerCallbackQuery('Game not found.');

  const success = game.playCard(ctx.from.id, cardIndex);
  if (success) {
    await ctx.answerCallbackQuery('Card selected!');
    await ctx.editMessageText('Card selected! Waiting for others...');

    if (game.checkAllPlayed()) {
      // All played, notify group and Czar
      await startJudging(gameId);
    }
  } else {
    await ctx.answerCallbackQuery('Invalid move.');
  }
});

actions.callbackQuery(/^judge:(-?\d+):(\d+)$/, async ctx => {
  const gameId = parseInt(ctx.match[1]);
  const winnerId = parseInt(ctx.match[2]);
  const game = gameManager.getGame(gameId);

  if (!game) return ctx.answerCallbackQuery('Game not found.');

  // Verify this is happening in a private chat
  if (ctx.chat?.type !== 'private') {
    return ctx.answerCallbackQuery('Judging must happen in private chat!');
  }

  const player = game.players.get(ctx.from.id);
  if (!player || !player.isCzar) {
    return ctx.answerCallbackQuery('Only the Czar can judge!');
  }

  const winner = game.judgeWinner(winnerId);
  if (winner) {
    // Confirm to czar in private chat
    await ctx.editMessageText(`✅ You selected <b>${winner.name}</b> as the winner!`, { parse_mode: 'HTML' });
    await ctx.answerCallbackQuery('Winner selected!');

    // Announce in group with full sentence
    await announceWinner(gameId, winner, game);

    if (game.state === GameState.ENDED) {
      // Find overall winner (highest score)
      const players = Array.from(game.players.values());
      players.sort((a, b) => b.score - a.score);
      const champion = players[0];

      await ctx.api.sendMessage(gameId,
        `🎉 <b>GAME OVER!</b>\n\n${champion.name} is the champion with ${champion.score} points!\n\nFinal Scores:\n${getPlayerList(game)}`,
        { parse_mode: 'HTML' }
      );
      gameManager.removeGame(gameId);
    } else {
      // Start next round after delay
      setTimeout(() => startRound(gameId), 3000);
    }
  }
});

actions.callbackQuery('join_game', async ctx => {
  const game = gameManager.getGame(ctx.chat!.id);
  if (!game) {
    return ctx.answerCallbackQuery('No active game found.');
  }

  if (game.state !== GameState.LOBBY) {
    return ctx.answerCallbackQuery('Game has already started!');
  }

  const added = game.addPlayer(ctx.from.id, ctx.from.first_name, ctx.from.username);
  if (added) {
    const success = gameManager.addPlayerToGame(ctx.from.id, ctx.chat!.id);
    if (!success) {
      // Rollback if player is already in another game (though addPlayer check might not cover this global check)
      // For now, let's assume if addPlayer worked, we are good, but we should enforce one game per player globally
      // If addPlayerToGame fails, it means they are in another game.
      game.removePlayer(ctx.from.id);
      return ctx.answerCallbackQuery('You are already in another game!');
    }

    await ctx.answerCallbackQuery('Joined!');
    // Update message
    await ctx.editMessageText(
      `<b>Cards Against Humanity</b>\n\nA new game has been created! Click below to join.\n\nPlayers:\n${getPlayerList(game)}`,
      { reply_markup: ctx.callbackQuery.message?.reply_markup, parse_mode: 'HTML' }
    );
  } else {
    await ctx.answerCallbackQuery('Could not join (Full or already joined).');
  }
});

actions.callbackQuery('leave_game', async ctx => {
  const game = gameManager.getGame(ctx.chat!.id);
  if (!game) {
    return ctx.answerCallbackQuery('No active game found.');
  }

  if (game.state !== GameState.LOBBY) {
    return ctx.answerCallbackQuery('Cannot leave started game (yet).');
  }

  const removed = gameManager.removePlayerFromGame(ctx.from.id);
  if (removed) {
    await ctx.answerCallbackQuery('Left the game.');
    // Update message
    await ctx.editMessageText(
      `<b>Cards Against Humanity</b>\n\nA new game has been created! Click below to join.\n\nPlayers:\n${getPlayerList(game)}`,
      { reply_markup: ctx.callbackQuery.message?.reply_markup, parse_mode: 'HTML' }
    );
  } else {
    await ctx.answerCallbackQuery('You are not in this game.');
  }
});

actions.callbackQuery('start_game_button', async ctx => {
  const game = gameManager.getGame(ctx.chat!.id);
  if (!game) {
    return ctx.answerCallbackQuery('No active game found.');
  }

  // Check if user is the game creator
  if (game.config.creatorId !== ctx.from.id) {
    return ctx.answerCallbackQuery('Only the game creator can start the game!');
  }

  if (game.players.size < 3) {
    return ctx.answerCallbackQuery('Need at least 3 players to start.');
  }

  if (game.state !== GameState.LOBBY) {
    return ctx.answerCallbackQuery('Game already started.');
  }

  await ctx.answerCallbackQuery('Starting game!');

  if (game.startGame()) {
    await ctx.editMessageText(`<b>Game starting! Round 1.</b>`, { parse_mode: 'HTML' });
    await startRound(ctx.chat!.id);
  }
});

export default actions;

