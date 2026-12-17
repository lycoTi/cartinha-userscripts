#!/usr/bin/env node
/**
 * Mescla um ou mais arquivos demanda.json exportados do navegador em data/demanda.json,
 * mantendo sempre a leitura mais recente (maior timestamp `q`) por carta.
 *
 * Uso:
 *   node tools/merge-demanda.mjs C:\Users\seu_usuario\Downloads\demanda.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CAMINHO_PADRAO = path.resolve(__dirname, '..', 'data', 'demanda.json');

function lerJsonSeguro(caminho) {
  const bruto = fs.readFileSync(caminho, 'utf8').replace(/^\uFEFF/, '');
  return JSON.parse(bruto);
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
  if (!atual) return { entrada: recebida, status: 'nova' };
  const qAtual = Number(atual.q) || 0;
  const qRec = Number(recebida.q) || 0;
  if (qRec > qAtual) {
    return {
      entrada: {
        p: recebida.p,
        o: recebida.o,
        t: recebida.t != null ? recebida.t : atual.t ?? null,
        q: qRec
      },
      status: 'atualizada'
    };
  }
  if (atual.t == null && recebida.t != null) {
    return {
      entrada: { ...atual, t: recebida.t },
      status: 'atualizada'
    };
  }
  return { entrada: atual, status: 'mantida' };
}

function ordenarObjeto(obj) {
  const out = {};
  for (const k of Object.keys(obj).sort((a, b) => a.localeCompare(b))) {
    out[k] = obj[k];
  }
  return out;
}

function analisarArgumentos(argv) {
  let destino = CAMINHO_PADRAO;
  const entradas = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--target' && argv[i + 1]) {
      destino = path.resolve(argv[++i]);
      continue;
    }
    entradas.push(path.resolve(arg));
  }

  return { destino, entradas };
}

function main() {
  // 1. Validar argumentos de entrada
  const { destino, entradas } = analisarArgumentos(process.argv.slice(2));
  if (entradas.length === 0) {
    console.error('Uso: node tools/merge-demanda.mjs <demanda-exportada.json> [outro.json ...]');
    process.exit(1);
  }

  // 2. Carregar base de destino (ou iniciar vazia)
  let base = { version: 2, updatedAt: null, v2: {}, legacy: {} };
  if (fs.existsSync(destino)) {
    const lida = lerJsonSeguro(destino);
    base = {
      version: 2,
      updatedAt: lida.updatedAt || null,
      v2: lida.v2 && typeof lida.v2 === 'object' ? { ...lida.v2 } : {},
      legacy: lida.legacy && typeof lida.legacy === 'object' ? { ...lida.legacy } : {}
    };
  }

  let novasV2 = 0;
  let atualizadasV2 = 0;
  let novasLegacy = 0;
  let atualizadasLegacy = 0;

  // 3. Mesclar cada arquivo exportado mantendo o registro mais recente
  for (const arq of entradas) {
    const payload = lerJsonSeguro(arq);
    const v2Ext = payload?.v2 && typeof payload.v2 === 'object' ? payload.v2 : {};
    const legExt = payload?.legacy && typeof payload.legacy === 'object' ? payload.legacy : {};

    for (const [chave, bruto] of Object.entries(v2Ext)) {
      if (!chave.includes('|')) continue;
      const rec = normalizarEntrada(bruto);
      if (!rec) continue;
      const { entrada, status } = mesclarEntrada(base.v2[chave], rec);
      base.v2[chave] = entrada;
      if (status === 'nova') novasV2++;
      else if (status === 'atualizada') atualizadasV2++;
    }

    for (const [nome, bruto] of Object.entries(legExt)) {
      if (!nome) continue;
      const rec = normalizarEntrada(bruto);
      if (!rec) continue;
      const { entrada, status } = mesclarEntrada(base.legacy[nome], rec);
      base.legacy[nome] = entrada;
      if (status === 'nova') novasLegacy++;
      else if (status === 'atualizada') atualizadasLegacy++;
    }
  }

  // 4. Ordenar chaves para manter diffs limpos e salvar em disco
  const saida = {
    version: 2,
    updatedAt: new Date().toISOString(),
    v2: ordenarObjeto(base.v2),
    legacy: ordenarObjeto(base.legacy)
  };

  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(destino, JSON.stringify(saida, null, 2) + '\n', 'utf8');

  const totalV2 = Object.keys(saida.v2).length;
  const totalLeg = Object.keys(saida.legacy).length;
  console.log(
    `OK: v2 (+${novasV2} novas, ${atualizadasV2} atualizadas, total ${totalV2}) | legacy (+${novasLegacy} novas, ${atualizadasLegacy} atualizadas, total ${totalLeg})`
  );
}

main();
