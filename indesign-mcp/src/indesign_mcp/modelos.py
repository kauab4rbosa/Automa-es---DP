"""Modelos de entrada das ferramentas."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class Base(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Box(Base):
    """Posição em mm a partir do canto superior esquerdo da página. Valores negativos alcançam a sangria."""
    x: float
    y: float
    w: float = Field(ge=0)
    h: float = Field(ge=0)


class Margins(Base):
    """Margens em mm. Sem páginas espelhadas, inner = esquerda e outer = direita."""
    top: float = Field(ge=0)
    bottom: float = Field(ge=0)
    inner: float = Field(ge=0)
    outer: float = Field(ge=0)


class Paragraph(Base):
    text: str = Field(description="Um parágrafo. Aceita <c:Estilo>trecho</c> para estilo de caractere, \\n para quebra forçada "
                      "e {{pagina}}, {{quebra_coluna}}, {{quebra_quadro}}, {{quebra_pagina}}")
    style: str | None = Field(None, description="Nome do estilo de parágrafo; informe sempre que possível")


class ItemProps(Base):
    name: str | None = Field(None, description="Nome no painel Camadas")
    label: str | None = Field(None, description="Rótulo de script; '<<foto>>' marca imagem para indesign_merge_records")
    layer: str | None = Field(None, description="Camada; criada se não existir")
    object_style: str | None = None
    fill: str | None = Field(None, description="Nome da amostra, ou 'none'")
    fill_tint: float | None = Field(None, ge=0, le=100)
    stroke: str | None = Field(None, description="Nome da amostra, ou 'none'")
    stroke_pt: float | None = Field(None, ge=0)
    opacity: float | None = Field(None, ge=0, le=100)
    corner_mm: float | None = Field(None, ge=0, description="Raio dos cantos arredondados")
    rotation: float | None = Field(None, description="Graus, anti-horário")
    wrap: Literal["none", "box", "contour", "jump"] | None = Field(None, description="Contorno do texto ao redor")
    wrap_offset_mm: float | None = None
    order: Literal["front", "back", "forward", "backward"] | None = None
    locked: bool | None = None
    alt_text: str | None = None
    image: str | None = Field(None, description="Caminho absoluto da imagem (JPG, PNG, TIFF, PSD, AI, PDF, SVG)")
    fit: Literal["fill", "fit", "center", "smart", "frame_to_content"] | None = Field(
        None, description="fill = preenche cortando; fit = inteira dentro do quadro")
    columns: int | None = Field(None, ge=1, le=40, description="Colunas dentro do quadro de texto")
    gutter_mm: float | None = Field(None, ge=0)
    inset_mm: float | None = Field(None, ge=0, description="Recuo interno do quadro de texto")
    valign: Literal["top", "center", "bottom", "justify"] | None = None
    autosize: Literal["off", "height", "both"] | None = None


class NewItem(ItemProps):
    type: Literal["text", "rect", "ellipse", "line", "image"]
    page: int | str = Field(description="Número (1 = primeira) ou mestre: 'A', 'A:2'")
    box: Box | None = Field(None, description="Se omitido, ocupa a área dentro das margens")
    paragraphs: list[Paragraph] | None = Field(None, description="Conteúdo, só para type=text")

    @model_validator(mode="after")
    def _check(self) -> NewItem:
        if self.type == "image" and not self.image:
            raise ValueError("type=image exige o campo image")
        if self.paragraphs and self.type != "text":
            raise ValueError("paragraphs só vale para type=text")
        return self


class ItemEdit(ItemProps):
    id: int
    box: Box | None = None
    delete: bool | None = Field(None, description="Remove o objeto")


class Swatch(Base):
    name: str
    cmyk: list[float] | None = Field(None, min_length=4, max_length=4, description="0-100 cada")
    rgb: list[float] | None = Field(None, min_length=3, max_length=3, description="0-255 cada")
    spot: bool = False

    @model_validator(mode="after")
    def _one(self) -> Swatch:
        if (self.cmyk is None) == (self.rgb is None):
            raise ValueError("Informe cmyk ou rgb, um dos dois")
        return self


class CharacterStyle(Base):
    name: str
    font: str | None = Field(None, description="'Família' ou 'Família/Estilo', ex. 'Minion Pro/Bold'")
    size_pt: float | None = Field(None, gt=0)
    leading_pt: float | None = Field(None, gt=0)
    tracking: float | None = Field(None, description="Milésimos de eme")
    baseline_shift_pt: float | None = None
    color: str | None = Field(None, description="Nome da amostra")
    case: Literal["normal", "caps", "small_caps"] | None = None
    underline: bool | None = None


class GrepStyle(Base):
    grep: str
    char_style: str


class ParagraphStyle(CharacterStyle):
    based_on: str | None = None
    next_style: str | None = None
    align: Literal["left", "center", "right", "justify", "justify_all"] | None = None
    language: str | None = Field(None, description="Ex.: pt_BR. Controla a hifenização")
    hyphenate: bool | None = None
    space_before_mm: float | None = Field(None, ge=0)
    space_after_mm: float | None = Field(None, ge=0)
    left_indent_mm: float | None = None
    first_line_indent_mm: float | None = None
    baseline_grid: bool | None = Field(None, description="Alinha à grade de linhas de base")
    keep_with_next: int | None = Field(None, ge=0, le=5, description="Linhas do próximo parágrafo que ficam junto; use em títulos")
    keep_lines: int | None = Field(None, ge=0, le=50, description="Mínimo de linhas no início e no fim da coluna; 2 evita viúvas e órfãs")
    start: Literal["anywhere", "column", "frame", "page", "odd_page"] | None = None
    drop_cap_lines: int | None = Field(None, ge=0, le=25)
    bullet: Literal["none", "bullet", "number"] | None = None
    rule_below_pt: float | None = Field(None, ge=0)
    rule_below_color: str | None = None
    rule_below_offset_mm: float | None = None
    grep_styles: list[GrepStyle] | None = None


class ObjectStyle(Base):
    name: str
    fill: str | None = None
    fill_tint: float | None = Field(None, ge=0, le=100)
    stroke: str | None = None
    stroke_pt: float | None = Field(None, ge=0)
    inset_mm: float | None = Field(None, ge=0)
    paragraph_style: str | None = None


class TocEntry(Base):
    source_style: str = Field(description="Estilo dos títulos no documento")
    toc_style: str = Field(description="Estilo da linha no sumário")
