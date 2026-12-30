# Dashboard Financeiro Central

Painel financeiro da rede de igrejas Central Online. Lê planilhas de lançamentos,
membresia, saldos e metas, e apresenta o consolidado por unidade, com contas
individuais por pastor e recorte de unidades por perfil.

Em produção desde setembro de 2026, em rede interna, servindo a rede de igrejas.
**Não é um protótipo.** Mudança quebrada aqui derruba o acesso de todos os
pastores, e já aconteceu.

---

## Stack

- **TanStack Start** (React 19) — rotas e server functions
- **Recharts** — gráficos
- **node:sqlite** — banco, módulo nativo do Node, sem dependência externa
- **node:crypto** (scrypt) — hash de senha; cookie de sessão cifrado
- **node --test** — testes, sem framework
- Vite, Tailwind, framer-motion, papaparse, xlsx (SheetJS)
- Node **>= 22.18**. O servidor roda Node 24 LTS.

Preferir sempre o que já existe no Node a adicionar dependência. O projeto
usa `node:sqlite` e `node:crypto` justamente por isso.

---

## Regras de arquitetura — não negociáveis

### 1. `src/lib/banco.server.ts` é o único arquivo com SQL

Nenhuma consulta fora dele. Se uma tela precisa de dado novo, a função nasce
aqui e a tela chama. Isso existe para que o recorte de unidades seja impossível
de burlar por esquecimento.

### 2. `lerBase()` é a única porta de leitura

Toda leitura do dashboard passa por ela. Ela aplica o recorte de unidades. Uma
segunda porta de leitura é um vazamento de dados esperando acontecer.

### 3. O recorte de unidades vem da sessão, nunca do cliente

O servidor decide quais unidades a pessoa vê, lendo o perfil da sessão. Jamais
aceitar lista de unidades vinda de parâmetro, corpo de requisição ou query
string. Um pastor não pode ver as contas de outra unidade mudando a URL.

A ordem dentro de `lerBase()` importa e está assim de propósito:

```ts
if (unidades && unidades.length === 0) return VAZIA;  // antes de tudo: evita "IN ()"
const baseInteira = unidades === null || unidadesCobremACarga(c, carga.id, unidades);
const recorte = baseInteira ? null : unidades;
```

`unidades === null` significa "vê tudo" (Financeiro). Lista vazia significa "não
vê nada" — e tem que sair antes de chegar ao SQL, senão vira `IN ()`, que é erro
de sintaxe no SQLite.

### 4. Brasil e Angola nunca somam

São duas bases independentes. Nenhuma tela, nenhum card, nenhum gráfico mostra
Brasil + Angola junto. Quem tem acesso às duas alterna entre elas pelo canto
superior direito; nunca vê as duas no mesmo dashboard.

`base` é coluna da tabela `cargas`. As tabelas `lancamentos`, `membresia`,
`saldos` e `metas` herdam a base pelo `carga_id`.

### 5. Migrações são idempotentes e só ALTER

Toda migração é protegida por `PRAGMA table_info` antes de rodar. Rodar duas
vezes não pode quebrar.

**`cargas` nunca é recriada.** Ela é pai de quatro tabelas com `ON DELETE
CASCADE`. Recriá-la apaga os dados de todas elas. Só `ALTER TABLE`.

---

## Fatos das bases de dados

Verificados contra os dados reais de produção. Não são suposições.

### Brasil

- 22 unidades, ~162 mil linhas na financeira, 56 colunas
- Unidades no **1º nível** do centro de resultado
- **Receita Total** = soma da coluna `Crédito` **excluindo** os centros de
  resultado `Central Missionária` e `Central Social`
- 19 das 22 unidades têm coluna de meta exata, somando exatamente
  R$ 76.171.000 — que é o valor da linha `Total Geral`
- A meta de dízimo de **`Central Picos - Missões` fica fora de todas as somas**,
  por decisão do Financeiro. Atenção: o cabeçalho da planilha vem escrito
  `Meta Anual Central Picos - Missão` (singular) — o nome está errado na origem
- O `Total Geral` da membresia **exclui** a linha `Central Angola`. Por isso
  25.432 e não 28.602. Isso é correto, não é bug
- 6 unidades não têm linha de membresia porque não têm congregação

### Angola

- ~5.400 linhas, 33 colunas
- Unidades no **2º nível**: Sede, Calumbiro, Benguela, Tchihingui, Mapunda
- Coluna de data chama `Dt. Baixa`, não `Dia Baixa`
- **Os nomes das colunas vêm com espaços sobrando.** Sempre aplicar trim
- Membresia existe, mas hoje só como **uma linha agregada de toda a Angola**.
  O código precisa aceitar tanto isso quanto o detalhamento por unidade, que
  virá no futuro
- **Não existe base de Saldo de Centro de Resultado.** Por enquanto
- Não existem metas de dízimo. O código deve rodar igual, sem quebrar, e estar
  pronto para quando existirem

