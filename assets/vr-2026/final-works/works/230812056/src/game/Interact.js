import { HOUSE } from '../config.js';

/**
 * 小屋交互：站在灶台 / 床 / 桌 / 门旁边时给出提示，按 E 触发。
 * points 可以是数组，也可以是函数（门的目标房间会随玩家站位变化）。
 */
export class Interact {
  constructor(app, points) {
    this.app = app;
    this._points = points;
    this.current = null;
  }

  get points() {
    return typeof this._points === 'function' ? this._points() : this._points;
  }

  /** 每帧找最近的一个可用点 */
  update() {
    const p = this.app.player.pos;
    let best = null;
    let bd = Infinity;
    for (const pt of this.points) {
      const d = Math.hypot(pt.pos.x - p.x, pt.pos.z - p.z);
      if (d < pt.radius && d < bd) { bd = d; best = pt; }
    }
    this.current = best;
    return best;
  }

  /** 玩家是否在屋里 */
  get inside() {
    const p = this.app.player.pos;
    const h = HOUSE;
    return p.x > h.x - h.w / 2 && p.x < h.x + h.w / 2 &&
           p.z > h.z - h.d / 2 && p.z < h.z + h.d / 2;
  }

  trigger() {
    if (!this.current) return false;
    this.app.usePoint(this.current.id);
    return true;
  }
}
