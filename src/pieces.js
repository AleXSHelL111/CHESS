const outlines = {
  p: '<path d="M22.5 8a6 6 0 0 1 4.1 10.4c3.3 2 4.4 5 4.4 7.6H14c0-2.6 1.1-5.6 4.4-7.6A6 6 0 0 1 22.5 8Z"/><path d="M16 26h13l2 5 4 3v4H10v-4l4-3 2-5Z"/><path d="M14 31h17m-20 3h23"/>',
  r: '<path d="M11 8h5v5h4V8h5v5h4V8h5v10l-5 5v8l5 4v3H11v-3l5-4v-8l-5-5V8Z"/><path d="M12 18h21m-17 5h13m-13 8h13m-18 4h23"/>',
  n: '<path d="m14 13 1-7 6 4c11-2 17 6 16 17l-3 8v3H10v-4l5-5c6-1 9-5 8-9l-5 4-6-1-4-4 6-6Z"/><path d="M32 29c4-8 .5-14-6-16m-16 21h24m-20-15 2-1m3-4 .1-.1"/>',
  b: '<path d="M22.5 6a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6ZM22.5 11c-2.5 3.8-8.5 6.5-8.5 12 0 3 2 5 4.5 6h8c2.5-1 4.5-3 4.5-6 0-4.5-4-7-8.5-12Z"/><path d="M19 29h7l3 5 5 1v3H11v-3l5-1 3-5Zm-5 5h17m-4-18-6 7"/>',
  q: '<path d="m9 15 7 6 1-9 5.5 8 5.5-8 1 9 7-6-4 15 2 4v4H11v-4l2-4-4-15Z"/><circle cx="8.5" cy="12.5" r="2"/><circle cx="17" cy="9.5" r="2"/><circle cx="22.5" cy="8" r="2"/><circle cx="28" cy="9.5" r="2"/><circle cx="36.5" cy="12.5" r="2"/><path d="M13 30h19m-21 4h23m-19-9h15"/>',
  k: '<path d="M22.5 5v10M18 9h9"/><path d="M22.5 28c-7-2-12.5-5-12.5-10 0-4.6 7.5-7 12.5.5C27.5 11 35 13.4 35 18c0 5-5.5 8-12.5 10Z"/><path d="M15 27c4-2 11-2 15 0v5l3 3v3H12v-3l3-3v-5Zm0 5h15m-18 3h21m-10.5-16v6"/>',
};

export function chessPiece(piece) {
  const white = piece[0] === 'w';
  const fill = white ? '#fff9e9' : '#273a31';
  const stroke = white ? '#303f31' : '#101e17';
  const detail = white ? stroke : '#a9baaa';
  return '<svg class="piece" viewBox="0 0 45 45" aria-hidden="true"><g fill="' + fill
    + '" stroke="' + stroke + '" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">'
    + outlines[piece[1]].replaceAll(/<path d="(M(?:14 31|12 18|32 29|22\.5 5|13 30)[^"]*)"/g,
      '<path fill="none" stroke="' + detail + '" d="$1"')
    + '</g></svg>';
}
