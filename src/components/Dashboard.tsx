import { useEffect, useMemo, useState } from "react";
import { LogOut, Calendar, FilterX, SlidersHorizontal, FolderOpen, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useApp } from "@/lib/appState";
import { isDizimosOfertas, norm } from "@/lib/parsers";
import { MESES } from "@/lib/format";
import { DECLARACOES } from "@/lib/bases";
import { BaseAtivaContexto, baseAtivaDe } from "@/lib/baseAtiva";
import { desenha } from "@/lib/presenca";
import { ehVisaoConsolidada, totaisDosCards } from "@/lib/consolidado";
import { LogoCentral } from "./LogoCentral";
import { MultiSelect } from "./dashboard/MultiSelect";
import { Section1Total } from "./dashboard/Section1Total";
import { Section2Despesas } from "./dashboard/Section2Despesas";
import { Section3Metas } from "./dashboard/Section3Metas";
import { EntradasDiarias } from "./dashboard/EntradasDiarias";
import { SectionDeck, type SecaoDef } from "./dashboard/SectionDeck";

/*
 * O alternador de base, no canto superior direito.
 *
 * Só existe para quem abre mais de uma — o administrador e o pastor com as
 * duas. O pastor de uma base só não vê alternador nenhum: para ele, a outra
 * base não existe.
 *
 * O destaque fica na base que está NA TELA, e não na que foi pedida: enquanto
 * a outra carrega, o que se vê ainda é a anterior, e o botão pedido mostra que
 * está a caminho. A troca acontece de uma vez quando os dados chegam — e, se
 * dois cliques se cruzarem, vale o último (ver abrirBase em appState.tsx).
 */
