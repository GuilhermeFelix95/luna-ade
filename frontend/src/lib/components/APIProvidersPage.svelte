<script lang="ts">
  import { onMount } from 'svelte';
  import { APIProviders } from '../../../bindings/luna/internal/app';
  import { ProviderConfig } from '../../../bindings/luna/internal/agent';
  import { errorText } from '../view.ts';
  import { cleanServers } from '../mcp.ts';
  import MCPServers from './MCPServers.svelte';
  import { loadPreferences } from '../state.svelte.ts';

  let profiles = $state<ProviderConfig[]>([]);
  let current = $state<ProviderConfig | null>(null);
  let key = $state('');
  let failure = $state('');
  let notice = $state('');
  let working = $state(false);
  let removing = $state('');
  let inputPrice = $state(0);
  let outputPrice = $state(0);
  let moneyLimit = $state(0);

  async function load() {
    profiles = (await APIProviders.List()) ?? [];
  }
  onMount(() => {
    void load().catch((error) => (failure = errorText(error)));
  });
  function edit(profile?: ProviderConfig) {
    failure = '';
    notice = '';
    key = '';
    // A plain copy: $state does not track changes inside class instances.
    const source = new ProviderConfig(profile ?? { kind: 'openai', maxSubagents: 4 });
    current = JSON.parse(JSON.stringify(source)) as ProviderConfig;
    if (!current.maxSubagents) current.maxSubagents = 4;
    inputPrice = current.inputPriceMicros / 1_000_000;
    outputPrice = current.outputPriceMicros / 1_000_000;
    moneyLimit = current.moneyLimitMicros / 1_000_000;
  }
  async function save() {
    if (!current || working) return;
    failure = '';
    if (
      ![inputPrice, outputPrice, moneyLimit].every(
        (n) => Number.isFinite(n) && n >= 0 && n <= 100_000_000,
      )
    ) {
      failure = 'Informe preços e limite de gasto válidos.';
      return;
    }
    current.inputPriceMicros = Math.round(inputPrice * 1_000_000);
    current.outputPriceMicros = Math.round(outputPrice * 1_000_000);
    current.moneyLimitMicros = Math.round(moneyLimit * 1_000_000);
    current.mcpServers = cleanServers(current.mcpServers ?? []);
    working = true;
    try {
      const saved = await APIProviders.Save(current, key);
      key = '';
      current = null;
      await load();
      await loadPreferences();
      notice =
        saved.credential === 'temporary'
          ? 'Cofre indisponível: a chave ficará apenas na memória enquanto a Luna estiver aberta.'
          : 'Provedor salvo.';
    } catch (error) {
      failure = errorText(error);
    } finally {
      working = false;
    }
  }
  async function remove(id: string) {
    if (working) return;
    working = true;
    failure = '';
    try {
      await APIProviders.Delete(id);
      removing = '';
      await load();
      await loadPreferences();
      notice = 'Provedor removido.';
    } catch (error) {
      failure = errorText(error);
      await load();
    } finally {
      working = false;
    }
  }
  async function test(id: string) {
    if (working) return;
    working = true;
    failure = '';
    notice = '';
    try {
      await APIProviders.Test(id);
      notice = 'Conexão com o modelo concluída.';
    } catch (error) {
      failure = errorText(error);
    } finally {
      working = false;
    }
  }
  async function lookupPrice() {
    if (!current || working) return;
    const kind = current.kind;
    const model = current.model;
    working = true;
    failure = '';
    try {
      const quote = await APIProviders.Price(kind, model);
      if (current && current.kind === kind && current.model === model) {
        inputPrice = quote.inputMicros / 1_000_000;
        outputPrice = quote.outputMicros / 1_000_000;
        current.priceKnown = true;
        current.priceUpdated = `${quote.source} · consultado ${quote.fetched} · modelo ${quote.updated || 'sem data'}`;
      }
    } catch (error) {
      failure = errorText(error);
    } finally {
      working = false;
    }
  }
  function manualPrice() {
    if (current) {
      current.priceKnown = false;
      current.priceUpdated = `Manual · ${new Date().toISOString()}`;
    }
  }
  function invalidatePrice() {
    if (current) {
      current.priceKnown = false;
      current.priceUpdated = '';
    }
  }
  const labels: Record<string, string> = {
    stored: 'Chave no cofre do sistema',
    temporary: 'Chave temporária nesta execução',
    missing: 'Informe a chave novamente',
    none: 'Sem chave',
  };
