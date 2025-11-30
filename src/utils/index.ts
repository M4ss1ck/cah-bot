import { Bot } from "grammy";
import { InlineKeyboard } from "grammy";
import { logger } from "../logger/index.js";
import { bot, gameManager } from "../config/index.js";

// Cache bot info
let botUsername: string | null = null;

// Get bot username for deep links
async function getBotUsername(): Promise<string> {
  if (botUsername) return botUsername;

  try {
    const me = await bot.api.getMe();
    botUsername = me.username;
    return me.username;
  } catch (e) {
    logger.error('Failed to get bot info:', e);
    return 'bot';
  }
}

// Helper to format player list
export function getPlayerList(game: any) {
  return Array.from(game.players.values())
    .map((p: any) => `- ${p.name} (${p.score} points)`)
    .join('\n');
}

// Helper to format winning sentence
export function formatWinningSentence(blackCard: any, whiteCards: any[]): string {
  let text = blackCard.text;
  const blank = '_____';

  // Replace blanks with white cards
  whiteCards.forEach(card => {
    if (text.includes(blank)) {
      text = text.replace(blank, `**${card.text}**`);
    }
  });

  // If no blanks were in the text (or cards remain), append at end
  if (!blackCard.text.includes(blank)) {
    text += ' ' + whiteCards.map(c => `**${c.text}**`).join(' ');
  }

  return text;
}

// Helper to send hand to player - returns true if successful
export async function sendHandToPlayer(bot: Bot, userId: number, game: any): Promise<boolean> {
  const player = game.players.get(userId);
  if (!player) return false;

  let text = `<b>Round ${game.round}</b>\n\n`;
  text += `<b>Black Card:</b>\n${game.currentBlackCard.text}\n\n`;
  text += `<b>Pick ${game.currentBlackCard.pick}</b>\n\n`;
  text += `Your Hand:\n`;

  const keyboard = new InlineKeyboard();
  player.hand.forEach((card: any, index: number) => {
    text += `${index + 1}. ${card.text}\n`;
    keyboard.text(`${index + 1}`, `pick_card:${game.id}:${index}`);
    if ((index + 1) % 5 === 0) keyboard.row();
  });

  try {
    await bot.api.sendMessage(userId, text, { reply_markup: keyboard, parse_mode: 'HTML' });
    // Successfully sent - mark player as able to receive PMs
    player.canReceivePM = true;
    return true;
  } catch (e: any) {
    // Check if it's a 403 Forbidden error (user hasn't started conversation with bot)
    if (e.error_code === 403) {
      logger.warn(`Player ${userId} (${player.name}) hasn't started a conversation with the bot`);
      player.canReceivePM = false;
      return false;
    }
    // Other errors
    logger.error(`Failed to send hand to ${userId}:`, e);
    return false;
  }
}

// Helper to notify players who need to start a conversation with the bot
async function notifyPlayersToStartConversation(chatId: number, playerIds: number[], game: any) {
  if (playerIds.length === 0) return;

  const username = await getBotUsername();
  const playerMentions = playerIds
    .map(id => {
      const player = game.players.get(id);
      return player?.username ? `@${player.username}` : player?.name || 'Player';
    })
    .join(', ');

  const message =
    `⚠️ <b>Unable to send cards to some players!</b>\n\n` +
    `${playerMentions}: You need to start a private conversation with me first.\n\n` +
    `Click here: @${username} or search for me and send /start`;

  try {
    await bot.api.sendMessage(chatId, message, { parse_mode: 'HTML' });
  } catch (e) {
    logger.error(`Failed to send PM notification to group ${chatId}:`, e);
  }
}

export async function startRound(chatId: number) {
  const game = gameManager.getGame(chatId);
  if (!game) return;

  // Announce in group
  const czar = Array.from(game.players.values()).find((p: any) => p.isCzar);
  if (!czar) return;

  await bot.api.sendMessage(chatId,
    `<b>Round ${game.round}/${game.totalRounds}</b>\n\nCzar: ${czar.name}\n\n<b>Black Card:</b>\n${game.currentBlackCard?.text}\n\nCheck your PMs to play!`,
    { parse_mode: 'HTML' }
  );

  // Send hands to players and track failures
  const failedPlayers: number[] = [];

  for (const player of game.players.values()) {
    if (!player.isCzar) {
      const success = await sendHandToPlayer(bot, player.id, game);
      if (!success) {
        failedPlayers.push(player.id);
      }
    } else {
      // Try to notify czar
      try {
        await bot.api.sendMessage(player.id, `You are the Czar this round! Wait for players to pick.`);
        player.canReceivePM = true;
      } catch (e: any) {
        if (e.error_code === 403) {
          player.canReceivePM = false;
          failedPlayers.push(player.id);
        }
      }
    }
  }

  // Notify group about players who need to start a conversation
  if (failedPlayers.length > 0) {
    await notifyPlayersToStartConversation(chatId, failedPlayers, game);
  }
}

export async function startJudging(chatId: number) {
  const game = gameManager.getGame(chatId);
  if (!game) return;

  // Notify group that judging is happening
  await bot.api.sendMessage(chatId,
    `<b>All picks are in!</b>\n\nWaiting for the Czar to choose a winner...`,
    { parse_mode: 'HTML' }
  );

  // Find the czar
  const czar = Array.from(game.players.values()).find((p: any) => p.isCzar);
  if (!czar) return;

  // Send judging UI to czar's private message
  const candidates = game.getJudgeCandidates();
  let text = `<b>Time to Judge! (Round ${game.round}/${game.totalRounds})</b>\n\n<b>Black Card:</b>\n${game.currentBlackCard?.text}\n\nChoose the winning combination:\n\n`;

  const keyboard = new InlineKeyboard();

  candidates.forEach((c, i) => {
    const cardText = c.cards.map(card => card.text).join(' + ');
    text += `${i + 1}. ${cardText}\n`;
    keyboard.text(`${i + 1}`, `judge:${chatId}:${c.playerId}`);
    if ((i + 1) % 3 === 0) keyboard.row();
  });

  try {
    await bot.api.sendMessage(czar.id, text, { reply_markup: keyboard, parse_mode: 'HTML' });
  } catch (e: any) {
    // If czar can't receive PMs, notify the group
    if (e.error_code === 403) {
      const username = await getBotUsername();
      const mention = czar.username ? `@${czar.username}` : czar.name;
      await bot.api.sendMessage(chatId,
        `⚠️ <b>Czar can't receive private messages!</b>\n\n${mention}: You need to start a private conversation with me first.\n\nClick here: @${username} or search for me and send /start\n\nThen we can continue the game.`,
        { parse_mode: 'HTML' }
      );
    } else {
      logger.error(`Failed to send judging UI to czar ${czar.id}:`, e);
    }
  }
}

// Helper to announce the winner with full sentence in group
export async function announceWinner(chatId: number, winner: any, game: any) {
  if (!game.lastWinningSubmission || !game.currentBlackCard) return;

  const winningSentence = formatWinningSentence(
    game.currentBlackCard,
    game.lastWinningSubmission.cards
  );

  let message = `🏆 <b>Winner: ${winner.name}!</b>\n\n`;
  message += `${winningSentence}\n\n`;
  message += `<b>Scores:</b>\n${getPlayerList(game)}\n\n`;
  message += `<i>Round ${game.round}/${game.totalRounds} complete</i>`;

  await bot.api.sendMessage(chatId, message, { parse_mode: 'HTML' });
}

