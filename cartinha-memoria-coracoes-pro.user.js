// ==UserScript==
// @name         Cartinha: Memória + Corações Pro (Todas as Telas)
// @namespace    https://github.com/lycoTi/cartinha-userscripts
// @version      2.1.0
// @description  Lembrete do Jogo da Memória + demanda (❤ / 📖) separada por obra em todas as telas, com sincronização da base via GitHub. 100% passivo.
// @match        https://cartinha.net/*
// @downloadURL  https://raw.githubusercontent.com/lycoTi/cartinha-userscripts/main/cartinha-memoria-coracoes-pro.user.js
// @updateURL    https://raw.githubusercontent.com/lycoTi/cartinha-userscripts/main/cartinha-memoria-coracoes-pro.user.js
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @connect      raw.githubusercontent.com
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

  const URL_BASE_PADRAO = 'https://raw.githubusercontent.com/lycoTi/cartinha-userscripts/main/data/demanda.json';
  const INTERVALO_SYNC_MS = 6 * 60 * 60 * 1000;
  const LIMIAR_QUENTE = 3;
  const LIMIAR_MUITO_QUENTE = 10;
  const MAX_ENTRADAS_BASE = 15000;
  const CORES_PAR = ['#ff66b5', '#ffd84d', '#58c4ff', '#b58cff', '#ff9f43'];

  const norm = txt => (txt || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const chaveExata = (obra, nome) => `${norm(obra)}|${norm(nome)}`;

  const numeroDe = el => parseInt((el?.textContent || '').replace(/\D/g, ''), 10) || 0;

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

  function limparNomeVaga(raw) {
    return (raw || '')
      .replace(/^Escolher\s+/i, '')
      .replace(/,\s*você ainda não tem.*$/i, '')
      .replace(/,\s*\d+\s*cópias?$/i, '')
      .trim();
  }

  // ==================== 1) CSS (sem sobrepor informações nativas das cartas) ====================
  const estilo = document.createElement('style');
  estilo.id = 'cm-pro-v2-css';
  estilo.textContent = `
    /* Evita chips duplicados onde o v2 já exibe com separação por obra */
    html body .escolha__grade .opcao[data-cm-opc="1"] > .tm-cc-opc { display: none !important; }
    html body [data-cm-troca="1"] > .tm-dem-troca { display: none !important; }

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
      opacity: 0.78;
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
    /* Fica abaixo do slot, sem cobrir a borda da mini nem o botão de tirar */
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
    /* Fluxo normal abaixo da carta e dos selos oficiais, sem cobrir a logo da obra */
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
    /* Fluxo normal abaixo de .opcao__renda, sem cobrir .mini__nome nem moedas */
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

    /* ===== Janela de detalhes da carta ===== */
    .cm-detalhe-dem {
      display: flex;
      gap: 5px;
      flex-wrap: wrap;
      align-items: center;
      margin-top: 8px;
    }
    .cm-detalhe-dem__quando {
      font: 600 11px/1.2 sans-serif;
      opacity: 0.7;
    }

    /* ===== Universal (.mini em Chat, Leilão, Feed, Pacotes) ===== */
    .cm-chat-dem {
      display: flex;
      gap: 3px;
      flex-wrap: wrap;
      margin-top: 3px;
    }
    .mini.cm-mini-wrap { position: relative; }
    /* Vão superior central entre .mini__obra (esquerda) e .mini__nivel (direita) */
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

    /* ===== Toast discreto de sincronização ===== */
    #cm-toast {
      position: fixed;
      left: 16px;
      bottom: 16px;
      z-index: 99999;
      max-width: min(360px, 90vw);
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
  let obrasPorNome = new Map(); // norm(nome) -> Set(norm(obra))
  let ultimoRawV2 = null;
  let ultimoRawLegacy = null;
  let cacheLegacy = new Map(); // norm(nome) -> entry
  let dirtyV2 = false;
  let timerSalvarV2 = null;
  let timerToast = null;

  function mostrarToast(mensagem, ms = 4000) {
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

    // Se já conhecemos esse personagem em outra obra, não mistura os números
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

  function preencherChips(container, dem, opcoes = {}) {
    const mostrarZero = opcoes.mostrarZero !== false;
    const mostrarSem = opcoes.mostrarSem !== false;
    const mostrarDonos = Boolean(opcoes.mostrarDonos);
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

    if (dem.p === 0 && dem.o === 0) {
      if (mostrarZero) {
        container.append(criarEl('span', 'cm-chip cm-chip--zero', `${pref}❤ 0`));
      }
    } else {
      if (dem.p > 0) {
        let cls = 'cm-chip cm-chip--p';
        if (dem.p >= LIMIAR_MUITO_QUENTE) cls = 'cm-chip cm-chip--ouro';
        else if (dem.p >= LIMIAR_QUENTE) cls = 'cm-chip cm-chip--quente';
        container.append(criarEl('span', cls, `${pref}❤ ${dem.p}`));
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

  // ==================== 2b) Sync GitHub, Exportação e Importação ====================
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
      return {
        p: recebida.p,
        o: recebida.o,
        t: recebida.t != null ? recebida.t : atual.t ?? null,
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
    let legLocal = {};
    try {
      const brutoLeg = localStorage.getItem(KEY_DEMANDA_LEGACY);
      legLocal = brutoLeg ? JSON.parse(brutoLeg) : {};
    } catch {
      legLocal = {};
    }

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
      try {
        const serialLeg = JSON.stringify(legLocal);
        localStorage.setItem(KEY_DEMANDA_LEGACY, serialLeg);
        ultimoRawLegacy = null;
        sincronizarBases();
      } catch (err) {
        console.warn('[Memória+Corações Pro] Falha ao gravar merge legado:', err);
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
                resolve(JSON.parse(resp.responseText));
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
          return resp.json();
        })
        .then(resolve)
        .catch(reject);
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
      try {
        localStorage.setItem(KEY_SYNC_META, JSON.stringify({
          ultimoSync: Date.now(),
          status: 'ok'
        }));
      } catch {
        // Ignora falha de meta
      }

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

  function montarExportacaoJson() {
    sincronizarBases();
    let legObj = {};
    try {
      const rawLeg = localStorage.getItem(KEY_DEMANDA_LEGACY);
      legObj = rawLeg ? JSON.parse(rawLeg) : {};
    } catch {
      legObj = {};
    }

    return {
      version: 2,
      updatedAt: new Date().toISOString(),
      v2: ordenarObjeto(baseV2),
      legacy: ordenarObjeto(legObj)
    };
  }

  function exportarBaseArquivo() {
    const dados = montarExportacaoJson();
    const totalV2 = Object.keys(dados.v2).length;
    const totalLeg = Object.keys(dados.legacy).length;
    const blob = new Blob([JSON.stringify(dados, null, 2) + '\n'], { type: 'application/json' });
    const urlBlob = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = urlBlob;
    link.download = 'demanda.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(urlBlob), 2000);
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
        const txt = await arq.text();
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

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('↻ Sincronizar base do GitHub agora', () => sincronizarDoGithub(true));
    GM_registerMenuCommand('⬇ Exportar base (demanda.json)', exportarBaseArquivo);
    GM_registerMenuCommand('📋 Copiar base JSON', copiarBaseClipboard);
    GM_registerMenuCommand('⬆ Importar base (demanda.json)', importarBaseArquivo);
    GM_registerMenuCommand('⚙ Configurar URL da base GitHub', configurarUrlBase);
  }

  // ==================== 3) Coletor passivo com obra+nome ====================
  let contextoDetalhe = null;

  document.addEventListener('click', e => {
    if (!e.isTrusted) return;
    const vaga = e.target.closest?.('.vaga');
    if (!vaga) return;
    const info = lerVaga(vaga);
    if (info.nome && info.obra) {
      contextoDetalhe = { nome: info.nome, obra: info.obra, ts: Date.now() };
    }
  }, true);

  function lerVaga(vaga) {
    const nomeBadge =
      vaga.querySelector('.tcg-badge--name')?.getAttribute('title') ||
      vaga.querySelector('.tcg-badge--name')?.textContent ||
      '';
    const nome = (nomeBadge || limparNomeVaga(vaga.querySelector('.vaga__abrir')?.getAttribute('aria-label'))).trim();

    const obra = (
      vaga.querySelector('.tcg-badge--logo')?.getAttribute('title') ||
      vaga.querySelector('.tcg-logo__nome')?.textContent ||
      ''
    ).trim();

    return { nome, obra };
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
    const sigDem = dem ? `${dem.p}|${dem.o}|${dem.exato ? 1 : 0}|${dem.q}` : 'sem';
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
      const sigDem = dem ? `${dem.p}|${dem.o}|${dem.exato ? 1 : 0}|${dem.q}` : 'sem';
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

    acoes.append(btnSync, btnExportar, btnZerar);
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

    // 1. Destaca cartas cobiçadas na grade de seleção (lendo os selos oficiais da tela)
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
        const cls = p >= LIMIAR_MUITO_QUENTE ? 'cm-chip cm-chip--ouro' : 'cm-chip cm-chip--quente';
        aviso.replaceChildren(criarEl('span', cls, `🔥 ❤ ${p}`));
      } else if (aviso) {
        aviso.remove();
      }
    });

    // 2. Mostra ❤ / 📖 e alerta abaixo dos 3 slots selecionados no topo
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
      const sigDem = dem ? `${dem.p}|${dem.o}|${dem.exato ? 1 : 0}` : 'sem';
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

  // ==================== 6) Módulo C: Trocas, Contraproposta e Resumo ====================
  function atualizarTrocasEModais() {
    // 1. Cartas da grade dentro de Propor troca / Contraproposta / Pedir outra carta
    document.querySelectorAll('.modal.escolha .escolha__grade .opcao').forEach(op => {
      const mini = op.querySelector('.mini');
      if (!mini) return;
      const { nome, obra } = lerMini(mini);
      if (!nome) return;

      const dem = buscarDemanda(nome, obra);
      const sigDem = dem ? `${dem.p}|${dem.o}|${dem.exato ? 1 : 0}|${dem.q}` : 'sem';
      const sig = `${obra}|${nome}|${sigDem}`;
      if (op.dataset.cmSig === sig) return;
      op.dataset.cmSig = sig;
      op.dataset.cmOpc = '1';

      let box = op.querySelector(':scope > .cm-opc-dem');
      if (!box) {
        box = criarEl('div', 'cm-opc-dem');
        op.append(box);
      }
      preencherChips(box, dem, {
        dicaSem: 'Sem dados ainda: abra o perfil da pessoa ou o Catálogo da obra para anotar os ❤'
      });
    });

    // 2. Resumo lateral da troca ("Você dá" vs "Você pede")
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
      preencherResumoLado(box, dems);
    });

    // 3. Lista de propostas na página /trocas (Recebidas, Enviadas e Histórico)
    if (location.pathname.startsWith('/trocas')) {
      document.querySelectorAll('li.proposta .proposta__lado').forEach(lado => {
        const minis = [...lado.querySelectorAll('.mini')].map(lerMini).filter(c => c.nome);
        if (!minis.length) return;
        const temMais = Boolean(lado.querySelector('.monte__mais'));
        const dems = minis.map(c => ({ ...c, dem: buscarDemanda(c.nome, c.obra) }));
        const prefMais = temMais ? '+' : '';
        const sig = prefMais + dems.map(x => `${x.obra}|${x.nome}:${x.dem ? `${x.dem.p}|${x.dem.o}|${x.dem.exato ? 1 : 0}` : '?'}`).join(';');
        if (lado.dataset.cmSig === sig) return;
        lado.dataset.cmSig = sig;
        lado.dataset.cmTroca = '1';

        let box = lado.querySelector(':scope > .cm-troca-dem');
        if (!box) {
          box = criarEl('div', 'cm-troca-dem');
          lado.append(box);
        }
        preencherResumoLado(box, dems, temMais);
      });

      document.querySelectorAll('.cartas-do-lado > [role="button"][aria-label]').forEach(item => {
        const mini = item.querySelector('.mini');
        const info = mini ? lerMini(mini) : { nome: item.getAttribute('aria-label') || '', obra: '' };
        if (!info.nome) return;
        const dem = buscarDemanda(info.nome, info.obra);
        const sigDem = dem ? `${dem.p}|${dem.o}|${dem.exato ? 1 : 0}` : 'sem';
        const sig = `${info.obra}|${info.nome}|${sigDem}`;
        if (item.dataset.cmSig === sig) return;
        item.dataset.cmSig = sig;
        item.dataset.cmTroca = '1';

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
    const algumEstimado = conhecidos.some(x => !x.dem.exato);
    const pref = algumEstimado ? '~' : '';

    let cls = 'cm-chip cm-chip--p';
    if (totalP >= LIMIAR_MUITO_QUENTE) cls = 'cm-chip cm-chip--ouro';
    else if (totalP >= LIMIAR_QUENTE) cls = 'cm-chip cm-chip--quente';
    else if (totalP === 0) cls = 'cm-chip cm-chip--zero';

    const sufixoMais = temOcultas ? '+' : '';
    container.append(criarEl('span', cls, `${pref}❤ ${totalP}${sufixoMais} total`));
    if (falta > 0) {
      container.append(criarEl('span', 'cm-chip cm-chip--sem', `${falta} sem dados`));
    }
    container.title = itens
      .map(x => {
        if (!x.dem) return `${x.nome} (${x.obra || '?'}): sem dados`;
        const pPrefix = x.dem.exato ? '' : '~';
        return `${x.nome} (${x.obra || '?'}): ${pPrefix}❤ ${x.dem.p} · 📖 ${x.dem.o}`;
      })
      .join('\n');
  }

  // ==================== 7) Módulo D: Janela de detalhes da carta ====================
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
      const sigDem = dem ? `${dem.p}|${dem.o}|${dem.t ?? ''}|${dem.exato ? 1 : 0}|${dem.q}` : 'sem';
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

  // ==================== 8) Módulo E: Universal em outras .mini (Chat, Leilão, Feed, Pacotes) ====================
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
        const sig = temValor ? `${obra}|${nome}|${dem.p}|${dem.o}|${dem.exato ? 1 : 0}` : 'vazio';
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

      // Ignora miniaturas minúsculas (ex.: 26px/30px) para não poluir avatares/ícones
      const larguraEstilo = parseInt(mini.style.width, 10);
      if (larguraEstilo && larguraEstilo < 48) return;

      const { nome, obra } = lerMini(mini);
      if (!nome) return;

      const dem = buscarDemanda(nome, obra);
      const temValor = Boolean(dem && (dem.p > 0 || dem.o > 0));
      const sig = temValor ? `${obra}|${nome}|${dem.p}|${dem.o}|${dem.exato ? 1 : 0}` : 'vazio';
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

  // ==================== 9) Orquestração e Auto-Sync ====================
  function executarTudo() {
    sincronizarBases();
    coletarDemandaDaTela();
    atualizarMemoria();
    atualizarGirar3Por1();
    atualizarTrocasEModais();
    atualizarModalDetalhe();
    atualizarMinisUniversais();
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
        console.error('[Memória+Corações Pro]', err);
      }
    });
  }

  function verificarAutoSyncInicial() {
    sincronizarBases();
    let ultimoSync = 0;
    try {
      const meta = JSON.parse(localStorage.getItem(KEY_SYNC_META) || 'null');
      ultimoSync = Number(meta?.ultimoSync) || 0;
    } catch {
      ultimoSync = 0;
    }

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
    attributeFilter: ['class', 'aria-selected']
  });

  window.addEventListener('storage', e => {
    if (e.key === KEY_DEMANDA_V2 || e.key === KEY_DEMANDA_LEGACY) {
      agendarAtualizacao();
    }
  });

  agendarAtualizacao();
  console.log('🟡 [Memória + Corações Pro v2.1] Carregado');
})();
