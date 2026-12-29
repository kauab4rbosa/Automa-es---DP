#!/usr/bin/env python3
"""Controla um ar-condicionado Wi-Fi da plataforma Tuya / Smart Life pela nuvem.

Credenciais (variáveis de ambiente): TUYA_ACCESS_ID e TUYA_ACCESS_SECRET.
Opcionais: TUYA_DEVICE_ID e TUYA_ENDPOINT. Usa só a biblioteca padrão.
"""
import argparse
import hashlib
import hmac
import json
import os
import sys
import time
import urllib.error
import urllib.request
import uuid

ENDPOINT = "https://openapi.tuyaus.com"  # Western America Data Center

# Os nomes das funções variam por modelo; vale o primeiro que o aparelho tiver.
LIGA = ("switch", "switch_1", "Power", "power")
TEMPERATURA = ("temp_set", "temperature_set", "set_temp")
MODO = ("mode", "work_mode")
VENTO = ("fan_speed_enum", "windspeed", "fan_speed", "fan")
MODOS = {
    "frio": ("cold", "cool"),
    "quente": ("hot", "heat"),
    "seco": ("wet", "dry", "dehumidify"),
    "ventilar": ("wind", "fan", "fan_only"),
    "auto": ("auto",),
}


class Erro(Exception):
    pass


class Tuya:
    def __init__(self, access_id, secret, endpoint=ENDPOINT):
        self.id, self.secret = access_id, secret
        self.endpoint = endpoint.rstrip("/")
        self.token = ""

    def assinatura(self, metodo, caminho, corpo, t, nonce):
        resumo = hashlib.sha256(corpo).hexdigest()
        texto = f"{self.id}{self.token}{t}{nonce}{metodo}\n{resumo}\n\n{caminho}"
        return hmac.new(self.secret.encode(), texto.encode(), hashlib.sha256).hexdigest().upper()

    def _enviar(self, metodo, caminho, dados=None):
        corpo = b"" if dados is None else json.dumps(dados).encode()
        t, nonce = str(int(time.time() * 1000)), uuid.uuid4().hex
        cabecalhos = {
            "client_id": self.id,
            "sign": self.assinatura(metodo, caminho, corpo, t, nonce),
            "t": t,
            "nonce": nonce,
            "sign_method": "HMAC-SHA256",
            "Content-Type": "application/json",
        }
        if self.token:
            cabecalhos["access_token"] = self.token
        req = urllib.request.Request(
            self.endpoint + caminho, data=corpo or None, headers=cabecalhos, method=metodo
        )
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                resposta = json.load(r)
        except (urllib.error.URLError, TimeoutError, ValueError) as e:
            raise Erro(f"Falha ao falar com a Tuya: {e}") from e
        if not resposta.get("success"):
            raise Erro(f"Tuya recusou (código {resposta.get('code')}): {resposta.get('msg')}")
        return resposta.get("result")

    def chamar(self, metodo, caminho, dados=None):
        if not self.token:
            self.token = self._enviar("GET", "/v1.0/token?grant_type=1")["access_token"]
        return self._enviar(metodo, caminho, dados)

    def aparelhos(self):
        r = self.chamar("GET", "/v1.0/iot-01/associated-users/devices?size=100")
        return r.get("devices") or []

    def funcoes(self, dev):
        r = self.chamar("GET", f"/v1.0/iot-03/devices/{dev}/functions")
        return {f["code"]: json.loads(f.get("values") or "{}") for f in r.get("functions", [])}

    def estado(self, dev):
        return {s["code"]: s["value"] for s in self.chamar("GET", f"/v1.0/iot-03/devices/{dev}/status")}

    def comandar(self, dev, comandos):
        lista = [{"code": c, "value": v} for c, v in comandos]
        if self.chamar("POST", f"/v1.0/iot-03/devices/{dev}/commands", {"commands": lista}) is not True:
            raise Erro("A Tuya não confirmou o comando.")


def achar(funcoes, candidatos, nome):
    for c in candidatos:
        if c in funcoes:
            return c
    raise Erro(f"Este aparelho não expõe {nome}. Funções disponíveis: {', '.join(funcoes) or 'nenhuma'}")


