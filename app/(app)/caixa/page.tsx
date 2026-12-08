"use client";

import { useCallback, useEffect, useState } from "react";
import { useLoja, useAoMudar } from "@/lib/loja";
import { useSessao } from "@/lib/sessao";
import { supabase } from "@/lib/supabase";
import { rpc } from "@/lib/acoes";
import { brl, dataHora, lerValor } from "@/lib/formato";
import type { Caixa, ResumoCaixa } from "@/lib/tipos";
import { BotaoAcao, Janela, Numero, Titulo, Vazio, useAviso } from "@/components/ui";

type Movimento = { id: string; tipo: "sangria" | "suprimento"; valor: number; descricao: string; criado_em: string; criado_por_nome: string; cancelado: boolean };

export default function CaixaPagina() {
  const { caixa, caixas, terminal, selecionarTerminal } = useLoja();
  return <div className="space-y-4">
    <label className="block max-w-xs text-sm">Caixa deste computador
      <select className="campo mt-1" value={terminal} onChange={(e) => selecionarTerminal(Number(e.target.value))}>
        {[1, 2].map((n) => <option key={n} value={n}>Caixa {n} · {caixas.some((c) => c.terminal === n) ? "aberto" : "fechado"}</option>)}
      </select>
    </label>
    <PainelCaixa key={caixa?.id ?? terminal} />
  </div>;
}

