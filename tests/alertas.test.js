import { describe, it, expect } from 'vitest';
import { estadoAlerta, pendentesConfirmacao } from '../src/lib/alertas.js';

const cfg = { limite_confirmacao_min: 5 };
const t0 = Date.parse('2026-12-14T12:00:00Z');
const min = (n) => new Date(t0 - n * 60000).toISOString();
const base = { desf: 'Em andamento', h_cham: min(0) };

describe('estadoAlerta', () => {
  it('IOT sem confirmação é crítico mesmo com 0 min', () => {
    expect(estadoAlerta({ ...base, iot: true }, t0, cfg)).toBe('critico');
    expect(estadoAlerta({ ...base, vaga_zero: true }, t0, cfg)).toBe('critico');
  });
  it('aguardando até 4 min, atrasado a partir de 5', () => {
    expect(estadoAlerta({ ...base, h_cham: min(4) }, t0, cfg)).toBe('aguardando');
    expect(estadoAlerta({ ...base, h_cham: min(5) }, t0, cfg)).toBe('atrasado');
  });
  it('usa criado_em se h_cham vazio', () => {
    expect(estadoAlerta({ desf: 'Em andamento', h_cham: null, criado_em: min(6) }, t0, cfg)).toBe('atrasado');
  });
  it('confirmado ou não em andamento é ok', () => {
    expect(estadoAlerta({ ...base, iot: true, h_confirm: min(1) }, t0, cfg)).toBe('ok');
    expect(estadoAlerta({ ...base, desf: 'Cancelada', iot: true }, t0, cfg)).toBe('ok');
  });
  it('avalia a perna 2 quando h_cham2 sem h_confirm2', () => {
    const s = { ...base, h_cham: min(60), h_confirm: min(58), h_cham2: min(6) };
    expect(estadoAlerta(s, t0, cfg)).toBe('atrasado');
    expect(estadoAlerta({ ...s, h_confirm2: min(5) }, t0, cfg)).toBe('ok');
  });
  it('pendentesConfirmacao conta os não ok', () => {
    expect(pendentesConfirmacao([{ ...base, iot: true }, { ...base, h_confirm: min(1) }], t0, cfg)).toBe(1);
  });
});
