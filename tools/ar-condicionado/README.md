# Controle do ar-condicionado (Tuya / Smart Life)

Só funciona se o aparelho estiver na plataforma Tuya. Ainda não foi testado com um aparelho real.

## Configuração

1. Pareie o ar no app **Smart Life** (o genérico, da Tuya). Contas de apps próprios
   de fabricantes podem não aceitar o vínculo do passo 3.
2. Em <https://platform.tuya.com>, crie um projeto em Cloud > Development, com o
   data center que corresponde à sua conta (padrão daqui: *Western America*), e
   ative os serviços *IoT Core* e *Authorization*.
3. No projeto, em Devices > Link App Account, leia o QR code com o Smart Life.
4. Defina `TUYA_ACCESS_ID` e `TUYA_ACCESS_SECRET` como variáveis de ambiente.
   Nunca grave essas chaves no repositório.

Opcionais: `TUYA_DEVICE_ID` e `TUYA_ENDPOINT` (se usar outro data center).

## Uso

    python3 ar.py listar
    python3 ar.py status
    python3 ar.py funcoes
    python3 ar.py ligar --temp 23 --modo frio
    python3 ar.py ajustar --temp 25
    python3 ar.py desligar

Testes: `python3 -m unittest`
