# Instalar, testar e consertar o indesign_mcp

Tudo aqui roda no Windows do usuário, com o InDesign instalado. Execute você mesmo os comandos se a sessão tiver acesso ao
computador; senão, passe-os ao usuário.

## Instalar

1. Diga ao usuário o que vai acontecer: copiar o servidor, criar um ambiente Python isolado e registrá-lo no Claude Desktop e no
   Claude Code, com backup da configuração. Espere o "sim".
2. Copie `scripts/indesign-mcp` para um lugar permanente. A pasta da skill pode ser substituída numa atualização e levaria o
   ambiente junto. Troque `<PASTA_DA_SKILL>`:

```powershell
$destino = "$env:LOCALAPPDATA\indesign-mcp"
New-Item -ItemType Directory -Force $destino | Out-Null
Copy-Item "<PASTA_DA_SKILL>\scripts\indesign-mcp\*" $destino -Recurse -Force
powershell -ExecutionPolicy Bypass -File "$destino\instalar.ps1"
```

## Testar

Peça para o usuário abrir o InDesign e fechar qualquer janela de diálogo. O autoteste cria um documento próprio e o fecha sem salvar.

```powershell
& "$env:LOCALAPPDATA\indesign-mcp\.venv\Scripts\python.exe" -m indesign_mcp.autoteste "$env:TEMP\indesign-autoteste"
```

- Relate o número real de `OK` e `FALHA`. Abra `pagina1.png` e olhe: fundo azul claro no topo, título azul, duas colunas justificadas.
- O servidor foi escrito sem acesso a um InDesign. Falhas na primeira execução são plausíveis e indicam defeito do servidor, não do usuário.

Com tudo certo, o usuário sai do Claude Desktop pela bandeja e abre de novo, para as ferramentas aparecerem.

## Consertar

| Sintoma | Causa provável |
|---|---|
| "Não consegui abrir InDesign.Application" | InDesign nunca aberto por este usuário do Windows, ou aberto como administrador. Com várias versões, defina `INDESIGN_PROGID` |
| "não respondeu a tempo" ou "operação anterior" | Janela de diálogo aberta no InDesign |
| "(linha N do motor)" | Defeito em `src\indesign_mcp\motor.jsx`. A linha é relativa ao arquivo |
| Ferramentas não aparecem | Claude Desktop não foi encerrado pela bandeja, ou JSON de configuração inválido |

Para corrigir o motor: ele é ExtendScript, equivalente a ES3 (sem `let`, `map`, `JSON`, `trim`). Corrija a causa em
`%LOCALAPPDATA%\indesign-mcp\src\indesign_mcp`, rode o autoteste inteiro de novo e nunca afrouxe uma verificação só para ela passar.
A instalação é editável, então a mudança vale na hora para o autoteste; no Claude, depois de reiniciar. Informe ao usuário o que
mudou, para levar a correção ao repositório de origem.
