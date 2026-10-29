import { clamp } from './helpers';

export class Chart {
  #size = 0;

  constructor(size: number) {
    this.#size = this.resize(size);
  }

  static register(name: string) {
    return name.length;
  }

  update() {
    this.layout();
    return this.#reset();
  }

  resize(size: number) {
    return clamp(size);
  }

  private layout() {
    return this.#size;
  }

  #reset() {
    return 0;
  }
}

export function createChart(size: number) {
  return new Chart(size);
}

function neverExported() {
  return 1;
}
