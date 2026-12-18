import { describe, it, expect } from 'vitest';
import { trajetos, contaFranquia, atrasos, limiteAtraso } from '../src/lib/trajetos.js';

const t0 = Date.parse('2026-12-14T12:00:00Z');
const min = (n) => new Date(t0 + n * 60000).toISOString();
const cfg = { limite_atraso_min: 120, limite_vaga_zero_min: 30, limite_vaga_uti_min: 60 };

describe('trajetos', () => {
  it('ida e volta só com h_cham2', () => {
    expect(trajetos({ tipo: 'Exame (ida e volta)', h_cham: min(0), h_upa: min(10), h_cham2: min(100), h_busca: min(120) }))
      .toEqual([{ perna: 'ida', chamado: min(0), chegada: min(10) }, { perna: 'volta', chamado: min(100), chegada: min(120) }]);
    expect(trajetos({ tipo: 'Alta para casa', h_cham: min(0), h_cham2: min(5) })).toHaveLength(1);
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
    expect(atrasos([{ ...neg, id: 'N' }], t0, cfg)).toEqual([]);
  });
  it('transferência com "Retorno para Unidade" conta 2 (ida + volta), também quando negada', () => {
    const tr = { tipo: 'Transferência', h_cham: min(0), h_upa: min(10), h_cham2: min(100), h_busca: min(120) };
    expect(trajetos(tr)[1]).toEqual({ perna: 'volta', chamado: min(100), chegada: min(120) });
    expect(contaFranquia([tr])).toBe(2);
    expect(contaFranquia([{ ...tr, desf: 'Negado – retorno à origem', h_dest: min(40), h_ret: min(150) }])).toBe(2);
    expect(contaFranquia([{ ...tr, h_busca: null }])).toBe(1);
    expect(atrasos([{ ...tr, id: 'T', h_upa: min(10) }], t0 + 600 * 60000, cfg)).toEqual([]);
  });
  it('volta com chegada registrada conta mesmo sem h_cham2', () => {
    expect(contaFranquia([{ tipo: 'Exame (ida e volta)', h_cham: min(0), h_upa: min(10), h_busca: min(120) }])).toBe(2);
    expect(atrasos([{ id: 'R', tipo: 'Exame (ida e volta)', h_cham: min(0), h_upa: min(10), h_busca: min(120) }], t0, cfg)).toEqual([]);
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
    expect(atrasos([s({ h_upa: min(121) })], t0, cfg)).toEqual([{ id: 'R1', vaga: 'Não informado', limite: 120, minutos: 121, emAberto: false }]);
    expect(atrasos([s({ h_upa: min(120) })], t0, cfg)).toEqual([]);
  });
  it('sem chegada há 130 min fica em aberto', () => {
    expect(atrasos([s({ h_cham: min(-130) })], t0, cfg)).toEqual([{ id: 'R1', vaga: 'Não informado', limite: 120, minutos: 130, emAberto: true }]);
  });
  it('ignora cancelada sem chegada', () => {
    expect(atrasos([s({ h_cham: min(-130), desf: 'Cancelada' })], t0, cfg)).toEqual([]);
  });
  it('compara a diferença bruta: 120 min 30 s com limite 120 é atraso', () => {
    const r = atrasos([s({ h_upa: new Date(t0 + 120.5 * 60000).toISOString() })], t0, cfg);
    expect(r).toHaveLength(1);
    expect(r[0].minutos).toBe(121);
    expect(atrasos([s({ h_upa: min(120) })], t0, cfg)).toEqual([]);
  });
  it('120 min 20 s também é atraso; só o minutos informado é arredondado', () => {
    const r = atrasos([s({ h_upa: new Date(t0 + 120 * 60000 + 20000).toISOString() })], t0, cfg);
    expect(r).toEqual([{ id: 'R1', vaga: 'Não informado', limite: 120, minutos: 120, emAberto: false }]);
  });
  it.each([
    ['Vaga zero', { tipo_vaga: 'Vaga zero' }, 30],
    ['vaga zero registrada antes do campo', { vaga_zero: true }, 30],
    ['UTI', { tipo_vaga: 'UTI' }, 60],
    ['Enfermaria', { tipo_vaga: 'Enfermaria' }, 120],
    ['Sem vaga', { tipo_vaga: 'Sem vaga' }, 120],
    ['sem tipo informado', {}, 120],
  ])('limite de %s', (_n, vaga, limite) => {
    expect(limiteAtraso(vaga, cfg)).toBe(limite);
    expect(atrasos([s({ ...vaga, h_upa: min(limite) })], t0, cfg)).toEqual([]);
    expect(atrasos([s({ ...vaga, h_upa: min(limite + 1) })], t0, cfg)).toMatchObject([{ limite, minutos: limite + 1 }]);
  });
  it('a volta não conta atraso', () => {
    expect(atrasos([s({ tipo: 'Exame (ida e volta)', h_upa: min(10), h_cham2: min(100), h_busca: min(400) })], t0, cfg)).toEqual([]);
  });
});
