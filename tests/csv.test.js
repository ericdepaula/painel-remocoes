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
