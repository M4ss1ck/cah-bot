import { Bot, InlineKeyboard } from "grammy";
import data from "./data/index.js";
import { logger } from "./logger/index.js";

const token = process.env.BOT_TOKEN!
const bot = new Bot(token); // <-- put your bot token here (https://t.me/BotFather)

bot.command('test', ctx => {
    console.log(data[0])
    ctx.reply('tested', { reply_to_message_id: ctx.message?.message_id })
})

bot.command('random', ctx => {
    const randomPack = Math.floor(Math.random() * data.length)
    const blackCards = data[randomPack].black
    const whiteCards = data[randomPack].white
    const randomBlack = blackCards[Math.floor(Math.random() * blackCards.length)]
    // let randomWhite = []
    const picks = randomBlack.pick ?? 1
    let originalText = randomBlack.text
    for (let i = 0; i < picks; i++) {
        // const randomIndex = whiteCards[Math.floor(Math.random() * whiteCards.length)]
        // randomWhite.push(whiteCards[Math.floor(Math.random() * whiteCards.length)].text)
        originalText = originalText.replace('_', whiteCards[Math.floor(Math.random() * whiteCards.length)].text)
    }
    const text = `[${data[randomPack].name}]\n${originalText}`

    ctx.reply(text)
})

bot.command('new', async ctx => {
    if (ctx.from && ctx.chat.type !== 'private') {
        const data = `game_${ctx.from.id}_${ctx.chat.id}`
        const keyboard = new InlineKeyboard().url('Join!', `https://t.me/${ctx.me.username}?start=${data}`)
        await ctx.reply('You are going to create a new <b>Cards Against Humanity</b> game!\n\nClick the button to join 👇', {
            reply_markup: keyboard,
            parse_mode: 'HTML',
        })
    }
    else if (ctx.chat.type === 'private') {
        const keyboard = new InlineKeyboard().url('Join!', `https://t.me/${ctx.me.username}?startgroup=add2group`)
        await ctx.reply('This command only work for groups and supergroups.', {
            reply_markup: keyboard,
            parse_mode: 'HTML',
        })
    }
})

bot.command('help', async ctx => {
    await ctx.reply('[WIP]')
})

bot.command('start', async ctx => {
    // get data about new game
    const data = ctx.match
    if (data === 'add2group') {
        await ctx.reply('Welcome to <b>CAH [Massick Edition]</b>\nType <code>/help</code> to see more info or <code>/new</code> if you know what to do already 🚶‍♂️', {
            parse_mode: 'HTML'
        })
    } else {
        // TODO: create the game
        await ctx.reply('Received data: ' + data)
    }
})

bot.callbackQuery(/new_game/i, async ctx => {
    await ctx.answerCallbackQuery().catch(logger.error)
    console.log('button pressed\n', ctx)
    // await ctx.reply()
})

bot.start();