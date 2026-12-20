// Guarda a última leitura oficial dos limites, recebida pela status line do Claude Code.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const pastaClaude = () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
export const pastaPainel = () => path.join(pastaClaude(), 'painel');
const arquivo = () => path.join(pastaPainel(), 'limites.json');
export const JANELAS = { five_hour: 5 * 3600, seven_day: 7 * 86400, spend_limit: null };

export function gravarJson(p, dados) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(dados, null, 2) + '\n');
  fs.renameSync(tmp, p);
}

export function lerLimites() {
  try { return JSON.parse(fs.readFileSync(arquivo(), 'utf8')); } catch { return { janelas: {}, sessoes: {} }; }
}

/**
 * Junta a leitura de uma sessão ao estado salvo. Uma sessão parada pode repetir números antigos,
 * por isso só vale a leitura feita depois de uma nova resposta da API naquela sessão.
 */
export function mesclar(estado, entrada, agora = Math.floor(Date.now() / 1000)) {
  const limites = entrada.rate_limits;
  if (!limites) return estado;
  const sessao = entrada.session_id || '?';
  const tempoApi = entrada.cost?.total_api_duration_ms ?? 0;
  const sessoes = { ...estado.sessoes };
  const antes = sessoes[sessao];
  if (antes && antes.tempoApi === tempoApi) return estado;
  sessoes[sessao] = { tempoApi, em: agora };
  for (const [id, s] of Object.entries(sessoes)) if (agora - s.em > 8 * 86400) delete sessoes[id];

  const janelas = { ...estado.janelas };
  for (const nome of Object.keys(JANELAS)) {
    const nova = limites[nome];
    if (!Number.isFinite(nova?.used_percentage)) continue;
    const velha = janelas[nome];
    if (velha?.resets_at && nova.resets_at < velha.resets_at - 60) continue; // janela já encerrada
    janelas[nome] = { ...nova, lido_em: agora };
  }
  return { janelas, sessoes };
}

export function registrar(entrada) {
  const estado = lerLimites();
  const novo = mesclar(estado, entrada);
  if (novo !== estado) gravarJson(arquivo(), novo);
}
