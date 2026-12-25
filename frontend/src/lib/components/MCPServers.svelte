<script lang="ts">
  import { MCPServer } from '../../../bindings/luna/internal/agent';

  let { servers = $bindable() }: { servers: MCPServer[] } = $props();

  function add() {
    // Plain object so $state tracks its fields.
    servers = [...(servers ?? []), { ...new MCPServer({ transport: 'http' }) }];
  }
  function remove(index: number) {
    servers = servers.filter((_, i) => i !== index);
  }
</script>

<h4>Servidores MCP</h4>
{#each servers ?? [] as server, index (server)}
  <fieldset>
    <div class="head">
      <label>Nome<input bind:value={server.name} required maxlength="32" /></label>
      <label>
        Tipo
        <select bind:value={server.transport}>
          <option value="http">HTTP</option>
          <option value="stdio">Comando</option>
        </select>
      </label>
      <button type="button" onclick={() => remove(index)}>Remover</button>
    </div>
    {#if server.transport === 'http'}
      <label>
        Endereço<input
          bind:value={server.url}
          required
          maxlength="2048"
          placeholder="https://exemplo.com/mcp"
        />
      </label>
    {:else}
      <label>Comando<input bind:value={server.command} required maxlength="1024" /></label>
      <label>
        Argumentos (um por linha)
        <textarea
          rows="3"
          value={(server.args ?? []).join('\n')}
          oninput={(event) => (server.args = event.currentTarget.value.split('\n'))}
        ></textarea>
      </label>
    {/if}
  </fieldset>
{/each}
<button type="button" class="add" disabled={(servers?.length ?? 0) >= 8} onclick={add}>
  + Adicionar servidor
</button>
<p>
  O comando roda no seu computador com as suas permissões. Não coloque senhas ou chaves nestes
  campos.
</p>

<style>
  h4,
  p {
    margin: 0;
  }
  p {
    color: var(--muted);
    font-size: 12px;
  }
  fieldset {
    display: grid;
    gap: 12px;
    margin: 0;
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: 8px;
  }
  .head {
    display: grid;
    grid-template-columns: 1fr auto auto;
    align-items: end;
    gap: 12px;
  }
  .add {
    justify-self: start;
  }
  label {
    display: grid;
    gap: 6px;
    font-weight: 600;
  }
  input,
  select,
  textarea {
    width: 100%;
    background: var(--canvas);
    color: var(--text);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 9px;
  }
  textarea {
    resize: vertical;
    font-family: inherit;
  }
</style>