### Regra das metas

**A linha explícita sempre vence. A soma só acontece na ausência dela.**

```ts
if (!metaAnualTotalGeral) {
  metaAnualTotalGeral = Object.values(metaAnualPorUnidade).reduce((s, v) => s + v, 0);
}
```

Somar quando existe linha explícita dá número errado. Já aconteceu.

---

## Armadilhas já encontradas — não repetir

### Datas em serial do Excel

As bases chegam em **CSV**, nunca em XLSX. Quando a planilha é colada no Excel,
o formato de data se perde e o CSV carrega o serial numérico.

`new Date("46220")` devolve 1º de janeiro do ano 46220, e `isFinite` aceita.
O papaparse roda com `dynamicTyping: false`, então tudo chega como string.
Qualquer parser de data precisa tratar serial numérico em string.

### Área de transferência em HTTP

`navigator.clipboard` é `undefined` fora de contexto seguro. O site roda em HTTP
interno. Usar sempre `src/lib/copiar.ts`, que tem o fallback por `execCommand` e
devolve se funcionou de verdade. Nunca assumir que copiou.

### IP de origem

O balde de força bruta usa o **último** elemento de `x-forwarded-for`. Os
anteriores são forjáveis pelo cliente. `cf-connecting-ip` não existe nesta
instalação e foi removido.

### `COOKIE_SECURE` não tem padrão

Sem a variável, o serviço não sobe — de propósito. Valor errado quebra o login
**sem deixar rastro**: em HTTP com a flag ligada, o navegador descarta o cookie
e a pessoa volta ao login sem mensagem de erro. Quem publica declara.

---

## Variáveis de ambiente

| Variável | Produção | Local |
| --- | --- | --- |
| `SESSION_SECRET` | 32+ caracteres, definida no serviço | chave própria no `.env` |
| `DADOS_DIR` | `/var/lib/central-online`, obrigatória | não definir (usa `./dados`) |
| `COOKIE_SECURE` | `false` (HTTP interno) | `false` |
| `HOST` | `127.0.0.1` | não definir |
| `PORT` | `8080` | não definir |

`DADOS_DIR` é obrigatória em produção e lança erro sem ela. Em desenvolvimento
cai em `./dados`. Isso existe porque durante dias ninguém soube qual
`central.db` o servidor estava usando.

Trocar `SESSION_SECRET` derruba todas as sessões **e** torna ilegíveis as senhas
guardadas para o "Mostrar senha". O login continua funcionando.

---

## Testar, compilar e publicar

```bash
npm test                          # node --test testes/*.test.ts
npm run dev                       # localhost:3000
npm run build                     # gera .output/
node ferramentas/empacotar.mjs    # gera pacote.zip
```

### O build NUNCA roda no servidor

O servidor não tem RAM para isso — já estourou. O ciclo é:

1. Compilar na máquina de desenvolvimento
2. `node ferramentas/empacotar.mjs` monta o `pacote.zip` (~1,4 MB)
3. Enviar o zip por FileZilla
4. Descompactar no servidor e reiniciar o PM2

O zip leva `.output/`, `ferramentas/` e `OPERACAO.md` na raiz. Não leva
`node_modules` (o `.output/` é autossuficiente) nem `.env` (segredos não viajam
em zip).

### Antes de empacotar

`npm test` tem que passar. Os 11 arquivos em `testes/` cobrem justamente as
regras acima — recorte por perfil, migração, metas, planilhas, moeda, origem.
Teste quebrado é regra violada.

---

## Infraestrutura

- Ubuntu 26.04, `192.168.1.19`, rede interna
- Apache2 como proxy reverso para `127.0.0.1:8080`
- PM2 gerenciando o processo
- App em `/var/www/html/centralonline-main`
- Banco em `/var/lib/central-online/central.db`
- Backups em `/var/backups/central-online`

### Ao ler logs do PM2

`pm2 flush` **sempre antes** do restart, nunca depois. Depois apaga exatamente
as linhas que você queria ler.

### Ao escrever comandos para o usuário

Nunca inventar nome de arquivo. Usar `*` ou pedir Tab completion. Nome chutado
vira erro de shell, e já virou várias vezes.

---

## Pendências conhecidas

- O repositório do GitHub está **público**. Deveria ser privado
- O cron de backup nunca foi agendado
- Corrigir o cabeçalho `Meta Anual Central Picos - Missão` → `Missões` na
  planilha de origem, e então ligar o casamento exato para o Brasil
- Avisar no upload se `Meta Anual Central Picos - Missões` chegar diferente de
  zero, já que a regra de exclusão permanente a esconderia
- Bug menor: filtrar unidade sem linha de saldo mostra "Base de saldo não
  carregada" mesmo com a base carregada
- Dívida de infra com o TI: desfazer `chmod -R 777 /var/www/html`, conta de
  serviço em vez de root, PM2 → systemd, firewall em 22/80/443
