import type { Dataset, Matrix, Metadata, Survey } from "./types.ts";
import { legacyNumber, maxStemsPerIndividual } from "./survey-records.ts";

const ansi = new TextDecoder("windows-1252");
const utf8 = new TextDecoder("utf-8", { fatal: true });
const ansiCharacters = ansi.decode(Uint8Array.from({ length: 256 }, (_, index) => index));

export function decodeLegacy(bytes: Uint8Array): string {
  try {
    return utf8.decode(bytes);
  } catch {
    return ansi.decode(bytes);
  }
}

export function encodeLegacy(text: string): Uint8Array {
  return Uint8Array.from(Array.from(text, (character) => {
    const byte = ansiCharacters.indexOf(character);
    if (byte === -1) throw new Error(`Caractere incompatível com arquivos do Fitopac: ${character}`);
    return byte;
  }));
}

class LegacyReader {
  private cursor = 0;
  private readonly lines: string[];

  constructor(lines: string[]) {
    this.lines = lines;
  }

  line(): string {
    const line = this.lines[this.cursor++];
    if (line === undefined) this.fail("Fim de arquivo inesperado");
    return line.trimEnd();
  }

  fields(): string[] {
    const line = this.line().trim();
    return line ? line.split(/\s+/) : [];
  }

  number(field: string | undefined): number {
    const value = legacyNumber(field);
    if (!Number.isFinite(value)) this.fail(`Número inválido (${field ?? "valor ausente"})`);
    return value;
  }

  count(field: string | undefined, maximum = this.lines.length): number {
    const value = this.number(field);
    if (!Number.isSafeInteger(value) || value < 0 || value > maximum) this.fail("Contagem inválida");
    return value;
  }

  label(prefix: string): string {
    const label = this.line();
    if (!label.startsWith(`${prefix} `) && label !== prefix) this.fail(`Rótulo ${prefix} esperado`);
    return label.slice(prefix.length).trim();
  }

  metadata(): Metadata {
    return { title: this.line(), author: this.line(), date: this.line() };
  }

  finish() {
    if (this.lines.slice(this.cursor).some((line) => line.trim())) this.fail("Dados extras após a última linha esperada");
  }

  fail(message: string): never {
    throw new Error(`Linha ${this.cursor}: ${message}.`);
  }
}

export function parseLegacy(bytes: Uint8Array): Dataset {
  const reader = new LegacyReader(decodeLegacy(bytes).split(/\r\n|\n|\r/));
  const signature = reader.line();
  if (signature === "FPD 2.1") return readSurvey(reader);
  if (signature === "FPM 2.1") return readMatrix(reader);
  throw new Error("Abra um arquivo de levantamento FPD 2.1 ou de matriz FPM 2.1.");
}

function readSurvey(reader: LegacyReader): Survey {
  const metadata = reader.metadata();
  const state = reader.line();
  const municipality = reader.line();
  const institution = reader.line();
  const coordinates = reader.line();
  const altitude = reader.line();
  if (reader.line() !== "P") reader.fail("Este piloto aceita apenas levantamentos por parcelas (P)");
  const [familyCount, speciesCount, individualCount, plotCount, width, length] = reader.fields();
  const counts = [familyCount, speciesCount, individualCount, plotCount].map((field) => reader.count(field));
  const plotWidthM = reader.number(width);
  const plotLengthM = reader.number(length);
  const areaPerPlotM2 = plotWidthM * plotLengthM;
  if (!(plotWidthM > 0 && plotLengthM > 0 && areaPerPlotM2 > 0 && Number.isFinite(areaPerPlotM2))) {
    reader.fail("A área da parcela deve ser positiva");
  }
  const flags = reader.fields();
  const measures = reader.fields();
  const [hasHeight, measurementCode] = reader.fields();
  if (flags.join(" ") !== "FALSE FALSE FALSE" || measures.join(" ") !== "TRUE TRUE" || hasHeight !== "TRUE") {
    reader.fail("Variação de registro FPD ainda sem suporte");
  }
  if (measurementCode !== "PC") reader.fail("O FPD deve usar perímetro em centímetros (PC)");
  const reservedLines: [string, string] = [reader.line(), reader.line()];
  const families = Array.from({ length: counts[0] }, () => reader.label("T"));
  const species = Array.from({ length: counts[1] }, () => {
    const match = /^(\d+)\s+(\S.*)$/.exec(reader.label("T"));
    if (!match) reader.fail("Família e nome da espécie são obrigatórios");
    const family = reader.count(match[1]);
    if (family > families.length) reader.fail("Família fora do cadastro");
    return { familyIndex: family ? family - 1 : null, name: match[2] };
  });
  const plots = Array.from({ length: counts[3] }, () => {
    const match = /^(\d+)\s+(\S.*)$/.exec(reader.label("T"));
    if (!match) reader.fail("Tamanho e nome da parcela são obrigatórios");
    return { size: reader.count(match[1]), name: match[2] };
  });
  if (plots.reduce((sum, plot) => sum + plot.size, 0) !== counts[2]) {
    reader.fail("A contagem das parcelas difere do total de indivíduos");
  }
  const individuals = Array.from({ length: counts[2] }, () => {
    const [name, diameter, height, speciesId, stemCount, ...stemValues] = reader.fields();
    const speciesIndex = reader.count(speciesId) - 1;
    if (!name || speciesIndex < 0 || speciesIndex >= species.length) reader.fail("Indivíduo ou espécie inválida");
    const expectedStems = reader.count(stemCount, maxStemsPerIndividual);
    const stems: number[] = [];
    for (const field of stemValues) {
      const repeated = /^(\d+)\*(.+)$/.exec(field);
      const appearances = repeated ? reader.count(repeated[1], expectedStems) : 1;
      const value = reader.number(repeated ? repeated[2] : field);
      if (appearances < 1 || stems.length + appearances > expectedStems) reader.fail("Número de caules incompatível");
      for (let count = 0; count < appearances; count++) stems.push(value);
    }
    if (expectedStems !== stems.length) reader.fail("Número de caules incompatível");
    return {
      name, equivalentDiameterM: reader.number(diameter), heightM: reader.number(height), speciesIndex,
      stems,
    };
  });
  reader.finish();
  return {
    kind: "survey", metadata, location: [municipality, state].filter(Boolean).join(", "),
    areaPerPlotM2, measurement: "perimeter", measurementUnit: "cm", families, species, plots, individuals,
    header: { state, municipality, institution, coordinates, altitude, plotWidthM, plotLengthM, reservedLines },
  };
}

