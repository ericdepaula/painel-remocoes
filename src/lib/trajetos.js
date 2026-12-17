// Trajetos (ida/volta), contagem da franquia e atrasos (spec 5.10).
import { ehIdaVolta } from './campos.js';
import { mesAtual } from './tempo.js';

export function trajetos(sol) {
  const t = [{ perna: 'ida', chamado: sol.h_cham, chegada: sol.h_upa }];
  // A volta existe se foi pedida (h_cham2) OU se a chegada já foi registrada (h_busca), mesmo sem o pedido anotado.
  if (ehIdaVolta(sol.tipo) && (sol.h_cham2 || sol.h_busca)) t.push({ perna: 'volta', chamado: sol.h_cham2, chegada: sol.h_busca });
  // Negado nos tipos só de ida (decisão da gestão, 12/2026): a volta forçada à UPA conta como trajeto. Não há chamado
  // nem chegada próprios: data = retorno do paciente, senão chegada ao destino, senão chegada à unidade; fora dos atrasos.
  else if (!ehIdaVolta(sol.tipo) && sol.desf?.startsWith('Neg') && sol.h_upa) t.push({ perna: 'retorno', chamado: null, chegada: sol.h_ret || sol.h_dest || sol.h_upa });
  return t;
}

// Cada trajeto com chegada registrada conta como uma remoção executada; com `mes`, só os que chegaram nesse mês (Brasília).
export function contaFranquia(sols, mes) {
  const conta = (t) => t.chegada && (!mes || mesAtual(new Date(t.chegada)) === mes);
  return sols.reduce((n, s) => n + trajetos(s).filter(conta).length, 0);
}

// Atraso = diferença bruta (ms) estritamente maior que o limite; só `minutos` é arredondado. Sem chegada: conta até agora (emAberto).
export function atrasos(sols, agoraMs, limiteMin) {
  const out = [];
  for (const s of sols) {
    for (const t of trajetos(s)) {
      if (!t.chamado) continue;
      const ini = new Date(t.chamado).getTime();
      if (t.chegada) {
        const ms = new Date(t.chegada).getTime() - ini;
        if (ms > limiteMin * 60000) out.push({ id: s.id, perna: t.perna, minutos: Math.round(ms / 60000), emAberto: false });
      } else if (s.desf !== 'Cancelada') {
        const ms = agoraMs - ini;
        if (ms > limiteMin * 60000) out.push({ id: s.id, perna: t.perna, minutos: Math.round(ms / 60000), emAberto: true });
      }
    }
  }
  return out;
}
