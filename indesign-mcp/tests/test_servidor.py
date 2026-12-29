import json
import shutil
import subprocess
from pathlib import Path

import pytest
from mcp import Client

from indesign_mcp import ponte, server, texto

PNG = b"\x89PNG\r\n\x1a\nfake"


class Falsa:
    """Registra as chamadas e imita só os efeitos em disco do InDesign."""

    def __init__(self):
        self.calls = []
        self.write = b"%PDF-1.7"

    def call(self, fn, args, undo=None, timeout=None):
        self.calls.append((fn, args, undo))
        if fn == "render":
            Path(args["path"]).write_bytes(PNG)
        if fn == "export_file" and self.write is not None:
            Path(args["path"]).write_bytes(self.write)
        return {"ok": True}


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
def fake(monkeypatch):
    f = Falsa()
    monkeypatch.setattr(server, "ponte", f)
    return f


async def call(name, **args):
    async with Client(server.mcp) as c:
        return await c.call_tool(name, args)


@pytest.mark.anyio
async def test_ferramentas_registradas_e_script_livre_desligado():
    async with Client(server.mcp) as c:
        tools = {t.name: t for t in (await c.list_tools()).tools}
    assert "indesign_run_script" not in tools
    assert len(tools) == 31
    assert all(t.description and t.annotations for t in tools.values())
    assert tools["indesign_audit"].annotations.read_only_hint is True


@pytest.mark.anyio
async def test_criar_objetos_converte_texto_e_agrupa_desfazer(fake):
    r = await call("indesign_create_items", items=[{"type": "text", "page": 1, "paragraphs": [{"text": "a <c:N>b</c>", "style": "Corpo"}]}])
    assert not r.is_error
    fn, args, undo = fake.calls[0]
    assert fn == "create_items" and undo
    assert args["items"] == [{"type": "text", "page": 1, "blocks": [{"style": "Corpo", "runs": [["a ", None], ["b", "N"]]}]}]


@pytest.mark.anyio
@pytest.mark.parametrize("name,args", [
    ("indesign_create_items", {"items": [{"type": "image", "page": 1}]}),
    ("indesign_create_items", {"items": [{"type": "image", "page": 1, "image": "/nao/existe.jpg"}]}),
    ("indesign_create_items", {"items": [{"type": "rect", "page": 1, "cor": "x"}]}),
    ("indesign_create_table", {"frame_id": 1, "rows": [["a", "b"], ["c"]]}),
    ("indesign_create_table", {"frame_id": 1, "rows": [["a"]]}),
    ("indesign_manage_pages", {"action": "delete"}),
    ("indesign_find_replace", {"find": "x", "dry_run": False}),
    ("indesign_typography_cleanup", {"skip_rules": ["inexistente"]}),
    ("indesign_define_styles", {"swatches": [{"name": "x"}]}),
    ("indesign_open", {}),
    ("indesign_save", {"path": "relativo.indd"}),
])
async def test_entrada_invalida_nao_chega_ao_indesign(fake, name, args):
    r = await call(name, **args)
    assert r.is_error
    assert fake.calls == []


@pytest.mark.anyio
async def test_simulacao_e_o_padrao(fake):
    await call("indesign_typography_cleanup")
    assert fake.calls[0][1]["dry_run"] is True and fake.calls[0][2] is None


@pytest.mark.anyio
async def test_render_devolve_imagem(fake):
    r = await call("indesign_render_page", page=1)
    assert r.content[0].type == "image" and r.content[0].mime_type == "image/png"


@pytest.mark.anyio
async def test_exportacao_confere_arquivo_e_nao_sobrescreve(fake, tmp_path):
    out = tmp_path / "sub" / "x.pdf"
    assert not (await call("indesign_export", path=str(out))).is_error
    r = await call("indesign_export", path=str(out))
    assert r.is_error and "já existe" in r.content[0].text
    fake.write = b"lixo"
    assert (await call("indesign_export", path=str(out), overwrite=True)).is_error
    fake.write = None
    assert (await call("indesign_export", path=str(tmp_path / "y.pdf"))).is_error


def test_guia_tem_todos_os_topicos():
    tools = server.guide_sections()
    assert set(tools) == {"processo", "critica", "tipografia", "grade", "cor_e_impressao", "tabelas", "tipos_de_peca"}


def test_runs():
    assert texto.to_runs("p. {{pagina}} de") == [["p. ", None], ["{{pagina}}", None], [" de", None]]
    assert texto.to_runs("a\r\nb") == [["a\nb", None]]
    assert texto.to_runs("") == []


