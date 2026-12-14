// Trajetos (ida/volta), contagem da franquia e atrasos (spec 5.10).
import { ehIdaVolta } from './campos.js';

export function trajetos(sol) {
  const t = [{ perna: 'ida', chamado: sol.h_cham, chegada: sol.h_upa }];
  if (ehIdaVolta(sol.tipo) && sol.h_cham2) t.push({ perna: 'volta', chamado: sol.h_cham2, chegada: sol.h_busca });
  return t;
}

// Cada trajeto com chegada registrada conta como uma remoção executada.
export function contaFranquia(sols) {
  return sols.reduce((n, s) => n + trajetos(s).filter((t) => t.chegada).length, 0);
}

// Atraso = minutos acima do limite (estritamente maior). Sem chegada: conta até agora (emAberto).
export function atrasos(sols, agoraMs, limiteMin) {
  const out = [];
  for (const s of sols) {
    for (const t of trajetos(s)) {
      if (!t.chamado) continue;
      const ini = new Date(t.chamado).getTime();
      if (t.chegada) {
        const minutos = Math.round((new Date(t.chegada).getTime() - ini) / 60000);
        if (minutos > limiteMin) out.push({ id: s.id, perna: t.perna, minutos, emAberto: false });
      } else if (s.desf !== 'Cancelada') {
        const minutos = Math.round((agoraMs - ini) / 60000);
        if (minutos > limiteMin) out.push({ id: s.id, perna: t.perna, minutos, emAberto: true });
      }
    }
  }
  return out;
}
