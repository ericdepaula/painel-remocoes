import { describe, it, expect } from 'vitest';
import { deInputLocal, paraInputLocal, formatarCurto } from '../src/lib/tempo.js';
import { linhaParaForm, formParaLinha, diferenca } from '../src/lib/form.js';
import { camposEditaveis, ehIdaVolta } from '../src/lib/campos.js';

describe('tempo', () => {
  it('converte Brasília <-> ISO', () => {
    expect(deInputLocal('')).toBeNull();
    expect(deInputLocal('2026-12-31T23:30')).toBe('2027-01-01T02:30:00.000Z');
    expect(paraInputLocal('2027-01-01T02:30:00.000Z')).toBe('2026-12-31T23:30');
    expect(formatarCurto('2027-01-01T02:30:00.000Z')).toBe('31/12 23:30');
  });
});

describe('form', () => {
  it('formParaLinha converte tipos e vazio vira null', () => {
    expect(formParaLinha({ iot: 'Sim', h_upa: '', idade: '67' })).toEqual({ iot: true, h_upa: null, idade: '67 anos' });
    expect(formParaLinha({ idade: '8 meses', data_nascimento: '2026-04-18' })).toEqual({ idade: '8 meses', data_nascimento: '2026-04-18' });
    expect(formParaLinha({ pront: 'Não', h_cham: '2026-12-31T23:30' })).toEqual({ pront: false, h_cham: '2027-01-01T02:30:00.000Z' });
  });
  it('linhaParaForm converte para strings', () => {
    expect(linhaParaForm({ iot: true, dva: false, acomp: null, idade: 67, h_upa: '2027-01-01T02:30:00.000Z', nome: 'X', hd: null }))
      .toEqual({ iot: 'Sim', dva: 'Não', acomp: '', idade: '67', h_upa: '2026-12-31T23:30', nome: 'X', hd: '' });
  });
  it('diferenca só traz chaves alteradas e editáveis', () => {
    const ed = new Set(['nome', 'viat']);
    expect(diferenca({ viat: 'A', nome: 'X' }, { viat: 'A', nome: 'Y' }, ed)).toEqual({ nome: 'Y' });
    expect(diferenca({ viat: 'A', nome: 'X', hd: 'a' }, { viat: 'A', nome: 'X', hd: 'b' }, ed)).toEqual({});
  });
});

describe('campos', () => {
  it('camposEditaveis por perfil', () => {
    expect(camposEditaveis('gestao', { gestao_edita_prestador: false }).has('h_upa')).toBe(false);
    expect(camposEditaveis('gestao', { gestao_edita_prestador: true }).has('h_upa')).toBe(true);
    expect(camposEditaveis('prestador', {}).has('nome')).toBe(false);
    expect(camposEditaveis('prestador', {}).has('h_upa')).toBe(true);
    expect(camposEditaveis('upa', {}).has('h_upa')).toBe(false);
  });
  it('ehIdaVolta', () => {
    expect(ehIdaVolta('Avaliação (ida e volta)')).toBe(true);
    expect(ehIdaVolta('Exame (ida e volta)')).toBe(true);
    expect(ehIdaVolta('Transferência')).toBe(false);
  });
});
