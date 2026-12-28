const svg = p => `<svg viewBox="0 0 32 32" aria-hidden="true">${p}</svg>`, line = (d, w = 3) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`, fill = d => `<path d="${d}" fill="currentColor"/>`;
export const BOOSTS = ['Airstrike', 'Freeze', 'Shield'];
export const ICON = {
  0: svg(fill('M16 2l3 10 11 6v3l-11-3v6l4 3v2l-7-2-7 2v-2l4-3v-6L2 21v-3l11-6z')), 1: svg(line('M16 3v26M4.700 9.500l22.600 13M27.300 9.500l-22.600 13M12 5l4 4 4-4M12 27l4-4 4 4')), 2: svg(fill('M16 2l12 4v9c0 8-5 12-12 15C9 27 4 23 4 15V6z')),
  dmg: svg(fill('M12 28V13c0-6 4-10 4-10s4 4 4 10v15z')), rate: svg(fill('M18 2L6 18h8l-2 12 14-18h-9z')), crit: svg(line('M16 3v6M16 23v6M3 16h6M23 16h6') + '<circle cx="16" cy="16" r="8" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="16" cy="16" r="2.500" fill="currentColor"/>'),
  frost: svg(line('M16 3v26M4.700 9.500l22.600 13M27.300 9.500l-22.600 13')), greed: svg(line('M5 28V6h22v22M11 17h10M16 12v10')), pierce: svg(line('M3 16h24M20 8l8 8-8 8M12 7v18')), wide: svg(line('M16 28V5M16 28L5 9M16 28L27 9')),
  recruit: svg('<circle cx="13" cy="10" r="6" fill="currentColor"/>' + fill('M2 28c0-7 5-10 11-10s11 3 11 10z') + line('M26 6v8M22 10h8')), blocker: svg('<circle cx="16" cy="16" r="12" fill="none" stroke="currentColor" stroke-width="3.500"/>' + line('M8 8l16 16', 3.5)),
  boom: svg(fill('M16 1l4 8 8-3-3 8 6 5-8 2 1 9-8-5-8 5 1-9-8-2 6-5-3-8 8 3z')), chain: svg(line('M4 6l9 6-4 5 11 3-3 5 11 3')), drone: svg('<circle cx="7" cy="9" r="4.500" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="25" cy="9" r="4.500" fill="none" stroke="currentColor" stroke-width="3"/>' + line('M9 12l5 5M23 12l-5 5') + fill('M11 15h10v9H11z')),
  sound: svg(fill('M4 12h6l8-7v22l-8-7H4z') + line('M22 11c3 3 3 7 0 10M25.500 7c5 5 5 13 0 18')), muted: svg(fill('M4 12h6l8-7v22l-8-7H4z') + line('M22 12l7 8M29 12l-7 8')),
  gun: svg(fill('M3 9h24v3h2v4h-9l-2 4h-5l-3 7H4l3-11H3z')),
  last: svg(line('M27 16a11 11 0 1 1-4-8.500M27 3v7h-7')), od: svg(fill('M17 1c1 7 9 9 9 19 0 6-4 11-10 11S6 26 6 20c0-4 2-7 4-9 0 3 1 5 3 6 0-6 1-11 4-16z')),
};
