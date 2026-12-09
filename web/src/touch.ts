// On-screen controls for phones: a joystick for the four direction buttons, and elements with
// data-btn that press that logical button while touched.
import * as K from "./input";

const LEFT = 0, RIGHT = 1, UP = 2, DOWN = 3;

/** iOS Safari ignores user-scalable=no: block double-tap and pinch zoom by hand. */
function blockZoom(): void {
  const editable = (t: EventTarget | null) => t instanceof Element && !!t.closest("input, textarea, button, select");
  let lastEnd = 0;
  document.addEventListener("touchend", (e) => {
    if (e.timeStamp - lastEnd < 400 && !editable(e.target)) e.preventDefault();
    lastEnd = e.timeStamp;
  }, { passive: false });
  document.addEventListener("touchmove", (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  for (const ev of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(ev, (e) => e.preventDefault());
  document.addEventListener("dblclick", (e) => e.preventDefault());
}

/** Safari's 100vh counts the area under its toolbars: size the page to the height actually visible. */
function fitViewport(): void {
  const fit = () => document.documentElement.style.setProperty("--app-h", window.innerHeight + "px");
  fit();
  window.addEventListener("resize", fit);
  window.addEventListener("orientationchange", () => { fit(); setTimeout(fit, 300); });
  window.visualViewport?.addEventListener("resize", fit);
}

/** Eight-way stick: the knob follows the finger; outside the dead zone the angle picks one of 8 directions. */
function setupStick(stick: HTMLElement): void {
  const knob = stick.querySelector<HTMLElement>(".knob")!;
  let id = -1, held: number[] = [];
  const set = (btns: number[], time: number) => {
    for (const b of held) if (!btns.includes(b)) K.touch(b, false, time);
    for (const b of btns) K.touch(b, true, time);
    held = btns;
  };
  const update = (e: PointerEvent) => {
    const r = stick.getBoundingClientRect(), R = r.width / 2;
    let dx = e.clientX - (r.left + R), dy = e.clientY - (r.top + R);
    const len = Math.hypot(dx, dy), max = R * 0.6;
    if (len > max) { dx *= max / len; dy *= max / len; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    if (len < R * 0.25) return set([], e.timeStamp);
    const sector = Math.round(Math.atan2(-dy, dx) / (Math.PI / 4));   // 0 = right, 2 = up, ±4 = left, -2 = down
    const dirs: Record<number, number[]> = { 0: [RIGHT], 1: [RIGHT, UP], 2: [UP], 3: [LEFT, UP], 4: [LEFT], [-4]: [LEFT], [-3]: [LEFT, DOWN], [-2]: [DOWN], [-1]: [RIGHT, DOWN] };
    set(dirs[sector], e.timeStamp);
  };
  stick.addEventListener("pointerdown", (e) => {
    e.preventDefault(); e.stopPropagation();
    if (id !== -1) return;
    id = e.pointerId; stick.setPointerCapture(id); stick.classList.add("on"); update(e);
  });
  stick.addEventListener("pointermove", (e) => { if (e.pointerId === id) { e.preventDefault(); update(e); } });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = -1; stick.classList.remove("on"); knob.style.transform = ""; set([], e.timeStamp);
  };
  stick.addEventListener("pointerup", end);
  stick.addEventListener("pointercancel", end);
  stick.addEventListener("lostpointercapture", end);
}

export function setupTouch(): void {
  blockZoom();
  fitViewport();
  const pad = document.getElementById("touch");
  if (!pad) return;
  const stick = document.getElementById("stick");
  if (stick) setupStick(stick);
  const held = new Map<number, number[]>();       // pointerId -> buttons it holds
  const setFor = (id: number, btns: number[], time: number) => {
    for (const b of held.get(id) ?? []) if (!btns.includes(b)) K.touch(b, false, time);
    for (const b of btns) K.touch(b, true, time);
    held.set(id, btns);
  };
  const btnsAt = (x: number, y: number): number[] => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const t = el?.closest("[data-btn]") as HTMLElement | null;
    return t ? t.dataset.btn!.split(",").map(Number) : [];
  };
  const down = (e: PointerEvent) => { e.preventDefault(); setFor(e.pointerId, btnsAt(e.clientX, e.clientY), e.timeStamp); };
  const move = (e: PointerEvent) => { if (held.has(e.pointerId)) { e.preventDefault(); setFor(e.pointerId, btnsAt(e.clientX, e.clientY), e.timeStamp); } };
  const up = (e: PointerEvent) => { if (!held.has(e.pointerId)) return; setFor(e.pointerId, [], e.timeStamp); held.delete(e.pointerId); };
  pad.addEventListener("pointerdown", down);
  pad.addEventListener("pointermove", move);
  pad.addEventListener("pointerup", up);
  pad.addEventListener("pointercancel", up);
  pad.addEventListener("contextmenu", (e) => e.preventDefault());
  pad.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false });   // no callout / zoom on the pad
}
