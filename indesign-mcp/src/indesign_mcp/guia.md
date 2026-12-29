## processo
1. **Briefing.** Peça, formato final, tiragem impressa ou tela, público, texto e imagens reais, marca. Pergunte só o que muda o projeto; assuma o resto e diga o que assumiu.
2. **Hierarquia antes de layout.** Liste os níveis de informação (o que se lê primeiro, segundo, terceiro). Cada nível vira um estilo de parágrafo. Mais de cinco níveis numa página costuma ser excesso.
3. **Grade.** `indesign_calc_grid`, depois `indesign_new_document` com os valores ajustados.
4. **Sistema.** `indesign_define_styles`: cores, caracteres, parágrafos, objetos. Nada de formatação local depois disso.
5. **Mestres.** Fólio (`{{pagina}}`), cabeços e elementos repetidos entram na página-mestre, nunca página a página.
6. **Uma página-piloto.** Componha, renderize com `indesign_render_page`, critique, corrija. Só então replique.
7. **Texto longo.** Escreva a matéria num quadro e use `indesign_flow_text`. Nunca corte texto do cliente para caber; ajuste o projeto ou avise.
8. **Fechamento.** `indesign_typography_cleanup`, `indesign_audit`, `indesign_preflight`, render de todas as páginas, exportação.

## critica
Ao olhar um render, responda por escrito antes de seguir:
- Semicerrando os olhos, o elemento mais importante é o primeiro que se destaca?
- As bordas alinham à grade? Desalinhamento de 1 a 3 mm parece erro; alinhe ou desloque de verdade.
- O espaço entre grupos é maior que o espaço dentro dos grupos?
- Há contraste real de tamanho (razão de 1,5 ou mais entre título e texto) ou tudo tem peso parecido?
- Sobra respiro, ou cada canto foi preenchido? Espaço vazio é parte do projeto.
- Algum título quebra mal (artigo ou preposição sozinha no fim da linha)? Use `\n` para quebrar por sentido.
- Há viúvas, órfãs, forcas, rios brancos na justificação ou duas hifenizações seguidas?
- Fotos: rostos olham para dentro da página? O corte preserva o assunto?
Corrija e renderize de novo. Duas ou três rodadas são normais; entregar o primeiro render não é.

## tipografia
- **Corpo:** livro 10–11 pt; revista 9–10; relatório A4 10–11; legenda 7–8; cartaz conforme a distância (cerca de 1 cm de altura de letra a cada 3–4 m).
- **Entrelinha:** 120–145% do corpo. Linhas longas ou fonte com altura-x grande pedem mais; títulos grandes, 100–115%.
- **Medida:** 45–75 caracteres por linha em coluna única; 35–50 em várias colunas. Acima disso, aumente colunas ou margens.
- **Famílias:** uma ou duas. Contraste por peso e tamanho antes de trocar de família.
- **Parágrafos:** recuo de primeira linha OU espaço entre parágrafos, nunca os dois. O primeiro após título não tem recuo.
- **Alinhamento:** justificado exige hifenização e medida suficiente (40+ caracteres). Coluna estreita: à esquerda.
- **Versal:** entreletra +20 a +60. Texto corrido em caixa-baixa: 0.
- **Estilos GREP:** automatize padrões, por exemplo `R\$~S?[\d.,]+` em negrito, em vez de marcar à mão.
- **Linha de base:** entrelinha do texto = passo da grade; alinhe o corpo (`baseline_grid`) e deixe títulos e legendas livres.
- **Fontes:** confira com `indesign_fonts` antes de escolher; não presuma que uma fonte está instalada.

## grade
- **Margens clássicas (espelhadas):** interna < superior < externa < inferior, proporção próxima de 2:3:4:6. Em lombada grossa, some 3–5 mm à interna.
- **Colunas:** 12 para peças flexíveis, 6 para revista, 2–3 para boletim, 1 para livro. Medianiz de 4–6 mm; próxima da entrelinha do texto ou maior.
- **Formatos (mm):** A4 210×297, A5 148×210, A3 297×420, livro 140×210 ou 160×230, revista 205×275, cartão 90×50, quadrado 210×210.
- **Mancha:** a altura deve ser múltiplo da linha de base; `indesign_calc_grid` já ajusta a margem inferior.
- **Quebrar a grade** é recurso de ênfase: uma vez por página dupla, com intenção.

## cor_e_impressao
- **Impresso:** CMYK, sangria de 3 mm em tudo que toca o corte, texto a 3–5 mm do corte. **Tela:** RGB, sem sangria.
- **Texto preto:** 0/0/0/100 puro. Preto calçado (ex.: 40/30/30/100) só em áreas grandes, nunca em texto pequeno.
- **Carga de tinta:** até cerca de 300% em couché e 240–260% em offset ou jornal; confirme com a gráfica.
- **Texto vazado (branco sobre cor):** mínimo 7–8 pt, sem serifas finas.
- **Imagens:** 300 ppi efetivos; 200 é o limite aceitável; cartaz visto de longe, 100–150. Tela: 144.
- **Paleta:** um neutro, uma cor dominante, um acento. Proporção perto de 60/30/10. Use tintas da mesma cor antes de criar outra.
- **Contraste para leitura:** 4,5:1 no texto corrido.
- **PDF para gráfica:** PDF/X-4 (ou o que a gráfica pedir), com sangria e marcas de corte. Pergunte o padrão dela.
- **Páginas:** grampo exige múltiplo de 4; lombada quadrada, consulte a gráfica sobre o caderno.

## tabelas
- Só fios horizontais finos (0,25–0,5 pt). Sem grade completa, sem fio vertical.
- Números à direita, em algarismos tabulares, com as mesmas casas decimais; texto à esquerda; cabeçalho alinhado à coluna.
- Zebra leve (tinta de 10–20%) apenas em tabela longa; com zebra, dispense os fios.
- Largura de coluna segue o conteúdo, não divisão igual.

## tipos_de_peca
- **Livro/manual:** mestres espelhados, fólio externo, capítulo em página ímpar, sumário com `indesign_toc`.
- **Revista:** grade de 6 ou 12, abertura com imagem dominante, olho e capitular para quebrar texto.
- **Relatório:** números grandes no topo, um gráfico por ideia, sumário a partir de 12 páginas.
- **Folder:** conte as faces; na dobra carta, a aba interna é 1–2 mm menor.
- **Cartaz/flyer:** um foco, uma chamada à ação, no máximo três níveis de leitura.
- **Certificado/crachá em série:** monte a página-modelo com `<<Campo>>` e use `indesign_merge_records`.
