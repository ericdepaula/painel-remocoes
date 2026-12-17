// Texto e destinatários do push por perfil (Edge Function notificar-prestador).
import { describe, it, expect } from 'vitest';
import { perfisDestino, aceita, montarMensagem, urlDoPerfil } from '../supabase/functions/notificar-prestador/mensagem.ts';

const rec = (extra = {}) => ({
  id: 'REM-1', recurso: 'USB – suporte básico', destino_id: 3, destino_nome: 'Hospital X',
  iot: false, vaga_zero: false, desf: null, ...extra,
});
const pay = (evento, extra = {}, rextra = {}) => ({
  type: 'UPDATE', autor: 'upa', evento, essencial: evento !== 'alteracao', campos: [], record: rec(rextra), ...extra,
});

describe('perfisDestino / aceita / urlDoPerfil', () => {
  it('exclui o autor', () => {
    expect(perfisDestino('upa')).toEqual(['prestador', 'gestao']);
    expect(perfisDestino('sistema')).toHaveLength(3);
  });
  it('aceita por modo', () => {
    expect(aceita('essencial', false)).toBe(false);
    expect(aceita('essencial', true)).toBe(true);
    expect(aceita('todas', false)).toBe(true);
  });
  it('url do perfil', () => {
    expect(urlDoPerfil('gestao')).toBe('/gestao');
  });
});

describe('montarMensagem', () => {
  it('nova', () => {
    const m = montarMensagem(pay('nova', { type: 'INSERT' }));
    expect(m).toEqual({ title: 'Nova remoção', body: 'REM-1 · USB · Hospital X', tag: 'REM-1-nova', discreta: false, fixa: true });
  });
  it('nova crítica ganha prefixo e destino vazio vira traço', () => {
    const m = montarMensagem(pay('nova', {}, { iot: true, destino_nome: null }));
    expect(m.title).toBe('CRÍTICA – Nova remoção');
    expect(m.body).toBe('REM-1 · USB · —');
  });
  it('retorno', () => {
    const m = montarMensagem(pay('retorno', {}, { vaga_zero: true }));
    expect(m.title).toBe('CRÍTICA – Retorno de paciente');
    expect(m.tag).toBe('REM-1-retorno');
  });
  it('critica', () => {
    expect(montarMensagem(pay('critica', {}, { iot: true })).title).toBe('CRÍTICA – IOT');
    expect(montarMensagem(pay('critica', {}, { vaga_zero: true })).title).toBe('CRÍTICA – Vaga zero');
    expect(montarMensagem(pay('critica', {}, { iot: true })).body).toBe('REM-1 · USB · Hospital X');
  });
  it('finalizada', () => {
    const m = montarMensagem(pay('finalizada', {}, { desf: 'Concluída – paciente entregue no destino' }));
    expect(m.title).toBe('Remoção finalizada');
    expect(m.body).toBe('REM-1 · Concluída');
  });
  it('reaberta', () => {
    const m = montarMensagem(pay('reaberta'));
    expect(m.title).toBe('Remoção de volta em andamento');
    expect(m.body).toBe('REM-1');
  });
  it('alteracao: não essencial, discreta, tag só com id', () => {
    const m = montarMensagem(pay('alteracao', { autor: 'gestao', campos: ['h_upa', 'viat'] }));
    expect(m.title).toBe('Alteração – Gestão');
    expect(m.body).toBe('REM-1 · chegada à unidade, viatura');
    expect(m.tag).toBe('REM-1');
    expect(m.discreta).toBe(true);
  });
  it('alteracao com 5 campos mostra 3 e +2', () => {
    const m = montarMensagem(pay('alteracao', { campos: ['nome', 'hd', 'viat', 'h_upa', 'obs'] }));
    expect(m.body).toBe('REM-1 · paciente, hipótese diagnóstica, viatura +2');
  });
  it('destino_id e destino_outro viram "destino" uma vez', () => {
    const m = montarMensagem(pay('alteracao', { campos: ['destino_id', 'destino_outro'] }));
    expect(m.body).toBe('REM-1 · destino');
  });
  it('coluna sem rótulo vira "outros dados"', () => {
    expect(montarMensagem(pay('alteracao', { campos: ['xyz'] })).body).toBe('REM-1 · outros dados');
  });
  it('nunca vaza valores', () => {
    const m = montarMensagem(pay('alteracao', { campos: ['nome', 'hd'] }, { nome: 'Sigiloso', hd: 'Infarto', destino_outro: 'Rua A' }));
    expect(JSON.stringify(m)).not.toMatch(/Sigiloso|Infarto|Rua A/);
  });
});


describe('fixa: só nova, retorno e crítica ficam presas na tela', () => {
  const rec = { id: 'REM-9', recurso: 'USB', destino_nome: 'H', iot: false, vaga_zero: false, desf: 'Alta' };
  it.each([['nova', true], ['retorno', true], ['critica', true], ['finalizada', false], ['reaberta', false]])(
    '%s -> fixa %s', (evento, fixa) => {
      expect(montarMensagem({ autor: 'upa', evento, essencial: true, record: rec }).fixa).toBe(fixa);
    });
  it('alteração comum nunca é fixa', () => {
    expect(montarMensagem({ autor: 'upa', evento: 'alteracao', essencial: false, campos: ['obs'], record: rec }).fixa).toBe(false);
  });
});
