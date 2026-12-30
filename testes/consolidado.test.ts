/*
 * As regras da visão consolidada: quando ela vale, quais UNIDADES saem dos
 * cards e quanto sobra neles, quais METAS leem "Débito 2" no gráfico da Seção
 * 4, e o que esse gráfico mostra e sobre o que ele divide em cada visão.
 *
 * O ponto frágil desta regra é o NOME. Ela compara texto vindo de planilha, e
 * uma comparação que falha não dá erro nenhum: a unidade simplesmente volta a
 * ser somada, o total da rede sobe milhões, e ninguém percebe. Estes testes
 * fixam o que precisa casar — e, tão importante quanto, o que NÃO pode casar.
 *
 * Roda com `node --test`, sem framework e sem dependência, igual aos outros.
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  denominadorDoRealizado,
  ehVisaoConsolidada,
  ficaForaDoConsolidado,
  graficoDeMetas,
  metaUsaDebito2,
  totaisDaRede,
  totaisDosCards,
} from "../src/lib/consolidado.ts";

/** Uma linha de lançamento com só o que `totaisDaRede` lê. */
const linha = (unidade: string, credito1: number, debito1: number) => ({
  unidade,
  credito1,
  debito1,
});

test("as duas unidades pedidas ficam de fora", () => {
  assert.equal(ficaForaDoConsolidado("Central Missionária", "brasil"), true);
  assert.equal(ficaForaDoConsolidado("Central Social", "brasil"), true);
});

test("variações de grafia da planilha continuam de fora", () => {
  /*
   * Sem acento, em minúscula, com espaço sobrando: tudo isso aparece em
   * planilha exportada à mão. Se qualquer uma dessas voltasse a ser somada, a
   * Despesa Total da rede subiria em até R$ 6 milhões sem aviso.
   */
  assert.equal(ficaForaDoConsolidado("Central Missionaria", "brasil"), true);
  assert.equal(ficaForaDoConsolidado("central missionária", "brasil"), true);
  assert.equal(ficaForaDoConsolidado("  Central Social  ", "brasil"), true);
  assert.equal(ficaForaDoConsolidado("CENTRAL SOCIAL", "brasil"), true);
});

test("unidades de nome parecido NÃO ficam de fora", () => {
  /*
   * O contrário importa tanto quanto: uma regra frouxa demais tiraria da conta
   * unidades que a Central não pediu. "Central Picos - Missões" tem "Missões"
   * no nome e é outra unidade, com os próprios 253 lançamentos.
   */
  assert.equal(ficaForaDoConsolidado("Central Picos - Missões", "brasil"), false);
  assert.equal(ficaForaDoConsolidado("Central Missionária Norte", "brasil"), false);
  assert.equal(ficaForaDoConsolidado("Assistência Social", "brasil"), false);
});

test("as demais unidades continuam somadas", () => {
  for (const u of ["Central Sede", "Central Contagem", "Central Luxemburgo", "Colégio Central"]) {
    assert.equal(
      ficaForaDoConsolidado(u, "brasil"),
      false,
      `${u} saiu da conta sem ter sido pedida`,
    );
  }
});

test("unidade vazia não é tirada nem derruba", () => {
  assert.equal(ficaForaDoConsolidado("", "brasil"), false);
});

/* ============ a Receita e a Despesa Total, numa definição só ============ */

test("totaisDaRede soma Crédito e Débito sem as duas unidades", () => {
  const { receita, despesa } = totaisDaRede(
    [
      linha("Central Contagem", 5000, 3000),
      linha("Central Missionária", 2000, 1500),
      linha("Central Social", 700, 400),
      linha("Central Picos", 1000, 600),
    ],
    "brasil",
  );
  assert.equal(receita, 6000);
  assert.equal(despesa, 3600);
});

