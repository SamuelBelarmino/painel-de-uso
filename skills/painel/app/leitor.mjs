// Lê os transcripts do Claude Code (~/.claude/projects/**/*.jsonl).
// Usa apenas contadores, modelo, pasta e título da sessão; o texto das conversas é descartado.
import fs from 'node:fs';
import path from 'node:path';
import { custo } from './precos.mjs';

const HORA = 3_600_000;
const n = (v) => (Number.isFinite(v) ? v : 0);

function listarJsonl(dir) {
  let itens;
  try { itens = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  return itens.flatMap((i) => {
    const p = path.join(dir, i.name);
    if (i.isDirectory()) return listarJsonl(p);
    return i.name.endsWith('.jsonl') ? [p] : [];
  });
}

/**
 * Pasta em que a sessão foi aberta. O cwd muda quando o Claude troca de pasta, mas o diretório do
 * transcript guarda a original, com os símbolos trocados por "-": procuramos o cwd ou ancestral igual.
 */
export function pastaDaSessao(cwd, diretorio) {
  const p = /^[A-Za-z]:|\\/.test(cwd) ? path.win32 : path.posix;
  for (let d = cwd; d; d = p.dirname(d)) {
    if (d.replace(/[^A-Za-z0-9]/g, '-') === diretorio) return d;
    if (p.dirname(d) === d) break;
  }
  return cwd;
}

export function extrair(o) {
  const u = o.message?.usage;
  if (o.type !== 'assistant' || !u || o.message.model === '<synthetic>') return null;
  const ts = Date.parse(o.timestamp);
  if (!ts) return null;
  const escrita = n(u.cache_creation_input_tokens);
  const escrita1h = n(u.cache_creation?.ephemeral_1h_input_tokens);
  return {
    id: o.message.id || o.uuid,
    ts,
    modelo: String(o.message.model),
    sessao: o.sessionId || '',
    pasta: o.cwd || '',
    entrada: n(u.input_tokens),
    saida: n(u.output_tokens),
    leituraCache: n(u.cache_read_input_tokens),
    escrita1h,
    escrita5m: Math.max(0, escrita - escrita1h),
    buscasWeb: n(u.server_tool_use?.web_search_requests),
    rapido: u.speed === 'fast',
    geo: u.inference_geo,
  };
}

export class Leitor {
  constructor(raiz) {
    this.raiz = raiz;
    this.arquivos = new Map(); // caminho -> { lido, registros, titulos }
    this.emCurso = null;
  }

  /** Lê só o que foi acrescentado desde a última vez. Chamadas simultâneas compartilham a leitura. */
  atualizar() {
    this.emCurso ??= this.#atualizar().finally(() => { this.emCurso = null; });
    return this.emCurso;
  }

  async #atualizar() {
    const atuais = new Set(listarJsonl(this.raiz));
    for (const p of this.arquivos.keys()) if (!atuais.has(p)) this.arquivos.delete(p);
    for (const p of atuais) {
      let tamanho;
      try { tamanho = fs.statSync(p).size; } catch { continue; }
      let a = this.arquivos.get(p);
      if (!a || tamanho < a.lido) this.arquivos.set(p, (a = { diretorio: path.relative(this.raiz, p).split(path.sep)[0], lido: 0, registros: new Map(), titulos: new Map() }));
      if (tamanho > a.lido) {
        try { await this.#ler(p, a, tamanho); } catch (e) { console.error(`Não consegui ler ${p}: ${e.message}`); }
      }
    }
  }

  async #ler(p, a, fim) {
    let partes = [];
    for await (const bloco of fs.createReadStream(p, { start: a.lido, end: fim - 1, highWaterMark: 1 << 20 })) {
      let inicio = 0;
      for (let q; (q = bloco.indexOf(10, inicio)) >= 0; inicio = q + 1) {
        partes.push(bloco.subarray(inicio, q));
        const linha = partes.length === 1 ? partes[0] : Buffer.concat(partes);
        partes = [];
        a.lido += linha.length + 1; // linha incompleta no fim fica para a próxima leitura
        this.#linha(linha, a);
      }
      if (inicio < bloco.length) partes.push(bloco.subarray(inicio));
    }
  }

  #linha(linha, a) {
    const titulo = linha.includes('"aiTitle"') || linha.includes('"customTitle"');
    if (!titulo && !linha.includes('"usage"')) return;
    let o;
    try { o = JSON.parse(linha.toString('utf8')); } catch { return; }
    if (o.type === 'ai-title' || o.type === 'custom-title') {
      const t = a.titulos.get(o.sessionId) ?? {};
      if (o.type === 'custom-title') t.manual = o.customTitle; else t.auto = o.aiTitle;
      a.titulos.set(o.sessionId, t);
      return;
    }
    const r = extrair(o);
    if (!r) return;
    r.pasta = pastaDaSessao(r.pasta, a.diretorio);
    // A mesma resposta ocupa várias linhas (uma por bloco); vale a contagem maior.
    const antes = a.registros.get(r.id);
    if (!antes || r.saida >= antes.saida) a.registros.set(r.id, r);
  }

  /** Respostas únicas, inclusive entre arquivos (sessões retomadas copiam o histórico). */
  registros() {
    const unicos = new Map();
    for (const a of this.arquivos.values()) {
      for (const [id, r] of a.registros) {
        const antes = unicos.get(id);
        if (!antes || r.saida > antes.saida) unicos.set(id, r);
      }
    }
    return [...unicos.values()];
  }

  titulos() {
    const todos = new Map();
    for (const a of this.arquivos.values()) {
      for (const [s, t] of a.titulos) todos.set(s, { ...todos.get(s), ...t });
    }
    return todos;
  }
}

