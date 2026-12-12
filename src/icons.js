const paths = {
  book: '<path d="M4 19V5c3-1 5-.5 8 1 3-1.5 5-2 8-1v14c-3-1-5-.5-8 1-3-1.5-5-2-8-1Z"/><path d="M12 6v14"/>',
  chess: '<path d="m7 10 1-5 4 2c5-1 7 2 7 6l-1 4 2 2v2H5v-2l3-3c3 0 4-2 4-4l-3 2-4-2 2-2Z"/><path d="M9.5 10h.1M7 18h11"/>',
  checkers: '<circle cx="10" cy="10" r="6"/><path d="M8 16a6 6 0 1 0 8-9"/><circle cx="10" cy="10" r="2.8"/>',
  series: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/><path d="M15 4h4a1 1 0 0 1 1 1v4M9 20H5a1 1 0 0 1-1-1v-4"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3 19v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m1-14a3 3 0 0 1 0 6m5 8v-2a4 4 0 0 0-3-3.85"/>',
  player: '<circle cx="12" cy="8" r="3.3"/><path d="M5 19v-1.3a4.7 4.7 0 0 1 4.7-4.7h4.6a4.7 4.7 0 0 1 4.7 4.7V19"/>',
  link: '<path d="M10 13.5a4 4 0 0 0 5.65 0l3.2-3.2a4 4 0 0 0-5.65-5.65L11.5 6.4m2.5 4.1a4 4 0 0 0-5.65 0l-3.2 3.2a4 4 0 0 0 5.65 5.65l1.7-1.7"/>',
  history: '<path d="M4 12a8 8 0 1 1 2.3 5.7M4 12V6m0 6h6m2-4v4l2 2"/>',
  flip: '<path d="m8 3-4 4 4 4M4 7h12m0 14 4-4-4-4m4 4H8"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  crown: '<path d="M3 6l5 5 4-6 4 6 5-5-2 12H5L3 6Zm2 9h14"/>',
  trophy: '<path d="M8 3h8v6a4 4 0 0 1-8 0V3Zm0 2H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 2v5m-4 3h8m-6-3h4"/>',
};

export function icon(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + '</svg>';
}
