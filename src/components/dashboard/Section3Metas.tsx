import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LabelList,
  Legend,
} from "recharts";
import { motion } from "framer-motion";
import { norm, type FinancialRow } from "@/lib/parsers";
import { denominadorDoRealizado, graficoDeMetas, metaUsaDebito2 } from "@/lib/consolidado";
import { useBaseAtiva } from "@/lib/baseAtiva";
import { useAnimarGraficos } from "./secaoAtiva";

interface Props {
  /** Base já recortada pelos filtros universais do cabeçalho. */
  financial: FinancialRow[];
  /**
   * A Receita Total do mesmo recorte — exatamente o número do card da Seção 1,
   * da mesma `totaisDosCards`, com ou sem as duas unidades conforme a visão. É
   * o denominador das colunas de Realizado no Total Geral (ver
   * denominadorDoRealizado) e de uma das duas réguas da aba de comparativo, em
   * TODAS as visões.
   */
  receitaTotal: number;
  /**
   * Total de Dízimos e Ofertas do mesmo período e unidade, lido da coluna
   * "Crédito". Denominador da outra régua da aba de comparativo e, fora do
   * Total Geral, das próprias colunas de Realizado — ver
   * denominadorDoRealizado.
   *
   * Os dois vêm prontos do Dashboard, e não são calculados aqui, porque
   * precisam escapar dos filtros de Meta, Projeto e Natureza do cabeçalho —
   * `financial` já veio com eles aplicados. A razão está na nota lá, e é a que
   * mantém o gráfico de pé quando alguém filtra uma meta.
   */
  dizimosOfertas: number;
  /**
   * Se é o Total Geral: a rede inteira, sem filtro de unidade — o Financeiro,
   * ou o pastor que vê todas as unidades. Nessa visão, as metas de
   * METAS_EM_DEBITO_2 (src/lib/consolidado.ts) leem "Débito 2" e todas as
   * outras leem "Débito"; fora dela, tudo lê "Débito". E só nela o gráfico tem
   * a coluna de Meta e o título "Acompanhamento de Metas" — ver graficoDeMetas.
   *
   * As unidades que os cards deixam de fora continuam somadas neste gráfico —
   * a regra dele é própria, e é por meta, não por unidade. Ver a nota no
   * Dashboard.
   */
  visaoConsolidada: boolean;
}

/*
 * As metas percentuais e os grupos de naturezas moram em src/lib/bases.ts,
 * declarados por base: hoje são os mesmos no Brasil e em Angola, mas podem
 * divergir sem mexer neste componente. Aqui só se lê a declaração da base
 * aberta (ver useBaseAtiva).
 */

/*
 * Colunas que ganham a aba de comparativo no tooltip — a das duas réguas.
 *
 * Só estas duas por escolha do financeiro: são as que ele acompanha contra a
 * arrecadação, e não contra o gasto total. Nenhuma delas é coluna agrupada,
 * então a aba nunca disputa espaço com a de "Composição" — uma coluna mostra
 * uma ou outra, nunca as duas.
 *
 * O nome da constante lembra o cabeçalho antigo da aba, "Relação entre Dízimos
 * e Ofertas". O cabeçalho é outro desde 30/12 e passou a depender da visão (ver
 * tituloDaAba em graficoDeMetas); a lista de colunas é a mesma de sempre.
 */
const RELACAO_DIZIMOS = new Set(["Pastores e Obreiros", "Pessoal"].map(norm));

/* Cor das colunas de Meta no gráfico. Separa a Meta do laranja do Realizado
   por matiz, e não só por tom — o que sobrevive a uma impressão em preto e
   branco e a quem enxerga cor de forma diferente. */
const AZUL_META = "#2E9BC7";

/* O traço da meta nas réguas do tooltip NÃO usa a cor das colunas, e isso é
   deliberado: um traço laranja sobre régua laranja desapareceria justamente
   quando o realizado passa da meta — o caso que mais importa enxergar. Fica no
   azul claro da paleta, que contrasta com o laranja das duas réguas sem brigar
   com o azul da coluna de Meta. */
const TRACO_META = "#84CDDF";
/* O laranja do "Realizado". As duas réguas da aba de comparativo usam este
   mesmo tom, e de propósito: elas são o MESMO realizado, a mesma quantia em
   reais, medida contra duas bases diferentes. Cores distintas sugeriam duas
   grandezas, e a leitura que a aba pede é a oposta — o que muda de uma régua
   para a outra é só o denominador. (A de dízimos já foi azul, o mesmo da Seção
   1; decisão da Central, 30/12.) */
