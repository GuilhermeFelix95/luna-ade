const P = {
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" fill="currentColor" stroke="none"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  chev: '<path d="m9 6 6 6-6 6"/>',
  down: '<path d="m7 10 5 5 5-5"/>',
  term: '<path d="m5 8 4 4-4 4M12 17h7"/>',
  file: '<path d="M7 3h7l4 4v14H7z"/>',
  cog: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
  send: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  branch: '<circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><path d="M6 8v8"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  shield: '<path d="M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6z"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  off: '<path d="M3 3l18 18M8.5 8.5A8 8 0 0 0 4 12"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  sidebar: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M9 5v14"/>',
  alert: '<path d="M12 4 3 20h18zM12 10v4M12 17h.01"/>',
  globe:
    '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c3 3 3 13 0 16M12 4c-3 3-3 13 0 16"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
};
const ic = (n, s = 16) =>
  `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${P[n]}</svg>`;
const PJ = [
  [
    "luna-ade",
    [
      [1, "wait", "Remover infraestrutura mobile do monorepo", "agora"],
      [2, "run", "Redesenhar tokens de tema para AMOLED", "2m"],
      [6, "done", "Corrigir ordem dos hooks em workspace-screen", "1d"],
    ],
  ],
  [
    "billing-service-api",
    [
      [3, "err", "Migrar idempotency keys do webhook", "8m"],
      [4, "run", "Investigar retries duplicados em reembolsos", "14m"],
    ],
  ],
  ["infra-terraform-staging", [[5, "wait", "Planejar upgrade do EKS 1.30 para 1.31", "3m"]]],
  ["luna-cli", [[8, "done", "Adicionar --timeout em luna wait", "1d"]]],
];
const ALL = PJ.flatMap((p) => p[1].map((s) => [...s, p[0]]));
const state = { view: "principal", theme: "dark", sel: 1 };
const cur = () => ALL.find((s) => s[0] === state.sel);
const dot = (s) => `<span class="dot ${s}"></span>`;
const MENUS = {
  permissao: [
    "Permissões",
    [
      ["Pedir permissões", 1, "padrão"],
      ["Aceitar edições", 0, ""],
      ["Modo plano", 0, "só leitura"],
      ["Pular permissões", 0, "perigoso"],
    ],
    0,
  ],
  modelo: [
    "Modelo",
    [
      ["Claude Opus 5.5", 1, ""],
      ["Claude Sonnet 5.5", 0, ""],
      ["Claude Haiku 5.5", 0, ""],
    ],
    380,
  ],
  esforco: [
    "Esforço",
    [
      ["Baixo", 0, ""],
      ["Médio", 0, ""],
      ["Alto", 1, ""],
      ["Máximo", 0, ""],
    ],
    500,
  ],
};
function composer(a) {
  const o = MENUS[state.view] ? state.view : "";
  const pop = o
    ? `<div class="pop" style="left:${MENUS[o][2] + 16}px"><div class="ph">${MENUS[o][0]}</div>${MENUS[o][1].map(([l, on, h]) => `<div class="pi ${on ? "on" : ""}">${on ? ic("check", 14) : '<span style="width:14px"></span>'}${l}<small>${h}</small></div>`).join("")}</div>`
    : "";
  const ch = (k, i, l) =>
    `<button class="ch ${o === k ? "on" : ""}" data-v="${o === k ? "principal" : k}">${i ? ic(i, 14) : ""}${l} ${ic("down", 11)}</button>`;
  return `<div class="cw"><div class="cp">${pop}<div class="in">${state.view === "vazio" ? "Descreva o que você quer construir…" : "Responder…"}</div><div class="cr"><button class="ib">${ic("plus", 17)}</button>${ch("permissao", "shield", "Pedir permissões")}<span style="flex:1"></span>${ch("modelo", "", "Opus 5.5")}${ch("esforco", "", "Alto")}<button class="send">${ic("send", 16)}</button></div></div><div class="env"><span class="chip">${ic("globe", 13)} Local ${ic("down", 10)}</span><span class="chip">${ic("folder", 13)} ${a ? a[4] : "luna-ade"} ${ic("down", 10)}</span><span class="chip">${ic("branch", 13)} feature/luna-next-ui ${ic("down", 10)}</span></div></div>`;
}
function sidebar() {
  const list =
    state.view === "carregando"
      ? Array.from(
          { length: 8 },
          (_, i) => `<div class="ss"><div class="sk" style="width:${80 - i * 5}%"></div></div>`,
        ).join("")
      : PJ.map(
          ([n, it]) =>
            `<div class="pj">${ic("down", 11)}${ic("folder", 14)}${n}</div>${it.map(([id, st, t, tm]) => `<div class="ss ${id === state.sel ? "sel" : ""}" data-id="${id}">${dot(st)}<span class="t">${t}</span><span class="tm">${tm}</span></div>`).join("")}`,
        ).join("");
  return `<aside class="sb"><div class="sbh"><span>${ic("moon", 20)}</span>Luna<span style="flex:1"></span><button class="ib">${ic("sidebar", 17)}</button></div><div class="nav"><div class="nv" data-v="vazio">${ic("plus", 16)}<b>Nova sessão</b></div><div class="nv">${ic("clock", 16)}Agendamentos</div></div><div class="fl"><span>Sessões</span><button class="ib" style="width:24px;height:24px">${ic("filter", 14)}</button></div><div class="sl">${list}</div><div class="sbf"><span class="av">${ic("moon", 14)}</span>Este computador<span style="flex:1"></span><button class="ib">${ic("cog", 16)}</button></div></aside>`;
}
const banner = () =>
  state.view === "offline"
    ? `<div class="banner">${ic("off", 15)} Sem conexão com o daemon local. Reconectando…<span style="flex:1"></span><button class="btn g" style="height:24px;color:var(--tx)">Tentar agora</button></div>`
    : "";
