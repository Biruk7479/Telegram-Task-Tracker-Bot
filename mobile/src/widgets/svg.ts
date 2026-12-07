// SVG strings for the widget SvgWidget: checkboxes, small icons, progress
// rings and calendar cells split diagonally between the two members.

const svg = (size: number, body: string, view = size) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${view} ${view}">${body}</svg>`;

export type CheckState = 'todo' | 'done' | 'partial' | 'missed' | 'excused';

// A round checkbox like the Reminder app's: an outline when open, a filled
// disc with a tick when done, a part-filled ring for a counter on its way.
export const checkSvg = (state: CheckState, color: string, track: string, onColor: string, size = 24, fraction = 0) => {
  const c = 12;
  const r = 10;
  switch (state) {
    case 'done':
      return svg(size, `<circle cx="${c}" cy="${c}" r="${r + 1}" fill="${color}"/>
<path d="M7.2 12.4l3.1 3.1 6.6-6.8" fill="none" stroke="${onColor}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`, 24);
    case 'partial': {
      const len = 2 * Math.PI * r;
      return svg(size, `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${track}" stroke-width="2"/>
<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round"
 stroke-dasharray="${len * Math.max(0.08, Math.min(1, fraction))} ${len}" transform="rotate(-90 ${c} ${c})"/>`, 24);
    }
    case 'missed':
      return svg(size, `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${color}" stroke-width="2"/>
<path d="M8.6 8.6l6.8 6.8M15.4 8.6l-6.8 6.8" stroke="${color}" stroke-width="2.2" stroke-linecap="round"/>`, 24);
    case 'excused':
      return svg(size, `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${color}" stroke-width="2" stroke-dasharray="3 2.6"/>
<path d="M8 12h8" stroke="${color}" stroke-width="2.2" stroke-linecap="round"/>`, 24);
    default:
      return svg(size, `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${color}" stroke-width="2"/>`, 24);
  }
};

export const plusSvg = (color: string, bg: string, size = 30) =>
  svg(size, `<circle cx="12" cy="12" r="12" fill="${bg}"/><path d="M12 7v10M7 12h10" stroke="${color}" stroke-width="2.2" stroke-linecap="round"/>`, 24);

export const refreshSvg = (color: string, size = 20) =>
  svg(size, `<path d="M19 12a7 7 0 1 1-2.05-4.95" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/>
<path d="M19 4.5V8h-3.5" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`, 24);

export const clockSvg = (color: string, size = 12) =>
  svg(size, `<circle cx="12" cy="12" r="9" fill="none" stroke="${color}" stroke-width="2.4"/>
<path d="M12 7.5V12l3 2" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`, 24);

export const flameSvg = (color: string, size = 14) =>
  svg(size, `<path d="M12 2.5c.6 3.2 4.8 5.6 4.8 10.3A4.8 4.8 0 0 1 12 17.6a4.8 4.8 0 0 1-4.8-4.8c0-2.2 1.1-3.6 2.2-4.8.2 1.6.9 2.6 2 3.1-.3-2.8.1-5.6.6-8.6z" fill="${color}"/>
<path d="M12 21.5a3.4 3.4 0 0 1-3.4-3.4c0-1.6 1.6-2.9 3.4-4.6 1.8 1.7 3.4 3 3.4 4.6a3.4 3.4 0 0 1-3.4 3.4z" fill="${color}" opacity="0.55"/>`, 24);

// A progress ring; `glow` adds a soft inner disc so a full ring reads as a badge.
export const ringSvg = (fraction: number, color: string, track: string, size = 40, stroke = 5, fill?: string) => {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, fraction));
  const disc = fill ? `<circle cx="${size / 2}" cy="${size / 2}" r="${r - stroke / 2 - 1}" fill="${fill}"/>` : '';
  const arc = f > 0
    ? `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}"
 stroke-linecap="round" stroke-dasharray="${c * f} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`
    : '';
  return svg(size, `${disc}<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${track}" stroke-width="${stroke}"/>${arc}`);
};

// Top-left triangle = first member, bottom-right = second. `ring` outlines today.
export const splitCellSvg = (a: string, b: string, size: number, ring?: string) => {
  const s = size;
  const outline = ring
    ? `<rect x="1" y="1" width="${s - 2}" height="${s - 2}" rx="${s * 0.26}" fill="none" stroke="${ring}" stroke-width="2"/>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">
<defs><clipPath id="r"><rect width="${s}" height="${s}" rx="${s * 0.26}"/></clipPath></defs>
<g clip-path="url(#r)">
<polygon points="0,0 ${s},0 0,${s}" fill="${a}"/>
<polygon points="${s},0 ${s},${s} 0,${s}" fill="${b}"/>
</g>${outline}
</svg>`;
};
