
import { Game } from "./Game.js";
import { GameConfig } from "./types.js";
import data from "../data/index.js";

export class GameManager {
  private static instance: GameManager;
  private games: Map<number, Game> = new Map();
  private playerGameMap: Map<number, number> = new Map(); // userId -> chatId

  private constructor() { }

  public static getInstance(): GameManager {
    if (!GameManager.instance) {
      GameManager.instance = new GameManager();
    }
    return GameManager.instance;
  }

  public createGame(chatId: number, creatorId: number): Game | null {
    if (this.games.has(chatId)) {
      return null; // Game already exists in this chat
    }

    const config: GameConfig = {
      chatId,
      creatorId,
      maxPlayers: 10,
      scoreLimit: 8,
      packs: [0] // Default to base pack
    };

    const game = new Game(config, data);
    this.games.set(chatId, game);
    return game;
  }

  public getGame(chatId: number): Game | undefined {
    return this.games.get(chatId);
  }

  public getPlayerGame(userId: number): Game | undefined {
    const chatId = this.playerGameMap.get(userId);
    if (chatId) return this.games.get(chatId);
    return undefined;
  }

  public addPlayerToGame(userId: number, chatId: number): boolean {
    if (this.playerGameMap.has(userId)) return false; // Already in a game
    const game = this.games.get(chatId);
    if (!game) return false;

    this.playerGameMap.set(userId, chatId);
    return true;
  }

  public removePlayerFromGame(userId: number): boolean {
    const chatId = this.playerGameMap.get(userId);
    if (!chatId) return false;

    const game = this.games.get(chatId);
    if (game) {
      game.removePlayer(userId);
      if (game.players.size === 0) {
        this.games.delete(chatId);
      }
    }

    this.playerGameMap.delete(userId);
    return true;
  }

  public removeGame(chatId: number) {
    const game = this.games.get(chatId);
    if (game) {
      game.players.forEach(p => this.playerGameMap.delete(p.id));
      this.games.delete(chatId);
    }
  }

  public getAllGames(): Game[] {
    return Array.from(this.games.values());
  }
}