def valor_temperatura(faixa, graus):
    escala = 10 ** faixa.get("scale", 0)
    bruto = round(graus * escala)
    minimo, maximo = faixa.get("min", bruto), faixa.get("max", bruto)
    if not minimo <= bruto <= maximo:
        raise Erro(f"Temperatura fora da faixa: {minimo / escala:g} a {maximo / escala:g} °C")
    passo = faixa.get("step", 1) or 1
    if (bruto - minimo) % passo:
        raise Erro(f"O aparelho só aceita passos de {passo / escala:g} °C")
    return bruto


def valor_opcao(faixa, pedido, apelidos=()):
    opcoes = faixa.get("range", [])
    for v in (pedido, *apelidos):
        if v in opcoes:
            return v
    raise Erro(f"Opção '{pedido}' indisponível. Aceitas: {', '.join(opcoes)}")


def montar_comandos(funcoes, a):
    if a.acao in ("ligar", "desligar"):
        cmds = [(achar(funcoes, LIGA, "liga/desliga"), a.acao == "ligar")]
    else:
        cmds = []
    if getattr(a, "modo", None):
        c = achar(funcoes, MODO, "modo")
        cmds.append((c, valor_opcao(funcoes[c], a.modo, MODOS.get(a.modo, ()))))
    if getattr(a, "temp", None) is not None:
        c = achar(funcoes, TEMPERATURA, "temperatura")
        cmds.append((c, valor_temperatura(funcoes[c], a.temp)))
    if getattr(a, "vento", None):
        c = achar(funcoes, VENTO, "velocidade do vento")
        cmds.append((c, valor_opcao(funcoes[c], a.vento)))
    if not cmds:
        raise Erro("Informe --temp, --modo ou --vento.")
    return cmds


def escolher(tuya, pedido):
    if pedido:
        return pedido
    lista = tuya.aparelhos()
    if len(lista) == 1:
        return lista[0]["id"]
    if not lista:
        raise Erro("Nenhum aparelho vinculado ao projeto Tuya.")
    nomes = "\n".join(f"  {d['id']}  {d.get('name')}" for d in lista)
    raise Erro(f"Há mais de um aparelho; use --aparelho ID:\n{nomes}")


def main():
    p = argparse.ArgumentParser(description="Controle do ar-condicionado (Tuya / Smart Life)")
    p.add_argument("--aparelho", default=os.environ.get("TUYA_DEVICE_ID"), help="ID do aparelho")
    sub = p.add_subparsers(dest="acao", required=True)
    sub.add_parser("listar", help="lista os aparelhos da conta")
    sub.add_parser("status", help="mostra o estado atual")
    sub.add_parser("funcoes", help="mostra o que o aparelho aceita")
    sub.add_parser("desligar")
    for nome in ("ligar", "ajustar"):
        s = sub.add_parser(nome)
        s.add_argument("--temp", type=float, help="temperatura em °C")
        s.add_argument("--modo", help="frio, quente, seco, ventilar ou auto")
        s.add_argument("--vento", help="velocidade, como aparece em 'funcoes'")
    a = p.parse_args()

    try:
        try:
            chaves = os.environ["TUYA_ACCESS_ID"], os.environ["TUYA_ACCESS_SECRET"]
        except KeyError as e:
            raise Erro(f"Falta a variável de ambiente {e.args[0]}. Veja o README.") from None
        tuya = Tuya(*chaves, os.environ.get("TUYA_ENDPOINT") or ENDPOINT)
        if a.acao == "listar":
            for d in tuya.aparelhos():
                print(d["id"], d.get("name"), "online" if d.get("online") else "offline", sep="  ")
            return
        dev = escolher(tuya, a.aparelho)
        if a.acao == "status":
            print(json.dumps(tuya.estado(dev), indent=2, ensure_ascii=False))
        elif a.acao == "funcoes":
            print(json.dumps(tuya.funcoes(dev), indent=2, ensure_ascii=False))
        else:
            cmds = montar_comandos(tuya.funcoes(dev), a)
            tuya.comandar(dev, cmds)
            print("Enviado:", ", ".join(f"{c}={v}" for c, v in cmds))
    except Erro as e:
        sys.exit(f"Erro: {e}")


if __name__ == "__main__":
    main()