def test_grade_fecha_na_largura_e_na_linha_de_base():
    g = texto.calc_grid(210, 297, 20, 20, 20, 20, 12, 5, 14, rows=4)
    last = g["columns"][-1]
    assert last["x"] + last["w"] == pytest.approx(190, abs=0.01)
    assert g["text_box"]["h"] / (14 * texto.PT_MM) == pytest.approx(g["baseline_lines"], abs=0.01)
    assert g["rows"][-1]["y"] + g["rows"][-1]["h"] <= 20 + g["text_box"]["h"] + 0.01
    with pytest.raises(ponte.InDesignError):
        texto.calc_grid(50, 50, 10, 10, 30, 30, 2, 5, 14)


def test_resposta_de_erro_vira_excecao():
    with pytest.raises(ponte.InDesignError, match="linha 7"):
        ponte.parse_result('{"ok":false,"error":"x","line":7}')


# O motor JSX roda no Node com um InDesign mínimo simulado: cobre serialização, erros e restauração de preferências.
# Não prova o comportamento do InDesign real; isso é papel de indesign_mcp.autoteste.
STUB = """
var MeasurementUnits={MILLIMETERS:'mm',POINTS:'pt'},RulerOrigin={PAGE_ORIGIN:'page'},UndoModes={ENTIRE_SCRIPT:1},
ScriptLanguage={JAVASCRIPT:1},UserInteractionLevels={NEVER_INTERACT:'never'},FontStatus={INSTALLED:1};
var doc={id:1,name:'D "ação"',saved:false,modified:true,isValid:true,viewPreferences:{rulerOrigin:'spread'},zeroPoint:[5,5],undone:0};
var app={version:'21',documents:[doc],activeDocument:doc,pdfExportPresets:[{name:'[PDF/X-4:2008]'}],preflightProfiles:[],fonts:[],
scriptPreferences:{measurementUnit:'auto',userInteractionLevel:'all'},steps:[],
doScript:function(f,l,a,u,n){if(typeof f==='string'){return eval(f);}app.steps.push(n);f();}};
"""


def run_motor(fn, args, undo=None, stub=""):
    code = STUB + stub + ponte.build_script(fn, args, undo).replace("\ndispatch(", "\nvar R=dispatch(") + \
        "\nconsole.log(JSON.stringify([JSON.parse(R),app.scriptPreferences,doc.viewPreferences.rulerOrigin,doc.zeroPoint,app.steps]));"
    out = subprocess.run(["node", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


node = pytest.mark.skipif(not shutil.which("node"), reason="requer node")
PREFS = {"measurementUnit": "auto", "userInteractionLevel": "all"}


@node
def test_motor_serializa_sem_tocar_no_documento():
    res, prefs, ruler, zero, steps = run_motor("status", {})
    assert res["data"]["documents"][0]["name"] == 'D "ação"'
    assert prefs == PREFS and steps == []


@node
def test_motor_ajusta_regua_dentro_do_passo_e_restaura():
    code = "[app.scriptPreferences.measurementUnit, doc.viewPreferences.rulerOrigin, doc.zeroPoint[0]].join()"
    res, prefs, ruler, zero, steps = run_motor("run_script", {"code": code}, "MCP: x")
    assert res["data"]["result"] == "mm,page,0"
    assert prefs == PREFS and ruler == "spread" and zero == [5, 5] and steps == ["MCP: x"]


@node
def test_motor_devolve_erro_e_ainda_restaura():
    res, prefs, ruler, zero, _ = run_motor("run_script", {"code": "throw new Error('ops “é”')"})
    assert res["ok"] is False and res["error"] == "ops “é”"
    assert prefs == PREFS and ruler == "spread" and zero == [5, 5]


@node
def test_motor_recusa_fechar_documento_alterado():
    res, *_ = run_motor("close", {"discard_changes": False})
    assert res["ok"] is False and "alteracoes nao salvas" in res["error"]


@node
@pytest.mark.parametrize("history,expected", [
    (["manual", "MCP: a", "MCP: leitura"], ["MCP: a"]),
    (["MCP: a", "manual"], None),
])
def test_desfazer_nunca_passa_por_cima_do_usuario(history, expected):
    stub = f"doc.undoHistory={json.dumps(history)};" + \
        "Object.defineProperty(doc,'undoName',{get:function(){return this.undoHistory[this.undoHistory.length-1]}});doc.undo=function(){this.undoHistory.pop()};"
    res, *_ = run_motor("undo", {"steps": 5}, stub=stub)
    assert (res["data"]["undone"] if expected else res["ok"]) == (expected or False)


@node
def test_argumentos_com_unicode_e_aspas_chegam_intactos():
    text = 'x"\\ \u2028 “é” 😀\n'
    res, *_ = run_motor("run_script", {"code": json.dumps(text)})
    assert res["data"]["result"] == text
