// export type TeamId from '../config';

export type GameMode = 'vs_ai' | 'pvp';
export type AIDifficulty = 'easy' | 'normal' | 'hard';
export type SceneState = 'menu' | 'countdown' | 'match' | 'result';

export interface GameOptions {
  mode: GameMode;
  difficulty: AIDifficulty;
}
