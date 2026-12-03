// input.js — keyboard and mouse driving controls. read() returns one
// normalised input frame the race simulation consumes.
export class Input {
  constructor() {
    this.keys = new Set();
    this.itemQueued = false;
    this.pauseQueued = false;
    this.pointerDown = false;
    this.pointerX = 0.5;
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code);
      if (e.code === 'Space' || e.code === 'Enter') this.itemQueued = true;
      if (e.code === 'Escape' && !e.repeat) this.pauseQueued = true;
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('pointerdown', (e) => {
      this.pointerDown = true;
      this.pointerX = e.clientX / window.innerWidth;
      if (e.target === document.getElementById('gl')) this.itemQueued = true;
    });
    window.addEventListener('pointermove', (e) => {
      this.pointerX = e.clientX / window.innerWidth;
    });
    window.addEventListener('pointerup', () => { this.pointerDown = false; });
  }

  read() {
    const k = this.keys;
    let steer = 0;
    if (k.has('ArrowLeft') || k.has('KeyA')) steer -= 1;
    if (k.has('ArrowRight') || k.has('KeyD')) steer += 1;
    if (this.pointerDown && steer === 0) {
      steer = Math.max(-1, Math.min(1, (this.pointerX - 0.5) * 2.4));
    }
    const input = {
      steer,
      throttle: k.has('ArrowUp') || k.has('KeyW') ? 1 : 0,
      brake: k.has('ArrowDown') || k.has('KeyS') ? 1 : 0,
      drift: k.has('ShiftLeft') || k.has('ShiftRight') || k.has('KeyX'),
      itemPressed: this.itemQueued,
      pausePressed: this.pauseQueued,
    };
    this.itemQueued = false;
    this.pauseQueued = false;
    return input;
  }
}
