import { describe, it, expect } from 'vitest';
import { calcularIndicadores } from '../src/lib/indicadores.js';

const t0 = Date.parse('2026-12-14T12:00:00Z');
const min = (n) => new Date(t0 + n * 60000).toISOString();
const cfg = { franquia: 400, limite_atraso_min: 120, limite_vaga_zero_min: 30, limite_vaga_uti_min: 60, limite_confirmacao_min: 5 };
const sols = [
  { id: 'A', tipo: 'Transferência', desf: 'Concluída – paciente entregue no destino', h_vaga: min(-10), h_cham: min(0), h_confirm: min(2), h_upa: min(20), h_dest: min(50), destino_nome: 'HC' },
  { id: 'B', tipo: 'Avaliação (ida e volta)', desf: 'Negado – retorno à origem', h_cham: min(0), h_upa: min(30), h_cham2: min(100), h_busca: min(110), destino_nome: 'HC' },
  { id: 'C', tipo: 'Transferência', desf: 'Cancelada', canc_por: 'UPA', mot_canc: 'Paciente evoluiu a óbito', h_cham: min(0) },
  { id: 'D', tipo: 'Exame (ida e volta)', desf: 'Em andamento', h_cham: min(0), destino_outro: 'Clínica X' },
];

describe('calcularIndicadores', () => {
  it('contagens e agrupamentos', () => {
    const r = calcularIndicadores(sols, cfg, t0 + 500 * 60000);
    expect([r.total, r.concluidas, r.negadas, r.canceladas, r.novas, r.andamento]).toEqual([4, 1, 1, 1, 1, 0]);
    const recebida = calcularIndicadores([{ ...sols[3], h_confirm: min(1) }], cfg, t0);
    expect([recebida.novas, recebida.andamento]).toEqual([0, 1]);
    const voltando = calcularIndicadores([{ ...sols[3], h_confirm: min(1), h_cham2: min(90) }], cfg, t0);
    expect([voltando.andamento, voltando.retornando]).toEqual([0, 1]);
    expect(r.franquia).toEqual({ executadas: 3, limite: 400, excedentes: 0 });
    expect(r.negadosPorDestino).toEqual({ HC: 1 });
    expect(r.cancPorMotivo).toEqual({ 'Paciente evoluiu a óbito': 1 });
    expect(r.cancPorResponsavel).toEqual({ UPA: 1 });
    expect(r.porTipo).toEqual({ Transferência: 2, 'Avaliação (ida e volta)': 1, 'Exame (ida e volta)': 1 });
    expect(r.atrasos).toBe(1);
  });
  it('tempos médios', () => {
    const r = calcularIndicadores(sols, cfg, t0);
    const m = Object.fromEntries(r.tempos.map((x) => [x.rotulo, x.minutos]));
    expect(m['Liberação da vaga → chamado']).toBe(10);
    expect(m['Chamado → confirmação do prestador']).toBe(2);
    expect(m['Chamado → ambulância na unidade']).toBe(25);
    expect(m['Ambulância na unidade → destino']).toBe(30);
    expect(m['Ligação do destino → retorno do paciente']).toBeNull();
  });
  it('excedentes com limite 2 e 3 trajetos', () => {
    expect(calcularIndicadores(sols, { ...cfg, franquia: 2 }, t0).franquia.excedentes).toBe(1);
  });
  it('agrupa por destino_outro e Não informado', () => {
    const r = calcularIndicadores([{ desf: 'Negado – retorno à origem', destino_outro: 'Z' }, { desf: 'Negado – retorno à origem' }], cfg, t0);
    expect(r.negadosPorDestino).toEqual({ Z: 1, 'Não informado': 1 });
  });
});