function AlternadorDeBase() {
  const { bases, base, abrindo, abrirBase } = useApp();
  const [falhou, setFalhou] = useState(false);
  if (bases.length < 2) return null;
  return (
    <div className="flex items-center gap-2">
      {falhou && <span className="text-xs text-neg">Não consegui trocar</span>}
      <div
        role="group"
        aria-label="Base"
        className="flex items-center rounded-lg border border-line-strong bg-panel-2 p-0.5 shadow-panel"
      >
        {bases.map((b) => (
          <button
            key={b}
            type="button"
            aria-pressed={b === base}
            onClick={() => {
              if (b === base && abrindo === null) return;
              setFalhou(false);
              void abrirBase(b).catch(() => setFalhou(true));
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition ${
              b === base ? "bg-acc text-background" : "text-ink-2 hover:text-ink"
            }`}
          >
            {abrindo === b && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {DECLARACOES[b].nome}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Dashboard() {
  const {
    financial,
    membership,
    saldo,
    metaAnualPorUnidade,
    metaAnualTotalGeral,
    presenca,
    baseInteira,
    base,
    user,
    papel,
    setStep,
    signOut,
  } = useApp();

  const anos = useMemo(() => {
    const set = new Set<number>();
    for (const r of financial) if (r.ano) set.add(r.ano);
    return Array.from(set).sort((a, b) => b - a);
  }, [financial]);

  const unidades = useMemo(() => {
    const set = new Set<string>();
    for (const r of financial) if (r.unidade) set.add(r.unidade.trim());
    return Array.from(set).sort();
  }, [financial]);

  /*
   * Como chamar "nenhum filtro de unidade" nesta sessão.
   *
   * Para quem vê a base inteira — o administrador, ou o pastor com todas as
   * unidades marcadas — é "Total Geral", porque é literalmente isso: os números
   * são os da rede, pelas regras do Financeiro. Decisão da Central, 09/10:
   * listar as 22 unidades sobre uma Receita Total que exclui duas delas fazia o
   * título contar uma coisa e o número outra.
   *
   * Para o pastor que vê parte da base seria mentira: ele não está vendo a
   * rede, está vendo as igrejas dele, e chamar aquilo de Total Geral faria um
   * número de duas unidades passar por número da Central inteira.
   *
   * O nome é decidido aqui, uma vez, e desce para as seções. Cada uma decidindo
   * por si é o tipo de coisa que fica divergindo com o tempo — e divergir aqui
   * significa duas telas discordando sobre o que o mesmo número representa.
   */
  const rotuloTodasUnidades = useMemo(() => {
    if (papel !== "pastor" || baseInteira) return "Total Geral";
    if (unidades.length === 0) return "Nenhuma unidade";
    /*
     * Os nomes, sempre — não uma contagem. "Minhas 3 unidades" obrigaria o
     * pastor a abrir o filtro para lembrar de quais números está olhando; os
     * nomes respondem isso sem clique. Onde não couber, o texto é cortado com
     * reticências e o nome completo fica no title do elemento.
     */
    return unidades.join(", ");
  }, [papel, baseInteira, unidades.join("|")]);

  const defaultAno = anos[0] ?? new Date().getFullYear();

  /*
   * Filtros universais. Vivem só aqui: nenhuma seção tem controle próprio, e
   * todas recebem a base já recortada, então mexer no cabeçalho move o
   * dashboard inteiro de uma vez.
   */
  const [ano, setAno] = useState<number>(defaultAno);
  const [unidadesSel, setUnidadesSel] = useState<string[]>([]);
  const [mesesSel, setMesesSel] = useState<number[]>([]);
  const [nat3Sel, setNat3Sel] = useState<string[]>([]);
  const [projetoSel, setProjetoSel] = useState<string[]>([]);
  const [metaSel, setMetaSel] = useState<string[]>([]);

  // Base nova (outro upload): o ano volta para o mais recente dela.
  useEffect(() => {
    setAno(defaultAno);
  }, [defaultAno]);

  /*
   * Marcar todas as opções tem de valer o mesmo que não marcar nenhuma — é o que
   * o próprio botão já diz ("Todas"). Sem essa redução, um filtro com tudo
   * marcado ainda excluía as linhas de valor vazio (dízimos não têm Meta nem
   * Projeto), esvaziando as Seções 1 e 2; e, no caso da unidade, fazia a meta
   * ser somada por unidade em vez de vir do "Total Geral".
   */
  const semTudo = (sel: string[], total: number) => (total > 0 && sel.length >= total ? [] : sel);

  const uniSel = useMemo(() => semTudo(unidadesSel, unidades.length), [unidadesSel, unidades]);

  /*
   * A visão CONSOLIDADA: a rede inteira, sem filtro de unidade — o Financeiro,
   * ou o pastor que vê TODAS as unidades da base.
   *
   * Nela, e só nela, valem as duas regras de src/lib/consolidado.ts — cada uma
   * numa seção, cada uma olhando uma coluna diferente:
   *
   *   CARDS de Receita e Despesa Total — somam "Crédito" / "Débito", sem as
   *   UNIDADES Central Missionária e Central Social.
   *
   *   GRÁFICO de metas (Seção 4) — as METAS Central Missionária e Assistência
   *   Social leem "Débito 2"; todas as outras, "Débito". Todas as unidades
   *   entram.
   *
   * "Rede inteira" é "Total Geral", ou todas as unidades marcadas: o mesmo
   * caso, em tudo. O semTudo acima já reduz um ao outro, e a própria
   * ehVisaoConsolidada recebe quantas unidades a base tem para não depender
   * disso — ver a nota lá. Recortou ALGUMAS unidades, tudo volta à soma simples:
   * "Crédito" e "Débito", com todas as unidades do recorte — inclusive as de
   * consolidado.ts, se forem elas as marcadas.
   *
   * Quem decide se é a rede inteira é o servidor (`baseInteira`, ver lerBase):
   * o administrador, ou o pastor com todas as unidades marcadas. Decisão da
   * Central, 09/10, no lugar da anterior ("pastor nunca"): esse pastor vê os
   * mesmos números do Financeiro. Só os números — o papel continua de pastor,
   * e o que é do administrador (a tela de bases) continua escondido dele. O
   * pastor com parte das unidades fica exatamente como estava: soma simples.
   *
   * POR QUE O "DÉBITO 2" DO GRÁFICO SÓ VALE AQUI — e não mude isso sem ler: a
   * coluna "Débito 2" elimina os repasses que as unidades fazem aos fundos
   * centrais. Para a rede, isso está certo: é dinheiro circulando dentro da
   * própria Central. Para UMA unidade, está errado — o dinheiro saiu dela de
   * verdade. Com "Débito 2", a Central Contagem aparece com 0,0% para Central
   * Missionária e 0,0% para Assistência Social, quando na realidade mandou
   * 13,3% e 8,3% das despesas para esses fundos. A unidade pareceria não ter
   * contribuído com nada.
   *
   * O QUE OS CARDS E O GRÁFICO TÊM EM COMUM, E O QUE NÃO TÊM. Isto aqui já
   * disse que os dois não se correspondiam e não deviam ser comparados. Metade
   * disso deixou de valer em 30/12, e a outra metade ficou:
   *
   *   O DENOMINADOR é o mesmo número, agora. As barras do gráfico são
   *   porcentagens da Receita Total — a mesma do card, pela mesma `totaisDaRede`
   *   (R$ 55.053.598,50 em 2026). Era a despesa do próprio gráfico, R$ 47,47 mi,
   *   e mudou porque as metas de aplicação somam 83%: os 17% que faltam são a
   *   "Meta de economia" do canto do gráfico, e economia só se mede contra o que
   *   entra. Ver denominadorDoRealizado em src/lib/consolidado.ts.
   *
   *   OS NUMERADORES continuam sem se corresponder, e isso é de propósito: as
   *   barras somam R$ 47,47 mi de despesa (TODAS as unidades, com as duas metas
   *   em Débito 2), e o card de Despesa Total mostra R$ 48,83 mi (Débito, SEM as
   *   duas unidades). Então a soma das barras não é o card de despesa dividido
   *   pelo card de receita: é 86,2% em 2026, e não os 88,7% que os dois cards
   *   dariam. Cada regra foi pedida para o seu lugar — a do card exclui unidades,
   *   a do gráfico é por meta — e continuam valendo.
   */
  const visaoConsolidada = ehVisaoConsolidada(baseInteira, uniSel, unidades.length);
  const mesSel = useMemo(() => semTudo(mesesSel.map(String), 12).map(Number), [mesesSel]);

  /*
   * Os recortes são encaixados: unidade, depois mês, depois ano. Cada degrau
   * fica exposto porque duas visualizações precisam enxergar por cima de um dos
   * filtros — a tabela da Seção 2 compara com o ano anterior, e a esteira do
   * Gráfico 2 folheia os meses. Do recorte de ano saem também as opções dos três
   * filtros de detalhe, para a lista de projetos ou metas mostrar só o que
   * existe no período escolhido em vez de tudo o que já existiu na base.
   */
  const escopoUnidade = useMemo(() => {
    if (!uniSel.length) return financial;
    const uSet = new Set(uniSel.map(norm));
    return financial.filter((r) => uSet.has(norm(r.unidade)));
  }, [financial, uniSel.join("|")]);

  /** Ano e unidade aplicados, mês não: é o que a esteira do Gráfico 2 folheia. */
  const escopoAnoSemMes = useMemo(
    () => escopoUnidade.filter((r) => r.ano === ano),
    [escopoUnidade, ano],
  );

  /*
   * O recorte de mês sai do recorte de ano, e não da base inteira: o filtro roda
   * sobre um ano de lançamentos em vez de sobre todos os anos da planilha. O
   * conjunto resultante é idêntico — unidade, ano e mês são condições
   * independentes, a ordem não muda quem passa.
   */
  const escopoAno = useMemo(() => {
    if (!mesSel.length) return escopoAnoSemMes;
    const mSet = new Set(mesSel);
    return escopoAnoSemMes.filter((r) => mSet.has(r.mes));
  }, [escopoAnoSemMes, mesSel.join(",")]);

  /*
   * As três listas saem de uma varredura só. Eram três, uma por campo, cada uma
   * relendo o mesmo recorte do começo ao fim.
   */
  const { nat3Options, projetoOptions, metaOptions } = useMemo(() => {
    const nat3 = new Set<string>();
    const projeto = new Set<string>();
    const meta = new Set<string>();
    for (const r of escopoAno) {
      if (r.nat3) nat3.add(r.nat3);
      if (r.projeto) projeto.add(r.projeto);
      if (r.meta) meta.add(r.meta);
    }
    const ordenar = (s: Set<string>) => Array.from(s).sort();
    return {
      nat3Options: ordenar(nat3),
      projetoOptions: ordenar(projeto),
      metaOptions: ordenar(meta),
    };
  }, [escopoAno]);

  /*
   * Poda seleções que sumiram do universo — trocar a unidade, por exemplo, muda
   * a lista de projetos. Sem isso o dashboard poderia esvaziar filtrando por um
   * projeto que não existe mais no recorte, e pior: quando sobra a mesma
   * quantidade de opções que de selecionados, o botão volta a dizer "Todos".
   */
  useEffect(() => {
    const podar = (ops: string[]) => (atual: string[]) => {
      const proximo = atual.filter((v) => ops.includes(v));
      // Devolver a referência original faz o React não re-renderizar à toa.
      return proximo.length === atual.length ? atual : proximo;
    };
    setNat3Sel(podar(nat3Options));
    setProjetoSel(podar(projetoOptions));
    setMetaSel(podar(metaOptions));
  }, [nat3Options, projetoOptions, metaOptions]);

  const aplicaDetalhe = useMemo(() => {
    // Mesma redução do "tudo marcado = sem filtro" aplicada aos três detalhes.
    const n3Sel = semTudo(nat3Sel, nat3Options.length);
    const pjSel = semTudo(projetoSel, projetoOptions.length);
    const mtSel = semTudo(metaSel, metaOptions.length);
    const n3 = new Set(n3Sel.map(norm));
    const pj = new Set(pjSel.map(norm));
    const mt = new Set(mtSel.map(norm));
    return (rows: typeof financial) =>
      rows.filter((r) => {
        if (n3Sel.length && !n3.has(norm(r.nat3))) return false;
        if (pjSel.length && !pj.has(norm(r.projeto))) return false;
        if (mtSel.length && !mt.has(norm(r.meta))) return false;
        return true;
      });
  }, [
    nat3Sel.join("|"),
    projetoSel.join("|"),
    metaSel.join("|"),
    nat3Options.length,
    projetoOptions.length,
    metaOptions.length,
  ]);

  /** A base que as seções enxergam: os seis filtros já aplicados. */
  const dados = useMemo(() => aplicaDetalhe(escopoAno), [aplicaDetalhe, escopoAno]);

  /*
   * Os dois denominadores das colunas de Realizado da Seção 4: a Receita Total
   * no Total Geral, Dízimos e Ofertas em qualquer outra visão. Qual dos dois
   * vale em cada visão é `denominadorDoRealizado`, em src/lib/consolidado.ts —
   * aqui só se calculam os números. Os mesmos dois são as duas réguas da aba de
   * comparativo no tooltip daquele gráfico, e ali os DOIS aparecem sempre, em
   * qualquer visão: é esse o comparativo.
   *
   * OS DOIS SAEM DE escopoAno, E NÃO DE `dados` — ano, mês e unidade aplicados,
   * sem os três filtros de detalhe. Não é descuido, e mexer nisso quebra o
   * gráfico: as linhas de dízimo têm Meta e Projeto vazios, então filtrar por
   * uma meta no cabeçalho varreria o denominador inteiro e as barras iriam a
   * zero ou ao infinito — justamente quando alguém foi investigar uma meta
   * específica, que é para o que esse filtro existe. A pergunta do gráfico é
   * "quanto do que entrou no período foi para cada natureza", e o que entrou no
   * período não muda porque alguém olhou uma natureza de cada vez.
   *
   * A consequência a conhecer: com um filtro de Meta, Projeto ou Natureza
   * ligado, o card de Receita Total da Seção 1 encolhe (ele é sobre `dados`) e
   * o denominador do gráfico não. Sem esses filtros — que é como a rede olha o
   * painel — os dois são o mesmo centavo.
   *
   * A receita vem de `totaisDosCards`, a mesma função do card da Seção 1 —
   * inclusive na escolha entre tirar ou não as duas unidades, que depende da
   * visão. Isso importa desde que a aba do tooltip passou a mostrar a receita
   * FORA do Total Geral também: filtrando a Central Missionária sozinha, a
   * regra da rede devolveria R$ 0,00 para uma unidade que arrecadou milhões, e
   * a aba mostraria 0% ao lado do card mostrando o valor cheio. Os dízimos leem
   * "Crédito" (credito1), a mesma coluna do card de Dízimos e Ofertas, pela
   * mesma razão.
   *
   * O `base ?` é só a ordem dos hooks: sem base não há linha nenhuma, e o
   * dashboard nem chega a desenhar (ver o `if (!base)` mais abaixo) — mas este
   * useMemo roda antes dele, como todo hook.
   */
  const receitaTotal = useMemo(
    () => (base ? totaisDosCards(escopoAno, base, visaoConsolidada).receita : 0),
    [escopoAno, base, visaoConsolidada],
  );

  const dizimosOfertas = useMemo(
    () => escopoAno.reduce((s, r) => (isDizimosOfertas(r.nat2) ? s + r.credito1 : s), 0),
    [escopoAno],
  );

  /*
   * Saldo por centro de resultado. Só o filtro de unidade o alcança: é um saldo
   * acumulado, uma fotografia de um instante, e recortá-lo por mês ou natureza
   * não teria significado — o saldo de janeiro não é "a parte de janeiro" de
   * nada, é o que havia em janeiro.
   */
  const saldoFiltrado = useMemo(() => {
    if (!uniSel.length) return saldo;
    const uSet = new Set(uniSel.map(norm));
    return saldo.filter((r) => uSet.has(norm(r.unidade)));
  }, [saldo, uniSel.join("|")]);

  /** A mesma base sem o recorte de mês, para a esteira do Gráfico 2. */
  const dadosTodosMeses = useMemo(
    () => aplicaDetalhe(escopoAnoSemMes),
    [aplicaDetalhe, escopoAnoSemMes],
  );

  const logout = () => {
    void signOut();
  };

  /*
   * "Limpar Filtros". O ano não tem estado vazio — é seleção única — então o
   * limpo dele é o ano mais recente da base, que é onde o dashboard abre.
   */
  const temFiltro =
    ano !== defaultAno ||
    uniSel.length > 0 ||
    mesSel.length > 0 ||
    semTudo(nat3Sel, nat3Options.length).length > 0 ||
    semTudo(projetoSel, projetoOptions.length).length > 0 ||
    semTudo(metaSel, metaOptions.length).length > 0;

  const limparFiltros = () => {
    setAno(defaultAno);
    setUnidadesSel([]);
    setMesesSel([]);
    setNat3Sel([]);
    setProjetoSel([]);
    setMetaSel([]);
  };

  /*
   * As seções que existem NESTA carga. A Seção 4 é inteira das metas de
   * aplicação: sem nenhuma na planilha, ela não existe — nem no palco, nem na
   * navegação lateral. A decisão vem pronta do servidor (ver
   * src/lib/presenca.ts); aqui só se obedece a ela, e as seções recebem a
   * mesma `presenca` para os blocos de meta que moram dentro delas.
   */
  const secoes: SecaoDef[] = useMemo(
    () => [
      {
        id: "total",
        numero: 1,
        titulo: rotuloTodasUnidades,
        conteudo: (
          <Section1Total
            rotuloTodasUnidades={rotuloTodasUnidades}
            visaoConsolidada={visaoConsolidada}
            presenca={presenca}
            financial={dados}
            membership={membership}
            metaAnualPorUnidade={metaAnualPorUnidade}
            metaAnualTotalGeral={metaAnualTotalGeral}
            saldo={saldoFiltrado}
            ano={ano}
            unidadesSel={uniSel}
            mesesSel={mesSel}
            unidades={unidades}
          />
        ),
      },
      {
        id: "diario",
        numero: 2,
        titulo: "Acumulado Diário",
        conteudo: (
          <EntradasDiarias
            rotuloTodasUnidades={rotuloTodasUnidades}
            presenca={presenca}
            financial={dados}
            financialBruto={financial}
            financialTodosMeses={dadosTodosMeses}
            membership={membership}
            metaAnualPorUnidade={metaAnualPorUnidade}
            metaAnualTotalGeral={metaAnualTotalGeral}
            unidades={unidades}
            unidadesSel={uniSel}
            mesesSel={mesSel}
            ano={ano}
          />
        ),
      },
      {
        id: "despesas",
        numero: 3,
        titulo: "Análise de Despesas",
        conteudo: <Section2Despesas financial={dados} />,
      },
      ...(desenha(presenca, "secaoControleDeMetas")
        ? [
            {
              id: "metas",
              numero: 4,
              titulo: "Controle de Metas",
              conteudo: (
                // O card de metas é o próprio conteúdo da seção; a moldura com padding
                // fica aqui para ele não encostar nas bordas do quadro de design.
                <div className="flex h-full w-full min-h-0 flex-col p-6">
                  <Section3Metas
                    financial={dados}
                    receitaTotal={receitaTotal}
                    dizimosOfertas={dizimosOfertas}
                    visaoConsolidada={visaoConsolidada}
                  />
                </div>
              ),
            },
          ]
        : []),
    ],
    [
      dados,
      dadosTodosMeses,
      saldoFiltrado,
      membership,
      metaAnualPorUnidade,
      metaAnualTotalGeral,
      presenca,
      unidades,
      uniSel,
      mesSel,
      ano,
    ],
  );

  /*
   * Sem nenhuma linha, o dashboard desenharia uma parede de zeros — e quem
   * olhasse não saberia se o sistema está quebrado, se a base não foi enviada
   * ou se ele não tem permissão. Um recado explicando custa menos do que a
   * ligação que o silêncio geraria.
   */
  if (!financial.length) {
    return (
      <div className="flex h-screen flex-col bg-background">
        <header className="flex items-center justify-between gap-4 border-b border-line-soft bg-panel px-6 py-3">
          <div className="flex items-center gap-3">
            <LogoCentral className="h-7 w-7" />
            <span className="text-[15px] font-semibold tracking-tight text-ink">
              Dashboard Financeiro Central
            </span>
          </div>
          <div className="flex items-center gap-2">
            {/* Também aqui: o administrador que abriu uma base vazia precisa poder voltar. */}
            <AlternadorDeBase />
            <span className="hidden text-sm text-ink-2 sm:inline">{user}</span>
            {papel === "admin" && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setStep("upload")}
                className="gap-2 border-line-strong bg-panel-2 text-ink hover:border-acc hover:bg-panel-2 hover:text-ink"
              >
                <SlidersHorizontal className="h-4 w-4" />
                <span className="hidden sm:inline">Bases e permissões</span>
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={signOut}
              className="gap-2 text-ink-2 hover:bg-panel-2 hover:text-ink"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sair</span>
            </Button>
          </div>
        </header>

        <div className="grid flex-1 place-content-center px-6">
          <div className="max-w-md text-center">
            <div className="mx-auto mb-4 grid h-12 w-12 place-content-center rounded-xl bg-panel-2 text-ink-3">
              <FolderOpen className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-ink">
              Nenhum dado para mostrar
            </h1>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
              {papel === "admin"
                ? `Ainda não há base ${base ? DECLARACOES[base].nomeComDe : ""} no servidor. Envie a planilha em “Bases e permissões” para o dashboard aparecer.`
                : "Nenhuma unidade foi liberada para o seu acesso ainda, ou a base do período ainda não foi enviada. Fale com o Financeiro da Central."}
            </p>
          </div>
        </div>
      </div>
    );
  }

  /*
   * Com linhas, a base é sempre conhecida: os dados só entram junto com ela (ver
   * abrirBase). A guarda existe para o compilador, e para falhar alto se um dia
   * isso deixar de valer — desenhar sem base seria desenhar na moeda errada.
   */
  if (!base) throw new Error("dashboard com dados e sem base");

  return (
    /*
     * Coluna: o cabeçalho ocupa o que precisar e o deck fica com o resto exato
     * da tela. Antes a altura do deck era uma constante escrita à mão, que
     * quebraria agora que o cabeçalho ganhou a faixa de filtros.
     *
     * Tudo dentro do contexto da base: as seções leem dele a moeda, as regras
     * da visão consolidada e as metas percentuais.
     */
    <BaseAtivaContexto.Provider value={baseAtivaDe(base)}>
      <div className="flex h-screen flex-col overflow-hidden bg-background">
        <header className="z-30 shrink-0 border-b border-line-soft bg-panel/85 backdrop-blur-md">
          <div className="flex items-center justify-between gap-6 px-6 py-3">
            <div className="flex items-center gap-3">
              <LogoCentral className="h-9 w-9 shrink-0" />
              <p className="text-[15px] font-semibold leading-tight text-ink">
                Dashboard Financeiro Central
              </p>
            </div>
            <div className="flex items-center gap-2">
              <AlternadorDeBase />
              <span className="hidden text-sm text-ink-2 sm:inline">{user}</span>
              {/*
               * Só o administrador vê o caminho de volta. Sem ele, mudar a unidade
               * de um pastor exigiria sair e entrar de novo — e a checagem de
               * papel que vale é a do servidor; isto aqui só evita desenhar um
               * botão que não levaria a lugar nenhum.
               */}
              {papel === "admin" && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setStep("upload")}
                  className="gap-2 border-line-strong bg-panel-2 text-ink hover:border-acc hover:bg-panel-2 hover:text-ink"
                >
                  <SlidersHorizontal className="h-4 w-4" />
                  <span className="hidden sm:inline">Bases e permissões</span>
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={logout}
                className="gap-2 text-ink-2 hover:bg-panel-2 hover:text-ink"
              >
                <LogOut className="h-4 w-4" />
                <span className="hidden sm:inline">Sair</span>
              </Button>
            </div>
          </div>

          {/* Faixa de filtros universais. */}
          <div className="flex flex-wrap items-end gap-3 border-t border-line-soft px-6 pb-3 pt-2">
            <div className="min-w-[110px]">
              <label className="mb-1 block text-xs text-ink-3">Ano</label>
              <Select value={String(ano)} onValueChange={(v) => setAno(Number(v))}>
                <SelectTrigger className="h-10 border-line-strong bg-panel-2 text-ink shadow-panel transition hover:border-acc">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="border-line-strong bg-panel-2 text-ink">
                  {anos.map((a) => (
                    <SelectItem key={a} value={String(a)}>
                      {a}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <MultiSelect
              label="Unidade"
              options={unidades}
              selected={unidadesSel}
              onChange={setUnidadesSel}
              allLabel={rotuloTodasUnidades}
              triggerClassName="min-w-[180px] flex-1"
            />
            <MultiSelect
              label="Mês"
              options={MESES}
              selected={mesesSel.map((m) => MESES[m - 1])}
              onChange={(vals) =>
                setMesesSel(vals.map((v) => MESES.indexOf(v) + 1).sort((a, b) => a - b))
              }
              allLabel="Todos"
              triggerClassName="min-w-[150px] flex-1"
              popoverWidthClass="w-56"
              icon={<Calendar className="h-4 w-4 text-ink-3" />}
            />
            <MultiSelect
              label="Natureza Nível 3"
              options={nat3Options}
              selected={nat3Sel}
              onChange={setNat3Sel}
              allLabel="Todas"
              triggerClassName="min-w-[190px] flex-1"
            />
            <MultiSelect
              label="Projeto"
              options={projetoOptions}
              selected={projetoSel}
              onChange={setProjetoSel}
              allLabel="Todos"
              triggerClassName="min-w-[190px] flex-1"
            />
            {/* Só serve à Seção 4: sem metas de aplicação na carga, ele some junto. */}
            {desenha(presenca, "filtroMeta") && (
              <MultiSelect
                label="Meta"
                options={metaOptions}
                selected={metaSel}
                onChange={setMetaSel}
                allLabel="Todas"
                triggerClassName="min-w-[170px] flex-1"
              />
            )}
            <button
              type="button"
              onClick={limparFiltros}
              disabled={!temFiltro}
              title="Voltar todos os filtros ao estado inicial"
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-md border border-line-strong bg-panel-2 px-3 text-sm text-ink-2 shadow-panel transition hover:border-acc hover:text-ink active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line-strong disabled:hover:text-ink-2 disabled:active:scale-100"
            >
              <FilterX className="h-4 w-4" />
              Limpar Filtros
            </button>
          </div>
        </header>

        {/*
         * Sem rolagem: o deck ocupa exatamente o que sobra da tela e escala a
         * seção ativa para caber. Trocar de seção é clicar, não rolar.
         */}
        <div className="min-h-0 flex-1">
          <SectionDeck secoes={secoes} />
        </div>
      </div>
    </BaseAtivaContexto.Provider>
  );
}
