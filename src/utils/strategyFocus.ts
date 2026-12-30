import type { Analysis, Cell } from './strategyAnalysis';
import { formatCurrency } from './finance';
const brl = (n: Cell) => formatCurrency(Number(n));
const month = (v: Cell) => String(v).split('-').reverse().join('/');
type Highlight = { name: string; value: string; explain: string; size: number; alert?: boolean };
type Panel = { label: string; caption: string; items: Highlight[] };
export function focus(data: Analysis) {
  const rows = (title: string) => data.sheets.find((s) => s.title === title)?.rows || [];
  const panels: Panel[] = [];
  const add = (label: string, caption: string, items: Highlight[]) => {
    if (items.length && panels.length < 2) panels.push({ label, caption, items: items.slice(0, 4) });
  };
  const line = (name: Cell, value: Cell, explain: string, alert = false): Highlight => ({
    name: String(name),
    value: brl(value),
    size: Math.abs(+value),
    explain,
    alert,
  });
  const summary: { label: string; value: string; extra: string }[] = [];
  let heading = '',
    note = '';
  switch (data.title) {
    case 'Inteligência de Custos': {
      heading = 'Concentração e variações de custo';
      const abc = rows('Curva ABC');
      const total = abc.reduce((s, r) => s + Math.round(+r[1] * 100), 0);
      for (const rank of ['A', 'B', 'C']) {
        const set = abc.filter((r) => r[4] === rank);
        const amount = set.reduce((s, r) => s + Math.round(+r[1] * 100), 0);
        if (set.length)
          summary.push({
            label: 'Classe ' + rank + '   ·   ' + set.length + (set.length === 1 ? ' item' : ' itens'),
            value: brl(amount / 100),
            extra: ((100 * amount) / total).toFixed(1).replace('.', ',') + '% dos desembolsos positivos',
          });
      }
      const delta = rows('Variações de custo');
      for (const up of [true, false]) {
        const selected = delta
          .filter((r) => (up ? +r[5] > 0 : +r[5] < 0))
          .sort((a, b) => Math.abs(+b[5]) - Math.abs(+a[5]));
        add(
          up ? 'Maiores altas' : 'Maiores quedas',
          'Comparação com o mês anterior com baixa',
          selected.map((r) => ({
            ...line(
              r[0],
              r[5],
              month(r[1]) + ' · ' + brl(r[3]) + '   →   ' + month(r[2]) + ' · ' + brl(r[4]),
              up,
            ),
            value: (up ? '+ ' : '') + brl(r[5]),
          })),
        );
      }
      note =
        'Cada comparação usa os dois meses indicados. Uma queda nos pagamentos pode refletir mudança de prazo. Verifique preço, volume e prazo antes de concluir.';
      if (!panels.length)
        add(
          'Classe A',
          'Itens que concentram os desembolsos',
          abc.filter((r) => r[4] === 'A').map((r) => line(r[0], r[1], r[2] + ' dos desembolsos positivos')),
        );
      break;
    }
    case 'Controladoria':
      heading = 'Posição financeira da obra';
      add(
        'Verba e compromissos',
        'Valores no recorte selecionado',
        rows('Posição financeira')
          .filter((r) => typeof r[1] === 'number' && +r[1] !== 0)
          .filter((r) => !['Sem orçamento', 'Acima da verba'].includes(String(r[0])))
          .map((r) =>
            line(r[0], r[1], String(r[0]).startsWith('Saldo') ? 'Verba menos desembolsos' : '', +r[1] < 0),
          ),
      );
      add(
        'Movimentação de caixa',
        'Últimos meses com movimentação',
        rows('Caixa acumulado')
          .slice(-4)
          .map((r) =>
            line(
              month(r[0]),
              r[5],
              'Recebimentos ' + brl(+r[1] + +r[2]) + ' · Desembolsos ' + brl(+r[3] + +r[4]),
              +r[5] < 0,
            ),
          ),
      );
      note =
        'O fluxo mensal considera as baixas do período. Os compromissos em aberto ainda não movimentaram o caixa.';
      break;
    case 'Tesouraria':
      heading = 'Agenda financeira e banco';
      add(
        'Fluxo previsto',
        'Por prazo de vencimento',
        rows('Vencimentos')
          .filter((r) => +r[1] || +r[2])
          .map((r) => line(r[0], r[3], 'A receber ' + brl(r[1]) + ' · A pagar ' + brl(r[2]), +r[3] < 0)),
      );
      add(
        'Antecipações em aberto',
        'Saldo a devolver ao banco',
        rows('Antecipações')
          .filter((r) => +r[6] > 0)
          .sort((a, b) => +b[6] - +a[6])
          .map((r) => line('NF ' + r[0], r[6], 'Adiantado ' + brl(r[2]) + ' · Devolvido ' + brl(r[4]), true)),
      );
      if (panels.length)
        add(
          'Resultado por mês',
          'Últimos meses com movimentação',
          rows('Fluxo realizado')
            .slice(-4)
            .map((r) =>
              line(month(r[0]), r[3], 'Recebimentos ' + brl(r[1]) + ' · Desembolsos ' + brl(r[2]), +r[3] < 0),
            ),
        );
      note =
        'O saldo bancário de cada operação depende do vínculo entre o adiantamento e a devolução. Confira juros e tarifas separadamente.';
      break;
    case 'Auditoria Financeira':
      heading = 'Conferência dos totais';
      add(
        'Painel e lançamentos',
        'Diferença entre os valores',
        rows('Integridade').map((r) =>
          line(r[0], r[3], 'Painel ' + brl(r[1]) + ' · Linhas ' + brl(r[2]), +r[3] !== 0),
        ),
      );
      add(
        'Folha e pagamentos',
        'Diferença após conciliação',
        rows('Conciliação da folha').map((r) =>
          line(r[0], r[4], 'Folha ' + brl(r[1]) + ' · Baixado ' + brl(+r[2] + +r[3]), +r[4] !== 0),
        ),
      );
      add(
        'Revisões em aberto',
        'Maior valor de cada tipo, sem somar alertas',
        rows('Pendências por tipo').flatMap((r) => {
          const z = rows('Ocorrências').find(
            (q) => q[1] === r[0] && !['Resolvida', 'Justificada'].includes(String(q[0])),
          );
          return z ? [line(r[0], z[4], r[1] + ' ocorrências · maior valor em ' + z[2], true)] : [];
        }),
      );
      note =
        'Uma diferença de zero confirma a soma das linhas. Indícios de duplicidade exigem conferência dos documentos.';
      break;
    case 'Gestão de Fornecedores':
      heading = 'Compras e negociação';
      add(
        'Preços comparáveis',
        'Diferença potencial pelo menor preço',
        rows('Negociação')
          .filter((r) => +r[4] > 0)
          .sort((a, b) => +b[4] - +a[4])
          .map((r) => line(r[0], r[4], r[1] + ' · de ' + brl(r[2]) + ' a ' + brl(r[3]))),
      );
      add(
        'Contratações recorrentes',
        'Total desembolsado por serviço',
        rows('Recorrências').map((r) => line(r[0], r[5], r[2] + ' meses · ' + r[1])),
      );
      add(
        'Maiores estornos',
        'Devoluções já descontadas do total',
        rows('Fornecedores')
          .filter((r) => +r[3] < 0)
          .sort((a, b) => +a[3] - +b[3])
          .map((r) => line(r[0], r[3], 'Bruto ' + brl(r[2]) + ' · Líquido ' + brl(r[4]))),
      );
      note =
        'Confirme especificações, condições comerciais e prazos. As diferenças de preço são estimativas de negociação.';
      break;
    case 'Desempenho e Melhorias':
      heading = 'Acompanhamento das ações';
      add(
        'Economia declarada',
        'Ações com evidência registrada',
        rows('Plano de ação')
          .filter((r) => r[7] !== 'Sem evidência' && +r[6] > 0)
          .sort((a, b) => +b[6] - +a[6])
          .map((r) => line(r[4], r[6], r[1] + ' · ' + r[7])),
      );
      add(
        'Lições aprendidas',
        'Recomendações para próximas obras',
        rows('Plano de ação')
          .filter((r) => r[8])
          .map((r) => ({ name: String(r[4]), value: String(r[0]), size: 0, explain: String(r[8]) })),
      );
      note =
        'O plano mantém a evidência e o histórico de cada revisão. O valor declarado não é acrescentado ao resultado financeiro.';
  }
  return { panels, summary, heading, note };
}
