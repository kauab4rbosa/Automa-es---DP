"""Conversões puras: marcação de texto, grade e regras de microtipografia."""

from __future__ import annotations

import re
from typing import Any

from .ponte import InDesignError

_TOKEN = re.compile(r"<c:([^<>]+)>(.*?)</c>|(\{\{(?:pagina|quebra_quadro|quebra_pagina|quebra_coluna)\}\})", re.S)


def to_runs(text: str) -> list[list[str | None]]:
    """'a <c:Negrito>b</c>' -> [['a ', None], ['b', 'Negrito']]. '\\n' vira quebra de linha forçada."""
    if "\r" in text:
        text = text.replace("\r\n", "\n").replace("\r", "\n")
    runs: list[list[str | None]] = []
    pos = 0
    for m in _TOKEN.finditer(text):
        if m.start() > pos:
            runs.append([text[pos : m.start()], None])
        runs.append([m.group(3), None] if m.group(3) else [m.group(2), m.group(1)])
        pos = m.end()
    if pos < len(text):
        runs.append([text[pos:], None])
    return runs


def to_blocks(paragraphs: list[Any]) -> list[dict[str, Any]]:
    return [{"style": p.style, "runs": to_runs(p.text)} for p in paragraphs]


PT_MM = 25.4 / 72


def calc_grid(
    width: float, height: float, top: float, bottom: float, inner: float, outer: float,
    columns: int, gutter: float, baseline_pt: float, rows: int = 0,
) -> dict[str, Any]:
    """Grade modular em mm. Ajusta a margem inferior para a mancha conter linhas de base inteiras."""
    step = baseline_pt * PT_MM
    text_w = width - inner - outer
    col_w = (text_w - gutter * (columns - 1)) / columns
    lines = int((height - top - bottom) / step + 1e-6)
    if col_w <= 0 or lines < 1:
        raise InDesignError("Margens, colunas ou entrelinha não cabem nesse formato.")
    text_h = lines * step
    grid: dict[str, Any] = {
        "text_box": {"x": round(inner, 3), "y": round(top, 3), "w": round(text_w, 3), "h": round(text_h, 3)},
        "adjusted_bottom_mm": round(height - top - text_h, 3),
        "baseline_lines": lines,
        "columns": [{"x": round(inner + i * (col_w + gutter), 3), "w": round(col_w, 3)} for i in range(columns)],
        "span_widths": {str(n): round(col_w * n + gutter * (n - 1), 3) for n in range(1, columns + 1)},
    }
    if rows > 1:
        # Uma linha de base vazia separa os modulos; as que sobram ficam no pe.
        per_row = (lines - (rows - 1)) // rows
        if per_row < 1:
            raise InDesignError("Linhas de módulo demais para essa altura.")
        grid["rows"] = [{"y": round(top + i * (per_row + 1) * step, 3), "h": round(per_row * step, 3)} for i in range(rows)]
    return grid


# Metacaracteres do GREP do InDesign: ~S espaço rígido, ~= meia-risca, ~e reticências, ~" aspa reta, ~{ ~} aspas curvas.
# Hífen entre dígitos fica de fora de propósito: quebraria CPF, CNPJ, CEP, datas e telefones.
CLEANUP_RULES: list[dict[str, str]] = [
    {"name": "espacos_duplos", "find": r"  +", "change": " "},
    {"name": "espaco_no_fim_do_paragrafo", "find": r"[ \t]+(?=\r)", "change": ""},
    {"name": "paragrafos_vazios", "find": r"\r\r+", "change": r"\r"},
    {"name": "espaco_antes_de_pontuacao", "find": r" +([,;:!?]|\.(?!\d|\.))", "change": "$1"},
    {"name": "reticencias", "find": r"(?<!\.)\.\.\.(?!\.)", "change": "~e"},
    {"name": "travessao", "find": r" -{1,2} ", "change": " ~= "},
    {"name": "aspas_curvas", "find": r'~"(.+?)~"', "change": "~{$1~}"},
    {"name": "espaco_rigido_abreviatura", "find": r"(R\$|\bn[ºo°]|§§?|\b[Aa]rts?\.|\b[Pp]ágs?\.|\b[Ff]ls?\.) (?=\d)", "change": "$1~S"},
    {"name": "espaco_rigido_unidade", "find": r"(\d) (?=(?:kg|g|mg|km|cm|mm|m²|ml|h|min|%)(?!\w))", "change": "$1~S"},
]


def select_rules(skip: list[str]) -> list[dict[str, str]]:
    known = [r["name"] for r in CLEANUP_RULES]
    unknown = [s for s in skip if s not in known]
    if unknown:
        raise InDesignError(f"Regras desconhecidas: {', '.join(unknown)}. Existentes: {', '.join(known)}")
    return [r for r in CLEANUP_RULES if r["name"] not in skip]
