// Ferramenta de banco para desenvolvimento: aplica migrations, roda o seed e os
// testes pgTAP no projeto Supabase de desenvolvimento pela Management API (HTTPS),
// porque a rede corporativa bloqueia as portas do Postgres (5432/6543) e não há Docker.
//
// Uso:
//   node scripts/db.mjs push            aplica migrations ainda não aplicadas (em ordem de nome)
//   node scripts/db.mjs seed            roda supabase/seed.sql (idempotente; SÓ DESENVOLVIMENTO)
//   node scripts/db.mjs test            carrega supabase/tests/*.sql e roda runtests('tests','^test_')
//   node scripts/db.mjs sql "<query>"   consulta avulsa; imprime as linhas em JSON
//   node scripts/db.mjs vault-set <nome> <VARIAVEL>
//                                       cria/atualiza o segredo <nome> no Supabase Vault com o
//                                       valor da variável <VARIAVEL> do .env (valor nunca impresso).
//                                       Ex.: vault-set notificar_prestador_url NOTIFICAR_PRESTADOR_URL
//                                            vault-set notificar_prestador_secret WEBHOOK_SECRET (spec 5.5)
//
// Opção --env <arquivo> (padrão .env) escolhe o arquivo de variáveis, ex.: push --env .env.producao.
// seed e test só rodam se o projeto alvo == SUPABASE_DEV_REF (falha fechada; scripts/guarda.mjs).
//
// Variáveis lidas do .env (nunca impressas): SUPABASE_ACCESS_TOKEN e SUPABASE_PROJECT_REF
// (ou, na falta deste, o subdomínio de SUPABASE_URL / VITE_SUPABASE_URL).
// As migrations aplicadas ficam em supabase_migrations.schema_migrations, no mesmo
// formato usado pela Supabase CLI, para que a CLI as reconheça no futuro.

import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { recusaProducao } from './guarda.mjs'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')

// Opção --env <arquivo> (padrão .env, relativo à raiz do projeto): escolhe o arquivo de variáveis.
// Ex.: node scripts/db.mjs push --env .env.producao. Removida de argv antes de ler o comando.
const argv = process.argv.slice(2)
const iEnv = argv.indexOf('--env')
let arqEnv = '.env'
if (iEnv >= 0) {
  arqEnv = argv[iEnv + 1]
  if (!arqEnv) { console.error('--env exige o nome do arquivo (ex.: --env .env.producao)'); process.exit(2) }
  argv.splice(iEnv, 2)
}

function lerEnv() {
  const env = { ...process.env }
  const arq = join(raiz, arqEnv)
  if (!existsSync(arq) && arqEnv !== '.env') {
    console.error(`arquivo de variáveis não encontrado: ${arqEnv}`)
    process.exit(2)
  }
  if (existsSync(arq)) {
    for (const linha of readFileSync(arq, 'utf8').split(/\r?\n/)) {
      const m = linha.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/)
      if (!m) continue
      let v = m[2]
      if (/^(['"]).*\1$/.test(v)) v = v.slice(1, -1)
      if (env[m[1]] === undefined || env[m[1]] === '') env[m[1]] = v
    }
  }
  return env
}

const env = lerEnv()
const token = env.SUPABASE_ACCESS_TOKEN
const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL || ''
const ref = env.SUPABASE_PROJECT_REF || (url.match(/^https?:\/\/([a-z0-9]+)\./i) || [])[1]

if (!token || !ref) {
  console.error('Faltam SUPABASE_ACCESS_TOKEN e/ou SUPABASE_PROJECT_REF (ou SUPABASE_URL) no .env')
  process.exit(2)
}

// Executa um script SQL (pode ter vários comandos). A API devolve as linhas do último comando.
async function sql(query) {
  const resp = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  })
  const texto = await resp.text()
  let corpo
  try { corpo = JSON.parse(texto) } catch { corpo = texto }
  if (!resp.ok) {
    const msg = typeof corpo === 'object' && corpo ? corpo.message || JSON.stringify(corpo) : corpo
    throw new Error(`HTTP ${resp.status}: ${msg}`.split(token).join('***'))
  }
  return corpo
}

