// ==UserScript==
// @name         Cartinha: Memória + Corações Pro (Tudo em Um)
// @namespace    https://github.com/lycoTi/cartinha-userscripts
// @version      3.0.0
// @description  Tudo-em-um 100% passivo: Memória, demanda (❤/📖/👥) por obra em todas as telas (incl. Pacotes), Analisar/Ordenar corações, Radar de telas e Sync bidirecional via GitHub.
// @match        https://cartinha.net/*
// @downloadURL  https://raw.githubusercontent.com/lycoTi/cartinha-userscripts/main/cartinha-memoria-coracoes-pro.user.js
// @updateURL    https://raw.githubusercontent.com/lycoTi/cartinha-userscripts/main/cartinha-memoria-coracoes-pro.user.js
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @connect      raw.githubusercontent.com
// @connect      api.github.com
// ==/UserScript==

(() => {
  'use strict';

  // Respeita o botão global "Desativar tudo" caso esteja ativo no navegador
  try {
    if (localStorage.getItem('tm-tudo-off') === '1') return;
  } catch {
    // Segue normalmente se o storage estiver bloqueado
  }

  const KEY_DEMANDA_V2 = 'cm-demanda-v2';
  const KEY_DEMANDA_LEGACY = 'tm-demanda';
  const KEY_SESSAO_MEM = 'cm-mem-sessao-v2';
  const KEY_SYNC_META = 'cm-sync-meta-v1';
  const KEY_SYNC_URL = 'cm-sync-url-v1';
  const KEY_LADOS_V2 = 'cm-lados-cheios-v2';
  const KEY_LADOS_LEGACY = 'tm-lados-cheios';
  const KEY_ORD_CACHE = 'cm-ord-cache-v2';
  const KEY_ORD_CAT = 'cm-ord-cat-v1';
  const KEY_ORD_COL = 'cm-ord-col-v1';
  const KEY_ANALISE_META = 'cm-analise-meta-v1';
  const KEY_RADAR_TELAS = 'cm-mapa-telas-v1';
  const GM_KEY_GH_PAT = 'cm_gh_pat';

  const REPO_PADRAO = {
    owner: 'lycoTi',
    repo: 'cartinha-userscripts',
    branch: 'main',
    path: 'data/demanda.json'
  };
  const URL_BASE_PADRAO = `https://raw.githubusercontent.com/${REPO_PADRAO.owner}/${REPO_PADRAO.repo}/${REPO_PADRAO.branch}/${REPO_PADRAO.path}`;
  const INTERVALO_SYNC_MS = 6 * 60 * 60 * 1000;
  const LIMIAR_QUENTE = 3;
  const LIMIAR_MUITO_QUENTE = 10;
  const MAX_ENTRADAS_BASE = 15000;
  const MAX_ORD_CACHE = 4000;
  const MAX_LADOS_CACHE = 150;
  const MAX_ROTAS_RADAR = 40;
  const CORES_PAR = ['#ff66b5', '#ffd84d', '#58c4ff', '#b58cff', '#ff9f43'];

  const norm = txt => (txt || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const chaveExata = (obra, nome) => `${norm(obra)}|${norm(nome)}`;

  const numeroDe = el => parseInt((el?.textContent || '').replace(/\D/g, ''), 10) || 0;

  const pausa = ms => new Promise(resolve => setTimeout(resolve, ms));

  const criarEl = (tag, classe, texto) => {
    const el = document.createElement(tag);
    if (classe) el.className = classe;
    if (texto != null) el.textContent = texto;
    return el;
  };

  function haQuanto(ts) {
    if (!ts || !isFinite(ts)) return 'base antiga';
    const min = Math.round((Date.now() - ts) / 60000);
    if (min < 1) return 'agora';
    if (min < 60) return `há ${min} min`;
    if (min < 1440) return `há ${Math.round(min / 60)} h`;
    return `há ${Math.round(min / 1440)} dia(s)`;
  }

  function lerJsonLs(chave, padrao) {
    try {
      const bruto = localStorage.getItem(chave);
      return bruto ? JSON.parse(bruto) : padrao;
    } catch {
      return padrao;
    }
  }

  function gravarJsonLs(chave, valor) {
    try {
      localStorage.setItem(chave, JSON.stringify(valor));
      return true;
    } catch {
      return false;
    }
  }

  function limparNomeVaga(raw) {
    return (raw || '')
      .replace(/^Escolher\s+/i, '')
      .replace(/,\s*você ainda não tem.*$/i, '')
      .replace(/,\s*\d+\s*cópias?$/i, '')
      .trim();
  }

  function classeChipPorP(p) {
    if (p >= LIMIAR_MUITO_QUENTE) return 'cm-chip cm-chip--ouro';
    if (p >= LIMIAR_QUENTE) return 'cm-chip cm-chip--quente';
    if (p === 0) return 'cm-chip cm-chip--zero';
    return 'cm-chip cm-chip--p';
  }

  // ==================== 1) CSS (tema claro/escuro + oculta duplicados legados) ====================
  const estilo = document.createElement('style');
  estilo.id = 'cm-pro-v3-css';
  estilo.textContent = `
    /* Oculta botões/selos antigos caso o script legado CORACOES.txt ainda esteja ativo */
    #tm-cc-anal,
    #tm-cc-cat-ord,
    #tm-cc-box,
    #tm-cc-ord-guia,
    .tm-cc-foto,
    .tm-cc-opc,
    .tm-dem-troca {
      display: none !important;
    }

    /* Chips padrão */
    .cm-chip {
      font: 800 10.5px/1 sans-serif !important;
      padding: 3px 5px;
      border-radius: 7px;
      white-space: nowrap;
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.72);
    }
    .cm-chip--p { background: #3a1430; color: #ff8fd0; }
    .cm-chip--quente { background: #ff66b5; color: #2b061a; }
    .cm-chip--ouro {
      background: linear-gradient(135deg, #ffd84d, #ff66b5);
      color: #1f0514;
      box-shadow: 0 0 8px rgba(255, 102, 181, 0.85);
    }
    .cm-chip--o { background: #2a2414; color: #ffd84d; }
    .cm-chip--donos { background: rgba(24, 28, 40, 0.9); color: #cfd6e8; }
    .cm-chip--zero { background: rgba(24, 26, 34, 0.85); color: #9aa0b0; font-weight: 700 !important; }
    .cm-chip--sem { background: rgba(24, 26, 34, 0.82); color: #b0b6c6; font-weight: 600 !important; }
    .cm-chip--alerta { background: #ff2e63; color: #fff; font-weight: 900 !important; }

    /* ===== Jogo da Memória ===== */
    .memoria__carta { position: relative; }
    .cm-lembrete {
      position: absolute;
      inset: 0;
      z-index: 50;
      pointer-events: none;
      display: flex;
      flex-direction: column;
      border-radius: 8px;
      overflow: hidden;
      outline: 2px solid #ffd84d;
      background: #14161c;
      transform: translateZ(2px);
    }
    .memoria__carta.is-virada .cm-lembrete { display: none; }
    .cm-lembrete img {
      flex: 1 1 auto;
      min-height: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      opacity: 0.92;
    }
    .cm-lembrete__rodape {
      flex: none;
      background: rgba(12, 13, 18, 0.88);
      padding: 3px 4px;
      text-align: center;
      line-height: 1.2;
    }
    .cm-lembrete__nome {
      color: #ffd84d !important;
      font: 700 11px/1.2 sans-serif !important;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .cm-lembrete__obra {
      color: #c8ccd8 !important;
      font: 600 9.5px/1.2 sans-serif !important;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .cm-demanda {
      position: absolute;
      top: 4px;
      left: 4px;
      right: 4px;
      z-index: 60;
      pointer-events: none;
      display: flex;
      gap: 3px;
      flex-wrap: wrap;
      justify-content: flex-start;
      transform: translateZ(3px);
    }
    /* Na carta virada, fica no vão superior entre .mini__obra e .mini__nivel */
    .memoria__carta.is-virada > .cm-demanda {
      top: 2px;
      left: 26px;
      right: 24px;
      justify-content: center;
    }
    .memoria__carta.is-virada > .cm-demanda .cm-chip {
      font-size: 9.5px !important;
      padding: 2px 4px;
    }
    .cm-par-tag {
      position: absolute;
      left: 50%;
      top: 50%;
      transform: translate(-50%, -50%) translateZ(4px);
      z-index: 65;
      pointer-events: none;
      padding: 4px 8px;
      border-radius: 999px;
      font: 900 11px/1 sans-serif !important;
      letter-spacing: 0.03em;
      white-space: nowrap;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.8);
    }
    .memoria__carta.is-virada .cm-par-tag { display: none; }
    .memoria__carta.cm-tem-par .cm-lembrete {
      outline: 3px solid var(--cm-par-cor, #ff66b5);
      box-shadow: 0 0 12px var(--cm-par-cor, #ff66b5);
    }
    .memoria__carta.cm-alvo .cm-lembrete {
      outline: 3px solid #22e58b;
      box-shadow: 0 0 18px rgba(34, 229, 139, 0.95);
      animation: cmPulsoAlvo 0.9s ease-in-out infinite;
    }
    @keyframes cmPulsoAlvo {
      50% { box-shadow: 0 0 4px rgba(34, 229, 139, 0.35); }
    }
    .memoria__premio {
      display: inline-flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
    }
    .cm-premio-dem {
      display: flex;
      gap: 3px;
      flex-wrap: wrap;
      justify-content: center;
    }

    /* HUD da Memória */
    #cm-hud {
      margin: 0 0 10px;
      padding: 10px 12px;
      border-radius: 12px;
      border: 1px solid rgba(130, 140, 170, 0.28);
      background: rgba(20, 22, 30, 0.9);
      color: #eef0f6;
      font: 600 12.5px/1.4 system-ui, -apple-system, sans-serif;
      display: flex;
      flex-direction: column;
      gap: 7px;
    }
    html[data-tema="claro"] #cm-hud {
      background: #ffffff;
      color: #1f2433;
      border-color: rgba(31, 36, 51, 0.14);
    }
    .cm-hud__topo {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .cm-hud__stats { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .cm-hud__meta { opacity: 0.72; font-size: 11.5px; }
    .cm-hud__acoes { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .cm-hud__btn {
      border: 1px solid currentColor;
      background: transparent;
      color: inherit;
      opacity: 0.82;
      border-radius: 999px;
      padding: 3px 10px;
      font: 700 11.5px/1.2 sans-serif;
      cursor: pointer;
    }
    .cm-hud__btn:hover { opacity: 1; }
    .cm-hud__linha { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .cm-hud__alerta {
      padding: 5px 10px;
      border-radius: 8px;
      background: rgba(34, 229, 139, 0.16);
      border: 1px solid #22e58b;
      color: #10a862;
      font-weight: 700;
    }
    html:not([data-tema="claro"]) .cm-hud__alerta { color: #7dffbe; }
    .cm-hud__par {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 8px;
      border-radius: 999px;
      border: 1px solid var(--cm-par-cor, #ff66b5);
      font-size: 11.5px;
      font-weight: 700;
    }
    .cm-hud__ponto {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--cm-par-cor, #ff66b5);
      display: inline-block;
    }
    .cm-hud__aviso { font-size: 11.5px; opacity: 0.74; }

    /* ===== Girar cartas 3 por 1 ===== */
    .tres-por-um__lugares { padding-bottom: 24px; }
    .tres-por-um__lugar.is-cheio { position: relative; }
    .cm-girar-slot {
      position: absolute;
      left: 50%;
      top: calc(100% + 4px);
      transform: translateX(-50%);
      z-index: 10;
      display: flex;
      gap: 3px;
      pointer-events: none;
      white-space: nowrap;
    }
    .tres-por-um__lugar.cm-girar-perigo {
      outline: 3px solid #ff2e63 !important;
      box-shadow: 0 0 14px rgba(255, 46, 99, 0.75);
    }
    .tres-por-um .grade-cartas .vaga.cm-vaga-quente {
      border-radius: 12px;
      outline: 2.5px solid #ff66b5;
      box-shadow: 0 0 10px rgba(255, 102, 181, 0.45);
    }
    .tres-por-um .grade-cartas .vaga.cm-vaga-ouro {
      border-radius: 12px;
      outline: 3px solid #ffd84d;
      box-shadow: 0 0 14px rgba(255, 216, 77, 0.65);
    }
    .cm-vaga-alerta {
      position: static;
      margin-top: 4px;
      pointer-events: none;
      display: flex;
      gap: 3px;
      justify-content: center;
    }

    /* ===== Trocas, Contraproposta e Resumo ===== */
    .escolha__grade .opcao { position: relative; }
    .cm-opc-dem {
      position: static;
      margin-top: 4px;
      display: flex;
      gap: 3px;
      flex-wrap: wrap;
      justify-content: center;
      width: 100%;
      pointer-events: none;
    }
    .cm-troca-dem {
      display: flex;
      gap: 4px;
      justify-content: center;
      flex-wrap: wrap;
      margin-top: 6px;
    }
    .cm-resumo-dem {
      display: flex;
      gap: 4px;
      flex-wrap: wrap;
      margin-top: 6px;
      align-items: center;
    }

    /* ===== Janela de detalhes da carta + pulso "Quem quer" ===== */
    .cm-detalhe-dem {
      display: flex;
      gap: 5px;
      flex-wrap: wrap;
      align-items: center;
      margin-top: 8px;
    }
    .cm-detalhe-dem__quando {
      font: 600 11px/1.2 sans-serif;
      opacity: 0.72;
    }
    .detalhe__atalhos button.cm-pisca {
      box-shadow: 0 0 0 2px #ff66b5, 0 0 14px rgba(255, 102, 181, 0.85);
      animation: cmPulsoGuia 1.2s ease-in-out infinite;
    }

    /* ===== Pacotes (/pacotes) & Universal article.tcg-card ===== */
    .cm-pack-dem {
      display: flex;
      gap: 4px;
      flex-wrap: wrap;
      justify-content: center;
      margin-top: 8px;
      pointer-events: none;
    }
    .tcg-pack__card.cm-carta-quente {
      border-radius: 12px;
      outline: 2.5px solid #ff66b5;
      box-shadow: 0 0 12px rgba(255, 102, 181, 0.52);
    }
    .tcg-pack__card.cm-carta-ouro {
      border-radius: 12px;
      outline: 3px solid #ffd84d;
      box-shadow: 0 0 16px rgba(255, 216, 77, 0.75);
    }
    .cm-pack-alerta {
      margin: 8px 0 12px;
      padding: 8px 12px;
      border-radius: 10px;
      border: 1px solid rgba(255, 102, 181, 0.55);
      background: rgba(58, 20, 48, 0.85);
      color: #ffd9ef;
      font: 700 12.5px/1.35 system-ui, -apple-system, sans-serif;
    }
    html[data-tema="claro"] .cm-pack-alerta {
      background: #fff0f7;
      color: #7d1148;
      border-color: rgba(214, 51, 132, 0.45);
    }
    .cm-tcg-dem {
      display: flex;
      gap: 4px;
      flex-wrap: wrap;
      justify-content: center;
      margin-top: 6px;
      pointer-events: none;
    }

    /* ===== Universal (.mini em Chat, Leilão, Feed) ===== */
    .cm-chat-dem {
      display: flex;
      gap: 3px;
      flex-wrap: wrap;
      margin-top: 3px;
    }
    .mini.cm-mini-wrap { position: relative; }
    .cm-mini-dem {
      position: absolute;
      top: 2px;
      left: 24px;
      right: 22px;
      z-index: 8;
      pointer-events: none;
      display: flex;
      gap: 2px;
      flex-wrap: wrap;
      justify-content: center;
    }
    .cm-mini-dem .cm-chip {
      font-size: 9.5px !important;
      padding: 2px 4px;
      border-radius: 6px;
    }

    /* ===== Barra Analisar + Ordenar por Corações + Subir GitHub ===== */
    #cm-cc-bar {
      display: flex;
      gap: 8px;
      align-items: center;
      flex-wrap: wrap;
      margin: 10px 0 14px;
    }
    .cm-cc-btn {
      border: 1px solid #ff66b5;
      background: #2a0f1f;
      color: #ffd0eb;
      border-radius: 999px;
      padding: 8px 15px;
      font: 800 13px/1.2 system-ui, -apple-system, sans-serif;
      cursor: pointer;
      min-height: 38px;
      transition: transform 0.12s ease, opacity 0.15s ease;
    }
    .cm-cc-btn:hover { opacity: 0.94; }
    .cm-cc-btn.is-ativo {
      background: #ff66b5;
      color: #2b061a;
    }
    .cm-cc-btn--sec {
      border-color: rgba(140, 152, 184, 0.55);
      background: rgba(24, 28, 40, 0.72);
      color: #e4e9f5;
      font-weight: 700;
    }
    html[data-tema="claro"] .cm-cc-btn {
      background: #fff0f7;
      color: #8f1652;
      border-color: #d63384;
    }
    html[data-tema="claro"] .cm-cc-btn.is-ativo {
      background: #d63384;
      color: #ffffff;
    }
    html[data-tema="claro"] .cm-cc-btn--sec {
      background: #ffffff;
      color: #222838;
      border-color: rgba(31, 36, 51, 0.25);
    }
    .cm-cc-info {
      font: 600 12px/1.3 system-ui, -apple-system, sans-serif;
      opacity: 0.78;
    }
    .cm-cc-guia-txt {
      width: 100%;
      font: 700 12.5px/1.35 system-ui, -apple-system, sans-serif;
      color: #ff8fd0;
    }
    html[data-tema="claro"] .cm-cc-guia-txt {
      color: #b51d69;
    }
    .cm-cc-guia {
      box-shadow: 0 0 0 3px #ff66b5, 0 0 16px rgba(255, 102, 181, 0.9) !important;
      animation: cmPulsoGuia 1.2s ease-in-out infinite;
    }
    @keyframes cmPulsoGuia {
      50% { box-shadow: 0 0 0 2px transparent, 0 0 0 transparent; }
    }

    /* Caixa flutuante de progresso da análise */
    #cm-cc-box {
      position: fixed;
      left: 50%;
      bottom: 84px;
      transform: translateX(-50%);
      z-index: 99998;
      width: min(440px, 92vw);
      background: #1a0b14;
      border: 1px solid #ff66b5;
      border-radius: 14px;
      padding: 11px 13px;
      color: #ffe3f2;
      font: 600 13px/1.35 system-ui, -apple-system, sans-serif;
      box-shadow: 0 8px 26px rgba(0, 0, 0, 0.55);
    }
    html[data-tema="claro"] #cm-cc-box {
      background: #ffffff;
      color: #24131e;
      border-color: #d63384;
      box-shadow: 0 8px 26px rgba(31, 36, 51, 0.18);
    }
    .cm-cc-box__topo {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      margin-bottom: 6px;
    }
    .cm-cc-box__acoes {
      display: flex;
      gap: 6px;
      align-items: center;
      flex-wrap: wrap;
    }
    .cm-cc-box__barra {
      height: 6px;
      background: rgba(255, 102, 181, 0.22);
      border-radius: 4px;
      overflow: hidden;
      margin: 7px 0 2px;
    }
    .cm-cc-box__barra i {
      display: block;
      height: 100%;
      width: 0;
      background: #ff66b5;
      transition: width 0.25s ease;
    }
    #cm-cc-box button {
      border: 1px solid currentColor;
      background: transparent;
      color: inherit;
      border-radius: 999px;
      padding: 4px 11px;
      font: 700 12px/1.2 sans-serif;
      cursor: pointer;
    }

    /* Ordenação via CSS sem destruir virtualização; placeholder rico quando carta sai da viewport */
    html body.cm-coletando .grade-cartas > .vaga.vaga { order: 0 !important; }
    html body.cm-ord-ativo:not(.cm-coletando) .grade-cartas > .vaga.vaga.vaga {
      order: var(--cm-ord, 0) !important;
      position: relative;
    }
    .cm-ord-card {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      aspect-ratio: 223 / 348;
      z-index: 3;
      pointer-events: none;
      border-radius: 10px;
      overflow: hidden;
      background: #15171e;
      border: 1px solid rgba(255, 255, 255, 0.16);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .cm-ord-card img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .cm-ord-card__topo {
      position: relative;
      z-index: 2;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 4px;
      padding: 5px;
    }
    .cm-ord-card__obra,
    .cm-ord-card__lvl {
      font: 800 9.5px/1.15 sans-serif;
      padding: 3px 5px;
      border-radius: 6px;
      background: rgba(12, 13, 18, 0.84);
      color: #eef1f8;
      max-width: 72%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .cm-ord-card__lvl {
      color: #ffd84d;
      flex: none;
    }
    .cm-ord-card__rodape {
      position: relative;
      z-index: 2;
      padding: 16px 5px 5px;
      background: linear-gradient(transparent, rgba(10, 11, 16, 0.94) 55%);
      display: flex;
      flex-direction: column;
      gap: 4px;
      align-items: center;
    }
    .cm-ord-card__nome {
      width: 100%;
      text-align: center;
      font: 700 11px/1.2 sans-serif;
      color: #ffffff;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .cm-ord-card__stats {
      display: flex;
      gap: 3px;
      flex-wrap: wrap;
      justify-content: center;
    }

    /* ===== Toast discreto ===== */
    #cm-toast {
      position: fixed;
      left: 16px;
      bottom: 16px;
      z-index: 99999;
      max-width: min(380px, 92vw);
      padding: 9px 13px;
      border-radius: 10px;
      border: 1px solid rgba(255, 102, 181, 0.55);
      background: rgba(20, 22, 30, 0.94);
      color: #eef0f6;
      font: 600 12.5px/1.35 system-ui, -apple-system, sans-serif;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
      pointer-events: none;
      opacity: 0;
      transform: translateY(8px);
      transition: opacity 0.2s ease, transform 0.2s ease;
    }
    html[data-tema="claro"] #cm-toast {
      background: #ffffff;
      color: #1f2433;
      border-color: rgba(214, 51, 132, 0.45);
      box-shadow: 0 6px 20px rgba(31, 36, 51, 0.16);
    }
    #cm-toast.visivel {
      opacity: 1;
      transform: translateY(0);
    }
  `;
  document.head.appendChild(estilo);

  // ==================== 2) Base de demanda com chave obra|nome ====================
  let baseV2 = {};
  let obrasPorNome = new Map();
  let ultimoRawV2 = null;
  let ultimoRawLegacy = null;
  let cacheLegacy = new Map();
  let dirtyV2 = false;
  let timerSalvarV2 = null;
  let timerToast = null;

  function mostrarToast(mensagem, ms = 4200) {
    let toast = document.getElementById('cm-toast');
    if (!toast) {
      toast = criarEl('div');
      toast.id = 'cm-toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      document.body.append(toast);
    }
    toast.textContent = mensagem;
    toast.classList.add('visivel');
    if (timerToast) clearTimeout(timerToast);
    timerToast = setTimeout(() => {
      toast.classList.remove('visivel');
    }, ms);
  }

  function reconstruirIndiceObras() {
    obrasPorNome = new Map();
    for (const chave of Object.keys(baseV2)) {
      const sep = chave.indexOf('|');
      if (sep <= 0) continue;
      const obraN = chave.slice(0, sep);
      const nomeN = chave.slice(sep + 1);
      if (!obrasPorNome.has(nomeN)) obrasPorNome.set(nomeN, new Set());
      obrasPorNome.get(nomeN).add(obraN);
    }
  }

  function sincronizarBases() {
    let rawV2 = '';
    let rawLegacy = '';
    try {
      rawV2 = localStorage.getItem(KEY_DEMANDA_V2) || '';
      rawLegacy = localStorage.getItem(KEY_DEMANDA_LEGACY) || '';
    } catch {
      return;
    }

    if (rawV2 !== ultimoRawV2) {
      ultimoRawV2 = rawV2;
      try {
        baseV2 = rawV2 ? JSON.parse(rawV2) : {};
      } catch {
        baseV2 = {};
      }
      reconstruirIndiceObras();
    }

    if (rawLegacy !== ultimoRawLegacy) {
      ultimoRawLegacy = rawLegacy;
      cacheLegacy = new Map();
      if (rawLegacy) {
        try {
          const parsed = JSON.parse(rawLegacy);
          for (const [nome, info] of Object.entries(parsed)) {
            if (!info || info.p == null) continue;
            const k = norm(nome);
            if (!k) continue;
            cacheLegacy.set(k, {
              p: Number(info.p) || 0,
              o: Number(info.o) || 0,
              t: info.t != null ? Number(info.t) : null,
              q: Number(info.q) || 0
            });
          }
        } catch {
          // Ignora JSON corrompido
        }
      }
    }
  }

  function podarEPersistirV2() {
    const chaves = Object.keys(baseV2);
    if (chaves.length > MAX_ENTRADAS_BASE) {
      chaves
        .sort((a, b) => (baseV2[a]?.q || 0) - (baseV2[b]?.q || 0))
        .slice(0, chaves.length - MAX_ENTRADAS_BASE)
        .forEach(k => delete baseV2[k]);
      reconstruirIndiceObras();
    }
    const serializado = JSON.stringify(baseV2);
    localStorage.setItem(KEY_DEMANDA_V2, serializado);
    ultimoRawV2 = serializado;
  }

  function agendarSalvarV2() {
    if (!dirtyV2 || timerSalvarV2) return;
    timerSalvarV2 = setTimeout(() => {
      timerSalvarV2 = null;
      if (!dirtyV2) return;
      dirtyV2 = false;
      try {
        podarEPersistirV2();
      } catch (err) {
        console.warn('[Memória+Corações Pro] Erro ao salvar base:', err);
      }
    }, 300);
  }

  function gravarDemandaExata(obra, nome, campos) {
    const obraN = norm(obra);
    const nomeN = norm(nome);
    if (!obraN || !nomeN) return;

    const k = `${obraN}|${nomeN}`;
    const ant = baseV2[k] || {};
    const novo = {
      p: campos.p != null ? campos.p : ant.p,
      o: campos.o != null ? campos.o : ant.o,
      t: campos.t != null ? campos.t : ant.t,
      q: Date.now()
    };

    const mudou = ant.p !== novo.p || ant.o !== novo.o || ant.t !== novo.t || !ant.q;
    if (!mudou) return;

    baseV2[k] = novo;
    if (!obrasPorNome.has(nomeN)) obrasPorNome.set(nomeN, new Set());
    obrasPorNome.get(nomeN).add(obraN);
    dirtyV2 = true;
    agendarSalvarV2();
  }

  // Busca priorizando obra+nome exato; só usa fallback por nome se não houver homônimo conhecido
  function buscarDemanda(nome, obra) {
    const nomeN = norm(nome);
    const obraN = norm(obra);
    if (!nomeN) return null;

    if (obraN) {
      const exato = baseV2[`${obraN}|${nomeN}`];
      if (exato && exato.p != null) {
        return { ...exato, exato: true };
      }
    }

    const obrasConhecidas = obrasPorNome.get(nomeN);
    if (obraN && obrasConhecidas && obrasConhecidas.size > 0) {
      return null;
    }

    if (!obraN && obrasConhecidas && obrasConhecidas.size === 1) {
      const unicaObra = [...obrasConhecidas][0];
      const info = baseV2[`${unicaObra}|${nomeN}`];
      if (info && info.p != null) return { ...info, exato: true };
    }

    const leg = cacheLegacy.get(nomeN);
    if (leg && leg.p != null) {
      return { ...leg, exato: false };
    }

    return null;
  }

  function assinaturaDemanda(dem, { incluirDonos = false, incluirTs = false, textoVazio = 'sem' } = {}) {
    if (!dem) return textoVazio;
    const ex = dem.exato ? 1 : 0;
    const partes = [dem.p, dem.o, ex];
    if (incluirDonos) partes.push(dem.t ?? '');
    if (incluirTs) partes.push(dem.q || 0);
    return partes.join('|');
  }

  function preencherChips(container, dem, opcoes = {}) {
    const mostrarZero = opcoes.mostrarZero !== false;
    const mostrarSem = opcoes.mostrarSem !== false;
    const mostrarDonos = Boolean(opcoes.mostrarDonos);
    const destacarCobica = Boolean(opcoes.destacarCobica);
    const dicaSem = opcoes.dicaSem || 'Sem dados ainda (abra a Coleção, Catálogo ou o perfil do jogador)';

    container.replaceChildren();
    if (!dem) {
      if (mostrarSem) {
        container.append(criarEl('span', 'cm-chip cm-chip--sem', '❤ ?'));
      }
      container.title = dicaSem;
      return;
    }

    const pref = dem.exato ? '' : '~';

    if (destacarCobica && dem.p >= LIMIAR_QUENTE) {
      container.append(criarEl('span', 'cm-chip cm-chip--alerta', '🔥 COBIÇADA'));
    }

    if (dem.p === 0 && dem.o === 0) {
      if (mostrarZero) {
        container.append(criarEl('span', 'cm-chip cm-chip--zero', `${pref}❤ 0`));
      }
    } else {
      if (dem.p > 0) {
        container.append(criarEl('span', classeChipPorP(dem.p), `${pref}❤ ${dem.p}`));
      }
      if (dem.o > 0) {
        container.append(criarEl('span', 'cm-chip cm-chip--o', `${pref}📖 ${dem.o}`));
      }
    }

    if (mostrarDonos && dem.t != null) {
      container.append(criarEl('span', 'cm-chip cm-chip--donos', `👥 ${dem.t}`));
    }

    const avisoHomo = dem.exato
      ? ''
      : ' · ⚠ herdado só pelo nome (sem confirmar obra; pode ser outro personagem homônimo)';
    const donosTxt = dem.t != null ? ` · ${dem.t} donos` : '';
    container.title = `${dem.p} querem o personagem · ${dem.o} querem a obra${donosTxt} · visto ${haQuanto(dem.q)}${avisoHomo}`;
  }

  // ==================== 2b) Sync GitHub Bidirecional (Pull + Push 1-toque) ====================
  function lerUrlSync() {
    try {
      const salva = (localStorage.getItem(KEY_SYNC_URL) || '').trim();
      return salva || URL_BASE_PADRAO;
    } catch {
      return URL_BASE_PADRAO;
    }
  }

  function urlGithubValida(rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      return parsed.protocol === 'https:' && parsed.hostname === 'raw.githubusercontent.com';
    } catch {
      return false;
    }
  }

  function extrairRepoDaUrl(rawUrl) {
    const match = (rawUrl || '').match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/);
    if (!match) return REPO_PADRAO;
    return {
      owner: match[1],
      repo: match[2],
      branch: match[3],
      path: match[4]
    };
  }

  // Conversão UTF-8 <-> Base64 em blocos para suportar acentos e JSONs grandes sem estourar pilha
  function textoParaBase64Utf8(texto) {
    const bytes = new TextEncoder().encode(texto);
    const bloco = 0x8000;
    const partes = [];
    for (let i = 0; i < bytes.length; i += bloco) {
      partes.push(String.fromCharCode(...bytes.subarray(i, i + bloco)));
    }
    return btoa(partes.join(''));
  }

  function base64Utf8ParaTexto(b64) {
    const limpo = (b64 || '').replace(/\s+/g, '');
    const bin = atob(limpo);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
  }

  function lerTokenGithub() {
    if (typeof GM_getValue !== 'function') return '';
    try {
      return String(GM_getValue(GM_KEY_GH_PAT, '') || '').trim();
    } catch {
      return '';
    }
  }

  function configurarTokenGithub() {
    if (typeof GM_setValue !== 'function') {
      mostrarToast('Este gerenciador não suporta GM_setValue.');
      return '';
    }
    const atual = lerTokenGithub();
    const avisoAtual = atual
      ? 'Já existe um token salvo (cole o novo para substituir, ou deixe vazio para cancelar).'
      : 'Crie em github.com/settings/personal-access-tokens/new um Fine-Grained Token só para este repositório com permissão Contents: Read and write.';
    const informado = window.prompt(
      `Cole seu Fine-Grained Token do GitHub (${avisoAtual}):`,
      ''
    );
    if (!informado) return '';
    const limpo = informado.trim();
    if (!limpo) return '';
    GM_setValue(GM_KEY_GH_PAT, limpo);
    mostrarToast('Token do GitHub salvo no cofre da extensão (somente local).');
    return limpo;
  }

  function removerTokenGithub() {
    if (typeof GM_deleteValue === 'function') {
      GM_deleteValue(GM_KEY_GH_PAT);
    } else if (typeof GM_setValue === 'function') {
      GM_setValue(GM_KEY_GH_PAT, '');
    }
    mostrarToast('Token do GitHub removido deste dispositivo.');
  }

  function ordenarObjeto(obj) {
    const out = {};
    Object.keys(obj)
      .sort((a, b) => a.localeCompare(b))
      .forEach(k => {
        out[k] = obj[k];
      });
    return out;
  }

  function normalizarEntrada(raw) {
    if (!raw || typeof raw !== 'object' || raw.p == null) return null;
    const p = Number(raw.p);
    const o = Number(raw.o || 0);
    const t = raw.t != null ? Number(raw.t) : null;
    const q = Number(raw.q || 0);
    if (!Number.isFinite(p) || p < 0 || !Number.isFinite(o) || o < 0) return null;
    return {
      p,
      o,
      t: t != null && Number.isFinite(t) ? t : null,
      q: Number.isFinite(q) && q > 0 ? q : 0
    };
  }

  function mesclarEntrada(atual, recebida) {
    if (!atual || atual.p == null) return recebida;
    const qAtual = Number(atual.q) || 0;
    const qRec = Number(recebida.q) || 0;
    if (qRec > qAtual) {
      let tFinal = atual.t ?? null;
      if (recebida.t != null) tFinal = recebida.t;
      return {
        p: recebida.p,
        o: recebida.o,
        t: tFinal,
        q: qRec
      };
    }
    if (atual.t == null && recebida.t != null) {
      return { ...atual, t: recebida.t };
    }
    return null;
  }

  function mesclarBaseExterna(payload) {
    // 1. Validar estrutura mínima do JSON recebido
    if (!payload || typeof payload !== 'object') {
      throw new Error('Arquivo JSON inválido.');
    }
    const v2Ext = payload.v2 && typeof payload.v2 === 'object' ? payload.v2 : {};
    const legExt = payload.legacy && typeof payload.legacy === 'object' ? payload.legacy : {};

    sincronizarBases();
    let novasV2 = 0;
    let atualizadasV2 = 0;
    let novasLegacy = 0;

    // 2. Mesclar base v2 (obra|nome) mantendo sempre a leitura mais recente
    for (const [chave, bruto] of Object.entries(v2Ext)) {
      if (!chave.includes('|')) continue;
      const recebida = normalizarEntrada(bruto);
      if (!recebida) continue;

      const atual = baseV2[chave];
      const resultado = mesclarEntrada(atual, recebida);
      if (!resultado) continue;

      if (!atual) novasV2++;
      else atualizadasV2++;
      baseV2[chave] = resultado;
    }

    // 3. Mesclar base legada sem apagar entradas locais mais recentes
    const legLocal = lerJsonLs(KEY_DEMANDA_LEGACY, {});
    let legMudou = false;
    for (const [nome, bruto] of Object.entries(legExt)) {
      if (!nome || !bruto || typeof bruto !== 'object' || bruto.p == null) continue;
      const recebida = normalizarEntrada(bruto);
      if (!recebida) continue;

      const atual = legLocal[nome];
      const resultado = mesclarEntrada(atual, recebida);
      if (!resultado) continue;

      if (!atual) novasLegacy++;
      legLocal[nome] = { ...atual, ...resultado };
      legMudou = true;
    }

    // 4. Persistir alterações e atualizar caches em memória
    if (novasV2 > 0 || atualizadasV2 > 0) {
      try {
        reconstruirIndiceObras();
        podarEPersistirV2();
      } catch (err) {
        console.warn('[Memória+Corações Pro] Falha ao gravar merge v2:', err);
      }
    }

    if (legMudou) {
      if (gravarJsonLs(KEY_DEMANDA_LEGACY, legLocal)) {
        ultimoRawLegacy = null;
        sincronizarBases();
      }
    }

    return { novasV2, atualizadasV2, novasLegacy };
  }

  function baixarJsonViaBrowser(url) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest === 'function') {
        GM_xmlhttpRequest({
          method: 'GET',
          url,
          headers: { Accept: 'application/json' },
          onload: resp => {
            if (resp.status >= 200 && resp.status < 300) {
              try {
                resolve(JSON.parse(String(resp.responseText || '').replace(/^\uFEFF/, '')));
              } catch {
                reject(new Error('Resposta do GitHub não é um JSON válido.'));
              }
              return;
            }
            reject(new Error(`HTTP ${resp.status} ao buscar base no GitHub.`));
          },
          onerror: () => reject(new Error('Erro de rede ao acessar GitHub.'))
        });
        return;
      }

      fetch(url, { cache: 'no-store' })
        .then(resp => {
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          return resp.text();
        })
        .then(txt => resolve(JSON.parse(txt.replace(/^\uFEFF/, ''))))
        .catch(reject);
    });
  }

  function ghApiRequest({ method, url, token, body }) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest !== 'function') {
        reject(new Error('Seu gerenciador não liberou GM_xmlhttpRequest.'));
        return;
      }
      const headers = {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28'
      };
      if (body != null) headers['Content-Type'] = 'application/json';

      GM_xmlhttpRequest({
        method,
        url,
        headers,
        data: body != null ? JSON.stringify(body) : undefined,
        onload: resp => {
          let json = null;
          try {
            json = resp.responseText ? JSON.parse(resp.responseText) : null;
          } catch {
            json = null;
          }
          resolve({ status: resp.status, json });
        },
        onerror: () => reject(new Error('Falha de rede ao falar com api.github.com.'))
      });
    });
  }

  let syncEmAndamento = false;
  async function sincronizarDoGithub(forcar = false) {
    if (syncEmAndamento) return;
    const url = lerUrlSync();
    if (!urlGithubValida(url)) {
      if (forcar) mostrarToast('URL da base inválida. Use https://raw.githubusercontent.com/...');
      return;
    }

    syncEmAndamento = true;
    try {
      const payload = await baixarJsonViaBrowser(url);
      const res = mesclarBaseExterna(payload);
      gravarJsonLs(KEY_SYNC_META, { ultimoSync: Date.now(), status: 'ok' });

      const mudouAlgo = res.novasV2 > 0 || res.atualizadasV2 > 0 || res.novasLegacy > 0;
      if (forcar || mudouAlgo) {
        const resumo = `Sync GitHub: +${res.novasV2} novas · ${res.atualizadasV2} atualizadas`;
        mostrarToast(mudouAlgo ? resumo : 'Base já está em dia com o GitHub.');
        agendarAtualizacao();
      }
    } catch (err) {
      if (forcar) {
        mostrarToast(`Falha no sync: ${err.message}`);
      } else {
        console.warn('[Memória+Corações Pro] Sync silencioso falhou:', err.message);
      }
    } finally {
      syncEmAndamento = false;
    }
  }

  async function enviarBaseParaGithub(tentativa = 1) {
    if (syncEmAndamento && tentativa === 1) {
      mostrarToast('Sincronização em andamento, aguarde...');
      return;
    }

    // 1. Verificar ou solicitar token PAT no cofre isolado da extensão
    let token = lerTokenGithub();
    if (!token) {
      const deseja = window.confirm(
        'Para enviar direto pro GitHub (sem git), informe um Fine-Grained Token com acesso "Contents: Read and write" somente ao repositório cartinha-userscripts. Deseja configurar agora?'
      );
      if (!deseja) return;
      token = configurarTokenGithub();
      if (!token) return;
    }

    const urlBase = lerUrlSync();
    if (!urlGithubValida(urlBase)) {
      mostrarToast('URL da base inválida. Corrija em "Configurar URL da base GitHub".');
      return;
    }

    const { owner, repo, branch, path } = extrairRepoDaUrl(urlBase);
    const caminhoCodificado = path.split('/').map(encodeURIComponent).join('/');
    const endpoint = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${caminhoCodificado}`;

    syncEmAndamento = true;
    try {
      if (tentativa === 1) mostrarToast('Conectando no GitHub e mesclando...', 5000);

      // 2. Baixar versão atual do repositório (sha + conteúdo) para nunca sobrescrever outros PCs/celular
      const leitura = await ghApiRequest({
        method: 'GET',
        url: `${endpoint}?ref=${encodeURIComponent(branch)}`,
        token
      });

      let shaAtual = null;
      let resMerge = { novasV2: 0, atualizadasV2: 0, novasLegacy: 0 };

      if (leitura.status === 200 && leitura.json) {
        shaAtual = leitura.json.sha || null;
        let remotoPayload = null;
        if (leitura.json.content) {
          remotoPayload = JSON.parse(base64Utf8ParaTexto(leitura.json.content));
        } else if (leitura.json.download_url) {
          remotoPayload = await baixarJsonViaBrowser(leitura.json.download_url);
        }
        if (remotoPayload) {
          resMerge = mesclarBaseExterna(remotoPayload);
        }
      } else if (leitura.status === 404) {
        shaAtual = null;
      } else if (leitura.status === 401 || leitura.status === 403) {
        mostrarToast('Token recusado (401/403). Confira se o Fine-Grained Token tem Contents: Read and write no repo.', 6500);
        return;
      } else {
        throw new Error(`HTTP ${leitura.status} ao ler arquivo no GitHub.`);
      }

      // 3. Montar payload unificado ordenado e enviar PUT
      const dadosUnificados = montarExportacaoJson();
      const totalV2 = Object.keys(dadosUnificados.v2).length;
      const jsonTexto = JSON.stringify(dadosUnificados, null, 2) + '\n';
      const corpoPut = {
        message: `chore(data): sync demanda via userscript (${totalV2} por obra)`,
        content: textoParaBase64Utf8(jsonTexto),
        branch
      };
      if (shaAtual) corpoPut.sha = shaAtual;

      const envio = await ghApiRequest({
        method: 'PUT',
        url: endpoint,
        token,
        body: corpoPut
      });

      if (envio.status === 409 && tentativa < 2) {
        syncEmAndamento = false;
        await enviarBaseParaGithub(tentativa + 1);
        return;
      }
      if (envio.status === 401 || envio.status === 403) {
        mostrarToast('Sem permissão para gravar (401/403). Dê Contents: Read and write no token.', 6500);
        return;
      }
      if (envio.status < 200 || envio.status >= 300) {
        const msgErro = envio.json?.message || `HTTP ${envio.status}`;
        throw new Error(msgErro);
      }

      gravarJsonLs(KEY_SYNC_META, { ultimoSync: Date.now(), status: 'push-ok' });
      mostrarToast(
        `GitHub atualizado! ${totalV2} por obra (+${resMerge.novasV2} novas trazidas do remoto).`,
        5500
      );
      agendarAtualizacao();
    } catch (err) {
      mostrarToast(`Erro ao enviar pro GitHub: ${err.message}`, 6000);
    } finally {
      syncEmAndamento = false;
    }
  }

  function montarExportacaoJson() {
    sincronizarBases();
    const legObj = lerJsonLs(KEY_DEMANDA_LEGACY, {});
    return {
      version: 2,
      updatedAt: new Date().toISOString(),
      v2: ordenarObjeto(baseV2),
      legacy: ordenarObjeto(legObj)
    };
  }

  function baixarTextoComoArquivo(nomeArquivo, texto, tipo = 'application/json') {
    const blob = new Blob([texto], { type: tipo });
    const urlBlob = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = urlBlob;
    link.download = nomeArquivo;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(urlBlob), 2000);
  }

  function exportarBaseArquivo() {
    const dados = montarExportacaoJson();
    const totalV2 = Object.keys(dados.v2).length;
    const totalLeg = Object.keys(dados.legacy).length;
    baixarTextoComoArquivo('demanda.json', JSON.stringify(dados, null, 2) + '\n');
    mostrarToast(`Base exportada (${totalV2} por obra · ${totalLeg} legadas).`);
  }

  async function copiarBaseClipboard() {
    const texto = JSON.stringify(montarExportacaoJson(), null, 2);
    try {
      await navigator.clipboard.writeText(texto);
      mostrarToast('Base JSON copiada para a área de transferência.');
    } catch {
      mostrarToast('Não foi possível copiar automaticamente. Use Exportar base.');
    }
  }

  function importarBaseArquivo() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.addEventListener('change', async () => {
      const arq = input.files?.[0];
      if (!arq) return;
      try {
        const txt = (await arq.text()).replace(/^\uFEFF/, '');
        const payload = JSON.parse(txt);
        const res = mesclarBaseExterna(payload);
        mostrarToast(`Importado: +${res.novasV2} novas · ${res.atualizadasV2} atualizadas · +${res.novasLegacy} legadas.`);
        agendarAtualizacao();
      } catch (err) {
        mostrarToast(`Erro ao importar JSON: ${err.message}`);
      }
    });
    input.click();
  }

  function configurarUrlBase() {
    const atual = lerUrlSync();
    const nova = window.prompt(
      'URL raw do demanda.json no GitHub (deixe vazio para voltar ao padrão):',
      atual
    );
    if (nova == null) return;
    const limpa = nova.trim();
    if (!limpa) {
      localStorage.removeItem(KEY_SYNC_URL);
      mostrarToast('URL restaurada para o repositório padrão.');
      return;
    }
    if (!urlGithubValida(limpa)) {
      mostrarToast('URL recusada: só é permitido https://raw.githubusercontent.com/...');
      return;
    }
    localStorage.setItem(KEY_SYNC_URL, limpa);
    mostrarToast('URL da base atualizada. Sincronizando...');
    sincronizarDoGithub(true);
  }

  // ==================== 3) Coletor passivo com obra+nome e leitores unificados ====================
  let contextoDetalhe = null;
  let ladoAberto = null;

  function lerTcgCard(card) {
    if (!card) return { nome: '', obra: '', nivel: '', src: '' };
    const nomeBadge =
      card.querySelector('.tcg-badge--name')?.getAttribute('title') ||
      card.querySelector('.tcg-badge--name')?.textContent ||
      '';
    const ariaNome = (card.getAttribute('aria-label') || '')
      .replace(/^Carta\s+/i, '')
      .replace(/,\s*nível.*$/i, '');
    const nome = (nomeBadge || ariaNome).trim();

    const obra = (
      card.querySelector('.tcg-badge--logo')?.getAttribute('title') ||
      card.querySelector('.tcg-logo__nome')?.textContent ||
      card.querySelector('.tcg-logo__img')?.getAttribute('title') ||
      ''
    ).trim();

    const nivel = (
      card.querySelector('.tcg-badge--level b')?.textContent ||
      card.dataset?.level ||
      ''
    ).trim();

    const img = card.querySelector('.tcg-card__img--a, .tcg-card__art img');
    const src = img?.getAttribute('src') || '';

    return { nome, obra, nivel, src };
  }

  function lerVaga(vaga) {
    const cardInfo = lerTcgCard(vaga.querySelector('article.tcg-card'));
    const nome = (
      cardInfo.nome ||
      limparNomeVaga(vaga.querySelector('.vaga__abrir')?.getAttribute('aria-label'))
    ).trim();

    const obra = (
      cardInfo.obra ||
      vaga.querySelector('.tcg-badge--logo')?.getAttribute('title') ||
      vaga.querySelector('.tcg-logo__nome')?.textContent ||
      ''
    ).trim();

    return {
      nome,
      obra,
      nivel: cardInfo.nivel,
      src: cardInfo.src
    };
  }

  function lerMini(mini) {
    const nome = (mini?.getAttribute('aria-label') || mini?.querySelector('.mini__nome')?.textContent || '').trim();
    const chatObra = mini?.closest('.chat-anexo')?.querySelector('.chat-anexo__obra')?.textContent || '';
    const obra = (
      mini?.querySelector('.mini__obra')?.getAttribute('title') ||
      mini?.querySelector('.tcg-logo__img')?.getAttribute('title') ||
      chatObra ||
      ''
    ).trim();
    return { nome, obra };
  }

  function chaveLadoProposta(li, lado) {
    const autor = li?.querySelector('a.pessoa')?.getAttribute('href') || '';
    const titulo = lado.querySelector('.secao__titulo')?.textContent.trim() || '';
    const minis = [...lado.querySelectorAll('.mini')].map(m => m.getAttribute('aria-label') || '').join('§');
    return `${autor}|${titulo}|${minis}`;
  }

  document.addEventListener('click', e => {
    if (!e.isTrusted) return;

    const vaga = e.target.closest?.('.vaga');
    if (vaga) {
      const info = lerVaga(vaga);
      if (info.nome && info.obra) {
        contextoDetalhe = { nome: info.nome, obra: info.obra, ts: Date.now() };
      }
    } else {
      const card = e.target.closest?.('article.tcg-card');
      if (card) {
        const info = lerTcgCard(card);
        if (info.nome && info.obra) {
          contextoDetalhe = { nome: info.nome, obra: info.obra, ts: Date.now() };
        }
      }
    }

    const lado = e.target.closest?.('li.proposta .proposta__lado');
    if (lado && lado.querySelector('.monte__mais')) {
      ladoAberto = {
        k: chaveLadoProposta(lado.closest('li.proposta'), lado),
        t: Date.now()
      };
    }
  }, true);

  function capturarLadoCheioAberto() {
    if (!ladoAberto || Date.now() - ladoAberto.t > 120000) return;
    const itens = [...document.querySelectorAll('.cartas-do-lado > [role="button"][aria-label]')];
    if (!itens.length) return;

    const cartas = itens
      .map(item => {
        const mini = item.querySelector('.mini');
        const info = mini ? lerMini(mini) : { nome: item.getAttribute('aria-label') || '', obra: '' };
        return {
          nome: (info.nome || item.getAttribute('aria-label') || '').trim(),
          obra: info.obra || ''
        };
      })
      .filter(c => c.nome);

    if (!cartas.length) return;

    const cheios = lerJsonLs(KEY_LADOS_V2, {});
    const ant = cheios[ladoAberto.k];
    if (ant && JSON.stringify(ant) === JSON.stringify(cartas)) return;

    delete cheios[ladoAberto.k];
    cheios[ladoAberto.k] = cartas;
    const ks = Object.keys(cheios);
    if (ks.length > MAX_LADOS_CACHE) {
      ks.slice(0, ks.length - MAX_LADOS_CACHE).forEach(k => delete cheios[k]);
    }
    gravarJsonLs(KEY_LADOS_V2, cheios);
  }

  function buscarLadoCompleto(li, lado, cheiosV2, cheiosLeg) {
    if (!lado?.querySelector('.monte__mais')) return null;
    const k = chaveLadoProposta(li, lado);
    if (Array.isArray(cheiosV2[k]) && cheiosV2[k].length) {
      return cheiosV2[k];
    }
    if (Array.isArray(cheiosLeg[k]) && cheiosLeg[k].length) {
      return cheiosLeg[k].map(c => ({ nome: c.nome, obra: c.obra || '' }));
    }
    return null;
  }

  function coletarDemandaDaTela() {
    // 1. Grades de cartas (Coleção, Catálogo, Perfis, Girar 3-por-1)
    document.querySelectorAll('.vaga').forEach(v => {
      if (!v.querySelector('.vaga__selos') || v.querySelector('.carta--vazia')) return;
      const { nome, obra } = lerVaga(v);
      if (!nome || !obra) return;

      const elP = v.querySelector('.vaga__canto--querem:not(.vaga__canto--querem-obra)');
      const elO = v.querySelector('.vaga__canto--querem-obra');
      const elT = v.querySelector('.vaga__canto--donos');
      gravarDemandaExata(obra, nome, {
        p: elP ? numeroDe(elP) : 0,
        o: elO ? numeroDe(elO) : 0,
        t: elT ? numeroDe(elT) : null
      });
    });

    // 2. Janela de detalhes da carta aberta
    document.querySelectorAll('.modal.detalhe .detalhe__lado').forEach(lado => {
      const nome = (lado.querySelector('.detalhe__nome')?.textContent || '').trim();
      const obra = (
        lado.querySelector('.detalhe__obra-link')?.textContent ||
        lado.querySelector('.detalhe__obra')?.textContent ||
        ''
      ).trim();
      if (!nome || !obra) return;

      contextoDetalhe = { nome, obra, ts: Date.now() };
      const btTem = [...lado.querySelectorAll('button')].find(b => /Quem tem\s*·?\s*\d+/.test(b.textContent || ''));
      if (btTem) {
        const atual = baseV2[chaveExata(obra, nome)];
        if (atual) gravarDemandaExata(obra, nome, { t: numeroDe(btTem) });
      }
    });

    // 3. Modal "Quem quer": associa com a obra do contexto aberto
    document.querySelectorAll('.modal__caixa').forEach(caixa => {
      const titulo = (caixa.querySelector('.modal__titulo')?.childNodes[0]?.textContent || '').trim();
      if (titulo !== 'Quem quer') return;
      const nome = (caixa.querySelector('.modal__sub')?.textContent || '').trim();
      const itens = [...caixa.querySelectorAll('ul.donos > li.donos__item')];
      if (!nome || !itens.length) return;

      const temContexto =
        contextoDetalhe &&
        Date.now() - contextoDetalhe.ts < 300000 &&
        norm(contextoDetalhe.nome) === norm(nome);
      if (!temContexto) return;

      const textos = itens.map(li => li.querySelector('.pessoa__apelido')?.textContent || '');
      const filtroAtivo = caixa.querySelector('.donos__filtro .ficha[aria-pressed="true"]');
      const p = textos.filter(t => /quer o personagem/i.test(t)).length;
      const o = textos.filter(t => /a obra inteira/i.test(t)).length;
      const ant = baseV2[chaveExata(contextoDetalhe.obra, nome)] || {};

      gravarDemandaExata(contextoDetalhe.obra, nome, {
        p: filtroAtivo ? Math.max(p, ant.p || 0) : p,
        o: filtroAtivo ? Math.max(o, ant.o || 0) : o
      });
    });

    capturarLadoCheioAberto();
  }

  // ==================== 4) Módulo A: Jogo da Memória ====================
  const vistas = new Map();
  let rodadaEncerrada = false;
  let restAntes = null;
  let tamanhoGradeAntes = 0;

  function carregarSessaoMem() {
    try {
      const bruto = sessionStorage.getItem(KEY_SESSAO_MEM);
      if (!bruto) return;
      const dados = JSON.parse(bruto);
      rodadaEncerrada = Boolean(dados.rodadaEncerrada);
      if (Array.isArray(dados.itens)) {
        for (const [idx, info] of dados.itens) {
          if (typeof idx === 'number' && info && info.src) vistas.set(idx, info);
        }
      }
    } catch {
      // Ignora sessão corrompida
    }
  }

  function salvarSessaoMem() {
    try {
      sessionStorage.setItem(KEY_SESSAO_MEM, JSON.stringify({
        rodadaEncerrada,
        itens: [...vistas.entries()]
      }));
    } catch {
      // Ignora falha de quota
    }
  }

  function zerarMemoria(motivo) {
    vistas.clear();
    rodadaEncerrada = false;
    salvarSessaoMem();
    document.querySelectorAll('.memoria__carta').forEach(carta => {
      carta.classList.remove('cm-alvo', 'cm-tem-par');
      carta.style.removeProperty('--cm-par-cor');
      delete carta.dataset.cmSig;
      carta.querySelectorAll(':scope > .cm-lembrete, :scope > .cm-demanda, :scope > .cm-par-tag')
        .forEach(el => el.remove());
    });
    console.log(`[Memória Pro] Zerei lembrete (${motivo})`);
  }

  function lerCartaMemoria(carta) {
    const frente = carta.querySelector('.memoria__face--frente');
    if (!frente) return { src: '', nome: '', obra: '' };

    const img =
      frente.querySelector('.mini > img, .tcg-card__img--a, img:not(.tcg-logo__img)') ||
      frente.querySelector('img');

    const nomeBruto =
      frente.querySelector('.mini[aria-label]')?.getAttribute('aria-label') ||
      frente.querySelector('.tcg-badge--name')?.getAttribute('title') ||
      frente.querySelector('.mini__nome, .tcg-badge--name')?.textContent ||
      (frente.querySelector('[aria-label^="Carta "]')?.getAttribute('aria-label') || '')
        .replace(/^Carta\s+/, '')
        .replace(/,\s*nível.*$/i, '') ||
      frente.querySelector('[aria-label]:not(.tcg-badge--logo)')?.getAttribute('aria-label') ||
      '';

    const obraBruta =
      frente.querySelector('.mini__obra')?.getAttribute('title') ||
      frente.querySelector('.tcg-logo__img')?.getAttribute('title') ||
      frente.querySelector('.mini__obra-ico')?.textContent ||
      '';

    return { src: img?.src || '', nome: nomeBruto.trim(), obra: obraBruta.trim() };
  }

  function lerJogadasRestantes() {
    const el = document.querySelector('.memoria__jogadas');
    if (!el) return null;
    const match = (el.getAttribute('aria-label') || el.textContent || '').match(/\d+/);
    return match ? Number(match[0]) : null;
  }

  function calcularParesMemoria(cartas) {
    const grupos = new Map();
    const viradasAtivas = [];

    cartas.forEach((carta, idx) => {
      if (carta.classList.contains('is-par') || carta.classList.contains('is-revelada')) return;
      const info = vistas.get(idx);
      if (!info || !info.nome) return;

      const chave = chaveExata(info.obra, info.nome);
      if (!grupos.has(chave)) {
        grupos.set(chave, { nome: info.nome, obra: info.obra, indices: [] });
      }
      grupos.get(chave).indices.push(idx);

      if (carta.classList.contains('is-virada')) {
        viradasAtivas.push({ idx, chave, nome: info.nome, obra: info.obra });
      }
    });

    const paresProntos = [];
    for (const [chave, grupo] of grupos.entries()) {
      if (grupo.indices.length < 2) continue;
      const dem = buscarDemanda(grupo.nome, grupo.obra);
      paresProntos.push({
        chave,
        nome: grupo.nome,
        obra: grupo.obra,
        indices: grupo.indices,
        dem,
        p: dem ? dem.p : -1,
        o: dem ? dem.o : -1
      });
    }

    paresProntos.sort((a, b) => {
      if (b.p !== a.p) return b.p - a.p;
      if (b.o !== a.o) return b.o - a.o;
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });

    paresProntos.forEach((par, i) => {
      par.numero = i + 1;
      par.cor = CORES_PAR[i % CORES_PAR.length];
    });

    let alvoImediato = null;
    if (viradasAtivas.length === 1) {
      const ativa = viradasAtivas[0];
      const grupo = grupos.get(ativa.chave);
      if (grupo && grupo.indices.length >= 2) {
        const gemeaIdx = grupo.indices.find(i => i !== ativa.idx && !cartas[i].classList.contains('is-virada'));
        if (gemeaIdx != null) {
          alvoImediato = {
            idx: gemeaIdx,
            nome: ativa.nome,
            obra: ativa.obra,
            dem: buscarDemanda(ativa.nome, ativa.obra)
          };
        }
      }
    }

    return { paresProntos, alvoImediato };
  }

  function atualizarCartaMemoria(carta, infoExib, infoLemb, dem, parInfo, ehAlvo) {
    const sigDem = assinaturaDemanda(dem, { incluirTs: true });
    const sigLemb = infoLemb ? `${infoLemb.src}|${infoLemb.nome}|${infoLemb.obra}` : '';
    const sigPar = parInfo ? `${parInfo.numero}|${parInfo.cor}` : '';
    const sig = `${sigLemb}#${sigDem}#${sigPar}#${ehAlvo ? 1 : 0}`;
    if (carta.dataset.cmSig === sig) return;
    carta.dataset.cmSig = sig;

    // 1. Overlay da carta fechada
    let box = carta.querySelector(':scope > .cm-lembrete');
    if (infoLemb && infoLemb.src) {
      if (!box) {
        box = criarEl('div', 'cm-lembrete');
        const im = document.createElement('img');
        im.alt = '';
        const rodape = criarEl('div', 'cm-lembrete__rodape');
        rodape.append(criarEl('div', 'cm-lembrete__nome'), criarEl('div', 'cm-lembrete__obra'));
        box.append(im, rodape);
        carta.append(box);
      }
      const im = box.querySelector('img');
      if (im && im.getAttribute('src') !== infoLemb.src) im.src = infoLemb.src;
      const nm = box.querySelector('.cm-lembrete__nome');
      const ob = box.querySelector('.cm-lembrete__obra');
      if (nm) {
        nm.textContent = infoLemb.nome || '';
        nm.style.display = infoLemb.nome ? '' : 'none';
      }
      if (ob) {
        ob.textContent = infoLemb.obra || '';
        ob.style.display = infoLemb.obra ? '' : 'none';
      }
    } else if (box) {
      box.remove();
    }

    // 2. Selos de ❤ / 📖
    let demBox = carta.querySelector(':scope > .cm-demanda');
    if (infoExib && infoExib.nome) {
      if (!demBox) {
        demBox = criarEl('div', 'cm-demanda');
        carta.append(demBox);
      }
      preencherChips(demBox, dem);
    } else if (demBox) {
      demBox.remove();
    }

    // 3. Alerta de par
    let tag = carta.querySelector(':scope > .cm-par-tag');
    carta.classList.toggle('cm-alvo', ehAlvo);
    carta.classList.toggle('cm-tem-par', !ehAlvo && Boolean(parInfo));

    if (ehAlvo) {
      carta.style.removeProperty('--cm-par-cor');
      if (!tag) {
        tag = criarEl('div', 'cm-par-tag');
        carta.append(tag);
      }
      tag.textContent = 'FECHA PAR!';
      tag.style.background = '#22e58b';
      tag.style.color = '#072416';
    } else if (parInfo) {
      carta.style.setProperty('--cm-par-cor', parInfo.cor);
      if (!tag) {
        tag = criarEl('div', 'cm-par-tag');
        carta.append(tag);
      }
      tag.textContent = `PAR ${parInfo.numero}`;
      tag.style.background = parInfo.cor;
      tag.style.color = '#140c18';
    } else {
      carta.style.removeProperty('--cm-par-cor');
      if (tag) tag.remove();
    }
  }

  function atualizarMemoria() {
    const grade = document.querySelector('.memoria__grade');
    if (!grade) {
      document.getElementById('cm-hud')?.remove();
      return;
    }

    const cartas = [...grade.querySelectorAll('.memoria__carta')];
    if (!cartas.length) return;

    const r = lerJogadasRestantes();
    const fimDeRodada = cartas.some(c => c.classList.contains('is-revelada'));
    const lidas = cartas.map(lerCartaMemoria);

    // 1. Detecta troca de rodada
    if (tamanhoGradeAntes && cartas.length !== tamanhoGradeAntes) zerarMemoria('grade mudou');
    tamanhoGradeAntes = cartas.length;

    if (r != null) {
      if (restAntes != null && r > restAntes) zerarMemoria('rodada nova');
      else if (rodadaEncerrada && !fimDeRodada && r > 0) zerarMemoria('nova rodada');
      restAntes = r;
    }

    if (vistas.size) {
      const mudouTabuleiro = lidas.some((l, i) => {
        const v = vistas.get(i);
        return v && l.src && l.nome && v.nome && norm(l.nome) !== norm(v.nome);
      });
      if (mudouTabuleiro) zerarMemoria('tabuleiro novo');
    }

    // 2. Guarda cartas viradas durante a partida
    let mudouVistas = false;
    cartas.forEach((carta, i) => {
      if (carta.classList.contains('is-revelada')) return;
      const { src, nome, obra } = lidas[i];
      if (!src) return;

      const atual = vistas.get(i);
      if (!atual) {
        vistas.set(i, { src, nome, obra });
        mudouVistas = true;
        return;
      }
      const mesmo = !nome || !atual.nome || norm(nome) === norm(atual.nome);
      if (src !== atual.src && mesmo) { atual.src = src; mudouVistas = true; }
      if (!atual.nome && nome && src === atual.src) { atual.nome = nome; mudouVistas = true; }
      if (!atual.obra && obra && mesmo) { atual.obra = obra; mudouVistas = true; }
    });

    if (fimDeRodada && !rodadaEncerrada) {
      rodadaEncerrada = true;
      mudouVistas = true;
    }
    if (mudouVistas) salvarSessaoMem();

    // 3. Calcula pares e renderiza cartas
    const { paresProntos, alvoImediato } = calcularParesMemoria(cartas);
    const parPorIdx = new Map();
    paresProntos.forEach(par => par.indices.forEach(idx => parPorIdx.set(idx, par)));

    cartas.forEach((carta, i) => {
      const infoLemb = vistas.get(i) || null;
      const infoExib = lidas[i].nome ? lidas[i] : infoLemb;
      const dem = infoExib && infoExib.nome ? buscarDemanda(infoExib.nome, infoExib.obra) : null;
      const ehAlvo = Boolean(alvoImediato && alvoImediato.idx === i);
      atualizarCartaMemoria(carta, infoExib, infoLemb, dem, parPorIdx.get(i) || null, ehAlvo);
    });

    // 4. Prêmios do fim da rodada
    document.querySelectorAll('.memoria__premio').forEach(premio => {
      const { nome, obra } = lerMini(premio.querySelector('.mini'));
      if (!nome) return;
      const dem = buscarDemanda(nome, obra);
      const sigDem = assinaturaDemanda(dem, { incluirTs: true });
      const sig = `${obra}|${nome}|${sigDem}`;
      if (premio.dataset.cmSig === sig) return;
      premio.dataset.cmSig = sig;

      let box = premio.querySelector(':scope > .cm-premio-dem');
      if (!box) {
        box = criarEl('div', 'cm-premio-dem');
        premio.append(box);
      }
      preencherChips(box, dem);
    });

    // 5. HUD acima do tabuleiro
    atualizarHudMemoria(grade, cartas.length, paresProntos, alvoImediato, fimDeRodada, lidas);
  }

  function formatarDemandaResumo(dem) {
    if (!dem) return '';
    const pref = dem.exato ? '' : '~';
    return ` (${pref}❤ ${dem.p} · 📖 ${dem.o})`;
  }

  function atualizarHudMemoria(grade, totalCartas, paresProntos, alvoImediato, fimDeRodada, lidas) {
    let hud = document.getElementById('cm-hud');
    if (!hud) {
      hud = criarEl('section');
      hud.id = 'cm-hud';
      hud.setAttribute('aria-label', 'Resumo do auxiliar de memória');
      grade.before(hud);
    } else if (hud.nextElementSibling !== grade) {
      grade.before(hud);
    }

    const totalExata = Object.keys(baseV2).length;
    const totalLegada = cacheLegacy.size;
    const sigPares = paresProntos.map(p => `${p.numero}:${p.nome}:${p.p}`).join('|');
    const sigAlvo = alvoImediato ? `${alvoImediato.idx}:${alvoImediato.nome}` : '';
    const sigFim = fimDeRodada ? lidas.map(l => `${l.obra}:${l.nome}`).join(',') : '';
    const sig = `${vistas.size}/${totalCartas}#${totalExata}/${totalLegada}#${sigPares}#${sigAlvo}#${fimDeRodada}#${sigFim}`;
    if (hud.dataset.cmSig === sig) return;
    hud.dataset.cmSig = sig;

    hud.replaceChildren();

    const topo = criarEl('div', 'cm-hud__topo');
    const stats = criarEl('div', 'cm-hud__stats');
    stats.append(
      criarEl('span', null, `Vistas: ${vistas.size}/${totalCartas}`),
      criarEl('span', null, `Pares prontos: ${paresProntos.length}`),
      criarEl('span', 'cm-hud__meta', `Base por obra: ${totalExata} · legada: ${totalLegada}`)
    );

    const acoes = criarEl('div', 'cm-hud__acoes');

    const btnSync = criarEl('button', 'cm-hud__btn', '↻ Sync');
    btnSync.type = 'button';
    btnSync.title = 'Baixar base demanda.json atualizada do GitHub';
    btnSync.addEventListener('click', e => {
      if (!e.isTrusted) return;
      sincronizarDoGithub(true);
    });

    const btnSubir = criarEl('button', 'cm-hud__btn', '⬆ Subir');
    btnSubir.type = 'button';
    btnSubir.title = 'Mesclar e enviar base para o GitHub sem git';
    btnSubir.addEventListener('click', e => {
      if (!e.isTrusted) return;
      enviarBaseParaGithub(1);
    });

    const btnExportar = criarEl('button', 'cm-hud__btn', '⬇ Base');
    btnExportar.type = 'button';
    btnExportar.title = 'Exportar base atual (demanda.json)';
    btnExportar.addEventListener('click', e => {
      if (!e.isTrusted) return;
      exportarBaseArquivo();
    });

    const btnZerar = criarEl('button', 'cm-hud__btn', 'Zerar lembrete');
    btnZerar.type = 'button';
    btnZerar.addEventListener('click', e => {
      if (!e.isTrusted) return;
      zerarMemoria('botão manual');
      agendarAtualizacao();
    });

    acoes.append(btnSync, btnSubir, btnExportar, btnZerar);
    topo.append(stats, acoes);
    hud.append(topo);

    if (alvoImediato) {
      const linha = criarEl('div', 'cm-hud__linha');
      const demTxt = formatarDemandaResumo(alvoImediato.dem);
      linha.append(
        criarEl('span', 'cm-hud__alerta', `Par na mesa: ${alvoImediato.nome}${demTxt} — clique na carta marcada com FECHA PAR!`)
      );
      hud.append(linha);
    } else if (paresProntos.length > 0) {
      const linha = criarEl('div', 'cm-hud__linha');
      paresProntos.forEach(par => {
        const chip = criarEl('span', 'cm-hud__par');
        chip.style.setProperty('--cm-par-cor', par.cor);
        let demTxt = ' · ❤ ?';
        if (par.dem) {
          const pref = par.dem.exato ? '' : '~';
          demTxt = ` · ${pref}❤ ${par.dem.p}`;
        }
        chip.append(criarEl('i', 'cm-hud__ponto'), document.createTextNode(`PAR ${par.numero}: ${par.nome}${demTxt}`));
        linha.append(chip);
      });
      hud.append(linha);
    } else if (fimDeRodada) {
      const unicas = new Map();
      lidas.forEach(l => {
        if (!l.nome) return;
        const k = chaveExata(l.obra, l.nome);
        if (unicas.has(k)) return;
        const dem = buscarDemanda(l.nome, l.obra);
        if (dem && dem.p > 0) unicas.set(k, { nome: l.nome, p: dem.p, o: dem.o, exato: dem.exato });
      });
      const top = [...unicas.values()]
        .sort((a, b) => (b.p !== a.p ? b.p - a.p : b.o - a.o))
        .slice(0, 4);
      if (top.length > 0) {
        const linha = criarEl('div', 'cm-hud__linha');
        const resumo = top.map(c => {
          const pref = c.exato ? '' : '~';
          return `${c.nome} (${pref}❤ ${c.p})`;
        }).join(' · ');
        linha.append(criarEl('span', 'cm-hud__aviso', `Mais cobiçadas desta rodada: ${resumo}`));
        hud.append(linha);
      }
    }

    if (totalExata === 0 && totalLegada > 0) {
      hud.append(
        criarEl('div', 'cm-hud__aviso', 'Dica: valores com "~" vieram da base antiga sem obra. Rode "♥ Analisar corações" na Coleção uma vez para gravar por obra.')
      );
    }
  }

  // ==================== 5) Módulo B: Girar cartas 3 por 1 ====================
  function atualizarGirar3Por1() {
    const tela = document.querySelector('.tela.tres-por-um');
    if (!tela) return;

    tela.querySelectorAll('.grade-cartas > .vaga').forEach(vaga => {
      const selos = vaga.querySelector('.vaga__selos');
      if (!selos) return;
      const elP = selos.querySelector('.vaga__canto--querem:not(.vaga__canto--querem-obra)');
      const p = elP ? numeroDe(elP) : 0;

      const sig = String(p);
      if (vaga.dataset.cmGirarSig === sig) return;
      vaga.dataset.cmGirarSig = sig;

      vaga.classList.toggle('cm-vaga-ouro', p >= LIMIAR_MUITO_QUENTE);
      vaga.classList.toggle('cm-vaga-quente', p >= LIMIAR_QUENTE && p < LIMIAR_MUITO_QUENTE);

      let aviso = vaga.querySelector(':scope > .cm-vaga-alerta');
      if (p >= LIMIAR_QUENTE) {
        if (!aviso) {
          aviso = criarEl('div', 'cm-vaga-alerta');
          vaga.append(aviso);
        }
        aviso.replaceChildren(criarEl('span', classeChipPorP(p), `🔥 ❤ ${p}`));
      } else if (aviso) {
        aviso.remove();
      }
    });

    tela.querySelectorAll('.tres-por-um__lugar').forEach(slot => {
      const mini = slot.querySelector('.mini');
      if (!mini || !slot.classList.contains('is-cheio')) {
        slot.classList.remove('cm-girar-perigo');
        slot.querySelector(':scope > .cm-girar-slot')?.remove();
        delete slot.dataset.cmSig;
        return;
      }

      const { nome, obra } = lerMini(mini);
      const dem = buscarDemanda(nome, obra);
      const sigDem = assinaturaDemanda(dem);
      const sig = `${obra}|${nome}|${sigDem}`;
      if (slot.dataset.cmSig === sig) return;
      slot.dataset.cmSig = sig;

      const perigosa = Boolean(dem && dem.p >= LIMIAR_QUENTE);
      slot.classList.toggle('cm-girar-perigo', perigosa);

      let box = slot.querySelector(':scope > .cm-girar-slot');
      if (!box) {
        box = criarEl('div', 'cm-girar-slot');
        slot.append(box);
      }
      preencherChips(box, dem);
      if (perigosa) {
        box.prepend(criarEl('span', 'cm-chip cm-chip--alerta', '⚠ COBIÇADA'));
      }
    });
  }

  // ==================== 6) Módulo C: Trocas, Contraproposta, Resumo e Lados +2 ====================
  function atualizarTrocasEModais() {
    document.querySelectorAll('.modal.escolha .escolha__grade .opcao').forEach(op => {
      const mini = op.querySelector('.mini');
      if (!mini) return;
      const { nome, obra } = lerMini(mini);
      if (!nome) return;

      const dem = buscarDemanda(nome, obra);
      const sigDem = assinaturaDemanda(dem, { incluirTs: true });
      const sig = `${obra}|${nome}|${sigDem}`;
      if (op.dataset.cmSig === sig) return;
      op.dataset.cmSig = sig;

      let box = op.querySelector(':scope > .cm-opc-dem');
      if (!box) {
        box = criarEl('div', 'cm-opc-dem');
        op.append(box);
      }
      preencherChips(box, dem, {
        dicaSem: 'Sem dados ainda: abra o perfil da pessoa ou o Catálogo da obra para anotar os ❤'
      });
    });

    document.querySelectorAll('.resumo-troca .resumo-troca__lado').forEach(lado => {
      const cartas = [...lado.querySelectorAll('.resumo-troca__carta .mini')].map(lerMini).filter(c => c.nome);
      let box = lado.querySelector(':scope > .cm-resumo-dem');
      if (!cartas.length) {
        box?.remove();
        delete lado.dataset.cmSig;
        return;
      }

      const dems = cartas.map(c => ({ ...c, dem: buscarDemanda(c.nome, c.obra) }));
      const sig = dems.map(x => `${x.obra}|${x.nome}:${x.dem ? `${x.dem.p}|${x.dem.o}` : '?'}`).join(';');
      if (lado.dataset.cmSig === sig) return;
      lado.dataset.cmSig = sig;

      if (!box) {
        box = criarEl('div', 'cm-resumo-dem');
        lado.append(box);
      }
      preencherResumoLado(box, dems, false);
    });

    if (location.pathname.startsWith('/trocas')) {
      const cheiosV2 = lerJsonLs(KEY_LADOS_V2, {});
      const cheiosLeg = lerJsonLs(KEY_LADOS_LEGACY, {});

      document.querySelectorAll('li.proposta .proposta__lado').forEach(lado => {
        const liProp = lado.closest('li.proposta');
        const completas = buscarLadoCompleto(liProp, lado, cheiosV2, cheiosLeg);
        const cartasLado = completas || [...lado.querySelectorAll('.mini')].map(lerMini).filter(c => c.nome);
        if (!cartasLado.length) return;

        const temOcultas = Boolean(lado.querySelector('.monte__mais')) && !completas;
        const dems = cartasLado.map(c => ({ ...c, dem: buscarDemanda(c.nome, c.obra) }));
        const prefMais = temOcultas ? '+' : '';
        const sig = prefMais + dems.map(x => `${x.obra}|${x.nome}:${assinaturaDemanda(x.dem, { textoVazio: '?' })}`).join(';');
        if (lado.dataset.cmSig === sig) return;
        lado.dataset.cmSig = sig;

        let box = lado.querySelector(':scope > .cm-troca-dem');
        if (!box) {
          box = criarEl('div', 'cm-troca-dem');
          lado.append(box);
        }
        preencherResumoLado(box, dems, temOcultas);
      });

      document.querySelectorAll('.cartas-do-lado > [role="button"][aria-label]').forEach(item => {
        const mini = item.querySelector('.mini');
        const info = mini ? lerMini(mini) : { nome: item.getAttribute('aria-label') || '', obra: '' };
        if (!info.nome) return;
        const dem = buscarDemanda(info.nome, info.obra);
        const sigDem = assinaturaDemanda(dem);
        const sig = `${info.obra}|${info.nome}|${sigDem}`;
        if (item.dataset.cmSig === sig) return;
        item.dataset.cmSig = sig;

        let box = item.querySelector(':scope > .cm-troca-dem');
        if (!box) {
          box = criarEl('div', 'cm-troca-dem');
          item.append(box);
        }
        preencherChips(box, dem);
      });
    }
  }

  function preencherResumoLado(container, itens, temOcultas = false) {
    container.replaceChildren();
    if (itens.length === 1 && !temOcultas) {
      preencherChips(container, itens[0].dem);
      return;
    }

    const conhecidos = itens.filter(x => x.dem);
    const falta = itens.length - conhecidos.length;
    const totalP = conhecidos.reduce((s, x) => s + (x.dem.p || 0), 0);
    const totalO = conhecidos.reduce((s, x) => s + (x.dem.o || 0), 0);
    const algumEstimado = conhecidos.some(x => !x.dem.exato);
    const pref = algumEstimado ? '~' : '';
    const sufixoMais = temOcultas ? '+' : '';

    container.append(criarEl('span', classeChipPorP(totalP), `${pref}❤ ${totalP}${sufixoMais} total`));
    if (totalO > 0) {
      container.append(criarEl('span', 'cm-chip cm-chip--o', `${pref}📖 ${totalO}${sufixoMais}`));
    }
    if (falta > 0) {
      container.append(criarEl('span', 'cm-chip cm-chip--sem', `${falta} sem dados`));
    }
    if (temOcultas) {
      container.append(criarEl('span', 'cm-chip cm-chip--sem', 'abra "+N" p/ somar todas'));
    }

    container.title = itens
      .map(x => {
        if (!x.dem) return `${x.nome} (${x.obra || '?'}): sem dados`;
        const pPrefix = x.dem.exato ? '' : '~';
        return `${x.nome} (${x.obra || '?'}): ${pPrefix}❤ ${x.dem.p} · 📖 ${x.dem.o}`;
      })
      .join('\n');
  }

  // ==================== 7) Módulo D: Janela de detalhes + "Quem quer" piscando ====================
  function atualizarModalDetalhe() {
    document.querySelectorAll('.modal.detalhe .detalhe__lado').forEach(lado => {
      const titulo = lado.querySelector('.detalhe__titulo');
      const nome = (lado.querySelector('.detalhe__nome')?.textContent || '').trim();
      const obra = (
        lado.querySelector('.detalhe__obra-link')?.textContent ||
        lado.querySelector('.detalhe__obra')?.textContent ||
        ''
      ).trim();
      if (!titulo || !nome) return;

      const dem = buscarDemanda(nome, obra);
      const exatoAtual = obra ? baseV2[chaveExata(obra, nome)] : null;
      const precisaAtualizar = !exatoAtual || exatoAtual.p == null || (Date.now() - (exatoAtual.q || 0) > INTERVALO_SYNC_MS);

      const btQuemQuer = [...lado.querySelectorAll('.detalhe__atalhos button')].find(b => /Quem quer/i.test(b.textContent || ''));
      if (btQuemQuer) {
        btQuemQuer.classList.toggle('cm-pisca', precisaAtualizar);
        const titBtn = precisaAtualizar ? 'Toque para o script gravar quem quer esta carta (com obra exata)' : '';
        if (btQuemQuer.title !== titBtn) btQuemQuer.title = titBtn;
      }

      const sigDem = assinaturaDemanda(dem, { incluirDonos: true, incluirTs: true });
      const sig = `${obra}|${nome}|${sigDem}`;
      if (titulo.dataset.cmSig === sig) return;
      titulo.dataset.cmSig = sig;

      let box = titulo.querySelector(':scope > .cm-detalhe-dem');
      if (!box) {
        box = criarEl('div', 'cm-detalhe-dem');
        titulo.append(box);
      }

      if (dem) {
        preencherChips(box, dem, { mostrarDonos: true });
        const suf = dem.exato ? `visto ${haQuanto(dem.q)}` : '⚠ só pelo nome · abra Info → Quem quer';
        box.append(criarEl('span', 'cm-detalhe-dem__quando', suf));
      } else {
        box.replaceChildren(
          criarEl('span', 'cm-chip cm-chip--sem', '❤ ?'),
          criarEl('span', 'cm-detalhe-dem__quando', 'abra Info → Quem quer para anotar')
        );
      }
    });
  }

  // ==================== 8) Módulo E: Pacotes (/pacotes) & Universal article.tcg-card ====================
  function atualizarPacotes() {
    const abertas = document.querySelector('.tela.pacotes .abertas');
    if (!abertas) return;

    const cobicadasNoPacote = [];
    abertas.querySelectorAll('.abertas__cartas > .carta').forEach(slot => {
      const packCard = slot.querySelector('.tcg-pack__card');
      const card = slot.querySelector('article.tcg-card');
      if (!packCard || !card) return;

      const revelada = packCard.getAttribute('data-revealed') === 'true';
      if (!revelada) {
        packCard.classList.remove('cm-carta-quente', 'cm-carta-ouro');
        slot.querySelector(':scope > .cm-pack-dem')?.remove();
        delete slot.dataset.cmPackSig;
        return;
      }

      const info = lerTcgCard(card);
      if (!info.nome) return;

      const dem = buscarDemanda(info.nome, info.obra);
      if (dem && dem.p >= LIMIAR_QUENTE) {
        cobicadasNoPacote.push({ nome: info.nome, p: dem.p, exato: dem.exato });
      }

      const sigDem = assinaturaDemanda(dem, { incluirDonos: true, incluirTs: true });
      const sig = `${info.obra}|${info.nome}|${sigDem}`;
      if (slot.dataset.cmPackSig === sig) return;
      slot.dataset.cmPackSig = sig;

      const ehOuro = Boolean(dem && dem.p >= LIMIAR_MUITO_QUENTE);
      const ehQuente = Boolean(dem && dem.p >= LIMIAR_QUENTE && !ehOuro);
      packCard.classList.toggle('cm-carta-ouro', ehOuro);
      packCard.classList.toggle('cm-carta-quente', ehQuente);

      let box = slot.querySelector(':scope > .cm-pack-dem');
      if (!box) {
        box = criarEl('div', 'cm-pack-dem');
        packCard.after(box);
      }
      preencherChips(box, dem, {
        mostrarDonos: true,
        destacarCobica: true,
        dicaSem: 'Sem dados ainda (toque na carta → Info → Quem quer para anotar)'
      });
    });

    let alerta = abertas.querySelector(':scope > .cm-pack-alerta');
    if (cobicadasNoPacote.length > 0) {
      const textoResumo = cobicadasNoPacote
        .sort((a, b) => b.p - a.p)
        .map(c => `${c.nome} (${c.exato ? '' : '~'}❤ ${c.p})`)
        .join(' · ');
      const msg = `🔥 Carta cobiçada no pacote: ${textoResumo} — avalie antes de girar de novo!`;
      if (!alerta) {
        alerta = criarEl('div', 'cm-pack-alerta');
        const grade = abertas.querySelector('.abertas__cartas');
        if (grade) grade.before(alerta);
        else abertas.append(alerta);
      }
      if (alerta.textContent !== msg) alerta.textContent = msg;
    } else if (alerta) {
      alerta.remove();
    }
  }

  const EXCLUIR_TCG_CARD = [
    '.vaga',
    '.modal.detalhe',
    '.abertas__cartas',
    '.memoria__carta'
  ].join(', ');

  function atualizarTcgCardsUniversais() {
    document.querySelectorAll('article.tcg-card[data-tcg-card="true"]').forEach(card => {
      if (card.closest(EXCLUIR_TCG_CARD)) return;
      const packParent = card.closest('.tcg-pack__card');
      if (packParent && packParent.getAttribute('data-revealed') !== 'true') return;

      const { nome, obra } = lerTcgCard(card);
      if (!nome) return;

      const dem = buscarDemanda(nome, obra);
      const temDados = Boolean(dem);
      const sigDem = assinaturaDemanda(dem, { incluirDonos: true, textoVazio: 'vazio' });
      const sig = `${obra}|${nome}|${sigDem}`;
      if (card.dataset.cmTcgSig === sig) return;
      card.dataset.cmTcgSig = sig;

      const irmao = card.nextElementSibling;
      let box = irmao && irmao.classList.contains('cm-tcg-dem') ? irmao : null;
      if (!temDados) {
        box?.remove();
        return;
      }

      if (!box) {
        box = criarEl('div', 'cm-tcg-dem');
        card.after(box);
      }
      preencherChips(box, dem, {
        mostrarDonos: true,
        destacarCobica: true
      });
    });
  }

  // ==================== 9) Módulo F: Universal .mini (Chat, Leilão, Feed) ====================
  const EXCLUIR_MINI = [
    '.memoria__carta',
    '.memoria__premio',
    '.tres-por-um__lugar',
    '.escolha__grade',
    '.proposta__lado',
    '.cartas-do-lado',
    '.resumo-troca__carta',
    '.escolha__bandeja',
    '.chat-citacao'
  ].join(', ');

  function atualizarMinisUniversais() {
    document.querySelectorAll('.mini[aria-label]').forEach(mini => {
      if (mini.closest(EXCLUIR_MINI)) return;

      const chatAnexo = mini.closest('.chat-anexo');
      if (chatAnexo) {
        const textoWrap = chatAnexo.querySelector('.chat-anexo__texto');
        if (!textoWrap) return;

        const { nome, obra } = lerMini(mini);
        if (!nome) return;

        const dem = buscarDemanda(nome, obra);
        const temValor = Boolean(dem && (dem.p > 0 || dem.o > 0));
        const sig = temValor ? `${obra}|${nome}|${assinaturaDemanda(dem)}` : 'vazio';
        if (chatAnexo.dataset.cmChatSig === sig) return;
        chatAnexo.dataset.cmChatSig = sig;

        let box = textoWrap.querySelector(':scope > .cm-chat-dem');
        if (!temValor) {
          box?.remove();
          return;
        }
        if (!box) {
          box = criarEl('div', 'cm-chat-dem');
          textoWrap.append(box);
        }
        preencherChips(box, dem, { mostrarZero: false, mostrarSem: false });
        return;
      }

      const larguraEstilo = parseInt(mini.style.width, 10);
      if (larguraEstilo && larguraEstilo < 48) return;

      const { nome, obra } = lerMini(mini);
      if (!nome) return;

      const dem = buscarDemanda(nome, obra);
      const temValor = Boolean(dem && (dem.p > 0 || dem.o > 0));
      const sig = temValor ? `${obra}|${nome}|${assinaturaDemanda(dem)}` : 'vazio';
      if (mini.dataset.cmMiniSig === sig) return;
      mini.dataset.cmMiniSig = sig;

      let box = mini.querySelector(':scope > .cm-mini-dem');
      if (!temValor) {
        box?.remove();
        return;
      }

      mini.classList.add('cm-mini-wrap');
      if (!box) {
        box = criarEl('div', 'cm-mini-dem');
        mini.append(box);
      }
      preencherChips(box, dem, { mostrarZero: false, mostrarSem: false });
    });
  }

  // ==================== 10) Módulo G: Analisar + Ordenar por Corações (Coleção & Catálogo) ====================
  let ordCache = null;
  let ordMudou = false;
  let catOrd = lerJsonLs(KEY_ORD_CAT, false);
  let colOrd = lerJsonLs(KEY_ORD_COL, false);
  let guiaOrdAlvo = null;
  let AN = null;

  function gradeColecao() {
    if (!location.pathname.startsWith('/colecao')) return null;
    return (
      document.querySelector('section.obra[aria-label="Coleção"] .grade-cartas') ||
      document.querySelector('.grade-cartas')
    );
  }

  function contextoGradeAtivo() {
    if (location.pathname.startsWith('/catalogo')) {
      const prog = document.querySelector('.tela .progresso[role="progressbar"]');
      const grade = document.querySelector('.tela .grade-cartas') || document.querySelector('.grade-cartas');
      if (prog && grade) {
        return { tipo: 'catalogo', grade };
      }
    }
    const gCol = gradeColecao();
    if (gCol) {
      return { tipo: 'colecao', grade: gCol };
    }
    return null;
  }

  function filtrosDaGrade(g) {
    const fs = [...document.querySelectorAll('.filtros')].filter(
      f => f.compareDocumentPosition(g) & Node.DOCUMENT_POSITION_FOLLOWING
    );
    return fs[fs.length - 1] || null;
  }

  function totalCartasNosFiltros(g) {
    const contas = filtrosDaGrade(g)?.querySelectorAll('.filtros__fichas .ficha__conta') || [];
    return [...contas].reduce((soma, e) => soma + (parseInt((e.textContent || '').replace(/\D/g, ''), 10) || 0), 0);
  }

  function filtrosLigadosColecao(g) {
    const f = filtrosDaGrade(g);
    if (!f) return [];
    const passos = [];
    f.querySelectorAll('.filtros__toggles button[aria-pressed="true"], .filtros__fichas button[aria-pressed="true"]').forEach(b => {
      const rotulo = (b.getAttribute('aria-label') || b.textContent || '').replace(/:.*$/, '').replace(/\d+\s*$/, '').trim();
      passos.push({ txt: `Desligue "${rotulo}"`, alvo: b });
    });
    const busca = f.querySelector('input[type="search"]');
    if (busca && busca.value.trim()) {
      passos.push({ txt: 'Apague o texto da busca', alvo: busca });
    }
    const eo = f.querySelector('.escolher-obra');
    if (eo && eo.textContent.trim() && !/escolher obra/i.test(eo.textContent)) {
      passos.push({ txt: 'Volte "Escolher obra" para todas as obras', alvo: eo });
    }
    return passos;
  }

  function passosOrdemColecao(g) {
    const f = filtrosDaGrade(g);
    if (!f) return [];
    const az = f.querySelector('.lista-acoes__texto');
    const travas = [...f.querySelectorAll('.filtros__toggles button[aria-pressed]')];
    if (!f.classList.contains('is-aberto') && (!az || !travas.length)) {
      return [{ txt: 'Toque em "Filtros"', alvo: f.querySelector('.filtros__mostrar') }];
    }
    const ps = [];
    if (az && az.getAttribute('aria-pressed') !== 'true') {
      ps.push({ txt: 'Toque em A–Z', alvo: az });
    }
    travas.forEach(b => {
      if (b.getAttribute('aria-pressed') === 'true') {
        const rotulo = (b.getAttribute('aria-label') || b.textContent || '').replace(/:.*$/, '').trim();
        ps.push({ txt: `Desligue "${rotulo}" (travadas e destravadas juntas)`, alvo: b });
      }
    });
    return ps.concat(filtrosLigadosColecao(g).filter(p => !travas.includes(p.alvo)));
  }

  function destacarAlvoGuia(alvo, aplicarScroll = false) {
    if (guiaOrdAlvo && guiaOrdAlvo !== alvo) {
      guiaOrdAlvo.classList.remove('cm-cc-guia');
    }
    guiaOrdAlvo = alvo || null;
    if (alvo && !alvo.classList.contains('cm-cc-guia')) {
      alvo.classList.add('cm-cc-guia');
      if (aplicarScroll) {
        const r = alvo.getBoundingClientRect();
        if (r.top < 140 || r.bottom > innerHeight - 20) {
          scrollTo({ top: Math.max(0, r.top + scrollY - innerHeight * 0.45), behavior: 'smooth' });
        }
      }
    }
  }

  function vagaEstaVazia(v) {
    return Boolean(v.querySelector('.carta--vazia')) || !v.querySelector('.tcg-card__img--a, .tcg-card__art img, .tcg-badge--logo');
  }

  function vagaNaTela(v) {
    const r = v.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < innerHeight;
  }

  function siteReclamouLimite() {
    return [...document.querySelectorAll('[role="alert"], [role="status"], [aria-live]')].some(
      e => /muitas tentativas|tente de novo em|calma/i.test(e.textContent || '')
    );
  }

  function sentinelaDaGrade(g) {
    return (
      g.parentElement?.querySelector(':scope > .sentinela') ||
      [...document.querySelectorAll('.sentinela')].find(x => g.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING) ||
      null
    );
  }

  function obterCaixaAnalise() {
    let box = document.getElementById('cm-cc-box');
    if (!AN) {
      box?.remove();
      return null;
    }
    if (!box) {
      box = criarEl('div');
      box.id = 'cm-cc-box';

      const topo = criarEl('div', 'cm-cc-box__topo');
      const titulo = criarEl('b', null, AN.tipo === 'catalogo' ? '♥ Analisar obra' : '♥ Analisar corações');
      const acoes = criarEl('div', 'cm-cc-box__acoes');

      const btnSubir = criarEl('button', null, '⬆ Subir GitHub');
      btnSubir.type = 'button';
      btnSubir.hidden = true;
      btnSubir.addEventListener('click', e => {
        if (e.isTrusted) enviarBaseParaGithub(1);
      });

      const btnParar = criarEl('button', 'cm-cc-box__parar', '⏹ Parar');
      btnParar.type = 'button';
      btnParar.addEventListener('click', e => {
        if (!e.isTrusted) return;
        if (AN?.rodando) AN.parar = true;
        else fecharAnalise();
      });

      acoes.append(btnSubir, btnParar);
      topo.append(titulo, acoes);

      const txtEl = criarEl('div', 'cm-cc-box__txt');
      const barra = criarEl('div', 'cm-cc-box__barra');
      barra.append(document.createElement('i'));

      box.append(topo, txtEl, barra);
      document.body.append(box);
    }
    return box;
  }

  function desenharCaixaAnalise(txt, pct, textoBotao, mostrarSubir = false) {
    const box = obterCaixaAnalise();
    if (!box) return;
    const tEl = box.querySelector('.cm-cc-box__txt');
    if (tEl && tEl.textContent !== txt) tEl.textContent = txt;

    const barraFill = box.querySelector('.cm-cc-box__barra i');
    if (barraFill) barraFill.style.width = `${Math.max(0, Math.min(100, pct || 0))}%`;

    const btParar = box.querySelector('.cm-cc-box__parar');
    if (btParar && btParar.textContent !== textoBotao) btParar.textContent = textoBotao;

    const btSubir = box.querySelector('.cm-cc-box__acoes button:not(.cm-cc-box__parar)');
    if (btSubir) btSubir.hidden = !mostrarSubir;
  }

  function fecharAnalise() {
    if (AN?.iv) clearInterval(AN.iv);
    destacarAlvoGuia(null);
    AN = null;
    obterCaixaAnalise();
    atualizarColecaoECatalogo();
  }

  function iniciarAnalise(tipo) {
    if (AN?.rodando) return;
    if (AN?.iv) clearInterval(AN.iv);
    AN = {
      tipo,
      lidas: new Set(),
      parar: false,
      pronto: 0,
      rodando: false
    };
    AN.iv = setInterval(passoGuiaAnalise, 400);
    passoGuiaAnalise();
  }

  function passoGuiaAnalise() {
    if (!AN || AN.rodando) return;
    const ctx = contextoGradeAtivo();
    if (!ctx) {
      destacarAlvoGuia(null);
      desenharCaixaAnalise('Abra a Coleção ou uma obra no Catálogo e espere as cartas aparecerem.', 0, 'Cancelar');
      AN.pronto = 0;
      return;
    }

    const ps = ctx.tipo === 'colecao' ? filtrosLigadosColecao(ctx.grade) : [];
    destacarAlvoGuia(ps[0]?.alvo || null, true);

    if (ps.length > 0) {
      AN.pronto = 0;
      desenharCaixaAnalise(
        `${ps[0].txt} (o botão que está piscando). Quando estiver tudo certo, eu começo sozinho.`,
        0,
        'Cancelar'
      );
      return;
    }

    if (!AN.pronto) AN.pronto = Date.now();
    desenharCaixaAnalise('Tudo certo, começando…', 0, 'Cancelar');
    if (Date.now() - AN.pronto > 1200 && ctx.grade.querySelector(':scope > .vaga')) {
      clearInterval(AN.iv);
      AN.iv = null;
      rolarAnalise();
    }
  }

  function registrarVagasLidasAnalise(g) {
    g.querySelectorAll(':scope > .vaga').forEach(v => {
      if (vagaEstaVazia(v) || !v.querySelector('.vaga__selos')) return;
      const { nome, obra } = lerVaga(v);
      if (nome && obra) AN.lidas.add(chaveExata(obra, nome));
    });
  }

  async function esperarAteAnalise(cond, ms, passo = 150) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (!AN || AN.parar) return false;
      if (cond()) return true;
      await pausa(passo);
    }
    return cond();
  }

  async function rolarAnalise() {
    AN.rodando = true;
    destacarAlvoGuia(null);
    document.body.classList.add('cm-coletando');

    let ctx = contextoGradeAtivo();
    let semVir = 0;
    let completa = false;
    let erro = '';

    const espaco = criarEl('div');
    espaco.id = 'cm-cc-espaco';
    espaco.style.cssText = 'height:80vh;pointer-events:none';
    if (ctx) (sentinelaDaGrade(ctx.grade) || ctx.grade).after(espaco);
    if (ctx) scrollTo({ top: Math.max(0, ctx.grade.getBoundingClientRect().top + scrollY - 120) });

    try {
      for (let volta = 0; volta < 5000; volta++) {
        if (!AN || AN.parar) break;
        ctx = contextoGradeAtivo();
        if (!ctx) {
          erro = 'a grade de cartas sumiu da tela';
          break;
        }
        const g = ctx.grade;

        await esperarAteAnalise(
          () => ![...g.querySelectorAll(':scope > .vaga')].some(v => vagaNaTela(v) && vagaEstaVazia(v)),
          1600
        );
        if (!AN) return;

        coletarDemandaDaTela();
        registrarVagasLidasAnalise(g);

        const total = totalCartasNosFiltros(g) || 0;
        const n = AN.lidas.size;
        const pct = total ? (n / total) * 100 : 0;
        const sufixoTotal = total ? ` de ${total}` : '';
        desenharCaixaAnalise(`${n}${sufixoTotal} cartas gravadas por obra · rolando devagar…`, pct, '⏹ Parar');

        if (siteReclamouLimite()) {
          erro = 'o site pediu calma ("muitas tentativas"). Espere alguns minutos e toque de novo';
          break;
        }

        const nV = g.querySelectorAll(':scope > .vaga').length;
        if (g.getBoundingClientRect().bottom <= innerHeight + 80) {
          if (!sentinelaDaGrade(g) || (total > 0 && nV >= total)) {
            completa = true;
            break;
          }
          const quase = total > 0 && nV >= total * 0.97;
          const veio = await esperarAteAnalise(
            () => (contextoGradeAtivo()?.grade.querySelectorAll(':scope > .vaga').length || 0) > nV,
            quase ? 3500 : 9000,
            250
          );
          if (!AN || AN.parar) break;
          if (veio) {
            semVir = 0;
            await pausa(1500);
            continue;
          }
          if (quase) {
            completa = true;
            break;
          }
          if (++semVir >= 3) {
            completa = !sentinelaDaGrade(g) || (total > 0 && nV >= total * 0.97);
            if (!completa) erro = 'o site parou de carregar mais cartas';
            break;
          }
          scrollTo({ top: document.documentElement.scrollHeight });
          await pausa(600);
          continue;
        }

        scrollBy(0, Math.round(innerHeight * 0.8));
        await pausa(180);
      }
    } finally {
      document.body.classList.remove('cm-coletando');
      document.getElementById('cm-cc-espaco')?.remove();
      if (AN) AN.rodando = false;
    }

    if (!AN) return;
    coletarDemandaDaTela();
    if (dirtyV2) {
      dirtyV2 = false;
      try {
        podarEPersistirV2();
      } catch {
        // Segue se falhar
      }
    }

    const n = AN.lidas.size;
    if (AN.tipo === 'colecao') {
      gravarJsonLs(KEY_ANALISE_META, { t: Date.now(), n, completa });
    }

    let msg = `♥ ${n} cartas gravadas na base por obra! Já aparecem na Memória, Pacotes, Girar 3-por-1 e Trocas.`;
    if (!completa) {
      msg += erro ? ` Parei: ${erro}.` : ' Parei antes do fim: o que foi lido já ficou salvo.';
    }
    desenharCaixaAnalise(msg, completa ? 100 : null, 'OK', true);
    scrollTo({ top: 0, behavior: 'smooth' });
    agendarAtualizacao();
  }

  function desenharPlaceholderOrdenado(vaga, nome, item) {
    // item = [p, o, t, obra, nivel, src]
    const [p, o, t, obra, nivel, src] = item;
    let ov = vaga.querySelector(':scope > .cm-ord-card');
    if (!src) {
      ov?.remove();
      return;
    }
    if (!ov) {
      ov = criarEl('div', 'cm-ord-card');
      const im = document.createElement('img');
      im.alt = '';
      im.loading = 'lazy';

      const topo = criarEl('div', 'cm-ord-card__topo');
      topo.append(criarEl('span', 'cm-ord-card__obra'), criarEl('span', 'cm-ord-card__lvl'));

      const rodape = criarEl('div', 'cm-ord-card__rodape');
      rodape.append(criarEl('div', 'cm-ord-card__nome'), criarEl('div', 'cm-ord-card__stats'));

      ov.append(im, topo, rodape);
      vaga.append(ov);
    }

    const im = ov.querySelector('img');
    if (im && im.getAttribute('src') !== src) im.setAttribute('src', src);

    const elObra = ov.querySelector('.cm-ord-card__obra');
    if (elObra) {
      elObra.textContent = obra || '';
      elObra.style.display = obra ? '' : 'none';
    }

    const elLvl = ov.querySelector('.cm-ord-card__lvl');
    if (elLvl) {
      elLvl.textContent = nivel ? `LVL ${nivel}` : '';
      elLvl.style.display = nivel ? '' : 'none';
    }

    const elNome = ov.querySelector('.cm-ord-card__nome');
    if (elNome && elNome.textContent !== nome) elNome.textContent = nome;

    const stats = ov.querySelector('.cm-ord-card__stats');
    if (stats) {
      stats.replaceChildren();
      stats.append(criarEl('span', classeChipPorP(p), `❤ ${p}`));
      if (o > 0) stats.append(criarEl('span', 'cm-chip cm-chip--o', `📖 ${o}`));
      if (t != null) stats.append(criarEl('span', 'cm-chip cm-chip--donos', `👥 ${t}`));
    }
  }

  function atualizarColecaoECatalogo() {
    const ctx = contextoGradeAtivo();
    let barra = document.getElementById('cm-cc-bar');

    if (!ctx) {
      barra?.remove();
      document.body.classList.remove('cm-ord-ativo');
      if (!AN) destacarAlvoGuia(null);
      document.querySelectorAll('.cm-ord-card').forEach(el => el.remove());
      return;
    }

    const naCol = ctx.tipo === 'colecao';
    const grade = ctx.grade;
    const ligado = naCol ? Boolean(colOrd) : Boolean(catOrd);

    if (!barra) {
      barra = criarEl('div');
      barra.id = 'cm-cc-bar';

      const btAnal = criarEl('button', 'cm-cc-btn cm-cc-btn--anal');
      btAnal.type = 'button';
      btAnal.addEventListener('click', e => {
        if (!e.isTrusted) return;
        const atual = contextoGradeAtivo();
        iniciarAnalise(atual ? atual.tipo : 'colecao');
      });

      const btOrd = criarEl('button', 'cm-cc-btn cm-cc-btn--ord');
      btOrd.type = 'button';
      btOrd.addEventListener('click', e => {
        if (!e.isTrusted) return;
        const atual = contextoGradeAtivo();
        if (!atual) return;
        if (atual.tipo === 'colecao') {
          colOrd = !colOrd;
          gravarJsonLs(KEY_ORD_COL, colOrd);
        } else {
          catOrd = !catOrd;
          gravarJsonLs(KEY_ORD_CAT, catOrd);
        }
        atualizarColecaoECatalogo();
      });

      const btSubir = criarEl('button', 'cm-cc-btn cm-cc-btn--sec cm-cc-btn--subir', '⬆ Subir GitHub');
      btSubir.type = 'button';
      btSubir.title = 'Mescla sua base local com o repositório e envia sem precisar de git';
      btSubir.addEventListener('click', e => {
        if (e.isTrusted) enviarBaseParaGithub(1);
      });

      barra.append(btAnal, btOrd, btSubir, criarEl('span', 'cm-cc-info'));
    }

    const ancora = (naCol ? filtrosDaGrade(grade) : document.querySelector('.tela .filtros')) || grade;
    if (barra.nextElementSibling !== ancora) {
      ancora.before(barra);
    }

    const btAnal = barra.querySelector('.cm-cc-btn--anal');
    const txtAnal = naCol ? '♥ Analisar corações' : '♥ Analisar obra';
    if (btAnal && btAnal.textContent !== txtAnal) btAnal.textContent = txtAnal;

    if (!ordCache) ordCache = lerJsonLs(KEY_ORD_CACHE, {});

    let comCoracoes = 0;
    let maior = 0;
    const prefixoFallback = `${naCol ? '/colecao' : location.pathname + location.search}|`;

    grade.querySelectorAll(':scope > .vaga').forEach(v => {
      const info = lerVaga(v);
      if (!info.nome) return;

      const chaveOrd = info.obra ? chaveExata(info.obra, info.nome) : `${prefixoFallback}${norm(info.nome)}`;
      let item = null;
      const temSelos = Boolean(v.querySelector('.vaga__selos')) && !vagaEstaVazia(v);

      if (temSelos) {
        const elP = v.querySelector('.vaga__canto--querem:not(.vaga__canto--querem-obra)');
        const elO = v.querySelector('.vaga__canto--querem-obra');
        const elT = v.querySelector('.vaga__canto--donos');
        const p = elP ? numeroDe(elP) : 0;
        const o = elO ? numeroDe(elO) : 0;
        const t = elT ? numeroDe(elT) : null;
        item = [p, o, t, info.obra, info.nivel, info.src];

        const ant = ordCache[chaveOrd];
        const mudouItem =
          !ant ||
          ant[0] !== item[0] ||
          ant[1] !== item[1] ||
          ant[2] !== item[2] ||
          ant[3] !== item[3] ||
          ant[4] !== item[4] ||
          ant[5] !== item[5];
        if (mudouItem) {
          delete ordCache[chaveOrd];
          ordCache[chaveOrd] = item;
          ordMudou = true;
        }
      } else {
        item = ordCache[chaveOrd] || null;
        if (!item && info.obra) {
          const dem = buscarDemanda(info.nome, info.obra);
          if (dem) item = [dem.p || 0, dem.o || 0, dem.t ?? null, info.obra, info.nivel, info.src];
        }
      }

      const pVal = item ? item[0] : 0;
      const oVal = item ? item[1] : 0;
      if (pVal > 0) comCoracoes++;
      if (pVal > maior) maior = pVal;

      const ordCss = String(-(pVal * 1000000 + Math.min(oVal, 999) * 1000 + Math.min(item ? (item[2] || 0) : 0, 999)));
      if (v.style.getPropertyValue('--cm-ord') !== ordCss) {
        v.style.setProperty('--cm-ord', ordCss);
      }

      if (ligado && item && vagaEstaVazia(v)) {
        desenharPlaceholderOrdenado(v, info.nome, item);
      } else {
        v.querySelector(':scope > .cm-ord-card')?.remove();
      }
    });

    if (ordMudou) {
      ordMudou = false;
      const ks = Object.keys(ordCache);
      if (ks.length > MAX_ORD_CACHE) {
        ks.slice(0, ks.length - MAX_ORD_CACHE).forEach(k => delete ordCache[k]);
      }
      gravarJsonLs(KEY_ORD_CACHE, ordCache);
    }

    document.body.classList.toggle('cm-ord-ativo', ligado);

    const btOrd = barra.querySelector('.cm-cc-btn--ord');
    if (btOrd) {
      btOrd.classList.toggle('is-ativo', ligado);
      btOrd.textContent = ligado
        ? `♥ Mais corações primeiro (maior: ${maior}) · tocar volta`
        : `♥ Ordenar por corações (${comCoracoes} com ❤)`;
      btOrd.title = 'Ordena visualmente do maior ❤ para o menor (desempate por 📖 e 👥).';
    }

    const infoEl = barra.querySelector('.cm-cc-info');
    if (infoEl) {
      if (naCol) {
        const meta = lerJsonLs(KEY_ANALISE_META, null);
        const metadeTxt = meta && !meta.completa ? ' (pela metade)' : '';
        infoEl.textContent = meta
          ? `Última na Coleção: ${meta.n} cartas · ${haQuanto(meta.t)}${metadeTxt}`
          : 'Lê e grava por obra+personagem enquanto você rola';
      } else {
        infoEl.textContent = 'Analisa todas as cartas desta obra na base por obra';
      }
    }

    let guiaTxt = barra.querySelector(':scope > .cm-cc-guia-txt');
    const passosOrd = naCol && ligado && !AN ? passosOrdemColecao(grade) : [];
    if (!AN) destacarAlvoGuia(passosOrd[0]?.alvo || null, false);

    if (passosOrd.length > 0) {
      if (!guiaTxt) {
        guiaTxt = criarEl('div', 'cm-cc-guia-txt');
        barra.append(guiaTxt);
      }
      const restanteTxt = passosOrd.length > 1 ? ` · faltam ${passosOrd.length}` : '';
      const novoTxt = `Para ordenar a Coleção inteira: ${passosOrd[0].txt} (piscando)${restanteTxt}`;
      if (guiaTxt.textContent !== novoTxt) guiaTxt.textContent = novoTxt;
    } else if (guiaTxt) {
      guiaTxt.remove();
    }
  }

  // ==================== 11) Módulo H: Radar Passivo de Telas & Componentes ====================
  function normalizarRota(rawPath) {
    const segs = (rawPath || '/').split('/').filter(Boolean);
    if (!segs.length) return '/';

    const normalizados = segs.map((seg, i) => {
      const ant = i > 0 ? segs[i - 1] : '';
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(seg)) return ':uuid';
      if (/^\d+$/.test(seg)) return ':num';
      if (ant === 'jogadores') return ':usuario';
      if (ant === 'catalogo') return ':obra';
      return seg;
    });
    return '/' + normalizados.join('/');
  }

  function resumoSeletor(el) {
    if (!el || el === document.body || el === document.documentElement) return '';
    const tag = el.tagName.toLowerCase();
    const classes = [...el.classList]
      .filter(c => c && !c.startsWith('cm-') && !c.startsWith('is-'))
      .slice(0, 2);
    return classes.length ? `${tag}.${classes.join('.')}` : tag;
  }

  function caminhoAncestrais(el, niveis = 3) {
    const partes = [];
    let cur = el.parentElement;
    for (let i = 0; i < niveis && cur; i++) {
      const r = resumoSeletor(cur);
      if (r) partes.unshift(r);
      cur = cur.parentElement;
    }
    return partes.join(' > ');
  }

  function classificarCoberturaElemento(el) {
    if (el.closest('.memoria__carta, .memoria__premio')) return 'dedicado:memoria';
    if (el.closest('.tres-por-um')) return 'dedicado:girar3x1';
    if (el.closest('.modal.escolha, .proposta__lado, .cartas-do-lado, .resumo-troca')) return 'dedicado:trocas';
    if (el.closest('.modal.detalhe')) return 'dedicado:detalhe';
    if (el.closest('.abertas__cartas')) return 'dedicado:pacotes';
    if (el.closest('.vaga')) {
      return el.closest('.vaga').querySelector('.vaga__selos') ? 'nativo:vaga-com-selos' : 'vaga-sem-selos';
    }
    if (el.closest('.chat-anexo')) return 'universal:chat';
    if (el.matches('article.tcg-card') || el.closest('article.tcg-card')) return 'universal:tcg-card';
    if (el.matches('.mini') || el.closest('.mini')) return 'universal:mini';
    return 'sem-cobertura';
  }

  let ultimoScanRadar = 0;
  function registrarMapaDaTela() {
    const agora = Date.now();
    if (agora - ultimoScanRadar < 1500) return;
    ultimoScanRadar = agora;

    const rota = normalizarRota(location.pathname);
    const tcgCards = [...document.querySelectorAll('article.tcg-card')];
    const vagas = [...document.querySelectorAll('.vaga')];
    const minis = [...document.querySelectorAll('.mini')];
    const modais = [...document.querySelectorAll('.modal')];

    const amostras = [];
    const vistos = new Set();
    for (const el of [...tcgCards, ...minis]) {
      if (amostras.length >= 15) break;
      const tipo = el.matches('article.tcg-card') ? 'tcg-card' : 'mini';
      const conteiner = caminhoAncestrais(el, 3);
      const cobertura = classificarCoberturaElemento(el);
      const k = `${tipo}|${conteiner}|${cobertura}`;
      if (vistos.has(k)) continue;
      vistos.add(k);
      amostras.push({ tipo, conteiner, cobertura });
    }

    const telas = [...document.querySelectorAll('main .tela')].slice(0, 4).map(resumoSeletor);
    const modaisResumo = modais.slice(0, 4).map(m => ({
      classe: resumoSeletor(m),
      titulo: (m.querySelector('.modal__titulo')?.childNodes[0]?.textContent || '').trim().slice(0, 50)
    }));

    const mapa = lerJsonLs(KEY_RADAR_TELAS, {});
    const tituloLimpo = (document.title || '').replace(/\s*·\s*cartinha.*$/i, '').trim().slice(0, 60);
    mapa[rota] = {
      titulo: rota === '/jogadores/:usuario' ? 'Perfil de jogador' : tituloLimpo,
      telas,
      modais: modaisResumo,
      contagens: {
        tcgCards: tcgCards.length,
        vagas: vagas.length,
        vagasComSelos: vagas.filter(v => v.querySelector('.vaga__selos')).length,
        minis: minis.length,
        minisChat: minis.filter(m => m.closest('.chat-anexo')).length
      },
      componentes: amostras,
      ultimaVisita: new Date(agora).toISOString()
    };

    const rotas = Object.keys(mapa);
    if (rotas.length > MAX_ROTAS_RADAR) {
      rotas
        .sort((a, b) => String(mapa[a]?.ultimaVisita || '').localeCompare(String(mapa[b]?.ultimaVisita || '')))
        .slice(0, rotas.length - MAX_ROTAS_RADAR)
        .forEach(r => delete mapa[r]);
    }
    gravarJsonLs(KEY_RADAR_TELAS, mapa);
  }

  async function copiarMapaTelas() {
    registrarMapaDaTela();
    const mapa = lerJsonLs(KEY_RADAR_TELAS, {});
    const totalRotas = Object.keys(mapa).length;
    const texto = JSON.stringify({
      geradoEm: new Date().toISOString(),
      versaoScript: '3.0.0',
      rotas: ordenarObjeto(mapa)
    }, null, 2);

    try {
      await navigator.clipboard.writeText(texto);
      mostrarToast(`Mapa de ${totalRotas} tela(s) copiado! Cole no chat para analisarmos.`);
    } catch {
      baixarTextoComoArquivo('mapa-telas-cartinha.json', texto + '\n');
      mostrarToast(`Clipboard bloqueado: mapa de ${totalRotas} tela(s) baixado como arquivo.`);
    }
  }

  function limparMapaTelas() {
    try {
      localStorage.removeItem(KEY_RADAR_TELAS);
    } catch {
      // Ignora erro de storage
    }
    mostrarToast('Mapa de telas descobertas foi limpo.');
  }

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('↻ Baixar base do GitHub agora', () => sincronizarDoGithub(true));
    GM_registerMenuCommand('⬆ Enviar base pro GitHub (auto-merge)', () => enviarBaseParaGithub(1));
    GM_registerMenuCommand('🔑 Configurar token GitHub (PAT)', configurarTokenGithub);
    GM_registerMenuCommand('🗑 Remover token GitHub', removerTokenGithub);
    GM_registerMenuCommand('🗺 Copiar mapa de telas descobertas', copiarMapaTelas);
    GM_registerMenuCommand('🧹 Limpar mapa de telas', limparMapaTelas);
    GM_registerMenuCommand('⬇ Exportar base (demanda.json)', exportarBaseArquivo);
    GM_registerMenuCommand('📋 Copiar base JSON', copiarBaseClipboard);
    GM_registerMenuCommand('⬆ Importar base (demanda.json)', importarBaseArquivo);
    GM_registerMenuCommand('⚙ Configurar URL da base GitHub', configurarUrlBase);
  }

  // ==================== 12) Orquestração e Auto-Sync ====================
  function executarTudo() {
    sincronizarBases();
    coletarDemandaDaTela();
    atualizarMemoria();
    atualizarGirar3Por1();
    atualizarTrocasEModais();
    atualizarModalDetalhe();
    atualizarPacotes();
    atualizarTcgCardsUniversais();
    atualizarMinisUniversais();
    atualizarColecaoECatalogo();
    registrarMapaDaTela();
  }

  let rafAgendado = false;
  function agendarAtualizacao() {
    if (rafAgendado) return;
    rafAgendado = true;
    requestAnimationFrame(() => {
      rafAgendado = false;
      try {
        executarTudo();
      } catch (err) {
        console.error('[Memória+Corações Pro v3.0]', err);
      }
    });
  }

  function verificarAutoSyncInicial() {
    sincronizarBases();
    const meta = lerJsonLs(KEY_SYNC_META, null);
    const ultimoSync = Number(meta?.ultimoSync) || 0;
    const baseVazia = Object.keys(baseV2).length === 0;
    const expirou = Date.now() - ultimoSync > INTERVALO_SYNC_MS;
    if (baseVazia || expirou) {
      sincronizarDoGithub(false);
    }
  }

  carregarSessaoMem();
  verificarAutoSyncInicial();

  new MutationObserver(agendarAtualizacao).observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['class', 'aria-selected', 'aria-pressed', 'data-revealed']
  });

  window.addEventListener('storage', e => {
    if (e.key === KEY_DEMANDA_V2 || e.key === KEY_DEMANDA_LEGACY || e.key === KEY_LADOS_V2) {
      agendarAtualizacao();
    }
  });

  agendarAtualizacao();
  console.log('🟡 [Memória + Corações Pro v3.0] Carregado (tudo em um)');
})();
