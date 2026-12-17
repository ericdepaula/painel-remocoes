-- Painel de Remoções — "gestão preenche campos do prestador" só muda pelo banco.
-- A opção saiu da tela de Administração. Sem isto, um login da gestão ainda conseguiria mudá-la
-- pela API. O privilégio de UPDATE passa a ser por coluna, sem gestao_edita_prestador; a leitura,
-- o valor atual e a policy config_alterar_gestao (0002) não mudam.
-- Para mudar, no SQL Editor: update public.config set gestao_edita_prestador = false where id = 1;

revoke update on public.config from authenticated;
grant update (franquia, limite_atraso_min, limite_confirmacao_min) on public.config to authenticated;