const q = (s) => `'${String(s).replace(/'/g, "''")}'`

async function push() {
  await sql(`create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version text primary key, name text, statements text[]);`)
  const aplicadas = new Set((await sql('select version from supabase_migrations.schema_migrations')).map((r) => r.version))
  const dir = join(raiz, 'supabase', 'migrations')
  const arquivos = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.sql')).sort() : []
  let n = 0
  for (const f of arquivos) {
    const version = f.split('_')[0]
    if (aplicadas.has(version)) continue
    const name = f.slice(version.length + 1, -4)
    const corpo = readFileSync(join(dir, f), 'utf8')
    // Migration e registro na mesma requisição: a API roda tudo numa transação implícita,
    // então se a migration falhar o registro também não é gravado.
    await sql(`${corpo}
;
insert into supabase_migrations.schema_migrations (version, name, statements)
values (${q(version)}, ${q(name)}, array[${q(corpo)}]);`)
    console.log(`aplicada: ${f}`)
    n++
  }
  console.log(n ? `${n} migration(s) aplicada(s)` : 'nada a aplicar')
}

async function seed() {
  await sql(readFileSync(join(raiz, 'supabase', 'seed.sql'), 'utf8'))
  console.log('seed aplicado')
}

async function test() {
  // Remove funções tests.test_* antigas (de arquivos apagados/renomeados) antes de recarregar.
  await sql(`create extension if not exists pgtap with schema extensions;
create schema if not exists tests;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p
           where p.pronamespace = 'tests'::regnamespace and p.proname like 'test\\_%'
  loop execute 'drop function ' || f; end loop;
end $$;`)
  const dir = join(raiz, 'supabase', 'tests')
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    try {
      await sql(readFileSync(join(dir, f), 'utf8'))
    } catch (e) {
      console.error(`erro ao carregar ${f}: ${e.message}`)
      process.exitCode = 1; return
    }
  }
  const linhas = await sql(`select * from extensions.runtests('tests'::name, '^test_')`)
  let falhou = false
  for (const r of linhas) {
    const l = r.runtests ?? Object.values(r)[0]
    console.log(l)
    if (/^\s*not ok/.test(l) || l.startsWith('# Looks like you failed')) falhou = true
  }
  if (!linhas.length) { console.error('nenhum teste encontrado'); falhou = true }
  process.exitCode = falhou ? 1 : 0
}

// Grava um segredo no Vault (usado pelo gatilho de push da 0005) sem imprimir o valor.
async function vaultSet() {
  const [nome, variavel] = args
  if (!/^[a-z_][a-z0-9_]*$/.test(nome || '') || !variavel) {
    throw new Error('uso: node scripts/db.mjs vault-set <nome> <VARIAVEL_DO_ENV>')
  }
  const valor = env[variavel]
  if (!valor) throw new Error(`variável ${variavel} vazia ou ausente no .env`)
  try {
    await sql(`do $$ declare v_id uuid; begin
  select id into v_id from vault.secrets where name = ${q(nome)};
  if v_id is null then perform vault.create_secret(${q(valor)}, ${q(nome)});
  else perform vault.update_secret(v_id, ${q(valor)}); end if;
end $$;`)
  } catch (e) {
    throw new Error(e.message.split(valor).join('***'))
  }
  console.log(`segredo ${nome} gravado no Vault`)
}

const [cmd, ...args] = argv
// Guarda de produção: seed e test só rodam no projeto de SUPABASE_DEV_REF (ver guarda.mjs).
const recusa = recusaProducao(cmd, ref, env.SUPABASE_DEV_REF, env.SUPABASE_PROD_REF)
if (recusa) { console.error(recusa); process.exit(3) }
const comandos = {
  push,
  seed,
  test,
  'vault-set': vaultSet,
  sql: async () => console.log(JSON.stringify(await sql(args.join(' ')), null, 2)),
}
if (!comandos[cmd]) {
  console.error('uso: node scripts/db.mjs push|seed|test|sql "<query>"|vault-set <nome> <VARIAVEL>')
  process.exit(2)
}
comandos[cmd]().catch((e) => { console.error(e.message); process.exitCode = 1 })
