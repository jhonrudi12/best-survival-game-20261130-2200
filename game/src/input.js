// Embervale — input.js
// One job: keyboard and mouse state — which keys are held, where the mouse
// is (screen and world), and which keys were just pressed this frame.

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.up = false;
    this.down = false;
    this.left = false;
    this.right = false;
    this.sprint = false;
    this.dodge = false;
    this.mouseX = 0;
    this.mouseY = 0;
    this.mouseDown = false;
    this.mouseClicked = false; // true for one frame after a press
    this.pressed = new Set(); // keys pressed since last consume
    this.keys = new Set();
    this.enabled = true;

    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
      this.sync();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      this.sync();
    });
    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouseX = e.clientX - r.left;
      this.mouseY = e.clientY - r.top;
    });
    canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      this.mouseDown = true;
      this.mouseClicked = true;
      const r = canvas.getBoundingClientRect();
      this.mouseX = e.clientX - r.left;
      this.mouseY = e.clientY - r.top;
    });
    window.addEventListener('mouseup', () => {
      this.mouseDown = false;
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseDown = false;
      this.sync();
    });
  }

  sync() {
    const k = this.keys;
    this.up = k.has('KeyW') || k.has('ArrowUp');
    this.down = k.has('KeyS') || k.has('ArrowDown');
    this.left = k.has('KeyA') || k.has('ArrowLeft');
    this.right = k.has('KeyD') || k.has('ArrowRight');
    this.sprint = k.has('ShiftLeft') || k.has('ShiftRight');
    this.dodge = k.has('Space');
  }

  wasPressed(code) {
    return this.pressed.has(code);
  }

  consumePressed(code) {
    const had = this.pressed.has(code);
    this.pressed.delete(code);
    return had;
  }

  // Call once per frame after the game has read input.
  endFrame() {
    this.pressed.clear();
    this.mouseClicked = false;
  }
}
