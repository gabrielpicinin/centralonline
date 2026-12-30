/*
 * As regras da visão consolidada — a rede inteira, sem recorte de unidade: o
 * Financeiro, ou o pastor que vê todas as unidades da base. Nenhuma unidade
 * marcada no filtro e todas marcadas são o mesmo caso, e se comportam igual em
 * tudo o que está aqui.
 *
 * Decisões da Central. Valem SÓ nessa visão: com ALGUMAS unidades marcadas no
 * filtro, ou para o pastor que vê só parte da base, tudo volta a ser a soma
 * simples de "Crédito" e "Débito", com todas as unidades do recorte. Ver
 * `ehVisaoConsolidada`, logo abaixo.
 *
 * ---------------------------------------------------------------------------
 * ATENÇÃO: SÃO DUAS LISTAS, E ELAS OLHAM COLUNAS DIFERENTES
 * ---------------------------------------------------------------------------
 *
 * Os nomes se cruzam, e já houve confusão por causa disso:
 *
 *   UNIDADES_FORA_DOS_CARDS olha a coluna "Descrição CR. 1º Nível" — a UNIDADE.
 *   METAS_EM_DEBITO_2       olha a coluna "Meta".
 *
 * "Central Missionária" aparece nas duas, porque existe como unidade e como
 * meta. "Central Social" existe só como UNIDADE; a META que corresponde a ela
 * se chama "Assistência Social". Não existe meta "Central Social" na base —
 * conferido nos 140.776 lançamentos de 2026 —, e por isso ela não está na
 * segunda lista.
 *
 * Fica num arquivo próprio, e puro, para poder ser testado sem desenhar tela
 * nenhuma — ver testes/consolidado.test.ts.
 */

/*
 * Com a extensão `.ts`, ao contrário do resto do projeto — e não tire.
 *
 * Os testes rodam no próprio Node, que executa TypeScript mas não resolve
 * import sem extensão: `from "./parsers"` funciona no Vite e falha no
 * `node --test` com ERR_MODULE_NOT_FOUND. Os outros módulos testados nunca
 * esbarraram nisso porque só importam TIPOS de parsers, e import de tipo é
 * apagado antes de rodar. Este é o primeiro a precisar de uma função de lá.
 * O tsconfig já permite a extensão (allowImportingTsExtensions), e o Vite
 * resolve igual.
 */
import { norm } from "./parsers.ts";
import { BASES, DECLARACOES, type Base } from "./bases.ts";

/*
 * As listas moram em src/lib/bases.ts, declaradas POR BASE, e cada função
 * recebe a base. O Brasil tem as duas regras; Angola começa sem nenhuma — e,
 * com a lista vazia, as funções dizem "não" para tudo, que é exatamente a soma
 * simples. Se um dia Angola precisar de uma regra, ela entra lá, e não aqui.
 */
const chaves = (lista: readonly string[]) => new Set(lista.map((v) => norm(v)));
const porBase = (lista: (b: Base) => readonly string[]) =>
  Object.fromEntries(BASES.map((b) => [b, chaves(lista(b))])) as Record<Base, Set<string>>;

/*
 * As comparações ignoram acento, maiúscula e espaço nas pontas (ver `norm`):
 * uma regra destas não pode deixar de funcionar em silêncio porque a planilha
 * um dia veio com "Central Missionaria" sem acento. Uma falha aqui não daria
 * erro nenhum — só mudaria milhões de reais nos números da rede, e ninguém
 * perceberia.
 */

/* ======================= 0. quando a visão vale ======================= */

