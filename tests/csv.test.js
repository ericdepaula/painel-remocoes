import { describe, it, expect, vi } from 'vitest';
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

// T11: revogar a URL logo após o clique cancela o download em alguns navegadores (Safari antigo, Firefox).
describe('baixarCSV', () => {
  it('só revoga a URL do arquivo depois do clique, com atraso', async () => {
    const { baixarCSV } = await import('../src/lib/csv.js');
    vi.useFakeTimers();
    const criar = vi.fn(() => 'blob:teste');
    const revogar = vi.fn();
    const orig = { c: URL.createObjectURL, r: URL.revokeObjectURL };
    URL.createObjectURL = criar;
    URL.revokeObjectURL = revogar;
    const clique = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      baixarCSV('x.csv', 'a;b');
      expect(criar).toHaveBeenCalledTimes(1);
      expect(clique).toHaveBeenCalledTimes(1);
      expect(revogar).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);
      expect(revogar).toHaveBeenCalledWith('blob:teste');
    } finally {
      clique.mockRestore();
      URL.createObjectURL = orig.c;
      URL.revokeObjectURL = orig.r;
      vi.useRealTimers();
    }
  });
});
