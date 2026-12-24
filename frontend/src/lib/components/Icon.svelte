<script lang="ts">
  const paths = {
    plus: 'M12 5v14M5 12h14',
    left: 'M15 6l-6 6 6 6',
    right: 'M9 6l6 6-6 6',
    down: 'M6 9l6 6 6-6',
    up: 'M12 19V5M6 11l6-6 6 6',
    close: 'M6 6l12 12M18 6L6 18',
    folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    settings: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4',
    diff: 'M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM12 8v6M9 11h6M9 17h6',
    terminal: 'M5 8l4 4-4 4M12 17h7',
    shield: 'M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6zM9 12l2 2 4-4',
    zap: 'M13 3L5 14h6l-1 7 8-11h-6z',
    branch:
      'M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9',
    gauge: 'M4 18a9 9 0 1 1 16 0M12 14l4-4',
    refresh: 'M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6',
  };
  let { name }: { name: keyof typeof paths } = $props();
</script>

<svg viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>