test("a exclusão de totaisDaRede é a mesma de ficaForaDoConsolidado, grafia inclusive", () => {
  /*
   * Não é só elegância: é o que impede a soma de ter uma segunda lista. Se esta
   * função um dia comparasse nome por conta própria, "Central Missionaria" sem
   * acento voltaria a entrar na receita da rede sem quebrar nada.
   */
  const { receita } = totaisDaRede(
    [linha("  central missionaria  ", 2000, 1500), linha("CENTRAL SOCIAL", 700, 400)],
    "brasil",
  );
  assert.equal(receita, 0);
});

test("em Angola nada sai: a lista de lá está vazia", () => {
  const { receita, despesa } = totaisDaRede(
    [linha("Central Missionária", 2000, 1500), linha("Sede", 1000, 600)],
    "angola",
  );
  assert.equal(receita, 3000);
  assert.equal(despesa, 2100);
});

test("sem linha nenhuma, zero — e não NaN", () => {
  // O gráfico divide por este número; um NaN aqui apagaria as barras em silêncio.
  assert.deepEqual(totaisDaRede([], "brasil"), { receita: 0, despesa: 0 });
});

const RECORTE = [
  linha("Central Contagem", 5000, 3000),
  linha("Central Missionária", 2000, 1500),
  linha("Central Social", 700, 400),
];

test("os cards na visão consolidada: sem as duas unidades", () => {
  assert.deepEqual(totaisDosCards(RECORTE, "brasil", true), { receita: 5000, despesa: 3000 });
});

test("os cards fora dela: soma simples, com as duas unidades dentro", () => {
  assert.deepEqual(totaisDosCards(RECORTE, "brasil", false), { receita: 7700, despesa: 4900 });
});

test("filtrando a Central Missionária sozinha, o card mostra o que ela arrecadou", () => {
  /*
   * É o caso que fez esta função existir. A exclusão é uma regra da REDE: ela
   * esconde a Central Missionária do total da Central, não da própria Central
   * Missionária. Aplicada a um recorte de uma unidade só, devolveria R$ 0,00
   * para quem arrecadou R$ 2.000 — e a aba de comparativo da Seção 4, que desde
   * 30/12 mostra a receita FORA do Total Geral também, desenharia 0% ao lado do
   * card mostrando o valor cheio.
   */
  const so = [linha("Central Missionária", 2000, 1500)];
  assert.deepEqual(totaisDosCards(so, "brasil", false), { receita: 2000, despesa: 1500 });
  // E a regra da rede, aplicada ao mesmo recorte, é o que NÃO se quer aqui:
  assert.deepEqual(totaisDaRede(so, "brasil"), { receita: 0, despesa: 0 });
});

test("na visão consolidada, os cards são exatamente totaisDaRede", () => {
  // Uma definição só: se as duas divergirem, é porque alguém reescreveu a soma.
  assert.deepEqual(totaisDosCards(RECORTE, "brasil", true), totaisDaRede(RECORTE, "brasil"));
});

/* ======================= metas em Débito 2 (Seção 4) ======================= */

test("as duas metas pedidas leem Débito 2", () => {
  assert.equal(metaUsaDebito2("Central Missionária", "brasil"), true);
  assert.equal(metaUsaDebito2("Assistência Social", "brasil"), true);
});

test("variações de grafia da meta continuam lendo Débito 2", () => {
  assert.equal(metaUsaDebito2("central missionaria", "brasil"), true);
  assert.equal(metaUsaDebito2("  Assistencia Social ", "brasil"), true);
  assert.equal(metaUsaDebito2("ASSISTÊNCIA SOCIAL", "brasil"), true);
});

test('"Central Social" é UNIDADE, não meta — não aciona o Débito 2', () => {
  /*
   * A decisão que este teste fixa: o pedido falava em "Central Social" no
   * gráfico de metas, mas não existe meta com esse nome — conferido na base
   * inteira de 2026. A meta que corresponde à unidade Central Social é
   * "Assistência Social", e foi ela que a Central escolheu. Se alguém
   * "corrigir" a lista acrescentando "Central Social", este teste avisa que
   * isso não muda nada no gráfico e mistura as duas listas.
   */
  assert.equal(metaUsaDebito2("Central Social", "brasil"), false);
});

