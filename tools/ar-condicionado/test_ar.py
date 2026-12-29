import argparse
import unittest

import ar

FUNCOES = {
    "switch": {},
    "temp_set": {"min": 160, "max": 300, "scale": 1, "step": 10},
    "mode": {"range": ["auto", "cold", "wet", "wind"]},
    "windspeed": {"range": ["1", "2", "3"]},
}


def args(acao, **k):
    return argparse.Namespace(acao=acao, **k)


class Testes(unittest.TestCase):
    def test_ligar_completo(self):
        self.assertEqual(
            ar.montar_comandos(FUNCOES, args("ligar", temp=23.0, modo="frio", vento="2")),
            [("switch", True), ("mode", "cold"), ("temp_set", 230), ("windspeed", "2")],
        )

    def test_desligar(self):
        self.assertEqual(ar.montar_comandos(FUNCOES, args("desligar")), [("switch", False)])

    def test_recusa_invalidos(self):
        for k in ({"temp": 40.0}, {"temp": 23.5}, {"modo": "quente"}, {"vento": "9"}, {}):
            with self.subTest(k), self.assertRaises(ar.Erro):
                ar.montar_comandos(FUNCOES, args("ajustar", **k))

    def test_funcao_ausente(self):
        with self.assertRaises(ar.Erro):
            ar.montar_comandos({}, args("ligar"))


if __name__ == "__main__":
    unittest.main()
