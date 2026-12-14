/**
 * Fine line icons, 24 px, drawn with a 1.3 stroke.
 *
 * They are generic drawings, not brand marks: a screen, a pad, a cloud. Replace a
 * value here with an approved asset when one exists.
 */
const svg = (body) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;

export const ICONS = {
  play: svg('<path d="M8 5.5l10 6.5-10 6.5z"/>'),
  stop: svg('<rect x="7" y="7" width="10" height="10" rx="1.5"/>'),
  pause: svg('<path d="M9.5 6v12M14.5 6v12"/>'),
  resume: svg('<path d="M8 5.5l10 6.5-10 6.5z"/>'),
  screen: svg('<rect x="3" y="4.5" width="18" height="12" rx="1.5"/><path d="M8 20h8"/><path d="M12 10.5v-4M10 8.5l2-2 2 2"/>'),
  image: svg('<rect x="3" y="5" width="18" height="14" rx="1.5"/><circle cx="8.5" cy="10" r="1.3"/><path d="M4 17l5-5 4 4 3-3 4 4"/>'),
  history: svg('<path d="M4 12a8 8 0 1 0 3-6.2"/><path d="M3.5 4.5v4h4"/><path d="M12 8v4.5l3 1.8"/>'),
  tv: svg('<rect x="2.5" y="4.5" width="19" height="12.5" rx="1.5"/><path d="M8 20.5h8"/>'),
  settings: svg('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  back: svg('<path d="M14 5l-7 7 7 7"/>'),
  chevron: svg('<path d="M9 5l7 7-7 7"/>'),
  sound: svg('<path d="M4 10v4h3l4 3.5v-15L7 10z"/><path d="M15 9.5a4 4 0 0 1 0 5M17.5 7a7 7 0 0 1 0 10"/>'),
  mute: svg('<path d="M4 10v4h3l4 3.5v-15L7 10z"/><path d="M15 9.5l5 5M20 9.5l-5 5"/>'),
  link: svg('<path d="M10 14a3.5 3.5 0 0 0 5 0l2.5-2.5a3.5 3.5 0 0 0-5-5L11 8"/><path d="M14 10a3.5 3.5 0 0 0-5 0L6.5 12.5a3.5 3.5 0 0 0 5 5L13 16"/>'),
  pad: svg('<path d="M4.5 9.5h15l1 7.5a2 2 0 0 1-2.5 1.8L15 17H9l-3 1.8A2 2 0 0 1 3.5 17z"/><path d="M8 11.5v3M6.5 13h3"/><circle cx="16.5" cy="13" r="1"/>'),
  desktop: svg('<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16.5V20"/>'),
  phone: svg('<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>'),
  cloud: svg('<path d="M7 17.5h10a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8 9.2 3.9 3.9 0 0 0 7 17.5z"/>'),
  dots: svg('<circle cx="7" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="17" cy="12" r="1"/>'),
  game: svg('<path d="M4.5 9.5h15l1 7.5a2 2 0 0 1-2.5 1.8L15 17H9l-3 1.8A2 2 0 0 1 3.5 17z"/><circle cx="16.5" cy="13" r="1"/>'),
  volume: svg('<path d="M5 10v4h3l3.5 3V7L8 10z"/><path d="M15 9.5a4 4 0 0 1 0 5"/>'),
  trash: svg('<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>')
};