/**
 * Se é a visão consolidada: a base INTEIRA, sem recorte de unidade.
 *
 * "Base inteira" é o servidor quem diz (ver `baseInteira` em lerBase): o
 * administrador, ou o pastor que tem TODAS as unidades da base marcadas.
 * Decisão da Central, 09/10, no lugar da anterior ("pastor nunca"): esse
 * pastor vê os mesmos números do Financeiro — Receita e Despesa Total sem
 * Central Missionária e Central Social, o "Débito 2" das duas metas na Seção 4,
 * e o resto. Só os números: o papel dele continua de pastor.
 *
 * NENHUMA UNIDADE MARCADA E TODAS MARCADAS SÃO O MESMO CASO. Marcar as 22 à
 * mão é dizer "a rede inteira" com mais cliques, e o filtro já chama isso de
 * "Todas". Por isso o terceiro parâmetro: quantas unidades a base tem. Sem ele,
 * marcar tudo cairia na soma simples, e os dois caminhos para a mesma tela
 * mostrariam números diferentes.
 *
 * O Dashboard também reduz "tudo marcado" a lista vazia, no `semTudo`, antes de
 * chamar aqui — e os dois mecanismos existem de propósito. O `semTudo` precisa
 * acontecer lá porque é ele que impede o recorte de EXCLUIR as linhas de valor
 * vazio; a contagem aqui é para que esta função esteja certa sozinha, sem
 * depender de quem chama ter lembrado de reduzir. É a mesma razão do recorte de
 * unidades vir da sessão: regra que depende de alguém lembrar é regra que um
 * dia alguém esquece.
 *
 * Com algumas unidades marcadas — sem ser todas —, ou para o pastor que vê
 * parte da base, é a soma simples.
 */
export function ehVisaoConsolidada(
  baseInteira: boolean,
  unidadesFiltradas: readonly string[],
  unidadesDaBase = 0,
): boolean {
  if (!baseInteira) return false;
  if (unidadesFiltradas.length === 0) return true;
  return unidadesDaBase > 0 && unidadesFiltradas.length >= unidadesDaBase;
}

/* ============================ 1. os cards ============================ */

/*
 * Unidades que ficam FORA dos cards de Receita Total e Despesa Total.
 *
 * Nesses cards, a visão consolidada soma "Crédito" e "Débito" — as colunas
 * simples — de todas as unidades MENOS estas. Medido na base de 2026: a
 * Receita Total fica em R$ 55.053.598,50 e a Despesa Total em
 * R$ 48.828.247,08.
 */
const UNIDADES_FORA_DOS_CARDS = porBase((b) => DECLARACOES[b].consolidado.unidadesForaDosCards);

/** Se a UNIDADE fica de fora dos cards de Receita e Despesa Total da rede, nesta base. */
export function ficaForaDoConsolidado(unidade: string, base: Base): boolean {
  return UNIDADES_FORA_DOS_CARDS[base].has(norm(unidade));
}

/**
 * A Receita e a Despesa Total da rede, pela regra dos cards: "Crédito" e
 * "Débito" — as colunas simples — somados sem as unidades de cima.
 *
 * É A ÚNICA DEFINIÇÃO DESSES DOIS NÚMEROS. Antes a conta vivia dentro da
 * varredura da Seção 1, e por isso só a Seção 1 sabia fazê-la. O gráfico da
 * Seção 4 passou a precisar da Receita Total para o denominador do Realizado
 * (ver denominadorDoRealizado, no fim deste arquivo), e repetir a soma lá seria
 * criar uma segunda Receita Total: duas telas exibindo o mesmo nome sobre
 * números diferentes é o pior defeito possível num painel financeiro, porque
 * não quebra nada — só faz todo mundo discutir qual das duas está certa.
 *
 * Recebe as linhas que o chamador quiser somar, e não a base inteira: o recorte
 * é de quem chama. A Seção 1 passa o que os seis filtros do cabeçalho deixaram;
 * o Dashboard passa o recorte de ano, mês e unidade, sem os filtros de detalhe —
 * ver a nota do `receitaTotal` lá.
 *
 * Vale só na visão consolidada. Fora dela os cards voltam à soma simples — e
 * quem faz essa escolha é `totaisDosCards`, logo abaixo. Chame aquela, e não
 * esta, a menos que você precise da regra da rede independentemente da visão.
 */
export function totaisDaRede(
  linhas: Iterable<LinhaDeTotal>,
  base: Base,
): { receita: number; despesa: number } {
  let receita = 0;
  let despesa = 0;
  for (const r of linhas) {
    if (ficaForaDoConsolidado(r.unidade, base)) continue;
    receita += r.credito1;
    despesa += r.debito1;
  }
  return { receita, despesa };
}

/** O que `totaisDaRede` e `totaisDosCards` leem de cada lançamento, e só isso. */
interface LinhaDeTotal {
  unidade: string;
  credito1: number;
  debito1: number;
}

