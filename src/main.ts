
import "dotenv/config";
import { logger } from "./logger/index.js";
import { bot } from "./config/index.js";
import commands from "./middleware/commands.js";
import actions from "./middleware/actions.js";

bot.use(commands);
bot.use(actions);

bot.catch((err) => {
    logger.error('Bot error:', err);
});

bot.start();
logger.info('Bot started!');