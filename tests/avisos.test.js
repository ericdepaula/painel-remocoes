// Central de notificações: avisos montados do historico com as regras do push (push_evento, 0007).
import { describe, it, expect } from 'vitest'
import { classificar, haQuanto, montarAvisos } from '../src/lib/avisos.js'

const T1 = '2026-12-17T10:00:00.000+00:00'
const T2 = '2026-12-17T10:05:00.000+00:00'
const h = (campo, anterior, novo, extra = {}) => ({
  solicitacao_id: 'REM-1', campo, valor_anterior: anterior, valor_novo: novo, perfil: 'upa', em: T1, ...extra,
})
const ficha = { id: 'REM-1', recurso: 'USB – suporte básico', destino_nome: 'Hospital X', iot: false, vaga_zero: false, desf: 'Em andamento' }

describe('classificar', () => {
  it('criada = nova', () => expect(classificar([h('(criada)', null, null)]).evento).toBe('nova'))
  it('finalizada e reaberta', () => {
    expect(classificar([h('desf', 'Em andamento', 'Concluída')]).evento).toBe('finalizada')
    expect(classificar([h('desf', 'Concluída', 'Em andamento')]).evento).toBe('reaberta')
    expect(classificar([h('desf', 'Concluída', 'Negado')])).toBeNull()
  })
  it('crítica e retorno', () => {
    expect(classificar([h('iot', 'false', 'true')]).evento).toBe('critica')
    expect(classificar([h('h_cham2', null, T1)]).evento).toBe('retorno')
  })
  it('Recebido do prestador é essencial', () => {
    expect(classificar([h('h_confirm', null, T1)])).toMatchObject({ evento: 'confirmada', essencial: true })
    expect(classificar([h('h_confirm2', null, T1)]).evento).toBe('confirmada')
  })
  it('alteração comum não é essencial; metadados não contam', () => {
    expect(classificar([h('viat', null, 'X'), h('editado_por_nome', 'a', 'b')])).toEqual({ evento: 'alteracao', essencial: false, campos: ['viat'] })
    expect(classificar([h('editado_por_nome', 'a', 'b')])).toBeNull()
    expect(classificar([h('(reaberta)', null, null)])).toBeNull()
  })
  it('correção em ficha já finalizada não avisa', () => {
    expect(classificar([h('obs', null, 'x', { em: T2 })], { finalizado_em: T1 })).toBeNull()
  })
})

describe('montarAvisos', () => {
  it('um salvamento = um aviso, mais novo primeiro, com o texto do push', () => {
    const avisos = montarAvisos([
      h('viat', null, 'X', { em: T2, perfil: 'prestador' }), h('h_upa', null, T2, { em: T2, perfil: 'prestador' }),
      h('(criada)', null, null),
    ], [ficha])
    expect(avisos).toHaveLength(2)
    expect(avisos[0]).toMatchObject({ id: 'REM-1', titulo: 'Alteração – Prestador', texto: 'REM-1 · chegada à unidade, viatura', essencial: false })
    expect(avisos[1]).toMatchObject({ titulo: 'Nova remoção', texto: 'REM-1 · USB · Hospital X', essencial: true })
  })
})

it('haQuanto', () => {
  const agora = Date.parse(T1)
  expect(haQuanto(T1, agora)).toBe('agora')
  expect(haQuanto(T1, agora + 5 * 60000)).toBe('há 5 min')
  expect(haQuanto(T1, agora + 3 * 3600000)).toBe('há 3 h')
  expect(haQuanto(T1, agora + 30 * 3600000)).toBe('ontem')
})