export const totalTokens = (r) => r.entrada + r.saida + r.leituraCache + r.escrita5m + r.escrita1h;

/** Agrupa por hora, modelo e sessão para o navegador filtrar sem receber cada resposta. */
export function agregar(registros, titulos, agora = Date.now()) {
  const modelos = [];
  const sessoes = [];
  const iModelo = new Map();
  const iSessao = new Map();
  const grupos = new Map();
  const semPreco = new Set();
  const recente = { h5: { tokens: 0, respostas: 0 }, d7: { tokens: 0, respostas: 0 } };

  for (const r of registros.sort((a, b) => a.ts - b.ts)) {
    if (!iModelo.has(r.modelo)) iModelo.set(r.modelo, modelos.push(r.modelo) - 1);
    if (!iSessao.has(r.sessao)) {
      const t = titulos.get(r.sessao);
      const s = { id: r.sessao, titulo: t?.manual || t?.auto || '', pasta: r.pasta, fim: r.ts };
      iSessao.set(r.sessao, sessoes.push(s) - 1);
    }
    const m = iModelo.get(r.modelo);
    const s = iSessao.get(r.sessao);
    sessoes[s].fim = r.ts;
    const hora = Math.floor(r.ts / HORA) * HORA;
    const chave = `${hora}|${m}|${s}`;
    let g = grupos.get(chave);
    if (!g) grupos.set(chave, (g = { hora, m, s, entrada: 0, saida: 0, leitura: 0, escrita: 0, custo: 0, respostas: 0 }));
    const c = custo(r);
    if (c === null) semPreco.add(r.modelo);
    g.entrada += r.entrada;
    g.saida += r.saida;
    g.leitura += r.leituraCache;
    g.escrita += r.escrita5m + r.escrita1h;
    g.custo += c ?? 0;
    g.respostas++;
    for (const [janela, ms] of [['h5', 5 * HORA], ['d7', 168 * HORA]]) {
      if (r.ts > agora - ms) { recente[janela].tokens += totalTokens(r); recente[janela].respostas++; }
    }
  }
  return { modelos, sessoes, grupos: [...grupos.values()], semPreco: [...semPreco], recente };
}