/**
 * O que os cards de Receita e Despesa Total mostram — EM QUALQUER VISÃO.
 *
 * Na consolidada, `totaisDaRede` acima: sem as duas unidades. Fora dela, a soma
 * simples, com todas as unidades do recorte — inclusive as duas, se forem elas
 * as marcadas. A exclusão é uma regra da REDE; ela não faz sentido quando
 * alguém abre a Central Missionária para olhar justamente a Central
 * Missionária, e aplicá-la ali mostraria R$ 0,00 numa unidade que arrecadou
 * milhões.
 *
 * Nasceu quando a Seção 4 passou a precisar da Receita Total fora do Total
 * Geral também, para a aba de comparativo do tooltip. Antes a escolha entre as
 * duas somas morava solta na Seção 1, e quem a copiasse erraria exatamente
 * nesse caso. Agora é uma pergunta com uma resposta só, no mesmo lugar das
 * outras regras da visão.
 */
export function totaisDosCards(
  linhas: Iterable<LinhaDeTotal>,
  base: Base,
  visaoConsolidada: boolean,
): { receita: number; despesa: number } {
  if (visaoConsolidada) return totaisDaRede(linhas, base);
  let receita = 0;
  let despesa = 0;
  for (const r of linhas) {
    receita += r.credito1;
    despesa += r.debito1;
  }
  return { receita, despesa };
}

/* ======================= 2. o gráfico de metas ======================= */

/*
 * Metas cujo Realizado lê "Débito 2" em vez de "Débito" na Seção 4.
 *
 * Todas as outras metas leem "Débito". São justamente estas as duas únicas
 * metas em que as duas colunas diferem de forma relevante: "Débito 2" tira
 * delas os repasses que as unidades fazem aos fundos centrais, que na visão da
 * rede é dinheiro circulando dentro da própria Central. Medido em 2026:
 * Central Missionária vai de R$ 13,58 mi em "Débito" para R$ 7,25 mi em
 * "Débito 2"; Assistência Social, de R$ 6,27 mi para R$ 2,55 mi. Nas demais,
 * as colunas são iguais — por isso o gráfico resultante é o mesmo que já era
 * desenhado com "Débito 2" em tudo, só que agora pela regra que a Central
 * descreveu.
 *
 * Isto NÃO vale fora da visão consolidada, e a razão é grave: para uma unidade
 * sozinha, "Débito 2" zera essas metas. A Central Contagem mandou 13,3% das
 * despesas para a Central Missionária; em "Débito 2" isso vira 0,0%, como se
 * ela não tivesse contribuído com nada.
 */
const METAS_EM_DEBITO_2 = porBase((b) => DECLARACOES[b].consolidado.metasEmDebito2);

/** Se a META lê "Débito 2" no gráfico de metas da rede, nesta base. */
export function metaUsaDebito2(meta: string, base: Base): boolean {
  return METAS_EM_DEBITO_2[base].has(norm(meta));
}

/* ============ 3. o título e a coluna de Meta do mesmo gráfico ============ */

/**
 * O que o gráfico da Seção 4 mostra em cada visão.
 *
 * Decisão da Central, 19/11: só o Total Geral — a visão consolidada — é o
 * "Acompanhamento de Metas", com tudo o que é meta, exatamente como sempre foi:
 * a coluna azul de Meta ao lado do Realizado, o resumo "Meta de economia /
 * Realizado" no canto, e o traço da meta nas réguas do tooltip. Em qualquer
 * outra visão — unidades filtradas, ou o pastor que vê só parte da base —, o
 * gráfico se chama "Monitoramento de Despesas" e não tem meta nenhuma: só a
 * coluna de Realizado.
 *
 * `tituloDaAba` é o cabeçalho da aba de comparativo do tooltip, a das duas
 * réguas, que aparece nas colunas de Pastores e Obreiros e de Pessoal. Ela
 * mostra sempre as mesmas duas leituras — sobre a Receita Total e sobre Dízimos
 * e Ofertas —, e uma delas é, por construção, o próprio número da barra: a
 * barra divide por um dos dois (ver denominadorDoRealizado). Então o título
 * nomeia O OUTRO, que é o que a aba de fato acrescenta à tela. No Total Geral a
 * barra já é sobre a receita, e a aba traz os dízimos; fora dele é o contrário.
 * Decisão da Central, 30/12.
 *
 * Fica aqui, junto da regra do "Débito 2", porque as três respondem à mesma
 * pergunta — é ou não é o Total Geral? — pelo mesmo `ehVisaoConsolidada`.
 */
