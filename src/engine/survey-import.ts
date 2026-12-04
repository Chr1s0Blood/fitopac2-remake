import { read, type WorkBook } from "xlsx";
import { decodeLegacy } from "./formats.ts";
import { makeIndividual } from "./survey-records.ts";
import type { Individual, Metadata, Plot, Survey } from "./types.ts";

export interface SurveyImportOptions {
  metadata: Metadata;
  plotWidthM: number;
  plotLengthM: number;
  sheet?: string;
  hasIdentifiers?: boolean;
}

function siteSurvey(options: SurveyImportOptions): Survey {
  const { metadata, plotWidthM, plotLengthM } = options;
  const areaPerPlotM2 = plotWidthM * plotLengthM;
  if (!(plotWidthM > 0 && plotLengthM > 0 && areaPerPlotM2 > 0 && Number.isFinite(areaPerPlotM2))) {
    throw new Error("Informe largura e comprimento positivos para as parcelas.");
  }
  return {
    kind: "survey", metadata, location: "", areaPerPlotM2, measurement: "perimeter", measurementUnit: "cm",
    header: { state: "", municipality: "", institution: "", coordinates: "", altitude: "", plotWidthM, plotLengthM, reservedLines: ["", ""] },
    families: [], species: [], plots: [], individuals: [],
  };
}

class ParcelRecords {
  private readonly survey: Survey;
  private activePlot: Plot | undefined;
  private readonly plotNames = new Set<string>();
  private readonly recordNames = new Set<string>();

  constructor(survey: Survey) {
    this.survey = survey;
  }

  start(name: string) {
    if (this.plotNames.has(name)) throw new Error(`A parcela "${name}" já apareceu em outro bloco.`);
    this.plotNames.add(name);
    this.recordNames.clear();
    this.activePlot = { name, size: 0 };
    this.survey.plots.push(this.activePlot);
  }

  add(record: Individual) {
    if (!this.activePlot) throw new Error("Informe a parcela do primeiro indivíduo.");
    if (this.recordNames.has(record.name)) throw new Error(`Indivíduo "${record.name}" repetido na parcela.`);
    this.recordNames.add(record.name);
    this.activePlot.size++;
    this.survey.individuals.push(record);
  }
}

export function readXls(bytes: Uint8Array): WorkBook {
  const isCompoundFile = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].every((byte, index) => bytes[index] === byte);
  const isBiff = bytes[0] === 0x09 && [0x00, 0x02, 0x04, 0x08].includes(bytes[1]);
  if (!isCompoundFile && !isBiff) throw new Error("Selecione uma planilha Excel no formato XLS.");
  const book = read(bytes, { type: "array", dense: true, cellHTML: false, cellFormula: false });
  if (!book.SheetNames.length) throw new Error("O arquivo XLS não contém planilhas.");
  return book;
}

function headerType(label: string) {
  const key = label.normalize("NFD").replace(/[\u0300-\u036f.]/g, "").toUpperCase();
  if (/^(PAR|AMO|PON|SAM|QUA|POI)/.test(key)) return "plot";
  if (/^(ESP|SP)/.test(key)) return "species";
  if (/^FAM/.test(key)) return "family";
  if (/^IND/.test(key)) return "name";
  if (/^(ALT|HEI)/.test(key) || key === "HT") return "height";
  if (/^(PAP|CAP|PERIM|PBH)/.test(key)) return "perimeter";
  if (/^(DAP|DIA|DBH)/.test(key)) return "diameter";
  if (/^DIS/.test(key) || key === "X" || key === "Y") return "coordinates";
}

