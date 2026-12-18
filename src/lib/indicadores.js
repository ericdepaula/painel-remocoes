// Indicadores da competência: porte de renderInd() do protótipo (spec 5.10).
import { contaFranquia, atrasos } from './trajetos.js';
import { NOVA, RETORNANDO, situacao } from './situacao.js';

const dif = (a, b) => (a && b ? (new Date(b) - new Date(a)) / 60000 : null);
const media = (xs) => {
  const v = xs.filter((x) => x != null && x >= 0);
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
};
const conta = (sols, chave) => sols.reduce((g, s) => { const k = chave(s); g[k] = (g[k] || 0) + 1; return g; }, {});

// opts.chegadas/opts.mes: franquia pelo mês da chegada (useFranquiaDoMes); sem eles, conta as próprias `sols`.
export function calcularIndicadores(sols, config, agoraMs, opts = {}) {
  const por = (f) => sols.filter(f);
  const canc = por((s) => s.desf === 'Cancelada');
  const par = (rotulo, a, b) => ({ rotulo, minutos: media(sols.map((s) => dif(s[a], s[b]))) });
  const exec = contaFranquia(opts.chegadas ?? sols, opts.mes);
  return {
    total: sols.length,
    concluidas: por((s) => s.desf?.startsWith('Concl')).length,
    negadas: por((s) => s.desf?.startsWith('Neg')).length,
    canceladas: canc.length,
    novas: por((s) => situacao(s) === NOVA).length,
    andamento: por((s) => situacao(s) === 'Em andamento').length,
    retornando: por((s) => situacao(s) === RETORNANDO).length,
    tempos: [
      par('Liberação da vaga → chamado', 'h_vaga', 'h_cham'),
      par('Chamado → confirmação do prestador', 'h_cham', 'h_confirm'),
      par('Chamado → ambulância na unidade', 'h_cham', 'h_upa'),
      par('Ambulância na unidade → destino', 'h_upa', 'h_dest'),
      par('Ligação do destino → retorno do paciente', 'h_lig', 'h_ret'),
    ],
    franquia: { executadas: exec, limite: config.franquia, excedentes: Math.max(0, exec - config.franquia) },
    atrasos: atrasos(sols, agoraMs, config).length,
    // destino_nome vem do join feito pela camada de dados; senão destino_outro.
    negadosPorDestino: conta(por((s) => s.desf?.startsWith('Neg')), (s) => s.destino_nome || s.destino_outro || 'Não informado'),
    cancPorMotivo: conta(canc, (s) => s.mot_canc || 'Sem motivo informado'),
    cancPorResponsavel: conta(canc, (s) => s.canc_por || 'Não informado'),
    porTipo: conta(sols, (s) => s.tipo),
  };
}
