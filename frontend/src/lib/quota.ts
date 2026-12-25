import { usageLevel } from './view.ts';

// The line under the box has room for the two windows that run out first.
export const quotaParts = (windows: { minutes: number; percent: number }[]) =>
  windows
    .filter((w) => w.minutes <= 10_080)
    .map((w) => ({
      text: `${w.minutes >= 10_080 ? '7d' : `${w.minutes / 60}h`} ${Math.round(w.percent)}%`,
      level: usageLevel(Math.round(w.percent)),
    }));
