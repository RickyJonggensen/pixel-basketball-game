import { TeamId } from '../config';

export type Action = 'left' | 'right' | 'jump';
export type GlobalAction = 'reset' | 'confirm';
export type PlayerId = TeamId;

/**
 * Bindings dua pemain lokal (BLUEPRINT 6.4, versi tendang otomatis).
 * P1: A/D gerak, W lompat.
 * P2: panah kiri/kanan, panah atas lompat.
 * Global: Enter/Space untuk memulai ulang pertandingan, R ke menu.
 * Tendangan terjadi otomatis saat bola menyentuh tubuh pemain.
 */
const BINDINGS: Record<PlayerId, Record<Action, readonly string[]>> = {
  a: {
    left: ['KeyA'],
    right: ['KeyD'],
    jump: ['KeyW'],
  },
  b: {
    left: ['ArrowLeft'],
    right: ['ArrowRight'],
    jump: ['ArrowUp'],
  },
};

const GLOBAL_BINDINGS: Record<GlobalAction, readonly string[]> = {
  reset: ['KeyR'],
  confirm: ['Enter', 'Space'],
};

interface BindingInfo {
  player: PlayerId;
  action: Action;
}

const CODE_TO_BINDING = new Map<string, BindingInfo>();
for (const player of Object.keys(BINDINGS) as PlayerId[]) {
  for (const action of Object.keys(BINDINGS[player]) as Action[]) {
    for (const code of BINDINGS[player][action]) {
      CODE_TO_BINDING.set(code, { player, action });
    }
  }
}

const GLOBAL_CODE_TO_ACTION = new Map<string, GlobalAction>();
for (const action of Object.keys(GLOBAL_BINDINGS) as GlobalAction[]) {
  for (const code of GLOBAL_BINDINGS[action]) GLOBAL_CODE_TO_ACTION.set(code, action);
}

const ALL_CODES = new Set([...CODE_TO_BINDING.keys(), ...GLOBAL_CODE_TO_ACTION.keys()]);

function pressedKey(player: PlayerId, action: Action): string {
  return `${player}:${action}`;
}

/**
 * Input keyboard dua pemain.
 * `consume()` dipakai untuk aksi sekali tekan (jump) agar tidak terpicu
 * berkali-kali dalam beberapa fixed step per frame.
 */
export class Input {
  private readonly down = new Set<string>();
  private readonly pressed = new Set<string>();

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (ALL_CODES.has(event.code)) event.preventDefault();
    if (event.repeat) return;

    const globalAction = GLOBAL_CODE_TO_ACTION.get(event.code);
    if (globalAction) {
      this.pressed.add(`global:${globalAction}`);
      return;
    }

    const binding = CODE_TO_BINDING.get(event.code);
    if (!binding) return;

    this.down.add(event.code);
    this.pressed.add(pressedKey(binding.player, binding.action));
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (ALL_CODES.has(event.code)) event.preventDefault();
    this.down.delete(event.code);
  };

  private readonly onBlur = (): void => {
    this.down.clear();
    this.pressed.clear();
  };

  constructor(private readonly target: Window) {
    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    target.addEventListener('blur', this.onBlur);
  }

  isDown(player: PlayerId, action: Action): boolean {
    return BINDINGS[player][action].some((code) => this.down.has(code));
  }

  isDownGlobal(action: GlobalAction): boolean {
    return GLOBAL_BINDINGS[action].some((code) => this.down.has(code));
  }

  consume(player: PlayerId, action: Action): boolean {
    const key = pressedKey(player, action);
    if (!this.pressed.has(key)) return false;
    this.pressed.delete(key);
    return true;
  }

  consumeGlobal(action: GlobalAction): boolean {
    const key = `global:${action}`;
    if (!this.pressed.has(key)) return false;
    this.pressed.delete(key);
    return true;
  }

  /** Buang aksi yang tidak sempat diproses pada frame ini. */
  endFrame(): void {
    this.pressed.clear();
  }

  dispose(): void {
    this.target.removeEventListener('keydown', this.onKeyDown);
    this.target.removeEventListener('keyup', this.onKeyUp);
    this.target.removeEventListener('blur', this.onBlur);
  }
}
