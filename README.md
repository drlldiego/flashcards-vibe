# Flashcards

App web de flashcards com repetição espaçada. 100% estática (HTML/CSS/JS, sem build nem backend), pensada para o Netlify.

## Funcionalidades

- Baralho de exemplo com 10 cartões (SQL Server), criado na primeira visita; o conteúdo está em `deck-exemplo.js`
- Baralhos e cartões (criar, editar, apagar, procurar)
- Estudo com repetição espaçada (SM-2 simplificado): **Não sabia / Difícil / Bom / Fácil** ("Não sabia" = erraste; o cartão volta ainda na mesma sessão), com o próximo intervalo visível em cada botão
- Até 20 cartões novos por sessão + todos os que estão para rever hoje
- Cada cartão pode ser marcado como **conhecido** ou **para rever** (na lista ou durante o estudo, tecla `K`). Os conhecidos saem da sessão "Estudar" e a lista pode ser filtrada por estado
- "Treinar \"para rever\"" e "Rever todos": revisões livres que não mexem no agendamento
- Clicar no cartão vira-o (frente ↔ verso) com animação 3D
- Barra de progresso por baralho (conhecidos / já estudados / nunca estudados) e barra de progresso da sessão de estudo
- Resumo no fim da sessão: conhecidos vs. para rever (com a lista de cartões e opção de mudar o estado), botões "Recomeçar" e "Rever só os \"para rever\""
- Baralhar: opção por baralho para estudar em ordem aleatória, e botão "Baralhar" (tecla `S`) a meio da sessão
- Atalhos: `Espaço` vira o cartão, `1`–`4` avalia, `Ctrl+Enter` guarda um cartão
- Importação de CSV (`frente;verso`, aceita `;`, `,` ou tab, com aspas e várias linhas) — ver `exemplo.csv`
- Backup/restauro em JSON
- Funciona offline (service worker) e pode ser instalada como app (PWA)
- Design responsivo: grelha de baralhos no desktop, botões de avaliação fixos em baixo no telemóvel
- Modo escuro automático

## Onde ficam os dados

No `localStorage` do browser. Não há sincronização entre dispositivos e limpar os dados do site apaga tudo — usa **Exportar backup**.

## Deploy no Netlify

1. Netlify → *Add new site* → *Import an existing project* → escolhe este repositório.
2. Build command: vazio. Publish directory: `.` (já definido em `netlify.toml`).

## Correr localmente

Não precisa de servidor: basta abrir o `index.html` no browser (duplo clique).

Se preferires servir por HTTP, usa uma destas opções:

```bash
npx serve .
```

```bash
python -m http.server 8000
```

Os dados guardados em `file://` e em `http://localhost` são independentes (o browser trata-os como sites diferentes).
