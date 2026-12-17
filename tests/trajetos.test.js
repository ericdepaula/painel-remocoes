import { describe, it, expect } from 'vitest';
import { trajetos, contaFranquia, atrasos } from '../src/lib/trajetos.js';

const t0 = Date.parse('2026-12-14T12:00:00Z');
const min = (n) => new Date(t0 + n * 60000).toISOString();

describe('trajetos', () => {
  it('ida e volta só com h_cham2', () => {
    expect(trajetos({ tipo: 'Exame (ida e volta)', h_cham: min(0), h_upa: min(10), h_cham2: min(100), h_busca: min(120) }))
      .toEqual([{ perna: 'ida', chamado: min(0), chegada: min(10) }, { perna: 'volta', chamado: min(100), chegada: min(120) }]);
    expect(trajetos({ tipo: 'Transferência', h_cham: min(0), h_cham2: min(5) })).toHaveLength(1);
  });
  it('contaFranquia com mês: conta pela chegada em Brasília', () => {
    // 01/12 02:00 UTC = 30/11 23:00 em Brasília
    const s = { tipo: 'Transferência', h_cham: '2026-12-01T01:00:00Z', h_upa: '2026-12-01T02:00:00Z' };
    expect(contaFranquia([s], '2026-11')).toBe(1);
    expect(contaFranquia([s], '2026-12')).toBe(0);
  });
  it('negado com retorno à origem (só ida) conta 2; ida e volta negado não ganha trajeto extra', () => {
    const neg = { tipo: 'Transferência', desf: 'Negado – retorno à origem', h_cham: min(0), h_upa: min(10), h_dest: min(40) };
    expect(contaFranquia([neg])).toBe(2);
    expect(trajetos(neg)[1]).toEqual({ perna: 'retorno', chamado: null, chegada: min(40) });
    expect(contaFranquia([{ ...neg, h_upa: null, h_dest: null }])).toBe(0);
    expect(contaFranquia([{ ...neg, tipo: 'Exame (ida e volta)', h_busca: min(100), h_ret: min(130) }])).toBe(2);
    expect(atrasos([{ ...neg, id: 'N' }], t0, 120)).toEqual([]);
  });
  it('volta com chegada registrada conta mesmo sem h_cham2', () => {
    expect(contaFranquia([{ tipo: 'Exame (ida e volta)', h_cham: min(0), h_upa: min(10), h_busca: min(120) }])).toBe(2);
    expect(atrasos([{ id: 'R', tipo: 'Exame (ida e volta)', h_cham: min(0), h_upa: min(10), h_busca: min(120) }], t0, 120)).toEqual([]);
  });
  it('contaFranquia', () => {
    expect(contaFranquia([
      { tipo: 'Avaliação (ida e volta)', h_cham: min(0), h_upa: min(5), h_cham2: min(50), h_busca: min(60) },
      { tipo: 'Transferência', h_cham: min(0), h_upa: min(5) },
      { tipo: 'Transferência', h_cham: min(0), desf: 'Cancelada' },
    ])).toBe(3);
  });
});

describe('atrasos', () => {
  const s = (o) => ({ id: 'R1', tipo: 'Transferência', desf: 'Em andamento', h_cham: min(0), ...o });
  it('121 min conta, 120 não', () => {
    expect(atrasos([s({ h_upa: min(121) })], t0, 120)).toEqual([{ id: 'R1', perna: 'ida', minutos: 121, emAberto: false }]);
    expect(atrasos([s({ h_upa: min(120) })], t0, 120)).toEqual([]);
  });
  it('sem chegada há 130 min fica em aberto', () => {
    expect(atrasos([s({ h_cham: min(-130) })], t0, 120)).toEqual([{ id: 'R1', perna: 'ida', minutos: 130, emAberto: true }]);
  });
  it('ignora cancelada sem chegada', () => {
    expect(atrasos([s({ h_cham: min(-130), desf: 'Cancelada' })], t0, 120)).toEqual([]);
  });
  it('compara a diferença bruta: 120 min 30 s com limite 120 é atraso', () => {
    const r = atrasos([s({ h_upa: new Date(t0 + 120.5 * 60000).toISOString() })], t0, 120);
    expect(r).toHaveLength(1);
    expect(r[0].minutos).toBe(121);
    expect(atrasos([s({ h_upa: min(120) })], t0, 120)).toEqual([]);
  });
  it('120 min 20 s também é atraso; só o minutos informado é arredondado', () => {
    const r = atrasos([s({ h_upa: new Date(t0 + 120 * 60000 + 20000).toISOString() })], t0, 120);
    expect(r).toEqual([{ id: 'R1', perna: 'ida', minutos: 120, emAberto: false }]);
  });
});
