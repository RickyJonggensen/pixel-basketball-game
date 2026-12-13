export type Action = 'left' | 'right' | 'jump' | 'reset';

const BINDINGS: Record<Action, readonly string[]> = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  jump: ['ArrowUp', 'KeyW', 'Space'],
  reset: ['KeyR'],
};

const ALL_CODES = new Set(Object.values(BINDINGS).flat());

function actionForCode(code: string): Action | null {
  for (const action of Object.keys(BINDINGS) as Action[]) {
    if (BINDINGS[action].includes(code)) return action;
  }
  return null;
}

/**
 * Input keyboard minimal untuk Fase 1.
 * `consume()` dipakai untuk aksi sekali tekan (jump/reset) agar tidak
 * terpicu berkali-kali dalam beberapa fixed step per frame.
 */
export class Input {
  private readonly down = new Set<string>();
  private readonly pressed = new Set<Action>();

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (ALL_CODES.has(event.code)) event.preventDefault();
    if (event.repeat) return;

    const action = actionForCode(event.code);
    if (!action) return;

    this.down.add(event.code);
    this.pressed.add(action);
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

  isDown(action: Action): boolean {
    return BINDINGS[action].some((code) => this.down.has(code));
  }

  consume(action: Action): boolean {
    if (!this.pressed.has(action)) return false;
    this.pressed.delete(action);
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
