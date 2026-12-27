<script lang="ts">
  const paths = {
    plus: 'M12 5v14M5 12h14',
    min: 'M5 12h14',
    grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    left: 'M15 6l-6 6 6 6',
    right: 'M9 6l6 6-6 6',
    down: 'M6 9l6 6 6-6',
    up: 'M12 19V5M6 11l6-6 6 6',
    stop: 'M8 8h8v8H8zM10 10h4v4h-4zM10 12h4',
    pencil: 'M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z',
    archive: 'M3 7h18M5 7v12h14V7M3 3h18v4H3zM10 12h4',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
    close: 'M6 6l12 12M18 6L6 18',
    visuals:
      'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM3 17l5-5 4 4 4-6 5 7M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0Z',
    folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    settings: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4',
    diff: 'M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM12 8v6M9 11h6M9 17h6',
    terminal: 'M5 8l4 4-4 4M12 17h7',
    chat: 'M4 5h16v11H9l-5 4z',
    shield: 'M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6zM9 12l2 2 4-4',
    zap: 'M13 3L5 14h6l-1 7 8-11h-6z',
    branch:
      'M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9',
    globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
    gauge: 'M4 18a9 9 0 1 1 16 0M12 14l4-4',
    refresh: 'M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6',
    file: 'M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
    eye: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    code: 'M8 7l-5 5 5 5M16 7l5 5-5 5',
    clip: 'M20 11l-8.500 8.500a5 5 0 0 1-7-7L13 4a3.300 3.300 0 0 1 4.700 4.700l-8.500 8.500a1.700 1.700 0 0 1-2.400-2.400L14.500 7',
    more: 'M5 12h.01M12 12h.01M19 12h.01',
    newFile: 'M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM12 11v6M9 14h6',
    newFolder:
      'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 11v5M9.5 13.5h5',
    external: 'M14 4h6v6M20 4l-9 9M19 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5',
    question:
      'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.4 9.5a2.6 2.6 0 1 1 4.1 2.1c-.9.6-1.5 1.2-1.5 2.4M12 17h.01',
    copy: 'M9 9h11v11H9zM15 5H4v11h1',
    check: 'M5 12l5 5 9-10',
    pin: 'M12 17v5M9 11V5h6v6l2 2v2H7v-2z',
    spark: 'M12 3l2.200 6.800L21 12l-6.800 2.200L12 21l-2.200-6.800L3 12l6.800-2.200z',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
    send: 'M21 3L10 14M21 3l-7 18-4-7-7-4z',
    mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3M8 22h8',
  };
  let { name }: { name: keyof typeof paths } = $props();
</script>

<svg viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>
