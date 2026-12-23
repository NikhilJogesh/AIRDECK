export class OneEuro {
  last = 0;
  raw = 0;
  value = 0;
  speed = 0;
  constructor(
    private min = 1,
    private beta = 0.05,
    private cutoff = 1,
  ) {}
  push(x: number, t: number) {
    const dt = (t - this.last) / 1000;
    this.last = t;
    if (dt <= 0 || dt > 0.25) {
      this.speed = 0;
      return (this.raw = this.value = x);
    }
    const alpha = (f: number) => 1 / (1 + 1 / (2 * Math.PI * f * dt));
    this.speed += alpha(this.cutoff) * ((x - this.raw) / dt - this.speed);
    this.raw = x;
    return (this.value +=
      alpha(this.min + this.beta * Math.abs(this.speed)) * (x - this.value));
  }
}