export function graficoDeMetas(visaoConsolidada: boolean): {
  titulo: string;
  comMeta: boolean;
  tituloDaAba: string;
} {
  /*
   * Derivado de denominadorDoRealizado, e não escrito à mão, para que o título
   * não possa discordar da conta: se um dia a barra trocar de denominador, a
   * aba passa a anunciar o outro sozinha. Um rótulo errado aqui não quebra
   * nada — só faz a tela mentir sobre qual número ela está mostrando.
   */
  const outraBase =
    denominadorDoRealizado(visaoConsolidada) === "receita" ? "Dízimos e Ofertas" : "Receita Total";
  const tituloDaAba = `Comparativo considerando ${outraBase}`;
  return visaoConsolidada
    ? { titulo: "Acompanhamento de Metas", comMeta: true, tituloDaAba }
    : { titulo: "Monitoramento de Despesas", comMeta: false, tituloDaAba };
}

/* ========= 4. o denominador do Realizado do mesmo gráfico ========= */

/**
 * Sobre o que as colunas de Realizado da Seção 4 são calculadas.
 *
 * Decisão da Central, 30/12: o Realizado passa a ser medido contra o que
 * ENTROU, nas duas visões. No Total Geral é a RECEITA TOTAL da rede — o mesmo
 * número do card da Seção 1, pela mesma `totaisDaRede` acima. Em qualquer outra
 * visão é a arrecadação de DÍZIMOS E OFERTAS do recorte, que é o que a unidade
 * tem de seu.
 *
 * POR QUE DEIXOU DE SER A DESPESA, que é o que era até aqui. As metas de
 * aplicação não somam 100%: somam 83% (ver `alvos` e `grupos` em bases.ts), e os
 * 17% que faltam são a "Meta de economia" que o próprio gráfico exibe no canto.
 * Uma meta de economia de 17% só existe medida contra o que entra — não se
 * economiza 17% daquilo que já se gastou. Dividindo pela despesa, a soma das
 * barras era ~100% por construção, porque o numerador de cada barra é uma parte
 * do próprio denominador; o "Realizado" do canto, que é `100 - essa soma`, ficava
 * preso em ~0,0% em qualquer base, em qualquer ano, fizesse a rede o que
 * fizesse. Era o único número da tela incapaz de dizer alguma coisa. Medido
 * sobre a Receita Total de 2026 — R$ 47,47 mi de despesa do gráfico sobre
 * R$ 55.053.598,50 de receita — o canto passa a ler 13,8% de economia
 * realizada, ao lado dos 17% de meta. Dois números comparáveis.
 *
 * Consequências que a tela mostra e não são defeito:
 *
 *   Cada barra fica MENOR do que era, na mesma proporção (86,2% do que era, em
 *   2026), porque o denominador cresceu. Uma meta de 12% atingida à risca não
 *   desenha mais 12%: desenha a fatia dela na receita. A coluna de Meta, azul,
 *   continua sendo a meta declarada — e o que a distância entre as duas barras
 *   passa a mostrar é a economia, que é justamente o que a Central acompanha.
 *
 *   Fora do Total Geral, o Realizado pode passar de 100%: é a unidade que
 *   gastou mais do que arrecadou, e é esse o caso que essa visão existe para
 *   expor.
 *
 * Fica junto das outras duas regras porque responde à mesma pergunta — é ou não
 * é o Total Geral? — pelo mesmo `ehVisaoConsolidada`. E anda junto do título:
 * "Acompanhamento de Metas" com a Receita Total, "Monitoramento de Despesas"
 * com Dízimos e Ofertas. Nunca mais a despesa, em nenhuma das duas.
 */
export function denominadorDoRealizado(visaoConsolidada: boolean): "receita" | "dizimos" {
  return visaoConsolidada ? "receita" : "dizimos";
}