test("as demais metas continuam lendo Débito", () => {
  for (const m of [
    "Custeio",
    "Pessoal",
    "Pastores e Obreiros",
    "Investimentos Central",
    "Células",
    "",
  ]) {
    assert.equal(
      metaUsaDebito2(m, "brasil"),
      false,
      `a meta "${m}" passou a ler Débito 2 sem ter sido pedida`,
    );
  }
});

test("as duas listas são independentes", () => {
  /*
   * "Central Social" sai dos cards como UNIDADE, e não aciona nada como META.
   * "Assistência Social" aciona o Débito 2 como META, e não sai dos cards como
   * UNIDADE. Misturar as duas listas foi exatamente a confusão que já houve.
   */
  assert.equal(ficaForaDoConsolidado("Central Social", "brasil"), true);
  assert.equal(metaUsaDebito2("Central Social", "brasil"), false);
  assert.equal(ficaForaDoConsolidado("Assistência Social", "brasil"), false);
  assert.equal(metaUsaDebito2("Assistência Social", "brasil"), true);
});

test("Angola começa sem regra nenhuma — os mesmos nomes não acionam nada lá", () => {
  /*
   * As regras são declaradas por base (src/lib/bases.ts). Uma unidade ou meta
   * de Angola que um dia tenha o mesmo nome de uma do Brasil não pode herdar a
   * regra de lá: a consolidação de um país não vale para o outro.
   */
  for (const nome of ["Central Missionária", "Central Social", "Assistência Social"]) {
    assert.equal(ficaForaDoConsolidado(nome, "angola"), false, `${nome} saiu dos cards em Angola`);
    assert.equal(metaUsaDebito2(nome, "angola"), false, `${nome} leu Débito 2 em Angola`);
  }
});

/* ========== quando a visão vale: todas marcadas = nenhuma marcada ========== */

/** As 22 do Brasil, como o filtro as entrega quando alguém clica em "Todas". */
const AS_22 = Array.from({ length: 22 }, (_, i) => `Central ${i + 1}`);

test("nenhuma unidade marcada é a visão consolidada", () => {
  assert.equal(ehVisaoConsolidada(true, [], 22), true);
});

test("TODAS as unidades marcadas à mão é a MESMA visão consolidada", () => {
  /*
   * São dois caminhos para a mesma tela: não tocar no filtro, ou abrir e marcar
   * as 22. Quem marca à mão está dizendo "a rede inteira" com mais cliques — o
   * próprio botão do filtro chama isso de "Todas". Antes, só o primeiro caminho
   * dava a visão consolidada, e o segundo caía na soma simples: os cards
   * trocavam de número, o gráfico trocava de título e perdia a coluna de Meta, e
   * nada explicava por quê.
   */
  assert.equal(ehVisaoConsolidada(true, AS_22, 22), true);
  assert.equal(ehVisaoConsolidada(true, AS_22, 22), ehVisaoConsolidada(true, [], 22));
});

test("os dois caminhos dão a MESMA tela — título, meta e denominador", () => {
  /*
   * O que importa não é o booleano: é tudo o que pende dele. Se um dia alguém
   * ligar a visão por outro critério e esquecer de um destes, os dois caminhos
   * passam a mostrar telas diferentes para o mesmo recorte.
   */
  const semFiltro = ehVisaoConsolidada(true, [], 22);
  const todasMarcadas = ehVisaoConsolidada(true, AS_22, 22);
  assert.deepEqual(graficoDeMetas(todasMarcadas), graficoDeMetas(semFiltro));
  assert.equal(denominadorDoRealizado(todasMarcadas), denominadorDoRealizado(semFiltro));
  assert.equal(metaUsaDebito2("Central Missionária", "brasil"), true);
});

test("faltando UMA, volta a ser recorte", () => {
  // O limite da regra: 21 das 22 é um recorte de unidades como qualquer outro.
  assert.equal(ehVisaoConsolidada(true, AS_22.slice(0, 21), 22), false);
  assert.equal(ehVisaoConsolidada(true, ["Central Contagem"], 22), false);
});