function PainelCaixa() {
  const { caixa, terminal, funcionarios, recarregar } = useLoja();
  const { eu } = useSessao();
  const dono = eu?.papel === "dono";
  const avisar = useAviso();
  const [resumo, setResumo] = useState<ResumoCaixa | null>(null);
  const [movs, setMovs] = useState<Movimento[]>([]);
  const [historico, setHistorico] = useState<Caixa[] | null>(null);
  const [responsavel, setResponsavel] = useState("");
  const ativos = funcionarios.filter((f) => f.ativo).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const selecaoValida = ativos.some((f) => f.id === responsavel);
  const [valorAbrir, setValorAbrir] = useState("");
  const [mov, setMov] = useState<null | "sangria" | "suprimento">(null);
  const [fechar, setFechar] = useState(false);

  const carregar = useCallback(async () => {
    // Totais, sangrias e histórico do caixa: só o dono.
    if (!dono) return;
    if (caixa) {
      const [r, m] = await Promise.all([
        rpc<ResumoCaixa>("resumo_caixa", { p_caixa: caixa.id }),
        supabase().from("caixa_movimentos").select("*").eq("caixa_id", caixa.id).order("criado_em", { ascending: false }),
      ]);
      setResumo(r);
      setMovs((m.data as Movimento[]) || []);
    } else {
      setResumo(null);
      setMovs([]);
    }
    const { data } = await supabase().from("caixas").select("*").eq("terminal", terminal).eq("status", "fechado").order("aberto_em", { ascending: false })
      .limit(60);
    setHistorico((data as Caixa[]) || []);
  }, [caixa, dono, terminal]);

  useEffect(() => { void carregar().catch(() => undefined); }, [carregar]);
  useAoMudar(["vendas", "caixa_movimentos", "caixas"], () => { void carregar().catch(() => undefined); });

  if (!caixa) {
    return (
      <div className="space-y-6">
        <Titulo>Caixa {terminal}</Titulo>
        <div className="cartao max-w-md space-y-3">
          <h2 className="text-lg font-bold">Abrir caixa</h2>
          <p className="text-sm text-muted">Conte o dinheiro da gaveta do Caixa {terminal} e informe o valor inicial.</p>
          <label className="block text-sm">Funcionário responsável pelo caixa
            <select required className="campo mt-1" value={selecaoValida ? responsavel : ""} onChange={(e) => setResponsavel(e.target.value)}>
              <option value="">Selecione o funcionário</option>
              {ativos.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
            </select>
          </label>
          <input className="campo text-xl" inputMode="decimal" placeholder="R$ 0,00" value={valorAbrir} onChange={(e) => setValorAbrir(e.target.value)} aria-label="Valor inicial" />
          <BotaoAcao disabled={!selecaoValida} className="btn-principal w-full py-3" acao={async () => {
            const v = lerValor(valorAbrir);
            if (!Number.isFinite(v) || v < 0) throw new Error("Valor inválido.");
            await rpc("abrir_caixa", { p_valor: v, p_terminal: terminal, p_responsavel: responsavel });
            setValorAbrir("");
            await recarregar();
            avisar("Caixa aberto.");
          }}>Abrir caixa</BotaoAcao>
        </div>
        {dono && <Historico lista={historico} podeReabrir aoReabrir={async () => { await recarregar(); }} />}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Titulo acoes={<>
        <button className="btn-secundario" onClick={() => setMov("suprimento")}>+ Suprimento</button>
        <button className="btn-secundario" onClick={() => setMov("sangria")}>− Sangria</button>
        <button className="btn-principal" onClick={() => setFechar(true)}>Fechar caixa</button>
      </>}>Caixa {terminal} aberto</Titulo>
      <p className="-mt-3 text-sm text-muted">{caixa.responsavel_nome && <>Responsável pelo caixa: <strong>{caixa.responsavel_nome}</strong>. </>}Aberto por {caixa.aberto_por_nome} em {dataHora(caixa.aberto_em)}{dono ? ` com ${brl(caixa.valor_abertura)}` : ""}.</p>

      {!dono && (
        <div className="cartao text-sm text-muted">
          Use <strong className="text-white">Sangria</strong> para retirar dinheiro da gaveta e <strong className="text-white">Suprimento</strong> para colocar.
          No fim do turno, conte o dinheiro e toque em <strong className="text-white">Fechar caixa</strong>.
        </div>
      )}

      {dono && resumo && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Numero titulo="Dinheiro na gaveta" valor={brl(resumo.dinheiro_esperado)} destaque detalhe="abertura + dinheiro + suprimentos − sangrias" />
            <Numero titulo="Vendas" valor={brl(resumo.total_vendas)} detalhe={`${resumo.vendas} venda(s)${resumo.canceladas ? ` · ${resumo.canceladas} cancelada(s)` : ""}`} />
            <Numero titulo="Sangrias" valor={brl(resumo.sangrias)} />
            <Numero titulo="Suprimentos" valor={brl(resumo.suprimentos)} />
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Numero titulo="Dinheiro" valor={brl(resumo.dinheiro)} />
            <Numero titulo="PIX" valor={brl(resumo.pix)} />
            <Numero titulo="Débito" valor={brl(resumo.debito)} />
            <Numero titulo="Crédito" valor={brl(resumo.credito)} />
          </div>
        </>
      )}

      {dono && <div className="cartao">
        <h2 className="mb-2 font-bold">Sangrias e suprimentos</h2>
        {!movs.length ? <p className="text-sm text-muted">Nenhuma movimentação.</p> : (
          <table className="tabela">
            <tbody>
              {movs.map((m) => (
                <tr key={m.id} className={m.cancelado ? "opacity-50 line-through" : ""}>
                  <td>{dataHora(m.criado_em)}</td>
                  <td>{m.tipo === "sangria" ? "Sangria" : "Suprimento"}</td>
                  <td>{m.descricao}</td>
                  <td>{m.criado_por_nome}</td>
                  <td className={`text-right font-semibold ${m.tipo === "sangria" ? "text-red-300" : "text-lime"}`}>{m.tipo === "sangria" ? "−" : "+"}{brl(m.valor)}</td>
                  <td className="space-x-3 text-right">
                    <ImprimirMovimento movimento={m} terminal={terminal} />
                    {!m.cancelado && (
                    <BotaoAcao className="text-xs text-muted underline hover:text-red-400" acao={async () => {
                      if (!confirm(`Cancelar ${m.tipo === "sangria" ? "a sangria" : "o suprimento"} de ${brl(m.valor)}?`)) return;
                      await rpc("cancelar_movimento_caixa", { p_id: m.id });
                      avisar("Lançamento cancelado.");
                      await carregar();
                    }}>cancelar</BotaoAcao>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>}

      {dono && <Historico lista={historico} />}

      <MovimentoJanela caixaId={caixa.id} tipo={mov} aoFechar={() => setMov(null)} aoSalvar={async () => { await carregar(); }} />
      <FecharJanela caixaId={caixa.id} aberta={fechar} cego={!dono} esperado={resumo?.dinheiro_esperado ?? 0} aoFechar={() => setFechar(false)}
        aoConcluir={async () => { setFechar(false); await recarregar(); await carregar(); }} />
    </div>
  );
}

function MovimentoJanela({ caixaId, tipo, aoFechar, aoSalvar }: { caixaId: string; tipo: null | "sangria" | "suprimento"; aoFechar: () => void; aoSalvar: () => Promise<void> }) {
  const [valor, setValor] = useState("");
  const [descricao, setDescricao] = useState("");
  const avisar = useAviso();
  useEffect(() => { setValor(""); setDescricao(""); }, [tipo]);
  return (
    <Janela titulo={tipo === "sangria" ? "Sangria (retirar dinheiro)" : "Suprimento (colocar dinheiro)"} aberta={!!tipo} aoFechar={aoFechar}>
      <div className="space-y-3">
        <input className="campo text-xl" inputMode="decimal" placeholder="R$ 0,00" value={valor} onChange={(e) => setValor(e.target.value)} autoFocus aria-label="Valor" />
        <input className="campo" placeholder={tipo === "sangria" ? "Motivo (ex.: pagamento fornecedor gelo)" : "Motivo (ex.: troco)"} value={descricao} onChange={(e) => setDescricao(e.target.value)} aria-label="Motivo" />
        <BotaoAcao className="btn-principal w-full py-3" acao={async () => {
          const v = lerValor(valor);
          if (!(v > 0)) throw new Error("Informe um valor maior que zero.");
          if (!descricao.trim()) throw new Error("Informe o motivo.");
          await rpc("movimentar_caixa", { p_caixa: caixaId, p_tipo: tipo, p_valor: v, p_descricao: descricao });
          avisar(tipo === "sangria" ? "Sangria registrada." : "Suprimento registrado.");
          aoFechar();
          await aoSalvar();
        }}>Confirmar</BotaoAcao>
      </div>
    </Janela>
  );
}

/** Atendente fecha "às cegas": informa o que contou e não vê o valor esperado nem a diferença. */
function FecharJanela({ caixaId, aberta, cego, esperado, aoFechar, aoConcluir }: { caixaId: string; aberta: boolean; cego: boolean; esperado: number; aoFechar: () => void; aoConcluir: () => Promise<void> }) {
  const [contado, setContado] = useState("");
  const [obs, setObs] = useState("");
  const avisar = useAviso();
  const { fila } = useLoja();
  useEffect(() => { setContado(""); setObs(""); }, [aberta]);
  const v = lerValor(contado);
  const dif = !cego && Number.isFinite(v) && contado ? v - esperado : null;
  return (
    <Janela titulo="Fechar caixa" aberta={aberta} aoFechar={aoFechar}>
      <div className="space-y-3">
        {fila.length > 0 && (
          <p className="rounded-lg bg-amber-500/20 p-2 text-sm text-amber-200">
            Atenção: {fila.length} venda(s) deste aparelho ainda não foram enviadas. Espere a internet voltar antes de fechar.
          </p>
        )}
        <p className="text-sm text-muted">{cego ? "Conte todo o dinheiro da gaveta e informe o valor." : "Conte o dinheiro da gaveta e informe o valor. O sistema compara com o esperado."}</p>
        <input className="campo text-xl" inputMode="decimal" placeholder="R$ 0,00" value={contado} onChange={(e) => setContado(e.target.value)} autoFocus aria-label="Valor contado" />
        {dif !== null && (
          <div className={`rounded-lg p-2 text-center font-bold ${Math.abs(dif) < 0.01 ? "bg-lime/15 text-lime" : "bg-amber-500/20 text-amber-200"}`}>
            {Math.abs(dif) < 0.01 ? "Caixa confere" : dif > 0 ? `Sobrando ${brl(dif)}` : `Faltando ${brl(-dif)}`}
          </div>
        )}
        <input className="campo" placeholder="Observação (opcional)" value={obs} onChange={(e) => setObs(e.target.value)} aria-label="Observação" />
        <BotaoAcao className="btn-principal w-full py-3" acao={async () => {
          if (!contado.trim() || !Number.isFinite(v) || v < 0) throw new Error("Informe o valor contado.");
          const r = await rpc<Partial<ResumoCaixa>>("fechar_caixa", { p_caixa: caixaId, p_contado: v, p_observacao: obs });
          avisar(cego || r.vendas === undefined ? "Caixa fechado." : `Caixa fechado. ${r.vendas} venda(s), ${brl(r.total_vendas)}.`);
          await aoConcluir();
        }}>Fechar caixa</BotaoAcao>
      </div>
    </Janela>
  );
}

function Historico({ lista, podeReabrir, aoReabrir }: { lista: Caixa[] | null; podeReabrir?: boolean; aoReabrir?: () => Promise<void> }) {
  const [detalhe, setDetalhe] = useState<{ caixa: Caixa; resumo: ResumoCaixa; movimentos: Movimento[] } | null>(null);
  const [resumos, setResumos] = useState<Record<string, ResumoCaixa>>({});
  const avisar = useAviso();
  return (
    <div className="cartao overflow-x-auto">
      <h2 className="mb-2 font-bold">Caixas fechados</h2>
      <p className="mb-3 text-sm text-muted">Abra os detalhes do turno para consultar e imprimir sangrias, suprimentos e fechamento.</p>
      {!lista ? <p className="text-sm text-muted">Carregando…</p> : !lista.length ? <Vazio>Nenhum caixa fechado ainda.</Vazio> : (
        <table className="tabela">
          <thead><tr><th>Abertura</th><th>Responsável</th><th>Fechamento</th><th>Quem fechou</th><th className="text-right">Esperado</th><th className="text-right">Contado</th><th className="text-right">Diferença</th><th /></tr></thead>
          <tbody>
            {lista.map((c) => (
              <tr key={c.id}>
                <td>{dataHora(c.aberto_em)}</td>
                <td>{c.responsavel_nome ?? "—"}</td>
                <td>{dataHora(c.fechado_em)}</td>
                <td>{c.fechado_por_nome}</td>
                <td className="text-right">{c.valor_esperado != null ? brl(c.valor_esperado) : "—"}</td>
                <td className="text-right">{c.valor_contado != null ? brl(c.valor_contado) : "—"}</td>
                <td className={`text-right font-semibold ${Math.abs(Number(c.diferenca || 0)) < 0.01 ? "" : Number(c.diferenca) > 0 ? "text-lime" : "text-red-300"}`}>{c.diferenca != null ? brl(c.diferenca) : "—"}</td>
                <td className="text-right text-xs text-muted">
                  {resumos[c.id] ? `${resumos[c.id].vendas} vendas · ${brl(resumos[c.id].total_vendas)}` : (
                    <button className="underline" onClick={async () => {
                      const r = await rpc<ResumoCaixa>("resumo_caixa", { p_caixa: c.id });
                      setResumos((x) => ({ ...x, [c.id]: r }));
                    }}>ver vendas</button>
                  )}
                  <BotaoAcao className="ml-3 underline hover:text-white" acao={async () => {
                    const [resumo, movimentos] = await Promise.all([
                      rpc<ResumoCaixa>("resumo_caixa", { p_caixa: c.id }),
                      supabase().from("caixa_movimentos").select("*").eq("caixa_id", c.id).order("criado_em", { ascending: false }),
                    ]);
                    if (movimentos.error) throw movimentos.error;
                    setDetalhe({ caixa: c, resumo, movimentos: (movimentos.data as Movimento[]) || [] });
                  }}>Ver detalhes e imprimir</BotaoAcao>
                  {podeReabrir && c.id === lista[0]?.id && (
                    <BotaoAcao className="ml-3 underline hover:text-white" acao={async () => {
                      if (!confirm("Reabrir este caixa? As vendas voltam a entrar nele até ser fechado de novo.")) return;
                      await rpc("reabrir_caixa", { p_caixa: c.id });
                      avisar("Caixa reaberto.");
                      await aoReabrir?.();
                    }}>reabrir</BotaoAcao>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {detalhe && <Janela titulo={`Fechamento · Caixa ${detalhe.caixa.terminal}`} aberta aoFechar={() => setDetalhe(null)} largura="max-w-2xl">
        <div className="space-y-3">
          <p className="text-sm text-muted">{dataHora(detalhe.caixa.aberto_em)} a {dataHora(detalhe.caixa.fechado_em)}</p>
          <p>Dinheiro contado: <strong>{brl(detalhe.caixa.valor_contado)}</strong> · Sangrias: <strong>{brl(detalhe.resumo.sangrias)}</strong></p>
          <button className="btn-principal" onClick={() => {
            const { caixa, resumo, movimentos } = detalhe;
            const abriu = imprimirComprovante(`Fechamento · Caixa ${caixa.terminal}`, [
              `Abertura: ${dataHora(caixa.aberto_em)} · ${caixa.responsavel_nome || caixa.aberto_por_nome}`,
              `Fechamento: ${dataHora(caixa.fechado_em)} · ${caixa.fechado_por_nome || ""}`,
              `Vendas: ${resumo.vendas} · ${brl(resumo.total_vendas)}`,
              `Dinheiro esperado: ${brl(caixa.valor_esperado ?? resumo.dinheiro_esperado)}`,
              `Dinheiro contado: ${brl(caixa.valor_contado)}`,
              `Diferença: ${brl(caixa.diferenca)}`,
              `Sangrias: ${brl(resumo.sangrias)} · Suprimentos: ${brl(resumo.suprimentos)}`,
              "",
              ...movimentos.flatMap(linhasMovimento),
            ]);
            if (!abriu) avisar("Permita pop-ups para abrir a impressão.", "erro");
          }}>Imprimir fechamento</button>
          <h3 className="font-bold">Sangrias e suprimentos</h3>
          {!detalhe.movimentos.length && <Vazio>Nenhuma movimentação neste caixa.</Vazio>}
          {detalhe.movimentos.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2">
              <div className={m.cancelado ? "opacity-60" : ""}>{linhasMovimento(m).map((linha) => <div className="text-sm" key={linha}>{linha}</div>)}</div>
              <ImprimirMovimento movimento={m} terminal={detalhe.caixa.terminal} />
            </div>
          ))}
        </div>
      </Janela>}
    </div>
  );
}


function linhasMovimento(m: Movimento) {
  const tipo = m.tipo === "sangria" ? "Sangria" : "Suprimento";
  return [
    `${dataHora(m.criado_em)} · ${tipo} · ${brl(m.valor)}${m.cancelado ? " · Cancelado" : ""}`,
    [m.descricao, m.criado_por_nome].filter(Boolean).join(" · "),
  ].filter(Boolean);
}

function ImprimirMovimento({ movimento, terminal }: { movimento: Movimento; terminal: number }) {
  const avisar = useAviso();
  return <button className="text-xs underline hover:text-white" onClick={() => {
    const titulo = movimento.tipo === "sangria" ? "Comprovante de sangria" : "Comprovante de suprimento";
    if (!imprimirComprovante(titulo, [`Caixa ${terminal}`, ...linhasMovimento(movimento)])) {
      avisar("Permita pop-ups para abrir a impressão.", "erro");
    }
  }}>Imprimir</button>;
}

function imprimirComprovante(titulo: string, linhas: string[]) {
  const janela = window.open("", "_blank", "popup,width=520,height=680");
  if (!janela) return false;
  janela.opener = null;
  const doc = janela.document;
  doc.documentElement.lang = "pt-BR";
  doc.title = titulo;
  doc.body.style.cssText = "font: 12px system-ui, sans-serif; color: black; padding: 8px; overflow-wrap: anywhere";
  const marca = doc.createElement("strong");
  marca.textContent = "Bebs Adega";
  const cabecalho = doc.createElement("h1");
  cabecalho.style.fontSize = "16px";
  cabecalho.textContent = titulo;
  doc.body.append(marca, cabecalho);
  for (const linha of linhas) {
    const paragrafo = doc.createElement("p");
    paragrafo.textContent = linha;
    doc.body.append(paragrafo);
  }
  janela.focus();
  janela.print();
  return true;
}
