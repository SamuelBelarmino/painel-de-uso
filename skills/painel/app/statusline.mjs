// Status line do Claude Code: mostra os limites no terminal e os guarda para o painel.
import { registrar } from './limites.mjs';

let texto = '';
for await (const parte of process.stdin) texto += parte;
try {
  const e = JSON.parse(texto);
  try { registrar(e); } catch { /* falha ao salvar não pode apagar a status line */ }
  const pct = (v) => (Number.isFinite(v) ? `${Math.round(v)}%` : null);
  const l = e.rate_limits ?? {};
  const partes = [
    e.model?.display_name,
    ['contexto', pct(e.context_window?.used_percentage)],
    ['5h', pct(l.five_hour?.used_percentage)],
    ['semana', pct(l.seven_day?.used_percentage)],
  ].map((p) => (Array.isArray(p) ? p[1] && p.join(' ') : p)).filter(Boolean);
  console.log(partes.join(' · '));
} catch {
  console.log('painel: sem dados');
}
