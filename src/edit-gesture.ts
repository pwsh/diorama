// Which text / colour field is being edited right now — so the undo history can
// record one step per editing session instead of one per keystroke (or per
// colour-picker mousemove).
//
// Text and colour fields write the model on every `input` event because the
// scene previews the edit live. Planner.save() asks activeEditGesture() while
// that event is being handled: the same non-null object as last time means "the
// same field, still being edited", and the save folds into the previous step.
//
// A session ends when the field commits (`change`), loses focus, or the pointer
// goes down anywhere else. The last one matters because the 2D canvas
// preventDefault()s its presses, so a canvas click does not blur the field.
//
// No DOM access at import time; installEditGesture() is idempotent.

interface EditSession { el: EventTarget }

let session: EditSession | null = null;
let active: EditSession | null = null;

const TEXT_TYPES = new Set(['text', 'search', 'url', 'email', 'tel', 'password', 'color']);

function isLiveField(t: EventTarget | null): boolean {
  return t instanceof HTMLTextAreaElement
    || (t instanceof HTMLInputElement && TEXT_TYPES.has(t.type));
}

/** Identity of the field edit whose `input` event is being handled, else null. */
export function activeEditGesture(): object | null { return active; }

let installed = false;

export function installEditGesture(doc: Document = document): void {
  if (installed) return;
  installed = true;
  const end = (): void => { session = null; };
  // Capture, so this runs before the field's own @input handler. Cleared in a
  // task, not a microtask: microtasks run BETWEEN the listeners of a real event.
  doc.addEventListener('input', e => {
    if (!isLiveField(e.target)) return;
    if (session?.el !== e.target) session = { el: e.target! };
    active = session;
    setTimeout(() => { active = null; }, 0);
  }, true);
  doc.addEventListener('change', e => { if (e.target === session?.el) end(); }, true);
  doc.addEventListener('focusout', e => { if (e.target === session?.el) end(); }, true);
  // Pressing the same colour swatch again opens the picker for a NEW edit.
  doc.addEventListener('pointerdown', e => {
    if (e.target !== session?.el || (e.target as HTMLInputElement).type === 'color') end();
  }, true);
}
