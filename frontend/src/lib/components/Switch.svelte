<script lang="ts">
  // On or off. The caller decides what a click does.
  let { checked, label, onclick }: { checked: boolean; label: string; onclick: () => void } =
    $props();
</script>

<button
  type="button"
  role="switch"
  aria-checked={checked}
  aria-label={label}
  title={label}
  {onclick}
></button>

<style>
  button {
    justify-content: flex-start;
    width: 40px;
    min-height: 0;
    height: 22px;
    padding: 2px;
    background: var(--line);
    border-radius: 999px;
  }
  button::after {
    width: 18px;
    height: 18px;
    content: '';
    background: var(--surface);
    border-radius: 50%;
    box-shadow: var(--shadow);
  }
  button[aria-checked='true'] {
    justify-content: flex-end;
    background: var(--accent);
  }
</style>
