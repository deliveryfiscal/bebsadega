alter table public.caixas
  add column responsavel_id uuid references public.funcionarios(id) on delete set null,
  add column responsavel_nome text;

create function public.abrir_caixa(p_valor numeric, p_terminal integer, p_responsavel uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_nome text;
  v_caixa uuid;
begin
  perform public._eu();
  select nome into v_nome from public.funcionarios where id = p_responsavel and ativo for share;
  if not found then
    raise exception 'Selecione um funcionário ativo para o caixa.';
  end if;
  v_caixa := public.abrir_caixa(p_valor, p_terminal);
  update public.caixas set responsavel_id = p_responsavel, responsavel_nome = v_nome where id = v_caixa;
  return v_caixa;
end $$;

revoke all on function public.abrir_caixa(numeric, integer, uuid) from public, anon;
grant execute on function public.abrir_caixa(numeric, integer, uuid) to authenticated;
notify pgrst, 'reload schema';
