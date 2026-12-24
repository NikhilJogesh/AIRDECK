export class Swipe {
  points: { x: number; y: number; t: number }[] = [];
  locked = false;
  until = 0;
  moving = false;
  feed(x: number, y: number, t: number, open: boolean) {
    this.moving = false;
    if (!open) {
      this.points = [];
      this.locked = false;
      return 0;
    }
    if (this.locked || t < this.until) return 0;
    this.points = this.points.filter((p) => t - p.t <= 500);
    this.points.push({ x, y, t });
    const first = this.points[0],
      dx = x - first.x;
    if (this.points.some((p) => Math.abs(p.y - first.y) > 0.12)) {
      this.points = [];
      return 0;
    }
    this.moving = Math.abs(dx) > 0.045;
    if (Math.abs(dx) < 0.25 || t - first.t < 150) return 0;
    const path = this.points
      .slice(1)
      .reduce((s, p, i) => s + Math.abs(p.x - this.points[i].x), 0);
    if (Math.abs(dx) < path * 0.8) return 0;
    this.locked = true;
    this.until = t + 2000;
    this.points = [];
    return dx < 0 ? 1 : -1;
  }
}
