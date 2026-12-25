/** Size of the cropped recordings in public/. All rects use these pixels. */
export const SOURCE = { width: 3072, height: 1586 };

/** [centre x, centre y, zoom]: what the window looks at. */
export type View = [number, number, number];

export type Mask = { x: number; y: number; width: number; height: number; color: string };

export type Clip = {
  take: number;
  /** Second of the recording where the clip starts. */
  at: number;
  /** Frames on screen. */
  frames: number;
  speed?: number;
  view?: [View, View];
  masks?: Mask[];
};

const full: View = [1536, 793, 1];
const still = (view: View): [View, View] => [view, view];

// Terminal pane of take 8: hides the plan name and notices that are not Luna's.
export const terminalMasks: Mask[] = [
  { x: 1745, y: 978, width: 480, height: 30, color: "#0b0d14" },
  { x: 1610, y: 1064, width: 1320, height: 36, color: "#0b0d14" },
  { x: 1610, y: 1424, width: 1320, height: 34, color: "#0b0d14" },
];

export const panes: Clip[] = [
  { take: 6, at: 0.3, frames: 21 },
  { take: 6, at: 21, frames: 24 },
  { take: 6, at: 52, frames: 24 },
  { take: 8, at: 5, frames: 81, masks: terminalMasks, view: [full, [1700, 880, 1.08]] },
];

export const chat: Clip[] = [
  {
    take: 4,
    at: 2.6,
    frames: 72,
    speed: 1.7,
    view: [
      [1580, 860, 1.7],
      [1580, 880, 1.9],
    ],
  },
  {
    take: 8,
    at: 6,
    frames: 48,
    masks: terminalMasks,
    view: [
      [2290, 1150, 1.9],
      [2290, 1140, 2.05],
    ],
  },
];

export const review: Clip[] = [
  {
    take: 2,
    at: 125.6,
    frames: 75,
    view: [
      [1536, 1010, 1.7],
      [1400, 1040, 1.9],
    ],
  },
  {
    take: 5,
    at: 1.2,
    frames: 105,
    speed: 2.4,
    view: [
      [2330, 520, 1.9],
      [2330, 500, 2],
    ],
  },
];

export const publish: Clip[] = [
  {
    take: 5,
    at: 11.8,
    frames: 66,
    speed: 1.6,
    view: [
      [2330, 1300, 1.9],
      [2330, 1330, 2],
    ],
  },
  { take: 5, at: 41.8, frames: 42, view: still([1536, 700, 1.7]) },
  { take: 5, at: 45.2, frames: 42, view: still([2330, 1300, 1.9]) },
];
