import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Leitor, agregar, pastaDaSessao } from '../skills/painel/app/leitor.mjs';
import { mesclar } from '../skills/painel/app/limites.mjs';
import { chaveDoModelo, custo } from '../skills/painel/app/precos.mjs';

const app = path.join(import.meta.dirname, '../skills/painel/app');
const temp = (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'painel-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
};
const linha = (id, saida, extra = {}) => JSON.stringify({
  type: 'assistant', timestamp: '2026-12-01T12:00:00Z', sessionId: 's1', cwd: 'C:\\proj',
  message: { id, model: 'claude-opus-5-5', usage: { input_tokens: 10, output_tokens: saida, cache_read_input_tokens: 100, cache_creation_input_tokens: 30, cache_creation: { ephemeral_1h_input_tokens: 20 } } }, ...extra,
}) + '\n';

test('conta cada resposta uma vez, dentro e entre arquivos', async (t) => {
  const d = temp(t);
  fs.writeFileSync(path.join(d, 'a.jsonl'), linha('m1', 5) + linha('m1', 50) + linha('m2', 7));
  fs.writeFileSync(path.join(d, 'b.jsonl'), linha('m1', 50));
  const l = new Leitor(d);
  await l.atualizar();
  assert.deepEqual(l.registros().map((r) => [r.id, r.saida, r.escrita5m, r.escrita1h]), [['m1', 50, 10, 20], ['m2', 7, 10, 20]]);
});

test('lê só o acréscimo e espera a linha incompleta terminar', async (t) => {
  const d = temp(t);
  const f = path.join(d, 'a.jsonl');
  const segunda = linha('m2', 7, { nota: 'ação' });
  fs.writeFileSync(f, linha('m1', 5) + segunda.slice(0, 40));
  const l = new Leitor(d);
  await l.atualizar();
  assert.equal(l.registros().length, 1);
  fs.appendFileSync(f, segunda.slice(40) + JSON.stringify({ type: 'ai-title', aiTitle: 'Olá', sessionId: 's1' }) + '\n');
  await l.atualizar();
  assert.equal(l.registros().length, 2);
  assert.equal(agregar(l.registros(), l.titulos()).sessoes[0].titulo, 'Olá');
});

test('projeto é a pasta em que a sessão foi aberta', () => {
  assert.equal(pastaDaSessao('C:\\a b\\src\\x', 'C--a-b'), 'C:\\a b');
  assert.equal(pastaDaSessao('C:\\Users\\eu', 'C--'), 'C:\\');
  assert.equal(pastaDaSessao('/home/eu/app/src', '-home-eu-app'), '/home/eu/app');
  assert.equal(pastaDaSessao('/outra', '-home-eu-app'), '/outra');
});

test('preços', () => {
  assert.equal(chaveDoModelo('us.anthropic.claude-opus-4-5-20251101-v1:0'), 'claude-opus-4-5');
  assert.equal(chaveDoModelo('claude-opus-4-20250514'), 'claude-opus-4');
  assert.equal(chaveDoModelo('claude-opus-5-9'), null);
  const r = { modelo: 'claude-opus-5-5', entrada: 1e6, saida: 1e6, leituraCache: 1e6, escrita5m: 1e6, escrita1h: 1e6, buscasWeb: 1 };
  assert.ok(Math.abs(custo(r) - (4 + 20 + 0.2 + 5 + 8 + 0.01)) < 1e-9);
  assert.equal(custo({ ...r, modelo: 'desconhecido' }), null);
});

test('leitura repetida de sessão parada não substitui a mais nova', () => {
  const e = (session_id, api, pct, resets_at = 2000) => ({ session_id, cost: { total_api_duration_ms: api }, rate_limits: { five_hour: { used_percentage: pct, resets_at } } });
  let s = mesclar({ janelas: {}, sessoes: {} }, e('a', 1, 10), 100);
  s = mesclar(s, e('b', 1, 40), 110);
  s = mesclar(s, e('a', 1, 10), 120);
  assert.equal(s.janelas.five_hour.used_percentage, 40);
  s = mesclar(s, e('a', 2, 3, 9000), 130);
  assert.equal(s.janelas.five_hour.used_percentage, 3);
  s = mesclar(s, e('b', 2, 90, 2000), 140);
  assert.equal(s.janelas.five_hour.used_percentage, 3);
});

test('conectar, capturar e desconectar preservam a configuração', (t) => {
  const d = temp(t);
  const env = { ...process.env, CLAUDE_CONFIG_DIR: d };
  const cfg = path.join(d, 'settings.json');
  const ler = () => JSON.parse(fs.readFileSync(cfg, 'utf8'));
  const rodar = (...a) => spawnSync(process.execPath, [path.join(app, 'painel.mjs'), ...a], { env, encoding: 'utf8' });
  const original = { effortLevel: 'high', statusLine: { type: 'command', command: 'minha' } };
  fs.writeFileSync(cfg, JSON.stringify(original));
  assert.equal(rodar('conectar').status, 1);
  assert.deepEqual(ler(), original);
  assert.equal(rodar('conectar', '--substituir').status, 0);
  assert.equal(ler().effortLevel, 'high');
  const input = JSON.stringify({ session_id: 'a', model: { display_name: 'Opus' }, rate_limits: { five_hour: { used_percentage: 42.4, resets_at: 4102444800 } } });
  assert.equal(execFileSync(process.execPath, [path.join(d, 'painel/bin/statusline.mjs')], { env, input, encoding: 'utf8' }).trim(), 'Opus · 5h 42%');
  assert.match(rodar('resumo').stdout, /5 horas: 42% usado/);
  assert.equal(rodar('conectar').status, 0);
  assert.equal(rodar('desconectar').status, 0);
  assert.deepEqual(ler(), original);
});

test('não sobrescreve settings.json inválido', (t) => {
  const d = temp(t);
  fs.writeFileSync(path.join(d, 'settings.json'), '{ quebrado');
  const r = spawnSync(process.execPath, [path.join(app, 'painel.mjs'), 'conectar'], { env: { ...process.env, CLAUDE_CONFIG_DIR: d } });
  assert.equal(r.status, 1);
  assert.equal(fs.readFileSync(path.join(d, 'settings.json'), 'utf8'), '{ quebrado');
});