test("quem não vê a base inteira não chega à visão consolidada por marcar tudo", () => {
  /*
   * O pastor de 3 unidades marcando as 3: é a base INTEIRA dele, não a da rede,
   * e `baseInteira` é o servidor quem diz (ver lerBase). Se isto cedesse, ele
   * veria os cards da rede sobre as próprias 3 unidades — o número de três
   * igrejas passando por número da Central.
   */
  assert.equal(ehVisaoConsolidada(false, ["A", "B", "C"], 3), false);
  assert.equal(ehVisaoConsolidada(false, [], 3), false);
});

test("sem saber quantas a base tem, marcar unidades nunca é a visão consolidada", () => {
  /*
   * O terceiro parâmetro é opcional porque nem todo chamador tem a contagem à
   * mão. Sem ela, a função fica como era: lista vazia é consolidada, qualquer
   * marcação é recorte. Errar para o lado do recorte é o lado seguro — mostra
   * a soma simples, nunca os números da rede para quem não os deveria ver.
   */
  assert.equal(ehVisaoConsolidada(true, AS_22), false);
  assert.equal(ehVisaoConsolidada(true, []), true);
  assert.equal(ehVisaoConsolidada(true, AS_22, 0), false);
});

/* --------------- o título e a coluna de Meta do gráfico da Seção 4 */

test("Total Geral: o gráfico é o “Acompanhamento de Metas”, com a coluna de Meta", () => {
  const comMeta = {
    titulo: "Acompanhamento de Metas",
    comMeta: true,
    tituloDaAba: "Comparativo considerando Dízimos e Ofertas",
  };
  // O Financeiro, ou o pastor com todas as unidades — sem filtro de unidade.
  assert.deepEqual(graficoDeMetas(ehVisaoConsolidada(true, [])), comMeta);
  // E pelo outro caminho: as 22 marcadas à mão.
  assert.deepEqual(graficoDeMetas(ehVisaoConsolidada(true, AS_22, 22)), comMeta);
});

test("fora do Total Geral: “Monitoramento de Despesas”, só a coluna de Realizado", () => {
  const soRealizado = {
    titulo: "Monitoramento de Despesas",
    comMeta: false,
    tituloDaAba: "Comparativo considerando Receita Total",
  };
  // Com unidades filtradas — inclusive para o Financeiro.
  assert.deepEqual(graficoDeMetas(ehVisaoConsolidada(true, ["Central Contagem"])), soRealizado);
  // O pastor que vê só parte da base, mesmo sem filtro nenhum.
  assert.deepEqual(graficoDeMetas(ehVisaoConsolidada(false, [])), soRealizado);
});

/* --------------- o cabeçalho da aba de comparativo do tooltip */

test("a aba nomeia a base que a barra NÃO usa", () => {
  /*
   * É a razão de a aba existir: as duas réguas são sempre as mesmas, e uma
   * delas repete o número da barra. O cabeçalho anuncia a outra — a leitura que
   * a aba acrescenta. Se um dia ele anunciasse a própria base da barra, a aba
   * passaria a prometer um comparativo e entregar o mesmo número duas vezes.
   */
  for (const [baseInteira, filtro, total] of [
    [true, [], 22],
    [true, AS_22, 22],
    [true, ["Central Contagem"], 22],
    [false, [], 3],
    [false, ["Central Alphaville"], 3],
  ] as const) {
    const visao = ehVisaoConsolidada(baseInteira, filtro, total);
    const { tituloDaAba } = graficoDeMetas(visao);
    const daBarra =
      denominadorDoRealizado(visao) === "receita" ? "Receita Total" : "Dízimos e Ofertas";
    const aOutra =
      denominadorDoRealizado(visao) === "receita" ? "Dízimos e Ofertas" : "Receita Total";
    assert.equal(tituloDaAba, `Comparativo considerando ${aOutra}`);
    assert.ok(
      !tituloDaAba.includes(daBarra),
      `a aba anunciou a base da própria barra: ${tituloDaAba}`,
    );
  }
});

