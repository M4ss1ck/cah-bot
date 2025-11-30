import { Bot } from "grammy";
import { InlineKeyboard } from "grammy";
import { logger } from "../logger/index.js";
import { bot, gameManager } from "../config/index.js";

// Helper to format player list
export function getPlayerList(game: any) {
  return Array.from(game.players.values())
    .map((p: any) => `- ${p.name} (${p.score} points)`)
    .join('\n');
}

// Helper to send hand to player
export async function sendHandToPlayer(bot: Bot, userId: number, game: any) {
  const player = game.players.get(userId);
  if (!player) return;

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
  } catch (e) {
    logger.error(`Failed to send hand to ${userId}:`, e);
  }
}

export async function startRound(chatId: number) {
  const game = gameManager.getGame(chatId);
  if (!game) return;

  // Announce in group
  const czar = Array.from(game.players.values()).find((p: any) => p.isCzar);
  if (!czar) return;

  await bot.api.sendMessage(chatId,
    `<b>Round ${game.round}</b>\n\nCzar: ${czar.name}\n\n<b>Black Card:</b>\n${game.currentBlackCard?.text}\n\nCheck your PMs to play!`,
    { parse_mode: 'HTML' }
  );

  // Send hands to players
  for (const player of game.players.values()) {
    if (!player.isCzar) {
      await sendHandToPlayer(bot, player.id, game);
    } else {
      bot.api.sendMessage(player.id, `You are the Czar this round! Wait for players to pick.`).catch(() => { });
    }
  }
}

export async function startJudging(chatId: number) {
  const game = gameManager.getGame(chatId);
  if (!game) return;

  const candidates = game.getJudgeCandidates();
  let text = `<b>All picks are in!</b>\n\nCzar, choose a winner:\n\n<b>Black Card:</b>\n${game.currentBlackCard?.text}\n\n`;

  const keyboard = new InlineKeyboard();

  candidates.forEach((c, i) => {
    const cardText = c.cards.map(card => card.text).join(' + ');
    text += `${i + 1}. ${cardText}\n`;
    keyboard.text(`${i + 1}`, `judge:${chatId}:${c.playerId}`);
    if ((i + 1) % 3 === 0) keyboard.row();
  });

  await bot.api.sendMessage(chatId, text, { reply_markup: keyboard, parse_mode: 'HTML' });
}
