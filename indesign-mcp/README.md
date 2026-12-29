# InDesign MCP: diagramador sênior

Servidor MCP que permite ao Claude operar o Adobe InDesign **real**, no Windows: cria a grade, define estilos, compõe,
**olha a página renderizada**, corrige, audita e exporta para gráfica ou tela.

> **Estado: 0.1, ainda não testado em um InDesign de verdade.** Foi desenvolvido numa máquina sem InDesign. O que foi verificado
> está em [Testes](#testes). Rode o autoteste antes de usar em trabalho real.

## Instalar

Precisa de Windows, InDesign de desktop e Python 3.10+. Copie esta pasta para um lugar fixo do computador e, dentro dela:

```powershell
powershell -ExecutionPolicy Bypass -File .\instalar.ps1
```

O instalador cria um ambiente isolado em `.venv` e registra o servidor no Claude Desktop (com backup da configuração) e no
Claude Code, se existirem. Com o InDesign aberto, confira:

```powershell
.\.venv\Scripts\python.exe -m indesign_mcp.autoteste
```

O autoteste cria um documento próprio, verifica cada etapa e o fecha sem salvar. Depois, saia do Claude Desktop pela bandeja e abra de novo.

Registro manual, em `claude_desktop_config.json`:

```json
{ "mcpServers": { "indesign": { "command": "C:\\caminho\\indesign-mcp\\.venv\\Scripts\\python.exe", "args": ["-m", "indesign_mcp"] } } }
```

## Usar

> Diagrame um relatório A4 de 12 páginas com o texto de `C:\Projetos\relatorio.txt` e as fotos de `C:\Projetos\fotos`. Vai para gráfica.

> Abra `C:\Projetos\revista.indd`, faça uma auditoria de fechamento e me diga o que corrigir antes de mandar imprimir.

> Faça 40 certificados a partir da página 1; os nomes estão nesta lista: ...

## Ferramentas

| Etapa | Ferramentas (prefixo `indesign_`) |
|---|---|
| Critério | `guide` |
| Leitura | `status`, `inspect`, `list_items`, `read_text`, `fonts` |
| Documento | `new_document`, `open`, `save`, `close`, `undo` |
| Sistema | `calc_grid`, `define_styles`, `set_layout`, `manage_pages` |
| Composição | `create_items`, `edit_items`, `arrange`, `set_text`, `flow_text`, `create_table`, `create_toc`, `merge_records` |
| Revisão | `render_page`, `audit`, `preflight`, `typography_cleanup`, `find_replace`, `fix_links` |
| Saída | `export`, `package` |

## Segurança

- Cada edição é um passo único de desfazer, e `undo` para ao encontrar um passo feito por você.
- Nada é salvo sozinho. Sobrescrever arquivo exige `overwrite=true`; fechar com alterações exige `discard_changes=true`.
- Busca e troca e microtipografia só simulam, até receberem `dry_run=false`.
- `indesign_run_script` (ExtendScript livre) vem desligado, porque alcança os arquivos do computador. Para ligar: `instalar.ps1 -PermitirScript`.
- O servidor não acessa a rede nem envia telemetria. O texto e as imagens das páginas vão para o Claude, como em qualquer conversa.

## Configuração

| Variável | Efeito |
|---|---|
| `INDESIGN_PROGID` | Escolhe a versão, ex. `InDesign.Application.2026` |
| `INDESIGN_MCP_TIMEOUT` | Segundos por operação (padrão 180; exportação e texto longo têm limite maior) |
| `INDESIGN_MCP_ALLOW_SCRIPT` | `1` liga `indesign_run_script` |

## Limites

Só Windows, porque usa COM. Não cobre livros `.indb`, notas de rodapé, gradientes, formulários PDF nem criação de EPUB com ajustes finos;
com `run_script` ligado, boa parte disso é possível. A auditoria usa caixas retangulares: objetos girados podem gerar alerta falso.

## Testes

```powershell
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
```

```powershell
.\.venv\Scripts\python.exe -m pytest
```

- **Verificado:** protocolo MCP e validação das entradas com InDesign simulado; `motor.jsx` é ES3 válido; suas propriedades e enums
  foram conferidos com as definições de tipo do InDesign 2023; serialização e restauração de preferências rodam no Node.
- **Não verificado:** comportamento no InDesign real, ponte COM e `instalar.ps1`. O autoteste cobre os dois primeiros.

## Skill

`skill/diagramador-indesign` ensina o Claude a conduzir o projeto com estas ferramentas e a instalar e testar o servidor.
No pacote `.skill`, uma cópia desta pasta vai em `scripts/indesign-mcp`.
