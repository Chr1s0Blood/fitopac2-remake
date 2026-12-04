# Compatibilidade com o Fitopac 2.1.2.85

A referência do pacote é `Fitopac2.exe` 2.1.2.85 e as versões 1.0 de DECORANA e TWINSPAN, revisadas em 1994. A análise no REA confirmou o PE32 x86 e os formulários dos três fluxos. O REA 7.0.0 também abriu o executável no Ghidra 12.2 e decompilou a rotina na vizinhança da exceção de inicialização. O motor do remake roda sem os executáveis originais.

## Resultados do exemplo fornecido

| Fluxo | Observado | Limite |
| --- | --- | --- |
| FPD → FPM | A matriz reconstruída tem as mesmas 204 células, 34 nomes de espécies e 6 nomes de parcelas do FPM fornecido. O FPD contém 104 indivíduos e usa multiplicadores como `2*29` para caules. | O FPM gerado foi relido no novo motor. A reabertura no Fitopac original está pendente. |
| XLS → FPD | A planilha `Dados` do XLS fornecido reproduz os 104 indivíduos, as 20 famílias, as 34 espécies, as seis parcelas e a matriz de abundância. Identificadores, alturas e caules coincidem. A maior diferença no diâmetro equivalente é inferior a 5 × 10⁻¹⁶ m. | A área de 600 m² usa as dimensões de 10 × 10 m lidas no cabeçalho do FPD de referência. A interface gravou e o motor releu um FPD com altura editada. A GUI original apresentou `EOutlineError` na inicialização, antes da tentativa de abrir o novo FPD. |
| DAD/NMS → FPD | A importação por parcelas foi exercitada com o layout documentado, códigos de táxon fora de sequência, indivíduo com caules múltiplos e registros sem identificador explícito. | Comparação com arquivo de saída do Fitopac original pendente. |
| Parâmetros fitossociológicos | O remake calcula 0,06 ha, densidade de 1.733,33 ind./ha, área basal de 2,155077 m², Shannon de 3,097838 e equabilidade de Pielou de 0,878480. Há testes independentes das fórmulas. | Os valores ainda precisam ser comparados com o relatório emitido pela GUI original. Na sessão interativa, ela apresentou `EOutlineError` e `Outline index not found`. |
| DECORANA | Os quatro autovalores coincidem com cinco casas decimais. As 24 coordenadas de amostras coincidem após truncamento na escala de exibição do original. | Dez das 136 coordenadas de espécies, todas no primeiro eixo, diferem em um ponto da escala inteira do relatório, correspondente a 0,01 na escala do motor. Opções diferentes das padrão ainda precisam de comparação. |
| TWINSPAN | Coincidem a ordem e os grupos das seis amostras e das 34 espécies, os nove indicadores e os autovalores das duas divisões de amostras com três casas decimais. | A comparação cobre a matriz de exemplo com níveis de corte padrão. Outras opções, empates e matrizes maiores precisam de testes comparativos. |

As saídas originais usadas na comparação foram geradas diretamente de uma entrada Cornell construída a partir do FPM. O teste preserva os dois relatórios de referência na pasta de execução temporária. A entrada tem SHA-256 `e39eec3c7b29f2d64a32bd069ebd1a3a5c8274692831ae7b24cc81e07d34dbe5`.

## Inventário inicial

| Função ou formato | Cobertura no piloto |
| --- | --- |
| FPD 2.1 | Leitura e gravação de parcelas com perímetro em centímetros e altura em metros no layout observado. O Caderno permite adicionar, editar e excluir indivíduos usando o cadastro existente. A opção de salvar cópia do original preserva os bytes de origem. |
| FPM 2.1 | Leitura e gravação do layout quantitativo observado. |
| Parâmetros | Resumo geral e parâmetros por espécie. Exportação CSV. |
| DECORANA | Ordenação, coordenadas de amostras e espécies, gráfico e CSV. A interface aceita segmentos, ciclos de reescalonamento e peso de espécies raras. |
| TWINSPAN | Divisões de amostras, indicadores, grupos de amostras e espécies e tabela ordenada. A interface aceita níveis de corte e limites de grupo, profundidade e indicadores. |
| XLS, DAD e NMS | Importação de uma planilha XLS ou do par DAD/NMS para levantamentos por parcelas iguais, com altura em metros e perímetro em centímetros. No XLS, a aba `Dados` é pré-selecionada quando existe. Há suporte a múltiplas colunas de perímetro e à notação `18+2*21`. |
| Demais variantes de levantamento e formatos anteriores | Pendentes. Incluem quadrantes e pontos, coordenadas, parcelas desiguais, medidas ausentes, outras unidades, XLS com duas tabelas relacionadas, formatos anteriores de FPD/FPM e edição de cadastros e metadados. |
| Coeficientes, agrupamento, dendrogramas e outros métodos de ordenação | Pendente. |
| Relatórios legados, exclusões, transformações e demais opções de DECORANA e TWINSPAN | Pendente. |
| Preferências históricas e ajuda WinHelp | Pendente. |

## Referências técnicas

- Manuais e exemplos fornecidos no pacote Fitopac 2. [Página de distribuição de George Shepherd](https://pedroeisenlohr.webnode.com.br/fitopac/)
- Implementações de referência e especificações dos métodos de Mark O. Hill. [DECORANA e TWINSPAN, UK Centre for Ecology & Hydrology](https://www.ceh.ac.uk/data/software-models/decorana-and-twinspan)
- Descrição dos métodos, pesos e opções de validação. [DECORANA no vegan](https://vegandevs.github.io/vegan/reference/decorana.html) · [TWINSPAN no pacote de Jari Oksanen](https://github.com/jarioksa/twinspan)
