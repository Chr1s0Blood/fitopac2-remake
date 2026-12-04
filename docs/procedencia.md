# Procedência e distribuição

| Componente | Referência e situação |
| --- | --- |
| Fitopac 2.1 | Software de George John Shepherd, da Unicamp. Os executáveis, manuais e exemplos originais ficam no pacote de referência usado para testes. O manual da versão 1.6, incluído no ZIP, exige autorização expressa do autor para modificar aquela versão. Os termos específicos da versão 2.1 ainda precisam ser confirmados. [Página de distribuição](https://pedroeisenlohr.webnode.com.br/fitopac/) |
| DECORANA | A implementação tomou como referência o DECORANA do ZIP do Fitopac. O histórico do projeto registra também a consulta ao Fortran do pacote vegan, cujo código de Mark O. Hill tem correspondências nas rotinas de remoção de tendência, suavização e reescalonamento. O vegan declara GPL-2. É preciso delimitar as partes adaptadas e os termos que se aplicam a elas. [Código de referência](https://github.com/vegandevs/vegan/blob/master/src/decorana.f) · [Licença declarada](https://github.com/vegandevs/vegan/blob/master/DESCRIPTION) |
| TWINSPAN | O método é de Mark O. Hill. O pacote de referência mantido por Jari Oksanen declara licença MIT e inclui o código Fortran. Caso tenha havido adaptação desse pacote, preserve o aviso de licença correspondente. [Pacote de referência](https://github.com/jarioksa/twinspan) |
| Importação XLS | O app empacota o SheetJS Community Edition 0.20.3, que declara Apache-2.0. [Licença do SheetJS](https://github.com/SheetJS/sheetjs/blob/master/LICENSE) |

A escolha da licença do remake e a distribuição do instalador dependem de confirmar a origem do DECORANA e de verificar as condições das licenças aplicáveis ao pacote final. A Apache Software Foundation documenta a incompatibilidade entre Apache-2.0 e GPLv2. [Orientação da Apache Software Foundation](https://www.apache.org/licenses/GPL-compatibility.html)