export function writeSurvey(survey: Survey): Uint8Array {
  const { metadata, header, plots, families, species, individuals } = survey;
  if (survey.measurement !== "perimeter" || survey.measurementUnit !== "cm") {
    throw new Error("A gravação FPD requer perímetro em centímetros (PC).");
  }
  const lines = [
    "FPD 2.1", metadata.title, metadata.author, metadata.date, header.state, header.municipality,
    header.institution, header.coordinates, header.altitude, "P",
    `${families.length} ${species.length} ${individuals.length} ${plots.length} ${header.plotWidthM} ${header.plotLengthM}`,
    "FALSE FALSE FALSE", "TRUE TRUE", "TRUE PC", ...header.reservedLines,
    ...families.map((family) => `T ${family}`),
    ...species.map(({ name, familyIndex }) => `T ${familyIndex === null ? 0 : familyIndex + 1} ${name}`),
    ...plots.map(({ name, size }) => `T ${size} ${name}`),
    ...individuals.map(({ name, speciesIndex, equivalentDiameterM, heightM, stems }) => {
      const fields = [name, equivalentDiameterM, heightM, speciesIndex + 1, stems.length];
      for (let first = 0; first < stems.length;) {
        const value = stems[first];
        let end = first + 1;
        while (end < stems.length && stems[end] === value) end++;
        fields.push(end - first === 1 ? value : `${end - first}*${value}`);
        first = end;
      }
      return fields.join(" ");
    }),
  ];
  if (lines.some((line) => /[\r\n]/.test(line))) throw new Error("Campos do levantamento devem ocupar uma única linha.");
  return encodeLegacy(`${lines.join("\r\n")}\r\n`);
}

function readMatrix(reader: LegacyReader): Matrix {
  const metadata = reader.metadata();
  if (reader.line() !== "Q") reader.fail("Este piloto aceita matrizes quantitativas (Q)");
  const [speciesCount, sampleCount] = reader.fields().map((field) => reader.count(field));
  if (!speciesCount || !sampleCount) reader.fail("A matriz deve ter espécies e amostras");
  const speciesLabel = reader.line();
  const sampleLabel = reader.line();
  reader.line();
  reader.line();
  reader.line();
  const species = Array.from({ length: speciesCount }, () => reader.label("TQ"));
  const samples = Array.from({ length: sampleCount }, () => reader.label("T"));
  const values = Array.from({ length: sampleCount }, () => {
    const row = reader.fields();
    if (row.length !== speciesCount) reader.fail(`A amostra deve conter ${speciesCount} valores`);
    return row.map((field) => reader.number(field));
  });
  reader.finish();
  return { kind: "matrix", metadata, speciesLabel, sampleLabel, species, samples, values };
}

export function writeMatrix(matrix: Matrix): Uint8Array {
  const lines = [
    "FPM 2.1", matrix.metadata.title, matrix.metadata.author, matrix.metadata.date, "Q",
    `${matrix.species.length} ${matrix.samples.length} `, matrix.speciesLabel, matrix.sampleLabel, "", "", "",
    ...matrix.species.map((name) => `TQ  ${name}`), ...matrix.samples.map((name) => `T ${name}`),
    ...matrix.values.map((row) => row.join(" ")),
  ];
  if (lines.some((line) => /[\r\n]/.test(line))) throw new Error("Rótulos da matriz não podem conter quebras de linha.");
  return encodeLegacy(`${lines.join("\r\n")}\r\n`);
}