export function importXlsSurvey(book: WorkBook, options: SurveyImportOptions): Survey {
  const survey = siteSurvey(options);
  const sheet = options.sheet ?? book.SheetNames.find((name) => name.toLowerCase() === "dados") ?? book.SheetNames[0];
  if (!book.SheetNames.includes(sheet)) throw new Error("Selecione uma planilha do arquivo XLS.");
  const rows = book.Sheets[sheet]?.["!data"];
  if (!rows?.[0]) throw new Error("Coloque os cabeçalhos de coluna na primeira linha da planilha.");
  const columns = rows[0].map((cell) => headerType(String(cell?.v ?? "").trim()));
  const oneColumn = (type: "plot" | "species" | "height" | "family" | "name", label: string, required = true) => {
    const index = columns.indexOf(type);
    if (required && index < 0) throw new Error(`A planilha precisa de uma coluna de ${label}.`);
    if (index !== columns.lastIndexOf(type)) throw new Error(`Use apenas uma coluna de ${label}.`);
    return index;
  };
  const plotColumn = oneColumn("plot", "parcela");
  const speciesColumn = oneColumn("species", "espécie");
  const heightColumn = oneColumn("height", "altura");
  const familyColumn = oneColumn("family", "família", false);
  const nameColumn = oneColumn("name", "indivíduo", false);
  if (columns.includes("diameter")) throw new Error("Esta importação requer perímetros em centímetros (PAP ou CAP).");
  if (!columns.includes("perimeter")) throw new Error("A planilha precisa de uma coluna de perímetro.");
  const families = new Map<string, number>();
  const species = new Map<string, number>();
  const records = new ParcelRecords(survey);
  let plotName = "";
  for (let index = 1; index < rows.length; index++) {
    const row = rows[index];
    if (!row?.some((cell) => cell?.t === "e" || (cell?.v != null && String(cell.v).trim()))) continue;
    try {
      const value = (column: number, formatted = false) => {
        const cell = row[column];
        if (cell?.t === "e") throw new Error("Uma célula usada na importação contém um erro do Excel.");
        return String((formatted ? cell?.w ?? cell?.v : cell?.v) ?? "").trim();
      };
      if (columns.some((type, column) => type === "coordinates" && value(column))) {
        throw new Error("Parcelas com distância ou coordenadas individuais ainda não são suportadas.");
      }
      const parcel = value(plotColumn, true);
      if (parcel && parcel !== plotName) {
        records.start(parcel);
        plotName = parcel;
      }
      const name = value(nameColumn, true) || String(survey.individuals.length + 1);
      const speciesName = value(speciesColumn);
      const family = value(familyColumn);
      const height = value(heightColumn);
      const perimeter = columns.flatMap((type, column) => type === "perimeter" ? [value(column)].filter(Boolean) : []).join("+");
      if (!speciesName && !value(nameColumn, true) && !family && !height && !perimeter) continue;
      if (!speciesName) throw new Error("Informe a espécie do indivíduo.");
      if (family && !families.has(family)) {
        families.set(family, survey.families.length);
        survey.families.push(family);
      }
      const familyIndex = families.get(family) ?? null;
      let speciesIndex = species.get(speciesName);
      if (speciesIndex === undefined) {
        speciesIndex = survey.species.length;
        species.set(speciesName, speciesIndex);
        survey.species.push({ name: speciesName, familyIndex });
      } else if (familyIndex !== null) {
        const taxon = survey.species[speciesIndex];
        if (taxon.familyIndex !== null && taxon.familyIndex !== familyIndex) {
          throw new Error(`A espécie "${speciesName}" está vinculada a duas famílias.`);
        }
        taxon.familyIndex = familyIndex;
      }
      records.add(makeIndividual(name, speciesIndex, height, perimeter));
    } catch (error) {
      throw new Error(`${sheet}, linha ${index + 1} — ${(error as Error).message}`);
    }
  }
  if (!survey.individuals.length) throw new Error("A planilha não contém indivíduos.");
  return survey;
}

function readNames(bytes: Uint8Array, survey: Survey): Map<number, number> {
  const families = new Map<number, number>();
  const species = new Map<number, number>();
  let readingSpecies = false;
  let ended = false;
  for (const [index, line] of decodeLegacy(bytes).split(/\r\n|\n|\r/).entries()) {
    const field = line.trim();
    if (!field) continue;
    if (field === "999" && !ended) {
      if (readingSpecies) ended = true;
      readingSpecies = true;
      continue;
    }
    const error = (message: string) => new Error(`NMS, linha ${index + 1} — ${message}`);
    const match = (readingSpecies ? /^(\d+)\s+(\d+)\s+(\S.*)$/ : /^(\d+)\s+(\S.*)$/).exec(field);
    if (ended || !match) throw error("Cadastro de táxon inválido.");
    const code = Number(match[1]);
    if (!Number.isSafeInteger(code) || code < 1) throw error("Número de táxon inválido.");
    if (readingSpecies) {
      if (species.has(code)) throw error("Número de espécie repetido.");
      const familyCode = Number(match[2]);
      const familyIndex = families.get(familyCode);
      if (familyCode !== 0 && familyIndex === undefined) throw error("Família ausente do cadastro.");
      species.set(code, survey.species.length);
      survey.species.push({ name: match[3], familyIndex: familyIndex ?? null });
    } else {
      if (families.has(code)) throw error("Número de família repetido.");
      families.set(code, survey.families.length);
      survey.families.push(match[2]);
    }
  }
  if (!species.size) throw new Error("O NMS precisa conter espécies após o separador 999.");
  return species;
}

export function importDadSurvey(data: Uint8Array, names: Uint8Array, options: SurveyImportOptions): Survey {
  const survey = siteSurvey(options);
  const species = readNames(names, survey);
  const records = new ParcelRecords(survey);
  const hasIdentifiers = options.hasIdentifiers ?? true;
  for (const [index, line] of decodeLegacy(data).split(/\r\n|\n|\r/).entries()) {
    const field = line.trim();
    if (!field) continue;
    const fields = field.replace(/\s*([+*])\s*/g, "$1").split(/\s+/);
    try {
      if (fields.length === 1) {
        records.start(field);
        continue;
      }
      if (fields.length !== (hasIdentifiers ? 4 : 3)) {
        throw new Error("Use a sequência de indivíduo (se houver), perímetro, altura e número da espécie.");
      }
      const name = hasIdentifiers ? fields.shift()! : String(survey.individuals.length + 1);
      const [perimeter, height, code] = fields;
      const speciesIndex = /^\d+$/.test(code) ? species.get(Number(code)) : undefined;
      if (speciesIndex === undefined) throw new Error(`A espécie "${code}" está ausente do NMS.`);
      records.add(makeIndividual(name, speciesIndex, height, perimeter));
    } catch (error) {
      throw new Error(`DAD, linha ${index + 1} — ${(error as Error).message}`);
    }
  }
  if (!survey.individuals.length) throw new Error("O arquivo DAD não contém indivíduos.");
  return survey;
}
