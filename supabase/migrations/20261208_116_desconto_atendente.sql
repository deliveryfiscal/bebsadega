-- Libera desconto para a equipe que já pode finalizar vendas.
do $migracao$
declare
  definicao text := pg_get_functiondef('public.finalizar_venda(jsonb)'::regprocedure);
  bloqueio constant text := $trecho$  if v_desconto > 0 and v_eu.papel <> 'dono' then
    raise exception 'Somente o dono pode dar desconto.' using errcode = 'P0001';
  end if;
$trecho$;
begin
  if strpos(definicao, bloqueio) = 0 then
    raise exception 'A regra de desconto esperada não foi encontrada em finalizar_venda.';
  end if;
  execute replace(definicao, bloqueio, '');
end;
$migracao$;