test("os dois cabeçalhos são exatamente estes", () => {
  // Texto que vai para a tela: fixado para não mudar sem alguém querer.
  assert.equal(graficoDeMetas(true).tituloDaAba, "Comparativo considerando Dízimos e Ofertas");
  assert.equal(graficoDeMetas(false).tituloDaAba, "Comparativo considerando Receita Total");
});

/* --------------- o denominador do Realizado do mesmo gráfico */

test("Total Geral: o Realizado é medido sobre a Receita Total", () => {
  /*
   * E não sobre a despesa, que é o que era até 30/12. As metas de aplicação
   * somam 83%, e os 17% que faltam são a "Meta de economia" que o gráfico
   * exibe: economia só se mede contra o que entra. Dividindo pela despesa, a
   * soma das barras era ~100% por construção e o "Realizado" daquele resumo
   * ficava preso em ~0,0%.
   */
  assert.equal(denominadorDoRealizado(ehVisaoConsolidada(true, [])), "receita");
  // Pelos dois caminhos: as 22 marcadas à mão dão o mesmo denominador.
  assert.equal(denominadorDoRealizado(ehVisaoConsolidada(true, AS_22, 22)), "receita");
});

test("fora do Total Geral: o Realizado é medido sobre Dízimos e Ofertas", () => {
  // Com algumas unidades filtradas — inclusive para o Financeiro.
  assert.equal(denominadorDoRealizado(ehVisaoConsolidada(true, ["Central Contagem"])), "dizimos");
  // O pastor que vê só parte da base, mesmo sem filtro nenhum.
  assert.equal(denominadorDoRealizado(ehVisaoConsolidada(false, [])), "dizimos");
  // Uma unidade só, que é o caso que motivou a mudança.
  assert.equal(
    denominadorDoRealizado(ehVisaoConsolidada(false, ["Central Alphaville"])),
    "dizimos",
  );
});

test("a despesa não é denominador de visão nenhuma", () => {
  /*
   * Era, nas duas, e deixou de ser nas duas. Isto existe para que uma volta
   * atrás seja deliberada: nenhuma combinação de visão pode devolver "despesa"
   * de novo sem que este teste caia junto.
   */
  for (const [baseInteira, filtro, total] of [
    [true, [], 22],
    [true, AS_22, 22],
    [true, ["Central Contagem"], 22],
    [false, [], 3],
    [false, ["Central Alphaville"], 3],
  ] as const) {
    const visao = ehVisaoConsolidada(baseInteira, filtro, total);
    assert.notEqual(denominadorDoRealizado(visao), "despesa");
  }
});

test("o denominador acompanha o título: coluna de Meta anda com a Receita Total", () => {
  /*
   * As duas regras saem do mesmo `ehVisaoConsolidada`, e é isso que as mantém
   * coerentes. Se um dia uma delas mudar de critério sem a outra, o gráfico
   * passa a desenhar a coluna de Meta ao lado de um Realizado que não divide
   * pelo mesmo número — e nada quebraria para avisar.
   *
   * "Acompanhamento de Metas" anda com a Receita Total; "Monitoramento de
   * Despesas", com Dízimos e Ofertas. As 22 marcadas à mão entram na lista
   * justamente porque são o caminho que antes caía do lado errado.
   */
  for (const [baseInteira, filtro, total] of [
    [true, [], 22],
    [true, AS_22, 22],
    [true, ["Central Contagem"], 22],
    [false, [], 3],
    [false, ["Central Alphaville"], 3],
  ] as const) {
    const visao = ehVisaoConsolidada(baseInteira, filtro, total);
    const { comMeta } = graficoDeMetas(visao);
    assert.equal(
      denominadorDoRealizado(visao) === "receita",
      comMeta,
      `comMeta=${comMeta} com denominador ${denominadorDoRealizado(visao)}`,
    );
  }
});
