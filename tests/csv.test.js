import { describe, it, expect } from 'vitest';
import { paraCSV } from '../src/lib/csv.js';

describe('paraCSV', () => {
  it('BOM, aspas e rótulos', () => {
    const s = paraCSV([{ nome: 'a;b', obs: 'diz "oi"', sisreg: null }], ['nome', 'obs', 'sisreg']);
    expect(s.startsWith('\uFEFF')).toBe(true);
    expect(s).toContain('"a;b"');
    expect(s).toContain('"diz ""oi"""');
    expect(s.split('\r\n')[0]).toBe('\uFEFFNome do paciente;Observações sobre o desfecho;Nº SISREG');
  });
});

describe('paraCSV com rótulos próprios', () => {
  it('usa o override antes de ROTULOS', () => {
    const s = paraCSV([{ id: 'R1', x: 'a' }], ['id', 'x'], { id: 'Nº', x: 'Coluna X' });
    expect(s.split('\r\n')[0]).toBe('\uFEFFNº;Coluna X');
  });
});
