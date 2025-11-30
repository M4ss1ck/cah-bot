
export interface WhiteCard {
  text: string;
  pack: number;
}

export interface BlackCard {
  text: string;
  pick: number;
  pack: number;
}

export interface Pack {
  name: string;
  white: WhiteCard[];
  black: BlackCard[];
  official: boolean;
}

export interface Player {
  id: number;
  name: string;
  username?: string;
  score: number;
  hand: WhiteCard[];
  selectedCards: WhiteCard[]; // Cards selected for the current round
  isCzar: boolean;
}

export enum GameState {
  LOBBY,
  PLAYING,
  JUDGING,
  ENDED
}

export interface GameConfig {
  chatId: number;
  creatorId: number;
  maxPlayers: number;
  scoreLimit: number;
  packs: number[]; // Indices of packs to use
}
