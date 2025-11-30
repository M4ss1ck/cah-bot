
import { Bot, InlineKeyboard, Context } from "grammy";
import { GameManager } from "./game/GameManager.js";
import { GameState } from "./game/types.js";
import { logger } from "./logger/index.js";
import "dotenv/config";

const token = process.env.BOT_TOKEN!;
if (!token) {
    throw new Error("BOT_TOKEN must be provided!");
}

const bot = new Bot(token);
const gameManager = GameManager.getInstance();

// Helper to format player list
function getPlayerList(game: any) {
    return Array.from(game.players.values())
        .map((p: any) => `- ${p.name} (${p.score} points)`)
        .join('\n');
}

// Helper to send hand to player
async function sendHandToPlayer(bot: Bot, userId: number, game: any) {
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

bot.command('new', async ctx => {
    console.log(ctx.chat);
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

bot.callbackQuery('join_game', async ctx => {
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

bot.callbackQuery('leave_game', async ctx => {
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

bot.command('start_game', async ctx => {
    const game = gameManager.getGame(ctx.chat.id);
    if (!game) return ctx.reply('No game found. Use /new to create one.');
    if (game.players.size < 3) return ctx.reply('Need at least 3 players to start.');
    if (game.state !== GameState.LOBBY) return ctx.reply('Game already started.');

    if (game.startGame()) {
        await ctx.reply(`Game starting! Round 1.`);
        await startRound(ctx.chat.id);
    }
});

async function startRound(chatId: number) {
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

bot.callbackQuery(/^pick_card:(-?\d+):(\d+)$/, async ctx => {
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

async function startJudging(chatId: number) {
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

bot.callbackQuery(/^judge:(-?\d+):(\d+)$/, async ctx => {
    const gameId = parseInt(ctx.match[1]);
    const winnerId = parseInt(ctx.match[2]);
    const game = gameManager.getGame(gameId);

    if (!game) return ctx.answerCallbackQuery('Game not found.');

    const player = game.players.get(ctx.from.id);
    if (!player || !player.isCzar) {
        return ctx.answerCallbackQuery('Only the Czar can judge!');
    }

    const winner = game.judgeWinner(winnerId);
    if (winner) {
        await ctx.editMessageText(`Winner selected!`);
        await ctx.reply(`<b>${winner.name}</b> wins the round!\n\nScores:\n${getPlayerList(game)}`, { parse_mode: 'HTML' });

        if (game.state === GameState.ENDED) {
            await ctx.reply(`<b>GAME OVER!</b>\n\n${winner.name} is the champion!`, { parse_mode: 'HTML' });
            gameManager.removeGame(gameId);
        } else {
            // Start next round after delay
            setTimeout(() => startRound(gameId), 3000);
        }
    }
});

bot.catch((err) => {
    logger.error('Bot error:', err);
});

bot.start();
logger.info('Bot started!');