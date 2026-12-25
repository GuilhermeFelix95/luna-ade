# Vídeos de divulgação

**Status: apresentação refeita (segunda versão), aguardando aprovação.** Roteiro: [mockup/video.html](mockup/video.html) (vale para o loop; a apresentação segue a tabela abaixo).

## Peças

Ambas em 1920×1080, 30 fps, 20 s (600 quadros), tema escuro, pt-BR.

| Peça | Som | Saída |
|---|---|---|
| Loop da landing page | sem som, último quadro emenda no primeiro | MP4, WebM e poster PNG |
| Apresentação | "House Vibez" e efeitos, Mixkit ([atribuição](../video/public/audio/ATTRIBUTION.md)) | MP4 |

## Cenas do loop

| Tempo | Legenda |
|---|---|
| 0–5 s | Vários agentes, uma janela |
| 5–9 s | Chat ou terminal |
| 9–15 s | Aprove e revise |
| 15–20 s | Do diff ao push |

## Cenas da apresentação

Mesmas gravações do loop. Cortes na batida (~122 BPM), em `video/src/promo/timeline.ts`.

| Tempo | Tela | Texto | Movimento |
|---|---|---|---|
| 0–3,0 s | Abertura | Luna · Vários agentes. Uma janela. | marca e letras entram |
| 3,0–6,9 s | Janela, 1 a 4 painéis | Agentes em paralelo | sobe inclinada e assenta |
| 6,9–9,8 s | Chat e terminal | Chat ou terminal | gira da direita |
| 9,8–11,3 s | Cartão | Nada muda sem o seu ok. | palavra por palavra |
| 11,3–14,8 s | Aprovação e diff | Aprove e revise o diff | gira da esquerda |
| 14,8–17,2 s | Commit e push | Commit e push sem sair da janela | sobe inclinada |
| 17,2–20 s | Assinatura | Luna · Open source · Apache 2.0 · Linux · github.com/GuilhermeFelix95/luna-ade | marca encolhe, parada final |

Regras: texto de no mínimo 52 px; cores do tema do app; uma ideia por cena; assinatura parada por pelo menos 1 s.
Técnicas adaptadas de [video-shotcraft](https://github.com/Vincentwei1021/video-shotcraft) (Apache-2.0), creditadas no topo de cada arquivo.

## Captura

- App real (build de release com os dados em `/tmp`), num GNOME virtual separado da tela do usuário, a 3072×1728.
- Projeto de teste `loja` com um remoto local; agente Claude Sonnet, effort low. Scripts em `video/capture/`.
- O computer use do Claude Code só existe no macOS; a gravação e os cliques usam as APIs de D-Bus do Mutter.
- O PR não aparece sendo aberto: o remoto de teste não é GitHub, então o botão fica desativado.
- No painel do terminal, o nome do plano e os avisos do Claude Code são cobertos na montagem.

## Projeto Remotion

`video/`, separado do app: não entra no build nem no instalador. `npm run render` gera as saídas em `video/out/`.
As gravações (`video/public/*.mp4`) e os MP3 não vão para o git. O empacotador é o do próprio Remotion (exceção à regra de SWC).
