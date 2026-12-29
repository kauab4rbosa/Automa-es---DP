"""Autoteste contra o InDesign real. Cria um documento próprio, confere cada etapa e o fecha sem salvar.

Uso: python -m indesign_mcp.autoteste [pasta_de_saida]
Não toca em documentos que já estejam abertos.
"""

from __future__ import annotations

import asyncio
import sys
import tempfile
import traceback
from pathlib import Path
from typing import Any, Callable

from . import modelos as m
from . import server as s


async def etapas(out: Path) -> int:
    falhas = 0
    ctx: dict[str, Any] = {}

    async def etapa(nome: str, coro: Any, check: Callable[[Any], bool] = lambda r: True) -> Any:
        nonlocal falhas
        try:
            r = await coro
            ok = check(r)
        except Exception as exc:  # o relatório precisa seguir para as próximas etapas
            r, ok = f"{type(exc).__name__}: {exc}", False
            if not isinstance(exc, s.InDesignError):
                traceback.print_exc()
        falhas += not ok
        print(f"[{'OK' if ok else 'FALHA'}] {nome}" + ("" if ok else f"\n        {str(r)[:600]}"))
        return r if ok else None

    st = await etapa("conexão", s.indesign_status())
    if st is None:
        return 1
    print(f"        InDesign {st['version']}")
    mg = m.Margins(top=20, bottom=20, inner=25, outer=15)
    doc = await etapa("novo documento espelhado, 3 páginas", s.indesign_new_document(210, 297, mg, pages=3, facing_pages=True, columns=2),
                      lambda r: r["pages"] == 3 and abs(r["margin_box"]["x"] - 25) < 0.1)
    if doc is None:
        return 1
    try:
        fonts = await s.indesign_fonts("Arial")
        font = "Arial" if any(f["family"] == "Arial" for f in fonts["fonts"]) else (await s.indesign_fonts(limit=1))["fonts"][0]["family"]
        sem_erros = lambda r: not any(v["errors"] for v in r.values())  # noqa: E731
        await etapa("estilos, cores e estilo GREP", s.indesign_define_styles(
            swatches=[m.Swatch(name="Azul MCP", cmyk=[90, 60, 10, 5])],
            character_styles=[m.CharacterStyle(name="Destaque", color="Azul MCP")],
            paragraph_styles=[
                m.ParagraphStyle(name="Corpo", font=font, size_pt=10, leading_pt=14, align="justify", language="pt_BR",
                                 hyphenate=True, baseline_grid=True, keep_lines=2, grep_styles=[m.GrepStyle(grep=r"R\$.\d+", char_style="Destaque")]),
                m.ParagraphStyle(name="Titulo", font=font, size_pt=28, leading_pt=32, color="Azul MCP", space_after_mm=4, keep_with_next=2, next_style="Corpo"),
            ],
            object_styles=[m.ObjectStyle(name="Caixa", fill="Azul MCP", fill_tint=15, inset_mm=3)]), sem_erros)
        r = await etapa("compor página 1", s.indesign_create_items([
            m.NewItem(type="rect", page=1, box=m.Box(x=-3, y=-3, w=216, h=40), fill="Azul MCP", fill_tint=20, name="Fundo"),
            m.NewItem(type="text", page=1, box=m.Box(x=25, y=50, w=170, h=227), columns=2, paragraphs=[
                m.Paragraph(text="Título de teste: ação", style="Titulo"),
                m.Paragraph(text='Texto com <c:Destaque>ênfase</c>, R$ 100 e  "aspas" ... fim.', style="Corpo"),
            ] + [m.Paragraph(text="Lorem ipsum dolor sit amet, consectetur adipiscing elit. " * 12, style="Corpo")] * 20),
        ]), lambda r: not r["errors"] and abs(r["done"][1]["box"]["x"] - 25) < 0.1 and r["done"][1]["overset"])
        if r:
            ctx["frame"] = r["done"][1]["id"]
            await etapa("escoar texto longo", s.indesign_flow_text(ctx["frame"], use_existing_pages=True), lambda r: not r["overset"] and r["created"])
            itens = await etapa("posições nas páginas pares e ímpares", s.indesign_list_items(pages=[2, 3]),
                                lambda r: {round(i["box"]["x"]) for i in r["items"] if "text" in i} == {15, 25})
            del itens
            await etapa("microtipografia (simulação)", s.indesign_typography_cleanup(ctx["frame"]),
                        lambda r: {"espacos_duplos", "aspas_curvas", "reticencias"} <= {c["rule"] for c in r["changes"]})
            await etapa("microtipografia (aplicar)", s.indesign_typography_cleanup(ctx["frame"], dry_run=False))
            await etapa("texto lido de volta", s.indesign_read_text(ctx["frame"], limit=2),
                        lambda r: "\u201caspas\u201d" in r["paragraphs"][1]["text"] and r["paragraphs"][0]["style"] == "Titulo")
        await etapa("corpo lido em pontos (nenhum texto < 9 pt)", s.indesign_audit(min_text_pt=9),
                    lambda r: not [i for i in r["issues"] if i["type"] == "corpo_pequeno"])
        await etapa("corpo lido em pontos (texto < 11 pt existe)", s.indesign_audit(min_text_pt=11),
                    lambda r: bool([i for i in r["issues"] if i["type"] == "corpo_pequeno"]))
        await etapa("fólio na página-mestre", s.indesign_create_items([m.NewItem(
            type="text", page="A:1", box=m.Box(x=15, y=282, w=20, h=8), paragraphs=[m.Paragraph(text="{{pagina}}", style="Corpo")])]), lambda r: not r["errors"])
        await etapa("nova página", s.indesign_manage_pages("add", count=1))
        n = (await s.indesign_inspect())["page_count"]
        t = await etapa("quadro para tabela", s.indesign_create_items([m.NewItem(type="text", page=n)]), lambda r: not r["errors"])
        if t:
            await etapa("tabela", s.indesign_create_table(t["done"][0]["id"], [["Item", "Valor"], ["A", "1"], ["B", "2"], ["C", "3"]],
                                                          header_style="Corpo", body_style="Corpo", header_fill="Azul MCP", zebra_fill="Azul MCP", rule_color="Azul MCP"),
                        lambda r: r["rows"] == 4 and not r["frame"]["overset"])
        await etapa("nova página-modelo", s.indesign_manage_pages("add", count=1))
        await etapa("campos da série", s.indesign_create_items([m.NewItem(type="text", page=n + 1, box=m.Box(x=30, y=60, w=120, h=40),
                                                                          paragraphs=[m.Paragraph(text="Certificado de <<Nome>>", style="Titulo")])]))
        await etapa("mesclar 2 registros", s.indesign_merge_records([n + 1], [{"Nome": "Ana"}, {"Nome": "João"}]),
                    lambda r: not r["unfilled_fields"] and r["page_count"] == n + 3)
        await etapa("sumário", s.indesign_create_toc(n, [m.TocEntry(source_style="Titulo", toc_style="Corpo")], box=m.Box(x=25, y=150, w=150, h=80)))
        await etapa("desfazer", s.indesign_undo(1), lambda r: len(r["undone"]) == 1)
        img = await etapa("render da página 1", s.indesign_render_page(1), lambda r: len(r.data or b"") > 1000)
        if img:
            (out / "pagina1.png").write_bytes(img.data)
        await etapa("preflight", s.indesign_preflight())
        await etapa("exportar PDF com sangria e marcas", s.indesign_export(str(out / "teste.pdf"), bleed=True, crop_marks=True, overwrite=True))
        await etapa("exportar IDML", s.indesign_export(str(out / "teste.idml"), "idml", overwrite=True))
    finally:
        # Só fecha o documento criado aqui, mesmo que o usuário tenha trocado de janela.
        try:
            await s.indesign_open(switch_to=doc["name"])
            await s.indesign_close(discard_changes=True)
        except s.InDesignError as exc:
            print(f"Feche manualmente o documento de teste '{doc['name']}': {exc}")
    return falhas


def main() -> None:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8", errors="replace")  # type: ignore[union-attr]
    out = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(tempfile.mkdtemp(prefix="indesign_autoteste_"))
    out.mkdir(parents=True, exist_ok=True)
    falhas = asyncio.run(etapas(out))
    print(f"\n{'Tudo certo' if not falhas else f'{falhas} falha(s)'}. Arquivos em: {out}")
    raise SystemExit(1 if falhas else 0)


if __name__ == "__main__":
    main()
