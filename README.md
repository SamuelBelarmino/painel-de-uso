# Painel de uso para Claude Code

Painel local que reúne, em uma página, o que você precisa saber sobre seu uso do Claude Code:

- limite de 5 horas e limite semanal, com horário de reinício e projeção pelo ritmo atual;
- tokens e custo equivalente na API, por dia, modelo, projeto e sessão;
- horários em que você mais usa.

Também inclui uma skill, para perguntar "quanto falta do meu limite?" dentro do Claude Code.

![Painel com dados de exemplo](docs/painel.png)

Projeto independente, sem vínculo com a Anthropic. Requer [Node.js](https://nodejs.org) 20 ou mais novo e não tem outras dependências.

## Usar

No Windows, dê dois cliques em `abrir.cmd`. Em qualquer sistema:

```sh
node skills/painel/app/painel.mjs abrir        # abre http://127.0.0.1:4817
node skills/painel/app/painel.mjs resumo       # resumo no terminal
node skills/painel/app/painel.mjs conectar     # recebe os percentuais oficiais dos limites
node skills/painel/app/painel.mjs desconectar  # desfaz
```

`conectar` define a `statusLine` em `~/.claude/settings.json`, depois de guardar uma cópia do arquivo em `~/.claude/painel`. Se você já tiver uma status line, ele não a troca sem `--substituir`. O percentual aparece depois da próxima resposta do Claude Code no terminal.

Para usar outra porta, defina a variável `PAINEL_PORTA`.

## Instalar a skill

```sh
claude plugin marketplace add SamuelBelarmino/painel-de-uso
claude plugin install painel-de-uso@painel-de-uso
```

No Claude Code, use `/painel-de-uso:painel` ou pergunte sobre seu uso.

## De onde vêm os dados

| Informação | Origem | Alcance |
| --- | --- | --- |
| Percentual dos limites | `rate_limits`, enviado pelo Claude Code à status line | Conta inteira, planos Pro, Max e Ultra |
| Tokens, modelos e sessões | `~/.claude/projects` | Claude Code neste computador |
| Custo | Tokens × tabela em `precos.mjs` | Estimativa, não é a cobrança da assinatura |

Limitações:

- O percentual só se atualiza quando o Claude Code responde no terminal.
- O chat do claude.ai e outros computadores não entram na contagem de tokens.
- Pequenas chamadas internas do Claude Code não ficam no histórico, então o custo pode sair um pouco abaixo do real.
- O Claude Code apaga históricos antigos; o painel mostra o que ainda existe.
- Os preços são atualizados à mão. Modelos fora da tabela são indicados no painel e ficam fora do custo.

## Privacidade

O servidor aceita conexões só do próprio computador e não envia nada para fora. O painel não lê suas credenciais e descarta o texto das conversas, mas mostra títulos de sessões e nomes de pastas. Cuidado ao compartilhar capturas de tela.

## Testes

```sh
npm test
```

## Licença

[MIT](LICENSE)
