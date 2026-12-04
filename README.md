# Fitopac 2 Remake

Aplicativo desktop para Windows x64, com Electrobun, Bun, React e Vite. Abre levantamentos FPD 2.1 por parcelas e matrizes quantitativas FPM 2.1. Importa levantamentos de XLS ou DAD/NMS, permite editar indivíduos no Caderno e grava FPD. Gera matrizes de abundância e exporta relatórios e tabelas em CSV. DECORANA, TWINSPAN e o agrupamento hierárquico funcionam no próprio motor TypeScript.

Consulte a [página de versões](https://github.com/Chr1s0Blood/fitopac2-remake/releases) para acompanhar a disponibilidade do instalador para Windows x64. Ao baixar o ZIP, extraia a pasta inteira e mantenha `.installer` ao lado de `Fitopac 2 Remake-Setup.exe`.

## Créditos

O Fitopac original foi desenvolvido por **George John Shepherd**, do Departamento de Botânica da Universidade Estadual de Campinas (Unicamp). Este remake tem como referência a versão 2.1 do programa, publicada em 2010.

[Página de distribuição do Fitopac 2.1, com manuais e referência bibliográfica](https://pedroeisenlohr.webnode.com.br/fitopac/)

## Levantamentos por parcelas

- Em **Abrir arquivo**, selecione um XLS ou um DAD. Para DAD, selecione o NMS com os nomes na segunda caixa de diálogo.
- Informe as dimensões da parcela. Use parcelas de mesmo tamanho, perímetros em centímetros e alturas em metros. No XLS, os cabeçalhos ficam na primeira linha. No DAD, cada bloco começa com o identificador da parcela em uma linha própria.
- No **Caderno**, escolha a parcela para editar, adicionar ou excluir indivíduos. **Salvar FPD** grava uma nova cópia na pasta selecionada.

## Análises multivariadas

- Em **Agrupamento**, escolha um coeficiente e um método para comparar as amostras de um levantamento ou FPM. Consulte o dendrograma, as fusões e a matriz de coeficientes. Exporte a matriz e a tabela de fusões em CSV.
- Em **DECORANA**, escolha entre análise de correspondência (AC) e análise de correspondência sem tendência (DCA).

## Desenvolvimento

Use Node.js 24 e npm. O comando `npm ci` prepara o SDK e o runtime Bun do Electrobun. Depois da instalação, `npm run check` verifica os tipos do código e dos arquivos de configuração.

```powershell
npm ci
npm run dev
npm run check
npm test
npm run build
```

## Verificação com os originais

```powershell
npm run verify:legacy -- 'C:/caminho/para/Fitopac2'
```

O comando requer Windows e o pacote original, com `DECORANA.EXE`, `TWINSPAN.EXE` e a pasta `Manual e exemplos`. Ele compara o XLS, o FPD e o FPM do pacote, grava o FPD da importação, monta a entrada Cornell e executa os binários de referência em uma pasta temporária. DECORANA é comparado nos modos AC e DCA. A execução imprime o caminho dos arquivos e o resultado das comparações. Os binários de referência são usados apenas no teste.

O [registro de compatibilidade](docs/compatibilidade.md) descreve o que foi comparado, os resultados e a cobertura pendente. A [revisão de procedência](docs/procedencia.md) registra as referências usadas e a situação das licenças.
