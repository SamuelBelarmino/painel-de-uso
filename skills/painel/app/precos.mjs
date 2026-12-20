// Preços em US$ por milhão de tokens.
// Fonte: https://platform.claude.com/docs/en/about-claude/pricing
export const ATUALIZADO_EM = '2026-12-20';

// [entrada, saída, leitura de cache]. Escrita de cache: 1,25x (5 min) e 2x (1 h) da entrada.
const TABELA = {
  'claude-fable-5-2': [8, 40, 0.2],
  'claude-mythos-5-2': [8, 40, 0.2],
  'claude-fable-5-1': [10, 50, 0.25],
  'claude-mythos-5-1': [10, 50, 0.25],
  'claude-fable-5': [10, 50, 1],
  'claude-mythos-5': [10, 50, 1],
  'claude-opus-5-5': [4, 20, 0.2],
  'claude-opus-5': [5, 25, 0.5],
  'claude-opus-4-8': [5, 25, 0.5],
  'claude-opus-4-7': [5, 25, 0.5],
  'claude-opus-4-6': [5, 25, 0.5],
  'claude-opus-4-5': [5, 25, 0.5],
  'claude-opus-4-1': [15, 75, 1.5],
  'claude-opus-4': [15, 75, 1.5],
  'claude-sonnet-5-5': [2, 10, 0.1],
  'claude-sonnet-5': [2, 10, 0.2],
  'claude-sonnet-4-6': [3, 15, 0.3],
  'claude-sonnet-4-5': [3, 15, 0.3],
  'claude-sonnet-4': [3, 15, 0.3],
  'claude-haiku-5-5': [0.1, 0.5, 0.01],
  'claude-haiku-4-5': [1, 5, 0.1],
};
const HAIKU_55_LONGO = [0.5, 2.5, 0.05]; // prompts acima de 100 mil tokens
const MODO_RAPIDO = new Set(['claude-fable-5-2', 'claude-mythos-5-2', 'claude-opus-5-5', 'claude-opus-5']);
const CHAVES = Object.keys(TABELA).sort((a, b) => b.length - a.length);

/** Reduz ids como "us.anthropic.claude-opus-4-5-20251101-v1:0" à chave da tabela, ou null. */
export function chaveDoModelo(id) {
  for (const chave of CHAVES) {
    const i = id.indexOf(chave);
    if (i >= 0 && /^($|-\d{8}|@|\[|-v\d)/.test(id.slice(i + chave.length))) return chave;
  }
  return null;
}

/** Custo equivalente de uma resposta, ou null se o modelo não estiver na tabela. */
export function custo(r) {
  const chave = chaveDoModelo(r.modelo);
  if (!chave) return null;
  const prompt = r.entrada + r.leituraCache + r.escrita5m + r.escrita1h;
  const [e, s, c] = chave === 'claude-haiku-5-5' && prompt > 100_000 ? HAIKU_55_LONGO : TABELA[chave];
  let fator = r.rapido && MODO_RAPIDO.has(chave) ? 2 : 1;
  if (r.geo === 'us') fator *= 1.1;
  const tokens = r.entrada * e + r.saida * s + r.leituraCache * c + r.escrita5m * e * 1.25 + r.escrita1h * e * 2;
  return (tokens / 1e6) * fator + r.buscasWeb * 0.01;
}
