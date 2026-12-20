---
name: painel
description: Mostra o uso do Claude Code - limites do plano (5 horas e semanal), tokens, custo equivalente, modelos e projetos. Use quando a pessoa perguntar quanto já usou, quanto falta do limite, quando o limite reinicia, qual projeto gasta mais, ou pedir para abrir o painel de uso.
argument-hint: "[abrir | resumo | conectar | desconectar]"
---

# Painel de uso do Claude

O programa fica em `${CLAUDE_SKILL_DIR}/app/painel.mjs` e só precisa de Node 20 ou mais novo.

Escolha o comando pelo pedido (argumentos recebidos: `$ARGUMENTS`):

- **Pergunta pontual** ("quanto falta do meu limite?"): rode `node "${CLAUDE_SKILL_DIR}/app/painel.mjs" resumo` e responda em poucas linhas com o que foi perguntado.
- **Ver o painel** (ou nenhum argumento): rode `node "${CLAUDE_SKILL_DIR}/app/painel.mjs" abrir` em segundo plano, porque o servidor continua ativo, e informe o endereço que ele imprime.
- **Conectar os limites**: `node "${CLAUDE_SKILL_DIR}/app/painel.mjs" conectar` altera a `statusLine` em `~/.claude/settings.json`. Rode somente se a pessoa pediu ou confirmou. Se já houver outra status line, o comando para e avisa; use `--substituir` só com a confirmação dela.
- **Desfazer**: `node "${CLAUDE_SKILL_DIR}/app/painel.mjs" desconectar`.

Ao responder:

- Os percentuais de limite são os oficiais, na hora indicada em "lido". Se não houver leitura, diga isso; não estime o percentual a partir dos tokens.
- O custo é o equivalente na tabela de preços da API, não a cobrança da assinatura.
- Os tokens vêm só do Claude Code neste computador. O chat do claude.ai e outros computadores não entram nessa conta.
