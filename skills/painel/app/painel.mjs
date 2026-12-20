#!/usr/bin/env node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { conectado, conectar, desconectar } from './conexao.mjs';
import { Leitor, agregar } from './leitor.mjs';
import { JANELAS, lerLimites, pastaClaude } from './limites.mjs';
import { ATUALIZADO_EM } from './precos.mjs';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const comando = args.find((a) => !a.startsWith('-')) ?? 'abrir';
const PORTA = Number(process.env.PAINEL_PORTA) || 4817;
const leitor = new Leitor(path.join(pastaClaude(), 'projects'));

async function dados() {
  await leitor.atualizar();
  return {
    app: 'painel-de-uso',
    agora: Date.now(),
    conectado: conectado(),
    janelas: lerLimites().janelas,
    duracoes: JANELAS,
    precosEm: ATUALIZADO_EM,
    ...agregar(leitor.registros(), leitor.titulos()),
  };
}

function abrirNavegador(url) {
  const [cmd, a] = process.platform === 'win32' ? ['explorer.exe', [url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd, a, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

function abrir() {
  const url = `http://127.0.0.1:${PORTA}/`;
  const mostrar = () => { if (!args.includes('--sem-navegador')) abrirNavegador(url); };
  const hosts = new Set([`127.0.0.1:${PORTA}`, `localhost:${PORTA}`]);
  const servidor = http.createServer(async (req, res) => {
    const responder = (status, tipo, corpo) => res.writeHead(status, {
      'Content-Type': `${tipo}; charset=utf-8`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src data:; frame-ancestors 'none'",
    }).end(corpo);
    // Impede que um site externo leia o painel apontando um domínio para 127.0.0.1.
    if (!hosts.has(req.headers.host)) return responder(403, 'text/plain', 'Acesso negado');
    if (req.method !== 'GET') return responder(405, 'text/plain', 'Método não permitido');
    try {
      if (req.url === '/api/dados') return responder(200, 'application/json', JSON.stringify(await dados()));
      if (req.url === '/') return responder(200, 'text/html', fs.readFileSync(path.join(aqui, 'index.html')));
      return responder(404, 'text/plain', 'Não encontrado');
    } catch (e) {
      console.error(e);
      return responder(500, 'application/json', JSON.stringify({ erro: e.message }));
    }
  });
  servidor.on('error', async (e) => {
    if (e.code === 'EADDRINUSE') {
      const outro = await fetch(`${url}api/dados`).then((r) => r.json()).catch(() => null);
      if (outro?.app === 'painel-de-uso') {
        console.log(`O painel já está aberto em ${url}`);
        return mostrar();
      }
      console.error(`A porta ${PORTA} está em uso. Defina outra na variável PAINEL_PORTA.`);
    } else console.error(e.message);
    process.exitCode = 1;
  });
  servidor.listen(PORTA, '127.0.0.1', () => {
    console.log(`Painel em ${url} (Ctrl+C encerra)`);
    mostrar();
  });
}

async function resumo() {
  const d = await dados();
  const num = (v) => v.toLocaleString('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
  const hora = (s) => new Date(s * 1000).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  console.log('LIMITES DO PLANO');
  const nomes = { five_hour: '5 horas', seven_day: 'Semana', spend_limit: 'Gasto' };
  let algum = false;
  for (const [k, nome] of Object.entries(nomes)) {
    const j = d.janelas[k];
    if (!j) continue;
    algum = true;
    console.log(j.resets_at * 1000 <= d.agora
      ? `  ${nome}: a janela reiniciou em ${hora(j.resets_at)}; sem leitura nova`
      : `  ${nome}: ${Math.round(j.used_percentage)}% usado, reinicia ${hora(j.resets_at)} (lido ${hora(j.lido_em)})`);
  }
  if (!algum) console.log(d.conectado ? '  Aguardando a próxima resposta do Claude Code no terminal.' : '  Não conectado. Rode: painel.mjs conectar');
  console.log('\nCLAUDE CODE NESTE COMPUTADOR');
  for (const [nome, dias] of [['Últimas 24 h', 1], ['Últimos 7 dias', 7], ['Últimos 30 dias', 30]]) {
    const g = d.grupos.filter((x) => x.hora >= d.agora - dias * 86_400_000);
    const soma = (f) => g.reduce((t, x) => t + f(x), 0);
    console.log(`  ${nome}: ${num(soma((x) => x.entrada + x.saida + x.leitura + x.escrita))} tokens (${num(soma((x) => x.saida))} de saída), equivalente a US$ ${soma((x) => x.custo).toFixed(2)} na API`);
  }
  if (d.semPreco.length) console.log(`  Sem preço na tabela, fora do custo: ${d.semPreco.join(', ')}`);
}

try {
  if (comando === 'abrir') abrir();
  else if (comando === 'resumo') await resumo();
  else if (comando === 'conectar') {
    conectar({ substituir: args.includes('--substituir') });
    console.log('Pronto. Os limites aparecem depois da próxima resposta do Claude Code no terminal.');
  } else if (comando === 'desconectar') {
    console.log(desconectar() ? 'Status line anterior restaurada.' : 'O painel não estava conectado.');
  } else {
    console.error('Use: painel.mjs [abrir | resumo | conectar | desconectar]');
    process.exitCode = 1;
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
