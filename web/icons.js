// A compact set of local, hand-drawn outline icons.
'use strict';
const paths = {
  wave:'M3 10v4m4-8v12m5-15v18m5-15v12m4-8v4',
  history:'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2',
  memory:'M12 6q-1-5-6-2-2 1-1 4-4 2-2 6l2 1q-2 4 2 6 4 1 5-3V6q1-5 6-2 2 1 1 4 4 2 2 6l-2 1q2 4-2 6-4 1-5-3M5 8q3 0 3 3m11-3q-3 0-3 3M5 15l2-1m12 1-2-1',
  checklist:'m3 6 1.8 2L8 4m3 2h10M3 13l1.8 2L8 11m3 2h10M3 20h4m4 0h10',
  sound:'M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8m3-11q7 7 0 14',
  mute:'M3 9h4l5-4v14l-5-4H3zM16 9l6 6m-6 0 6-6',
  gear:'M9.6 2.5h4.8l.55 2.7 2.14 1.22 2.6-.86 2.34 4.1-2.07 1.84v1.4l2.04 1.74-2.4 4.08-2.72-.86-2 1.22-.54 2.42H9.65l-.58-2.48-2.03-1.18-2.62.86L2 14.62l2.08-1.84v-1.35L2 9.64l2.37-4.1 2.66.86 2-1.2zM15.6 12a3.6 3.6 0 1 1-7.2 0 3.6 3.6 0 1 1 7.2 0',
  chip:'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3m-6 14v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
  bolt:'m14 2-11 12h8l-1 8 11-13h-8z',
  timer:'M20 14a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 10v4l2 1M9 2h6m-3 0v3m6 2 2-2',
  note:'M12 4H5Q3 4 3 6v13q0 2 2 2h13q2 0 2-2v-7M10 11l8-8q1-1 2 0l1 1q1 1 0 2l-8 8-4 1zM16 5l3 3',
  scan:'M3 8V5q0-2 2-2h3m8 0h3q2 0 2 2v3M3 16v3q0 2 2 2h3m8 0h3q2 0 2-2v-3M16 12a4 4 0 1 0-8 0 4 4 0 1 0 8 0',
  chevron:'m9 6 6 6-6 6', down:'m6 9 6 6 6-6', back:'M20 12H4m7-7-7 7 7 7',
  plus:'M12 4v16M4 12h16', x:'M6 6l12 12M6 18 18 6', check:'m4 13 5 5L20 6',
  clip:'M20 12 11 21C4 27-3 18 3 12l9-9c5-5 12 2 7 7l-9 9c-3 2-6-2-4-4l8-8',
  camera:'M3 7h4l2-3h6l2 3h4q1 0 1 2v10q0 1-1 1H3q-1 0-1-1V9q0-2 1-2M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  mic:'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1m-7 8v3m-3 0h6',
  send:'M12 20V4m-7 7 7-7 7 7', stop:'M6 6h12v12H6z', cube:'m12 2 9 5v10l-9 5-9-5V7zm0 10 9-5m-9 5L3 7m9 5v10',
  bulb:'M9 17h6q0-2 2-4a7 7 0 1 0-10 0q2 2 2 4M10 21h4',
  globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-8 10 0 20 8-10 0-20',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15m-9 4v7m4-7v7',
  copy:'M9 8h12v13H9zM15 5V3H3v13h3', folder:'M2 6V4h8l3 3h9v13H2z',
  shield:'m12 2 9 4v5q0 7-9 11-9-4-9-11V6zm-4 10 3 3 5-6',
  external:'M12 4H4v16h16v-8m-9 1L21 3m-7 0h7v7',
  keyboard:'M2 5h20v14H2zM6 9h.3M10 9h.3M14 9h.3M18 9h.3M6 12h.3M10 12h.3M14 12h.3M18 12h.3M8 15h8',
  power:'M12 2v10m-5-7a9 9 0 1 0 10 0', file:'M5 2h9l5 5v15H5zM14 2v6h5M9 13h6m-6 4h5',
  play:'M6 3v18l14-9z', pause:'M8 5v14m8-14v14', battery:'M2 7h18v10H2zM22 10v4M5 10v4m3-4v4m3-4v4',
  refresh:'M20 9a8 8 0 1 0 0 7m0-13v6h-6'
};
function icon(key){
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="'+(key==='stop'?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+(paths[key]||paths.wave)+'"/></svg>';
}
document.querySelectorAll('[data-i]').forEach(el=>el.outerHTML=icon(el.dataset.i));
