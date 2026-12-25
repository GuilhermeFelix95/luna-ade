/** Cuts sit on the beat of house-vibez.mp3 (~122 BPM, 14.76 frames per beat at 30 fps). */
export const cuts = {
  intro: [0, 89],
  panes: [89, 207],
  chat: [207, 295],
  approval: [295, 339],
  review: [339, 443],
  publish: [443, 517],
  outro: [517, 600],
} as const;

export const span = ([from, to]: readonly [number, number]) => ({
  from,
  durationInFrames: to - from,
});
