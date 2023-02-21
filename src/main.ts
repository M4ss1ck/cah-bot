import { Bot } from "grammy";
import data from "./data/index.js";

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

bot.command('new', ctx => {
    // create a new game
})

bot.command('start', ctx => {
    // get data about new game
    const data = ctx.match
})

bot.start();