</script>

<div class="providers">
  <p>Conecte modelos por API ao agente da Luna.</p>
  {#if failure}<p class="failure" role="alert">{failure}</p>{/if}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#each profiles as profile (profile.id)}
    <section class="card">
      <div class="row">
        <div>
          <strong>{profile.name}</strong>
          <small>
            {profile.model || 'Todos os modelos'} ·
            {labels[profile.credential] ?? 'Estado desconhecido'}
          </small>
        </div>
        <div class="actions">
          <button type="button" disabled={working} onclick={() => edit(profile)}>Editar</button>
          <button type="button" disabled={working} onclick={() => test(profile.id)}>Testar</button>
          <button type="button" disabled={working} onclick={() => (removing = profile.id)}>
            Remover
          </button>
        </div>
      </div>
      {#if removing === profile.id}
        <div class="confirm">
          <span>Remover este provedor e sua chave do cofre?</span>
          <button type="button" disabled={working} onclick={() => remove(profile.id)}>
            Confirmar remoção
          </button>
          <button type="button" onclick={() => (removing = '')}>Cancelar</button>
        </div>
      {/if}
    </section>
  {/each}
  <p class="hint">Testar envia uma solicitação curta e pode gerar cobrança do provedor.</p>
  {#if !current}
    <button type="button" class="primary" onclick={() => edit()}>Adicionar provedor</button>
  {:else}
    <form
      class="card form"
      onsubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <h4>{current.id ? 'Editar provedor' : 'Adicionar provedor'}</h4>
      <div class="grid">
        <label>
          Tipo
          <select bind:value={current.kind} onchange={invalidatePrice}>
            <option value="openai">OpenAI</option>
            <option value="openai-codex">OpenAI Codex (ChatGPT Plus/Pro)</option>
            <option value="anthropic">Anthropic</option>
            <option value="google">Google</option>
            <option value="opencode-zen">OpenCode Zen</option>
            <option value="opencode-go">OpenCode Go</option>
            <option value="claude-cli">Claude Code (-p, Experimental)</option>
            <option value="antigravity-cli">Antigravity (-p, Experimental)</option>
            <option value="compatible">Compatível com OpenAI</option>
          </select>
        </label>
        <label>Nome<input bind:value={current.name} required maxlength="120" /></label>
        {#if
          current.kind !== 'claude-cli' &&
          current.kind !== 'antigravity-cli' &&
          current.kind !== 'openai-codex'
        }
          <label>
            Endereço da API<input
              bind:value={current.baseURL}
              oninput={invalidatePrice}
              placeholder={
                current.kind === 'opencode-zen'
                  ? 'https://opencode.ai/inference/v1'
                  : current.kind === 'opencode-go'
                    ? 'https://opencode.ai/inference/go/v1'
                    : 'https://api.exemplo.com/v1'
              }
            />
          </label>
        {/if}
        <label>
          Modelo padrão (opcional)<input
            bind:value={current.model}
            oninput={invalidatePrice}
            maxlength="256"
            placeholder={
              current.kind === 'claude-cli'
                ? 'sonnet, opus, haiku...'
                : current.kind === 'antigravity-cli'
                  ? 'automático (agy models)'
                  : ''
            }
          />
        </label>
        <label>
          Subagentes simultâneos<input
            type="number"
            min="1"
            max="16"
            bind:value={current.maxSubagents}
            placeholder="4"
          />
        </label>
        {#if current.kind !== 'claude-cli' && current.kind !== 'antigravity-cli'}
          <label>
            {current.kind === 'openai-codex'
              ? 'Token OAuth (ChatGPT Plus/Pro)'
              : 'Chave de API'}<input
              type="password"
              bind:value={key}
              autocomplete="off"
              maxlength="16384"
            />
          </label>
        {/if}
      </div>
      {#if current.kind === 'claude-cli' || current.kind === 'antigravity-cli'}
        <p class="hint">
          Usa a assinatura já conectada na CLI ({current.kind === 'claude-cli'
            ? 'claude auth login'
            : 'agy login'}). Não precisa de chave de API nem endereço — basta dar um nome e salvar.
        </p>
      {:else}
        <p class="hint">
          A sessão lista todos os modelos da API que usam ferramentas. Os preços abaixo valem só
          para o modelo padrão.
        </p>
      {/if}
      {#if current.kind === 'compatible'}
        <label class="check">
          <input type="checkbox" bind:checked={current.disableStreamUsage} /> Não solicitar uso em
          streaming (para APIs que não aceitam essa opção)
        </label>
      {/if}
      <MCPServers bind:servers={current.mcpServers} />
      <h4>Uso e limites por sessão</h4>
      <div class="grid">
        <label>
          Resumir a conversa ao passar de (tokens)
          <input
            type="number"
            min="0"
            max="100000000"
            step="1000"
            bind:value={current.compactAt}
            placeholder="0 = janela do modelo"
          />
        </label>
        <label>
          Limite de tokens
          <input type="number" min="0" max="1000000000" step="1" bind:value={current.tokenLimit} />
        </label>
        <label>
          Limite de gasto (USD)
          <input type="number" min="0" max="100000000" step="0.000001" bind:value={moneyLimit} />
        </label>
        <label>
          Entrada (USD por milhão de tokens)
          <input
            type="number"
            min="0"
            max="100000000"
            step="0.000001"
            bind:value={inputPrice}
            oninput={manualPrice}
          />
        </label>
        <label>
          Saída (USD por milhão de tokens)
          <input
            type="number"
            min="0"
            max="100000000"
            step="0.000001"
            bind:value={outputPrice}
            oninput={manualPrice}
          />
        </label>
      </div>
      <label class="check">
        <input type="checkbox" bind:checked={current.priceKnown} /> Confirmo os preços para este
        provedor e modelo
      </label>
      <div class="row">
        <small>{current.priceUpdated || 'Preço não consultado no catálogo.'}</small><button
          type="button"
          disabled={working || !current.model || current.kind === 'compatible'}
          onclick={lookupPrice}
        >
          Consultar catálogo
        </button>
      </div>
      <p class="hint">
        Zero no limite significa sem limite. Os custos são estimados: preços podem variar, e
        chamadas já em andamento podem ultrapassar o limite. Sem preço confirmado, um limite de
        gasto bloqueia chamadas.
      </p>
      <p class="hint">
        A chave é guardada no cofre do sistema. Se ele estiver indisponível, ela fica apenas em
        memória. Ao editar, deixe o campo vazio para manter a chave atual.
      </p>
      <div class="actions">
        <button
          type="button"
          onclick={() => {
            current = null;
            key = '';
          }}
        >
          Cancelar
        </button>
        <button class="primary" disabled={working}>Salvar provedor</button>
      </div>
    </form>
  {/if}
</div>

<style>
  .providers {
    display: grid;
    gap: 12px;
  }
  .providers p {
    margin: 0;
    color: var(--muted);
  }
  .card {
    padding: 16px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--raise);
  }
  .row,
  .actions,
  .confirm {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .row {
    justify-content: space-between;
    flex-wrap: wrap;
  }
  .confirm {
    margin-top: 12px;
    flex-wrap: wrap;
  }
  .actions {
    justify-content: flex-end;
    flex-wrap: wrap;
  }
  small {
    display: block;
    color: var(--muted);
    margin-top: 4px;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 400;
  }
  .check input {
    width: auto;
  }
  .hint {
    font-size: 12px;
  }
  .form {
    display: grid;
    gap: 14px;
  }
  h4 {
    margin: 0;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
    gap: 12px;
  }
  label {
    display: grid;
    gap: 6px;
    font-weight: 600;
  }
  input,
  select {
    width: 100%;
    background: var(--canvas);
    color: var(--text);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 9px;
  }
  .failure {
    color: var(--error) !important;
  }
</style>
