
import { BlackCard, GameConfig, GameState, Player, WhiteCard } from "./types.js";

export class Game {
  public id: number;
  public state: GameState = GameState.LOBBY;
  public players: Map<number, Player> = new Map();
  public blackDeck: BlackCard[] = [];
  public whiteDeck: WhiteCard[] = [];
  public currentBlackCard: BlackCard | null = null;
  public round: number = 0;
  public totalRounds: number = 0;
  public lastWinningSubmission: { playerId: number, cards: WhiteCard[] } | null = null;
  public config: GameConfig;

  constructor(config: GameConfig, allPacks: any[]) {
    this.id = config.chatId;
    this.config = config;
    this.initializeDecks(allPacks);
  }

  private initializeDecks(allPacks: any[]) {
    // For now, just use all packs or default to base set (pack 0)
    // In a real implementation, we'd filter based on config.packs
    // But let's just use everything for chaos or just the first pack

    // Flattening all selected packs
    // Assuming config.packs contains indices of packs to use
    // If empty, use pack 0
    const packsToUse = this.config.packs.length > 0 ? this.config.packs : [0];

    packsToUse.forEach(packIndex => {
      if (allPacks[packIndex]) {
        this.whiteDeck.push(...allPacks[packIndex].white);
        this.blackDeck.push(...allPacks[packIndex].black);
      }
    });

    this.shuffle(this.whiteDeck);
    this.shuffle(this.blackDeck);
  }

  private shuffle(array: any[]) {
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
  }

  public addPlayer(id: number, name: string, username?: string): boolean {
    if (this.players.has(id)) return false;
    if (this.state !== GameState.LOBBY) return false;
    if (this.players.size >= this.config.maxPlayers) return false;

    this.players.set(id, {
      id,
      name,
      username,
      score: 0,
      hand: [],
      selectedCards: [],
      isCzar: false,
      canReceivePM: false
    });
    return true;
  }

  public removePlayer(id: number) {
    this.players.delete(id);
    if (this.players.size === 0) {
      this.state = GameState.ENDED;
    }
  }

  public startGame(): boolean {
    if (this.players.size < 3) return false; // Need at least 3 players
    this.state = GameState.PLAYING;
    this.totalRounds = this.players.size; // One round per player
    this.dealInitialHands();
    this.startRound();
    return true;
  }

  private dealInitialHands() {
    this.players.forEach(player => {
      this.drawCards(player, 10);
    });
  }

  private drawCards(player: Player, count: number) {
    for (let i = 0; i < count; i++) {
      if (this.whiteDeck.length === 0) {
        // Reshuffle? For now just stop drawing
        break;
      }
      const card = this.whiteDeck.pop();
      if (card) player.hand.push(card);
    }
  }

  public startRound() {
    this.round++;
    this.state = GameState.PLAYING;

    // Rotate Czar
    const playerIds = Array.from(this.players.keys());
    const czarIndex = (this.round - 1) % playerIds.length;
    const czarId = playerIds[czarIndex];

    this.players.forEach(p => {
      p.isCzar = p.id === czarId;
      p.selectedCards = [];
    });

    // Pick Black Card
    if (this.blackDeck.length === 0) {
      // Game over or reshuffle
      this.state = GameState.ENDED;
      return;
    }
    this.currentBlackCard = this.blackDeck.pop() || null;
  }

  public playCard(playerId: number, cardIndex: number): boolean {
    const player = this.players.get(playerId);
    if (!player || player.isCzar || this.state !== GameState.PLAYING) return false;
    if (!this.currentBlackCard) return false;

    // Check if player has already selected enough cards
    if (player.selectedCards.length >= this.currentBlackCard.pick) return false;

    // Move card from hand to selected
    const card = player.hand.splice(cardIndex, 1)[0];
    player.selectedCards.push(card);

    // Check if everyone has played
    if (this.checkAllPlayed()) {
      this.state = GameState.JUDGING;
      return true; // Round ready for judging
    }

    return true; // Card played successfully
  }

  public checkAllPlayed(): boolean {
    if (!this.currentBlackCard) return false;
    const pickCount = this.currentBlackCard.pick;

    for (const player of this.players.values()) {
      if (!player.isCzar && player.selectedCards.length < pickCount) {
        return false;
      }
    }
    return true;
  }

  public getJudgeCandidates(): { playerId: number, cards: WhiteCard[] }[] {
    const candidates: { playerId: number, cards: WhiteCard[] }[] = [];
    this.players.forEach(p => {
      if (!p.isCzar) {
        candidates.push({ playerId: p.id, cards: p.selectedCards });
      }
    });
    // Shuffle candidates so Czar doesn't know who played what
    this.shuffle(candidates);
    return candidates;
  }

  public judgeWinner(winnerPlayerId: number): Player | undefined {
    if (this.state !== GameState.JUDGING) return undefined;

    const winner = this.players.get(winnerPlayerId);
    if (winner) {
      winner.score++;
      // Store the winning submission for display
      this.lastWinningSubmission = {
        playerId: winner.id,
        cards: [...winner.selectedCards]
      };
    }

    // Replenish hands
    this.players.forEach(p => {
      if (!p.isCzar) {
        const needed = 10 - p.hand.length;
        this.drawCards(p, needed);
      }
    });

    // Check win condition - game ends after totalRounds
    if (this.round >= this.totalRounds) {
      this.state = GameState.ENDED;
    } else {
      this.startRound();
    }

    return winner;
  }
}
