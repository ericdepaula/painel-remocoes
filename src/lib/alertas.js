// Estado de alerta de confirmação por solicitação (spec 5.9).
const ms = (iso) => new Date(iso).getTime();

// Avalia a perna ativa: perna 2 se h_cham2 sem h_confirm2, senão perna 1.
export function estadoAlerta(sol, agoraMs, config) {
  if (sol.desf !== 'Em andamento') return 'ok';
  const perna2 = Boolean(sol.h_cham2) && !sol.h_confirm2;
  const confirmado = perna2 ? false : Boolean(sol.h_confirm);
  if (confirmado) return 'ok';
  if (sol.iot || sol.vaga_zero) return 'critico';
  const ref = perna2 ? sol.h_cham2 : (sol.h_cham || sol.criado_em);
  const min = (agoraMs - ms(ref)) / 60000;
  return min >= config.limite_confirmacao_min ? 'atrasado' : 'aguardando';
}

export function pendentesConfirmacao(sols, agoraMs = Date.now(), config = { limite_confirmacao_min: 5 }) {
  return sols.filter((s) => estadoAlerta(s, agoraMs, config) !== 'ok').length;
}