const ORANGE = "#e76f51";
/* Tons do laranja do "Realizado": a barra de um grupo repartida entre as partes.
   Só um grupo é exibido por vez, então a mesma escala serve para todos. */
const TONS_GRUPO = ["#e76f51", "#f0a58f", "#f8d3c6"];

/** Uma natureza dentro do grupo que a absorveu. */
interface ParteDoGrupo {
  name: string;
  realizado: number;
  abs: number;
  /** Peso dentro do grupo — é o que a barra repartida do tooltip desenha. */
  fatia: number;
  cor: string;
}

const MultiLineTick = (props: any) => {
  const { x, y, payload } = props;
  const text: string = payload.value ?? "";
  const words = text.split(" ");
  let lines: string[] = [text];
  if (text.length > 12 && words.length > 1) {
    const mid = Math.ceil(words.length / 2);
    lines = [words.slice(0, mid).join(" "), words.slice(mid).join(" ")];
  }
  return (
    <g transform={`translate(${x},${y + 10})`}>
      {lines.map((ln, i) => (
        <text key={i} x={0} y={i * 15} textAnchor="middle" fontSize={13} fill="#E7ECF3">
          {ln}
        </text>
      ))}
    </g>
  );
};

export function Section3Metas({
  financial,
  receitaTotal,
  dizimosOfertas,
  visaoConsolidada,
}: Props) {
  const { base, declaracao, moeda } = useBaseAtiva();
  const { alvos, grupos } = declaracao.metasDeAplicacao;
  /*
   * Título e meta: o "Acompanhamento de Metas", com tudo o que é meta, só no
   * Total Geral; fora dele, "Monitoramento de Despesas", sem meta nenhuma. São
   * três lugares, e os três obedecem a `comMeta`: a coluna azul (a legenda e a
   * linha da Meta no tooltip vêm dela, e somem com ela), o resumo "Meta de
   * economia" no canto, e o traço da meta nas réguas da aba de comparativo.
   *
   * O `tituloDaAba` é o cabeçalho dessa aba, e também troca com a visão: ele
   * nomeia a base que a aba ACRESCENTA, que é sempre a que a barra não usa.
   * Ver graficoDeMetas em src/lib/consolidado.ts.
   */
  const { titulo, comMeta, tituloDaAba } = graficoDeMetas(visaoConsolidada);
  /** Naturezas absorvidas por algum grupo — saem do eixo como colunas próprias. */
  const partesAgrupadas = useMemo(
    () => new Set(grupos.flatMap((g) => g.partes).map(norm)),
    [grupos],
  );
  const grupoChamado = useCallback(
    (nome: string) => grupos.find((g) => norm(g.nome) === norm(nome)),
    [grupos],
  );

  /*
   * A coluna que o Realizado lê, num ponto só — e ela depende da META de cada
   * lançamento: na visão consolidada, as metas de METAS_EM_DEBITO_2 leem
   * "Débito 2" e as outras leem "Débito"; fora dela, tudo lê "Débito".
   *
   * Todas as somas deste gráfico passam por aqui: as barras, o total que vira
   * denominador, e o painel de lançamentos que aparece ao passar o mouse. Se
   * uma delas lesse outra coluna, o painel de uma barra somaria um total
   * diferente da própria barra.
   */
  const valorDe = useCallback(
    (r: FinancialRow) => (visaoConsolidada && metaUsaDebito2(r.meta, base) ? r.debito : r.debito1),
    [visaoConsolidada, base],
  );

  // Unidade e mês já vieram aplicados do cabeçalho; resta o recorte da seção.
  const filtered = useMemo(() => financial.filter((r) => valorDe(r) > 0), [financial, valorDe]);
  // Miniatura na trilha não anima: ver nota em secaoAtiva.tsx.
  const animarGraficos = useAnimarGraficos();

  /*
   * Total, somas por meta e grafia de cada nome numa varredura só. Eram três
   * percursos sobre a mesma lista, dois deles normalizando a coluna Meta linha
   * a linha para chegar exatamente à mesma chave.
   */
  const { totalDebito, sumByMeta, displayName } = useMemo(() => {
    let total = 0;
    const somas = new Map<string, number>();
    const nomes = new Map<string, string>();
    for (const r of filtered) {
      total += valorDe(r);
      const k = norm(r.meta);
      if (!k) continue;
      somas.set(k, (somas.get(k) ?? 0) + valorDe(r));
      if (!nomes.has(k)) nomes.set(k, r.meta);
    }
    return { totalDebito: total, sumByMeta: somas, displayName: nomes };
  }, [filtered, valorDe]);

  /*
   * O denominador das colunas de Realizado: o que ENTROU no período. A Receita
   * Total da rede no Total Geral, a arrecadação de dízimos e ofertas em
   * qualquer outra visão. Nunca a despesa, em nenhuma das duas — por quê está
   * em denominadorDoRealizado, em src/lib/consolidado.ts, onde a regra mora
   * junto das outras da seção e é testada. Aqui só se escolhe o número que ela
   * nomeia.
   *
   * O `totalDebito` acima continua existindo, e continua sendo a soma das
   * barras: é o numerador, não o denominador. Depois de 30/12 ele não é
   * denominador de nada na tela — nem da barra, nem das réguas da aba.
   *
   * Vale só para as COLUNAS. A aba de comparativo tem as duas leituras
   * próprias, cada uma no seu denominador — ver relacaoDizimos.
   */
  const baseDoRealizado =
    denominadorDoRealizado(visaoConsolidada) === "receita" ? receitaTotal : dizimosOfertas;

  /*
   * Como o denominador se chama na tela, para os rótulos que o nomeiam — hoje o
   * rodapé da aba "Composição". Sai da MESMA chamada que escolhe o número, e não
   * de um `visaoConsolidada ?` escrito à parte: rótulo e conta têm de virar
   * juntos, senão a tela passa a dizer uma base e desenhar outra.
   */
  const rotuloDaBase =
    denominadorDoRealizado(visaoConsolidada) === "receita" ? "da receita total" : "dos dízimos";

  const data = useMemo(() => {
    // Cópia: as metas fixas entram só nesta conta, sem sujar o Map memoizado.
    const nomes = new Map(displayName);
    for (const t of alvos) {
      const k = norm(t.nome);
      if (!nomes.has(k)) nomes.set(k, t.nome);
    }

    const targetMap = new Map(alvos.map((t) => [norm(t.nome), t.alvo]));

    const todas = Array.from(nomes.entries()).map(([k, name]) => {
      const realizadoAbs = sumByMeta.get(k) ?? 0;
      const realizadoPct = baseDoRealizado > 0 ? (realizadoAbs / baseDoRealizado) * 100 : 0;
      const target = targetMap.get(k) ?? 0;
      return { name, meta: target, realizado: realizadoPct, abs: realizadoAbs };
    });

    // As naturezas absorvidas somem do eixo; cada grupo entra no lugar delas.
    const rows = todas.filter((r) => !partesAgrupadas.has(norm(r.name)));
    const composicaoPorGrupo = new Map<string, ParteDoGrupo[]>();

    for (const g of grupos) {
      const partes = todas.filter((r) => g.partes.some((p) => norm(p) === norm(r.name)));
      if (!partes.length) continue;

      const somaPct = partes.reduce((s, p) => s + p.realizado, 0);
      const somaAbs = partes.reduce((s, p) => s + p.abs, 0);
      const meta = g.metaPropria ?? partes.reduce((s, p) => s + p.meta, 0);
      rows.push({ name: g.nome, meta, realizado: somaPct, abs: somaAbs });

      /*
       * A cor sai daqui e é a mesma em toda parte: nas fatias do mini gráfico do
       * tooltip e nas bolinhas da coluna "Identificação" do painel de despesas.
       * Uma origem só evita que as duas leituras discordem sobre quem é quem.
       */
      composicaoPorGrupo.set(
        norm(g.nome),
        partes
          .slice()
          .sort((a, b) => b.realizado - a.realizado)
          .map((p, i) => ({
            name: p.name,
            realizado: p.realizado,
            abs: p.abs,
            fatia: somaPct > 0 ? (p.realizado / somaPct) * 100 : 0,
            cor: TONS_GRUPO[i % TONS_GRUPO.length],
          })),
      );
    }

    rows.sort((a, b) => {
      if (a.meta > 0 && b.meta === 0) return -1;
      if (a.meta === 0 && b.meta > 0) return 1;
      if (a.meta !== b.meta) return b.meta - a.meta;
      return b.realizado - a.realizado;
    });

    return { rows, composicaoPorGrupo };
  }, [displayName, sumByMeta, baseDoRealizado, alvos, grupos, partesAgrupadas]);

  const { rows: dataRows, composicaoPorGrupo } = data;

  /*
   * Soma das metas que o gráfico realmente desenha — inclui os 7% do grupo de
   * investimentos, que não existem nos alvos (lá as três naturezas valem
   * 0% cada). Ler de dataRows mantém o rodapé em dia com as barras.
   */
  /*
   * As duas leituras do realizado, para as colunas de RELACAO_DIZIMOS.
   *
   * "sobre receita total" é a categoria dividida pela Receita Total do recorte;
   * "sobre dízimos" troca o denominador pela arrecadação de dízimos e ofertas
   * do mesmo período — mesma quantia em cima, base diferente embaixo.
   *
   * ERA "sobre despesa", e deixou de ser em 30/12. A despesa saiu da tela: ela
   * não é mais denominador nem da barra (ver baseDoRealizado) nem daqui. As duas
   * réguas passaram a ser as duas bases de arrecadação, que é a pergunta do
   * financeiro para estas duas colunas — quanto delas sai do que entrou.
   *
   * Em cada visão, UMA das réguas é o próprio número da barra, e a outra é o
   * comparativo: no Total Geral a barra é sobre a receita, fora dele é sobre os
   * dízimos. O cabeçalho da aba nomeia a outra, a que a aba acrescenta — ver
   * tituloDaAba em graficoDeMetas. Mesmo assim as duas são calculadas AQUI, dos
   * valores absolutos, e nenhuma lê o `realizado` da barra: a que coincide
   * coincide por consequência, não por cópia, e no dia em que a barra trocar de
   * denominador a régua continua dizendo a verdade sobre si mesma.
   *
   * A meta é a mesma nas duas réguas de propósito. Ela é o alvo da categoria; o
   * que muda de uma linha para a outra é contra o que o realizado é medido, e é
   * essa distância que a aba existe para mostrar. E ela só aparece no Total
   * Geral (ver `comMeta`): fora dele as réguas ficam só com o realizado, e a
   * escala deixa de reservar lugar para um traço que não vai ser desenhado.
   *
   * A escala também é compartilhada: réguas com escalas próprias colocariam as
   * duas barras em posições parecidas mesmo com valores distantes, que é o
   * oposto do que se quer ver aqui.
   */
  const relacaoDizimos = useMemo(() => {
    const m = new Map<
      string,
      { meta: number; sobreReceita: number; sobreDizimos: number; escala: number }
    >();
    for (const r of dataRows) {
      if (!RELACAO_DIZIMOS.has(norm(r.name))) continue;
      const sobreReceita = receitaTotal > 0 ? (r.abs / receitaTotal) * 100 : 0;
      const sobreDizimos = dizimosOfertas > 0 ? (r.abs / dizimosOfertas) * 100 : 0;
      // O 1,15 deixa folga à direita para a barra mais longa não encostar na borda.
      const escala = Math.max(sobreReceita, sobreDizimos, comMeta ? r.meta : 0) * 1.15 || 1;
      m.set(norm(r.name), { meta: r.meta, sobreReceita, sobreDizimos, escala });
    }
    return m;
  }, [dataRows, receitaTotal, dizimosOfertas, comMeta]);

  const metaEconomia = useMemo(() => dataRows.reduce((s, r) => s + r.meta, 0), [dataRows]);
  const realizadoTotal = useMemo(() => dataRows.reduce((s, r) => s + r.realizado, 0), [dataRows]);

  const fmtPct = (v: number) =>
    `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

  const Tip = ({ active, payload, label }: any) => {
    if (!active || !payload?.length) return null;
    // Só a coluna agrupada ganha a aba de composição ao lado.
    const partes = composicaoPorGrupo.get(norm(label ?? "")) ?? null;
    // E só as de RELACAO_DIZIMOS ganham a das duas réguas. Nunca as duas abas.
    const relacao = relacaoDizimos.get(norm(label ?? "")) ?? null;
    return (
      <div className="flex items-stretch overflow-hidden rounded-lg border border-white/[.16] bg-[#161A21] text-xs shadow-lg">
        <div className="px-3 py-2">
          <p className="mb-1 font-semibold text-ink">{label}</p>
          {payload.map((p: any) => (
            <p key={p.dataKey} className="text-ink-2">
              <span
                className="mr-1.5 inline-block h-2 w-2 rounded-sm align-middle"
                style={{ background: p.color }}
              />
              {p.name}: {fmtPct(p.value)}
            </p>
          ))}
        </div>

        {partes && partes.length > 0 && (
          <div className="min-w-[250px] border-l border-white/[.16] px-3 py-2">
            <p className="mb-2 font-semibold text-ink">Composição</p>

            {/*
             * Mini gráfico: a barra do grupo repartida entre as três naturezas
             * que foram fundidas nela, cada fatia proporcional ao que aquela
             * natureza representa dentro do total do grupo.
             */}
            <div className="mb-2 flex h-2.5 overflow-hidden rounded-full bg-white/10">
              {partes.map((p) => (
                <div key={p.name} style={{ width: `${p.fatia.toFixed(2)}%`, background: p.cor }} />
              ))}
            </div>

            <div className="space-y-1">
              {partes.map((p) => (
                <div key={p.name} className="flex items-baseline gap-2">
                  <span
                    className="inline-block h-2 w-2 shrink-0 translate-y-[-1px] rounded-sm"
                    style={{ background: p.cor }}
                  />
                  <span className="truncate text-ink-2">{p.name}</span>
                  <span className="ml-auto shrink-0 font-medium tabular-nums text-ink">
                    {fmtPct(p.realizado)}
                  </span>
                  {/* Quanto essa natureza pesa dentro do próprio grupo. */}
                  <span className="w-[46px] shrink-0 text-right tabular-nums text-ink-3">
                    {fmtPct(p.fatia)}
                  </span>
                </div>
              ))}
            </div>

            {/*
             * O rótulo nomeia o denominador de verdade, e não "débito total",
             * que é o que dizia aqui até 30/12 e deixou de ser verdade quando
             * as barras trocaram de base. Um rótulo errado neste lugar não
             * quebra nada: só faz quem lê somar uma coisa achando que é outra.
             */}
            <p className="mt-2 border-t border-white/[.14] pt-1.5 text-[11px] text-ink-3">
              % {rotuloDaBase} · % dentro do grupo
            </p>
          </div>
        )}

        {relacao && (
          <div className="min-w-[268px] border-l border-white/[.16] px-3 py-2">
            <p className="mb-2.5 font-semibold text-ink">{tituloDaAba}</p>

            <div className="space-y-2.5">
              {[
                { rotulo: "sobre receita total", valor: relacao.sobreReceita, cor: ORANGE },
                { rotulo: "sobre dízimos", valor: relacao.sobreDizimos, cor: ORANGE },
              ].map((l) => (
                <div key={l.rotulo}>
                  <div className="mb-1 flex items-baseline justify-between gap-3">
                    <span className="text-ink-2">{l.rotulo}</span>
                    <span className="font-medium tabular-nums text-ink">{fmtPct(l.valor)}</span>
                  </div>

                  {/*
                   * A trilha não recorta o conteúdo: o traço da meta transborda
                   * de propósito, alguns pixels acima e abaixo da barra, para se
                   * ler como marca de régua e não como emenda do preenchimento.
                   */}
                  <div className="relative h-2.5 rounded-full bg-white/10">
                    <div
                      className="absolute inset-y-0 left-0 rounded-full"
                      style={{
                        width: `${Math.min(100, (l.valor / relacao.escala) * 100).toFixed(2)}%`,
                        background: l.cor,
                      }}
                    />
                    {comMeta && (
                      <div
                        className="absolute inset-y-[-2.5px] w-[2px] -translate-x-1/2 rounded-full"
                        style={{
                          left: `${((relacao.meta / relacao.escala) * 100).toFixed(2)}%`,
                          background: TRACO_META,
                        }}
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* A legenda do traço: só existe onde o traço existe, no Total Geral. */}
            {comMeta && (
              <p className="mt-2.5 flex items-center gap-1.5 border-t border-white/[.14] pt-1.5 text-[11px] text-ink-3">
                <span
                  className="inline-block h-2.5 w-[2px] shrink-0 rounded-full"
                  style={{ background: TRACO_META }}
                />
                meta {fmtPct(relacao.meta)} — a mesma nas duas réguas
              </p>
            )}
          </div>
        )}
      </div>
    );
  };

  // ====== Hover ranking panel (Realizado bars) ======
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [hoverMeta, setHoverMeta] = useState<string | null>(null);
  const [panelPos, setPanelPos] = useState<{ top: number; left: number } | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleHide = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setHoverMeta(null), 200);
  };
  const cancelHide = () => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  };

  const [panelSize, setPanelSize] = useState<{ width: number }>({ width: 560 });
  useEffect(() => {
    if (!hoverMeta || !cardRef.current) {
      setPanelPos(null);
      return;
    }
    const update = () => {
      const r = cardRef.current!.getBoundingClientRect();
      // Anchor in the upper area of the chart (per the blue rectangle in the mock),
      // narrowing the panel as needed so it does not overlap the right-side stats
      // ("Meta de economia = ..." / "Realizado = ...").
      const STATS_RESERVE = 190; // px reserved on the right for the stats column
      const left = r.left + r.width * 0.4;
      const maxRight = r.right - STATS_RESERVE;
      const width = Math.max(360, Math.min(640, maxRight - left));
      const top = r.top + 8;
      setPanelSize({ width });
      setPanelPos({ top, left });
    };
    update();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [hoverMeta]);

  /*
   * "Investimentos em Ativos" não existe na coluna Meta da base — é o nome que
   * demos à fusão das três naturezas. Quem for procurar as linhas dele precisa
   * procurar pelas três, senão o ranking abre vazio.
   */
  const chavesDoHover = useMemo(() => {
    if (!hoverMeta) return null;
    // Um grupo não existe na coluna Meta da base: é o nome que demos à fusão.
    // Quem procurar as linhas dele precisa procurar por todas as partes.
    const g = grupoChamado(hoverMeta);
    return new Set((g ? g.partes : [hoverMeta]).map(norm));
  }, [hoverMeta, grupoChamado]);

  /* Nome da natureza (normalizado) -> cor, a mesma do mini gráfico do tooltip. */
  const corPorParte = useMemo(
    () =>
      new Map(
        (composicaoPorGrupo.get(norm(hoverMeta ?? "")) ?? []).map((p) => [norm(p.name), p.cor]),
      ),
    [composicaoPorGrupo, hoverMeta],
  );

  /** Quando o hover é um grupo, o painel identifica de qual natureza é a linha. */
  const mostraIdentificacao = corPorParte.size > 0;

  interface LinhaRanking {
    razao: string;
    nat4: string;
    projeto: string;
    soma: number;
    /** Natureza de origem — só interessa quando as três estão misturadas. */
    parte: string;
  }

  /*
   * Teto de linhas do painel. Eram 30, e numa coluna agrupada isso escondia a
   * natureza menor: se a maior tem trinta lançamentos grandes, ela toma a lista
   * inteira e a outra some — mesmo estando somada no total. O painel rola, então
   * o custo de um teto alto é rolagem, não confusão.
   */
  const MAX_LINHAS = 100;

  /* Linhas, total e subtotal por natureza numa varredura só: o total era um
     segundo percurso sobre a base inteira para somar exatamente as mesmas linhas. */
  const rankingBruto = useMemo(() => {
    if (!chavesDoHover)
      return { linhas: [] as LinhaRanking[], total: 0, porParte: [] as [string, number][] };
    const map = new Map<string, LinhaRanking>();
    const somaPorParte = new Map<string, { nome: string; soma: number }>();
    let total = 0;
    for (const r of filtered) {
      const chave = norm(r.meta);
      if (!chavesDoHover.has(chave)) continue;
      total += valorDe(r);
      const acc = somaPorParte.get(chave);
      if (acc) acc.soma += valorDe(r);
      else somaPorParte.set(chave, { nome: r.meta, soma: valorDe(r) });
      const razao = r.razaoSocial || "—";
      const nat4 = r.nat4 || "—";
      const projeto = r.projeto || "<SEM PROJETO>";
      // A natureza entra na chave: as colunas do grupo estão misturadas aqui, e
      // um mesmo fornecedor pode aparecer em mais de uma.
      const k = `${razao}|||${nat4}|||${projeto}|||${chave}`;
      const cur = map.get(k);
      if (cur) cur.soma += valorDe(r);
      else map.set(k, { razao, nat4, projeto, soma: valorDe(r), parte: r.meta });
    }
    return {
      linhas: Array.from(map.values())
        .sort((a, b) => b.soma - a.soma)
        .slice(0, MAX_LINHAS),
      total,
      /* Quanto cada natureza do grupo pesa. Fica no cabeçalho para responder
         "isto inclui a outra coluna?" sem depender de ela caber na lista. */
      porParte: Array.from(somaPorParte.values())
        .sort((a, b) => b.soma - a.soma)
        .map((p) => [p.nome, p.soma] as [string, number]),
    };
  }, [chavesDoHover, filtered, valorDe]);

  const rankingRows = rankingBruto.linhas;

  /* O total do painel sai das próprias linhas dele, sem varrer a base de novo:
     o corte de 30 é só de exibição, a soma vem antes dele. */
  const rankingTotal = rankingBruto.total;

  return (
    <>
      <motion.div
        ref={cardRef}
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.45 }}
        onMouseLeave={scheduleHide}
        onMouseEnter={cancelHide}
        className="flex min-h-0 w-full flex-1 flex-col rounded-[10px] border border-line-soft bg-panel p-5 shadow-panel transition-colors"
      >
        <div className="relative mb-3">
          <h3 className="text-lg font-semibold text-ink text-center">{titulo}</h3>
          {/*
           * O resumo de economia é a meta contra o realizado, somados: só no
           * Total Geral, como a coluna de Meta. As duas linhas saem juntas — o
           * "Realizado" daqui é a economia realizada, par da meta de economia, e
           * sozinho se confundiria com o Realizado das colunas.
           *
           * É ESTE o número que a mudança do denominador conserta. As metas
           * somam 83%, então a "Meta de economia" é 17%. Enquanto o Realizado
           * das barras dividia pela despesa, `realizadoTotal` era ~100% por
           * construção — cada barra é uma fatia do próprio denominador — e esta
           * segunda linha ficava presa em ~0,0% para sempre, dizendo que a rede
           * nunca economiza nada. Sobre a Receita Total ela passa a medir o que
           * se propõe a medir: 13,8% em 2026, ao lado dos 17% de meta.
           */}
          {comMeta && (
            <div className="absolute right-0 top-0 text-xs text-ink-2 text-right space-y-0.5">
              <p>
                <span className="font-semibold">Meta de economia =</span>{" "}
                {fmtPct(100 - metaEconomia)}
              </p>
              <p>
                <span className="font-semibold">Realizado =</span> {fmtPct(100 - realizadoTotal)}
              </p>
            </div>
          )}
        </div>

        <div className="min-h-0 flex-1">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={dataRows}
              margin={{ top: 28, right: 16, left: 8, bottom: 48 }}
              barGap={6}
              barCategoryGap="22%"
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="rgba(255,255,255,.085)"
                vertical={false}
              />
              <XAxis dataKey="name" tick={<MultiLineTick />} interval={0} height={64} />
              <YAxis tick={{ fontSize: 13, fill: "#9AA6B6" }} tickFormatter={(v) => `${v}%`} />
              <Tooltip
                content={<Tip />}
                cursor={{ fill: "rgba(255,255,255,.045)" }}
                wrapperStyle={{ zIndex: 40, outline: "none" }}
              />
              <Legend
                verticalAlign="top"
                align="left"
                iconType="circle"
                wrapperStyle={{ fontSize: 13, paddingBottom: 8 }}
              />
              {comMeta && (
                <Bar
                  dataKey="meta"
                  name="Meta"
                  fill={AZUL_META}
                  radius={[4, 4, 0, 0]}
                  barSize={38}
                  isAnimationActive={animarGraficos}
                >
                  <LabelList
                    dataKey="meta"
                    position="top"
                    formatter={(v: number) => fmtPct(v)}
                    style={{ fontSize: 13, fill: "#E7ECF3", fontWeight: 600 }}
                  />
                </Bar>
              )}
              <Bar
                dataKey="realizado"
                name="Realizado"
                fill={ORANGE}
                radius={[4, 4, 0, 0]}
                barSize={38}
                isAnimationActive={animarGraficos}
                cursor="pointer"
                onMouseOver={(d: any) => {
                  cancelHide();
                  setHoverMeta(d?.name ?? null);
                }}
              >
                <LabelList
                  dataKey="realizado"
                  position="top"
                  formatter={(v: number) => fmtPct(v)}
                  style={{ fontSize: 13, fill: "#E7ECF3", fontWeight: 600 }}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {hoverMeta &&
          panelPos &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              style={{
                position: "fixed",
                top: panelPos.top,
                left: panelPos.left,
                width: panelSize.width,
                zIndex: 60,
                pointerEvents: "auto",
              }}
              onMouseEnter={cancelHide}
              onMouseLeave={scheduleHide}
              className="rounded-lg border border-line-soft bg-panel shadow-xl text-xs overflow-hidden"
            >
              <div className="flex items-center justify-between px-4 py-2.5 bg-th text-ink border-b border-line-strong">
                <p className="font-semibold truncate">Maiores despesas {hoverMeta}</p>
                <p className="text-orange-300 font-semibold whitespace-nowrap ml-3">
                  Despesa total = {moeda.formatar(rankingTotal)}
                </p>
              </div>

              {/*
               * Subtotal por natureza, só nas colunas agrupadas. A lista abaixo é
               * um ranking: se uma das naturezas tem os maiores lançamentos, ela
               * ocupa as primeiras linhas e a outra pode nem aparecer na tela.
               * Esta faixa mostra o peso de cada uma independente disso.
               */}
              {mostraIdentificacao && rankingBruto.porParte.length > 1 && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line-soft bg-panel-2 px-4 py-1.5">
                  {rankingBruto.porParte.map(([nome, soma]) => (
                    <span key={nome} className="flex items-center gap-1.5 whitespace-nowrap">
                      <span
                        className="inline-block h-2 w-2 shrink-0 rounded-full"
                        style={{ background: corPorParte.get(norm(nome)) ?? ORANGE }}
                      />
                      <span className="text-ink-2">{nome}</span>
                      <span className="font-medium tabular-nums text-ink">
                        {moeda.formatar(soma)}
                      </span>
                    </span>
                  ))}
                </div>
              )}

              <div className="max-h-[180px] overflow-y-auto">
                <table className="w-full">
                  <thead className="sticky top-0 bg-panel z-10">
                    <tr className="text-ink-2 border-b border-line-soft">
                      {/*
                       * Só nas colunas agrupadas: aqui as linhas vêm de várias
                       * naturezas misturadas, e sem a bolinha não dá para saber
                       * de qual delas cada despesa veio. `w-px` encolhe a coluna
                       * até o mínimo — o próprio cabeçalho —, para ela não roubar
                       * largura das outras e empurrar o painel para fora da tela.
                       */}
                      {mostraIdentificacao && (
                        <th className="w-px whitespace-nowrap px-3 py-2 text-center font-semibold">
                          Identificação
                        </th>
                      )}
                      <th className="text-left font-semibold px-3 py-2">Razão Social Parceiro</th>
                      <th className="text-left font-semibold px-3 py-2">Descrição Nat. 4º Nível</th>
                      <th className="text-left font-semibold px-3 py-2">Nome Projeto</th>
                      <th className="text-right font-semibold px-3 py-2">Soma de Débito</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rankingRows.map((t, i) => (
                      <tr key={i} className="border-b border-line-soft last:border-0">
                        {mostraIdentificacao && (
                          // Só a bolinha: o nome dela está no tooltip da coluna,
                          // ao lado, e no title de quem parar o mouse aqui.
                          <td className="w-px px-3 py-1.5 text-center">
                            <span
                              title={t.parte}
                              className="inline-block h-2.5 w-2.5 rounded-full align-middle"
                              style={{ background: corPorParte.get(norm(t.parte)) ?? ORANGE }}
                            />
                          </td>
                        )}
                        <td className="px-3 py-1.5 text-ink">{t.razao}</td>
                        <td className="px-3 py-1.5 text-ink-2">{t.nat4}</td>
                        <td className="px-3 py-1.5 text-ink-2">{t.projeto}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums text-ink font-medium">
                          {moeda.formatar(t.soma)}
                        </td>
                      </tr>
                    ))}
                    {rankingRows.length === 0 && (
                      <tr>
                        <td
                          colSpan={mostraIdentificacao ? 5 : 4}
                          className="px-3 py-3 text-center text-ink-3"
                        >
                          Sem registros
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>,
            document.body,
          )}
      </motion.div>
    </>
  );
}
