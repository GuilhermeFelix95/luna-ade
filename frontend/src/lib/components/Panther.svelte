<script lang="ts">
  import type { Mood } from '../mood.ts';

  // The same drawing as pantera.svg, with the parts that move apart.
  let { mood = 'idle', size }: { mood?: Mood; size: number } = $props();

  // How long each mood rests and holds its pose, in ms. Poses that alternate on
  // a timer repaint a few times a second; a CSS animation would repaint the
  // window without pause. An error holds still.
  const pace: Partial<Record<Mood, [rest: number, pose: number]>> = {
    idle: [5000, 160],
    think: [1400, 1400],
    work: [450, 450],
    wait: [1500, 1500],
    done: [400, 400],
  };
  let posed = $state(false);
  $effect(() => {
    const times = pace[mood];
    if (!times || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let timer = setTimeout(function turn() {
      posed = !posed;
      timer = setTimeout(turn, times[posed ? 1 : 0]);
    }, times[0]);
    return () => {
      clearTimeout(timer);
      posed = false;
    };
  });
</script>

<svg
  data-luna="logo"
  class={[mood, { posed }]}
  style:width="{size}px"
  style:height="{size}px"
  viewBox="0 0 256 256"
  aria-hidden="true"
>
  <g class="head">
    <!-- Ears and silhouette -->
    <path
      fill="#151820"
      stroke="#555B6B"
      stroke-width="3"
      stroke-linejoin="round"
      d="M128 43C109 43 93 48 79 56 67 41 45 27 32 38 19 49 25 78 34 96 26 115 26 139 35 159 45 183 69 197 91 210L128 232l37-22c22-13 46-27 56-51 9-20 9-44 1-63 9-18 15-47 2-58-13-11-35 3-47 18-14-8-30-13-49-13Z"
    />
    <path class="ear l" fill="#363C49" d="M39 52c7-5 20 5 29 15L45 85c-7-13-10-28-6-33Z" />
    <path class="ear r" fill="#363C49" d="M217 52c-7-5-20 5-29 15l23 18c7-13 10-28 6-33Z" />
    <!-- angular brow and cheek planes -->
    <path
      fill="#292E39"
      d="M45 105 75 79l38 12 15 34-26-20-42 7-18 27Zm166 0-30-26-38 12-15 34 26-20 42 7 18 27Z"
    />
    <path
      fill="#333946"
      d="m38 140 22 12 36-5 15 25-20 28c-29-15-47-31-53-60Zm180 0-22 12-36-5-15 25 20 28c29-15 47-31 53-60Z"
    />
    <g class="eye l">
      <path fill="#DFF4FF" d="M57 116c17-3 33 1 49 12-5 10-16 15-27 12-12-3-20-12-22-24Z" />
      <path class="pupil" fill="#151820" d="M74 117c6 0 12 2 18 4-2 8-6 13-9 13s-7-6-9-17Z" />
    </g>
    <g class="eye r">
      <path fill="#DFF4FF" d="M199 116c-17-3-33 1-49 12 5 10 16 15 27 12 12-3 20-12 22-24Z" />
      <path class="pupil" fill="#151820" d="M182 117c-6 0-12 2-18 4 2 8 6 13 9 13s7-6 9-17Z" />
    </g>
    <g class="happy" fill="none" stroke="#DFF4FF" stroke-width="7" stroke-linecap="round">
      <path d="M62 130q21-18 42 0" />
      <path d="M152 130q21-18 42 0" />
    </g>
    <!-- Nose bridge, muzzle and jaw -->
    <path fill="#414755" d="m128 121-19 35 19 7 19-7Z" />
    <path
      fill="#242935"
      d="M128 164c-13-13-35-12-45 2-9 13 0 30 16 39l29 16 29-16c16-9 25-26 16-39-10-14-32-15-45-2Z"
    />
    <path
      fill="#0C0E13"
      d="M111 163q17-6 34 0c4 2 4 6 1 9l-13 10v9q9 8 22 1l3 5q-17 9-30-2-13 11-30 2l3-5q13 7 22-1v-9l-13-10c-3-3-3-7 1-9Z"
    />
    <path fill="#626A79" d="M112 205q16 6 32 0l-16 10Z" />
    <g fill="#565D6A">
      <circle cx="96" cy="173" r="2.5" />
      <circle cx="103" cy="181" r="2" />
      <circle cx="160" cy="173" r="2.5" />
      <circle cx="153" cy="181" r="2" />
    </g>
  </g>
</svg>

<style>
  svg {
    display: block;
    flex: none;
    overflow: visible;
    transform: translateZ(0);
    backface-visibility: hidden;
  }
  .head {
    transform-origin: 128px 200px;
    transition: transform var(--motion-spring);
  }
  .eye,
  .ear {
    transform-box: fill-box;
    transform-origin: center;
    transition:
      transform var(--motion-base),
      opacity var(--motion-fast);
  }
  .pupil {
    transition: transform var(--motion-base);
  }
  .eye path:not(.pupil) {
    transition: fill var(--motion-fast);
  }
  .happy {
    opacity: 0;
    transition: opacity var(--motion-fast);
  }
  .idle.posed .eye {
    transform: scaleY(0.08);
    transition-duration: 90ms;
  }
  .think .pupil {
    transform: translateX(-5px);
  }
  .think.posed .pupil,
  .work.posed .pupil {
    transform: translateX(5px);
  }
  .think.posed .ear.r {
    transform: rotate(12deg);
  }
  .work.posed .head {
    transform: translateY(4px);
  }
  .wait.posed .head {
    transform: rotate(9deg);
  }
  .wait .eye path:not(.pupil) {
    fill: #ffd479;
  }
  .done.posed .head {
    transform: translateY(-14px);
  }
  .done .eye {
    opacity: 0;
  }
  .done .happy {
    opacity: 1;
  }
  .error .head {
    transform: rotate(-8deg);
  }
  .error .eye path:not(.pupil) {
    fill: #ff8a8a;
  }
</style>
