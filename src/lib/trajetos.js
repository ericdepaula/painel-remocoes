// Trajetos (ida/volta), contagem da franquia e atrasos (spec 5.10).
import { VAGA_ZERO, aceitaRetorno, ehIdaVolta, tipoVaga } from './campos.js';
import { mesAtual } from './tempo.js';

export function trajetos(sol) {
  const t = [{ perna: 'ida', chamado: sol.h_cham, chegada: sol.h_upa }];
  // A volta existe se foi pedida (h_cham2) OU se a chegada já foi registrada (h_busca), mesmo sem o pedido anotado.
  // Vale para ida e volta e para Transferência com "Retorno para Unidade": a volta é a 2ª remoção.
  if (aceitaRetorno(sol.tipo) && (sol.h_cham2 || sol.h_busca)) t.push({ perna: 'volta', chamado: sol.h_cham2, chegada: sol.h_busca });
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

// Limite (min) entre o chamado e a chegada da ambulância na UPA, pelo tipo de vaga (tabela config, 0012).
export function limiteAtraso(sol, config) {
  const vaga = tipoVaga(sol);
  if (vaga === VAGA_ZERO) return config.limite_vaga_zero_min;
  if (vaga === 'UTI') return config.limite_vaga_uti_min;
  return config.limite_atraso_min; // Enfermaria, Sem vaga e não informado
}

// Só a ida tem limite (decisão do dono, 12/2026): a volta não conta atraso.
// Atraso = diferença bruta (ms) estritamente maior que o limite; só `minutos` é arredondado. Sem chegada: conta até agora (emAberto).
export function atrasos(sols, agoraMs, config) {
  const out = [];
  for (const s of sols) {
    const emAberto = !s.h_upa;
    if (!s.h_cham || (emAberto && s.desf === 'Cancelada')) continue;
    const ms = (emAberto ? agoraMs : new Date(s.h_upa).getTime()) - new Date(s.h_cham).getTime();
    const limite = limiteAtraso(s, config);
    if (ms > limite * 60000) out.push({ id: s.id, vaga: tipoVaga(s) ?? 'Não informado', limite, minutos: Math.round(ms / 60000), emAberto });
  }
  return out;
}
