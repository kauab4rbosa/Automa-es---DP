"""Ponte com o InDesign: envia o motor JSX por COM e devolve o resultado."""

from __future__ import annotations

import json
import os
import sys
from concurrent.futures import Future, ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout
from pathlib import Path
from typing import Any, Protocol

from mcp.server.mcpserver.exceptions import ToolError

ID_JAVASCRIPT = 1246973031  # ScriptLanguage.JAVASCRIPT
MOTOR = Path(__file__).with_name("motor.jsx").read_text(encoding="utf-8")


class InDesignError(ToolError):
    """Falha com mensagem que o agente consegue usar para se corrigir.

    Herda de ToolError porque o SDK oculta do cliente o texto de qualquer outra exceção.
    """


class Ponte(Protocol):
    def call(self, fn: str, args: dict[str, Any], undo: str | None = None, timeout: float | None = None) -> Any: ...


def build_script(fn: str, args: dict[str, Any], undo: str | None) -> str:
    # ensure_ascii escapa tudo fora de ASCII, inclusive U+2028/2029: JSON vira literal ES3 valido.
    request = json.dumps({"fn": fn, "args": args, "undo": undo}, ensure_ascii=True)
    return f"{MOTOR}\ndispatch({request});"


def parse_result(raw: Any) -> Any:
    if not isinstance(raw, str):
        raise InDesignError(f"Resposta inesperada do InDesign: {raw!r}")
    result = json.loads(raw)
    if not result["ok"]:
        line = f" (linha {result['line']} do motor)" if result.get("line") else ""
        raise InDesignError(f"{result['error']}{line}")
    return result["data"]


class PonteCOM:
    """Todas as chamadas passam por uma unica thread: objetos COM pertencem a quem os criou."""

    def __init__(self) -> None:
        self._pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="indesign-com")
        self._app: Any = None
        self._pending: Future[Any] | None = None
        self._timeout = float(os.environ.get("INDESIGN_MCP_TIMEOUT", "180"))

    def call(self, fn: str, args: dict[str, Any], undo: str | None = None, timeout: float | None = None) -> Any:
        if sys.platform != "win32":
            raise InDesignError("Este servidor usa COM e só funciona no Windows, na máquina onde o InDesign está instalado.")
        if self._pending and not self._pending.done():
            raise InDesignError("O InDesign ainda executa a operação anterior. Veja se há uma janela de diálogo aberta nele e tente de novo.")
        self._pending = self._pool.submit(self._run, build_script(fn, args, undo))
        try:
            return parse_result(self._pending.result(timeout or self._timeout))
        except FutureTimeout:
            raise InDesignError(
                "O InDesign não respondeu a tempo. A operação pode ainda estar em andamento: "
                "confira a tela dele antes de repetir, para não duplicar o trabalho."
            ) from None

    def _run(self, script: str) -> Any:
        import pythoncom
        import pywintypes

        pythoncom.CoInitialize()
        reused = self._app is not None
        try:
            return self._connect().DoScript(script, ID_JAVASCRIPT)
        except pywintypes.com_error as exc:
            self._app = None
            # 0x800706BA / 0x80010108: o InDesign foi fechado desde a última chamada. Reabre e tenta uma vez;
            # documentos não salvos não voltam, então não há como duplicar uma edição.
            if reused and exc.hresult in (-2147023174, -2147417848):
                return self._connect().DoScript(script, ID_JAVASCRIPT)
            detail = exc.excepinfo[2] if exc.excepinfo and exc.excepinfo[2] else exc.strerror
            raise InDesignError(f"Erro COM do InDesign: {detail}") from exc

    def _connect(self) -> Any:
        if self._app is None:
            import pywintypes
            import win32com.client

            progid = os.environ.get("INDESIGN_PROGID", "InDesign.Application")
            try:
                self._app = win32com.client.dynamic.Dispatch(progid)
            except pywintypes.com_error as exc:
                raise InDesignError(
                    f"Não consegui abrir '{progid}'. Abra o InDesign manualmente uma vez, com o mesmo usuário do Windows "
                    "e sem 'executar como administrador'. Com várias versões instaladas, defina INDESIGN_PROGID "
                    "(ex.: InDesign.Application.2026)."
                ) from exc
        return self._app
