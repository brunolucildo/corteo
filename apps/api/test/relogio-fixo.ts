import { Relogio } from '../src/shared/relogio.js';

/** Relógio controlável dos testes: o tempo só anda quando o teste manda. */
export class RelogioFixo extends Relogio {
  constructor(private instante: Date = new Date('2026-12-22T12:00:00.000Z')) {
    super();
  }

  agora(): Date {
    return new Date(this.instante.getTime());
  }

  definir(instante: Date): void {
    this.instante = new Date(instante.getTime());
  }

  avancarMs(ms: number): void {
    this.instante = new Date(this.instante.getTime() + ms);
  }
}
