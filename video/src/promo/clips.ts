// Same recordings as the loop, recut for the presentation.
import { type Clip, terminalMasks } from "../clips";

export const panes: Clip[] = [
  { take: 6, at: 0.3, frames: 15 },
  { take: 6, at: 21, frames: 15 },
  { take: 6, at: 52, frames: 15 },
  { take: 8, at: 5, frames: 73, masks: terminalMasks },
];

export const chat: Clip[] = [
  {
    take: 4,
    at: 2.6,
    frames: 56,
    speed: 2.2,
    view: [
      [1580, 860, 1.6],
      [1580, 880, 1.8],
    ],
  },
  {
    take: 8,
    at: 6,
    frames: 32,
    masks: terminalMasks,
    view: [
      [2290, 1150, 1.8],
      [2290, 1140, 1.95],
    ],
  },
];

export const review: Clip[] = [
  {
    take: 2,
    at: 125.6,
    frames: 52,
    view: [
      [1536, 1010, 1.55],
      [1400, 1040, 1.75],
    ],
  },
  {
    take: 5,
    at: 2,
    frames: 52,
    speed: 4,
    view: [
      [2330, 520, 1.8],
      [2330, 500, 1.95],
    ],
  },
];

export const publish: Clip[] = [
  {
    take: 5,
    at: 11.8,
    frames: 32,
    speed: 3,
    view: [
      [2330, 1300, 1.8],
      [2330, 1330, 1.95],
    ],
  },
  {
    take: 5,
    at: 41.8,
    frames: 18,
    view: [
      [1536, 700, 1.6],
      [1536, 700, 1.65],
    ],
  },
  {
    take: 5,
    at: 45.2,
    frames: 24,
    view: [
      [2200, 1420, 2.4],
      [2200, 1420, 2.55],
    ],
  },
];
