/* Kleine, herbruikbare UI-hulpmiddelen. */
export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const icon = (name, size = 22) => `<svg width="${size}" height="${size}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

/** Kondigt iets aan voor schermlezers zonder visuele melding. */
export function announce(text) { const l = $('live'); l.textContent = ''; setTimeout(() => { l.textContent = text; }, 30); }

/** Melding met "ongedaan maken" (verdwijnt na 7 s). */
let undoTimer = 0, undoFn = null;
export function offerUndo(text, fn) {
  $('undotxt').textContent = text; undoFn = fn; $('undo').hidden = false;
  clearTimeout(undoTimer); undoTimer = setTimeout(hideUndo, 7000);
}
export function hideUndo() { $('undo').hidden = true; undoFn = null; }
export function initUndo() { $('undobtn').addEventListener('click', () => { const f = undoFn; hideUndo(); f && f(); }); }
