import { Bot } from "grammy";
import { GameManager } from "../game/GameManager.js";
import "dotenv/config";

const token = process.env.BOT_TOKEN!;
if (!token) {
  throw new Error("BOT_TOKEN must be provided!");
}

export const bot = new Bot(token);
export const gameManager = GameManager.getInstance();