function diffPane() {
  return `<aside class="dp"><div class="ph">Alterações <span class="mu" style="font-weight:400">4 arquivos</span><span style="flex:1"></span><button class="ib" data-v="principal">${ic("x", 16)}</button></div><div class="fs"><div class="fr sel">${ic("file", 14)}<span class="mono">theme.ts</span><span class="mono a">+42</span><span class="mono d">−10</span></div><div class="fr">${ic("file", 14)}<span class="mono">unistyles.ts</span><span class="mono a">+6</span><span class="mono d">−2</span></div><div class="fr">${ic("file", 14)}<span class="mono">density.ts</span><span class="mono a">+3</span><span class="mono d">−3</span></div></div><div class="code"><div class="d"><i>12</i>-  surface0: "#0b0b0f",</div><div class="a"><i>13</i>+  surface0: "#000000",</div><div class="d"><i>14</i>-  button: "#4f46e5",</div><div class="a"><i>15</i>+  button: "#ffffff",</div><div><i>16</i>   statusRunning: "#3ddc84",</div></div><div style="padding:14px;margin-top:auto;border-top:1px solid var(--line);display:flex;gap:8px"><button class="btn g">Comentar</button><span style="flex:1"></span><button class="btn">Fazer commit</button></div></aside>`;
}
function transcript() {
  return `<div class="um">Remova o código mobile do monorepo, mas mantenha o desktop funcionando. Guarde tudo em archive/mobile.</div>
<div class="as"><p>Vou começar mapeando o que é exclusivo de mobile e o que é compartilhado com a web, porque os arquivos <code>*.native.*</code> são irmãos de <code>*.web.*</code>.</p></div>
<div class="tc">${ic("chev", 13)} Pesquisou <span class="mono">\\.native\\.(ts|tsx)$</span> · 52 resultados</div><div class="tc">${ic("chev", 13)} Leu 3 arquivos</div>
<div class="as"><p>Encontrei 52 arquivos nativos. Vou ajustar o Metro e reconstruir os tipos do servidor para checar os imports.</p></div>
<div class="ec"><div class="eh">${ic("file", 14)}<span class="mono">metro.config.cjs</span><span class="mono" style="color:var(--add)">+4</span><span class="mono" style="color:var(--del)">−1</span></div><div class="code"><div class="d"><i>8</i>-  resolver: { platforms: ["ios", "android", "web"] },</div><div class="a"><i>8</i>+  resolver: { platforms: ["web"] },</div></div></div>
<div class="perm"><h4>Permitir que o Claude execute este comando?</h4><div class="mu">No workspace luna-ade, para validar os tipos do servidor.</div><code>npm run build:server</code><div class="ac"><button class="btn">Permitir<span class="k">Enter</span></button><button class="btn g">Permitir sempre neste workspace</button><span style="flex:1"></span><button class="btn g">Negar<span class="k">Esc</span></button></div></div>`;
}
function render() {
  document.documentElement.dataset.theme = state.theme;
  const a = cur(),
    v = state.view;
  const head = `<div class="hd"><h1>${a[2]}</h1><span class="chip b">${ic("folder", 13)} ${a[4]}</span><span style="flex:1"></span><span class="df ${v === "diff" ? "on" : ""}" data-v="${v === "diff" ? "principal" : "diff"}"><span class="a">+42</span><span class="d">−10</span></span><button class="ib" title="Terminal">${ic("term", 17)}</button><button class="ib" title="Arquivos">${ic("file", 17)}</button></div>`;
  let body = `<div class="tl"><div class="col">${transcript()}</div></div>`;
  if (v === "vazio")
    body = `<div class="empty"><span>${ic("moon", 40)}</span><h2>O que vamos construir hoje?</h2></div>`;
  else if (v === "carregando")
    body = `<div class="tl"><div class="col"><div class="sk" style="width:40%;height:14px"></div><div class="sk" style="width:92%"></div><div class="sk" style="width:80%"></div><div class="sk" style="width:60%"></div></div></div>`;
  const views = [
    ["principal", "Principal"],
    ["diff", "Painel de diff"],
    ["vazio", "Vazio"],
    ["carregando", "Carregando"],
    ["offline", "Offline"],
    ["permissao", "Menu permissões"],
    ["modelo", "Menu modelo"],
    ["esforco", "Menu esforço"],
  ];
  document.getElementById("root").innerHTML =
    `<div class="stage"><div class="ctl"><b>Luna · Claude Code desktop</b>${views.map(([k, l]) => `<button data-v="${k}" class="${v === k ? "on" : ""}">${l}</button>`).join("")}<span class="sp"></span>${["dark", "light"].map((t) => `<button data-t="${t}" class="${state.theme === t ? "on" : ""}">${{ dark: "Escuro", light: "Claro" }[t]}</button>`).join("")}</div><div class="app">${sidebar()}<div class="main">${banner()}${v === "vazio" ? "" : head}${body}${composer(v === "vazio" ? null : a)}</div>${v === "diff" ? diffPane() : ""}</div></div>`;
}
document.addEventListener("click", (e) => {
  const v = e.target.closest("[data-v]"),
    t = e.target.closest("[data-t]"),
    r = e.target.closest("[data-id]");
  if (r) {
    state.sel = +r.dataset.id;
    if (!v && state.view === "vazio") state.view = "principal";
  }
  if (v) state.view = v.dataset.v;
  else if (t) state.theme = t.dataset.t;
  else if (!r) return;
  render();
});
{
  const q = new URLSearchParams(location.search);
  state.theme = q.get("theme") || "dark";
  state.view = q.get("view") || "principal";
  render();
}
