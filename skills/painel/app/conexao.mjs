// Liga e desliga a captura de limites na configuração do Claude Code.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gravarJson, pastaClaude, pastaPainel } from './limites.mjs';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const settings = () => path.join(pastaClaude(), 'settings.json');
const anterior = () => path.join(pastaPainel(), 'statusline-anterior.json');

function lerSettings() {
  if (!fs.existsSync(settings())) return {};
  // JSON inválido gera erro de propósito: não sobrescrevemos um arquivo que não entendemos.
  return JSON.parse(fs.readFileSync(settings(), 'utf8').replace(/^\uFEFF/, ''));
}
const nosso = (s) => /painel\/bin\/statusline\.mjs/.test(s?.command ?? '');
export const conectado = () => { try { return nosso(lerSettings().statusLine); } catch { return false; } };

function salvar(s) {
  if (fs.existsSync(settings())) fs.copyFileSync(settings(), path.join(pastaPainel(), 'settings.backup.json'));
  gravarJson(settings(), s);
}

export function conectar({ substituir = false } = {}) {
  const s = lerSettings();
  if (s.statusLine && !nosso(s.statusLine) && !substituir) {
    throw new Error('Você já tem uma status line. Para trocá-la (a atual fica guardada), use: conectar --substituir');
  }
  // Cópia em local fixo: a pasta de um plugin muda a cada versão.
  const bin = path.join(pastaPainel(), 'bin');
  fs.mkdirSync(bin, { recursive: true });
  for (const f of ['statusline.mjs', 'limites.mjs']) fs.copyFileSync(path.join(aqui, f), path.join(bin, f));
  if (s.statusLine && !nosso(s.statusLine)) gravarJson(anterior(), s.statusLine);
  const alvo = path.join(bin, 'statusline.mjs').replaceAll('\\', '/');
  salvar({ ...s, statusLine: { type: 'command', command: `node "${alvo}"` } });
}

export function desconectar() {
  const s = lerSettings();
  if (!nosso(s.statusLine)) return false;
  delete s.statusLine;
  if (fs.existsSync(anterior())) {
    s.statusLine = JSON.parse(fs.readFileSync(anterior(), 'utf8'));
    fs.rmSync(anterior());
  }
  salvar(s);
  return true;
}
