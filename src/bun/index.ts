import { BrowserView, BrowserWindow, Utils } from "electrobun/main";
import { readFile, stat, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { homedir } from "node:os";
import type { WorkBook } from "xlsx";
import { parseLegacy, writeMatrix, writeSurvey } from "../engine/formats.ts";
import { readXls, importXlsSurvey, importDadSurvey } from "../engine/survey-import.ts";
import { editIndividual } from "../engine/survey-records.ts";
import { calculateParameters, reportCsv, surveyMatrix } from "../engine/parameters.ts";
import { calculateDecorana, type DecoranaResult } from "../engine/decorana.ts";
import { calculateTwinspan, type TwinspanResult } from "../engine/twinspan.ts";
import { calculateClusters, type ClusterResult } from "../engine/clustering.ts";
import { clusterCsv, coefficientCsv, decoranaCsv, twinspanCsv } from "../engine/csv.ts";
import type { AppRPC, LoadedFile, OpenResult } from "../rpc.ts";
import type { Dataset } from "../engine/types.ts";

let loaded: { file: LoadedFile; bytes?: Uint8Array; dca?: DecoranaResult; twins?: TwinspanResult; clusters?: ClusterResult } | undefined;
let pendingImport: { kind: "xls"; name: string; bytes: Uint8Array; book: WorkBook }
  | { kind: "dad"; name: string; data: Uint8Array; names: Uint8Array }
  | undefined;
const maxFileBytes = 12 * 1024 * 1024;

async function selectFile(allowedFileTypes: string) {
  const [file] = await Utils.openFileDialog({
    startingFolder: homedir(), allowedFileTypes,
    canChooseFiles: true, canChooseDirectory: false, allowsMultipleSelection: false,
  });
  if (!file) return null;
  if ((await stat(file)).size > maxFileBytes) throw new Error("O arquivo excede o limite de 12 MiB.");
  return { name: basename(file), bytes: await readFile(file) };
}

function loadDataset(name: string, dataset: Dataset, bytes?: Uint8Array, modified = false): LoadedFile {
  const file = { name, dataset, hasOriginal: bytes !== undefined, modified };
  loaded = { file, bytes };
  return file;
}

function analysisMatrix() {
  if (!loaded) throw new Error("Abra dados de levantamento ou uma matriz de abundância.");
  const { dataset } = loaded.file;
  return dataset.kind === "survey" ? surveyMatrix(dataset) : dataset;
}

const rpc = BrowserView.defineRPC<AppRPC>({
  maxRequestTime: 300_000,
  handlers: {
    requests: {
      async open(): Promise<OpenResult> {
        const selection = await selectFile("fpd,fpm,xls,dad");
        if (!selection) return null;
        const { name, bytes } = selection;
        const extension = extname(name).toLowerCase();
        if (extension === ".xls") {
          const book = readXls(bytes);
          pendingImport = { kind: "xls", name, bytes, book };
          return { source: { kind: "xls", name, sheets: book.SheetNames } };
        }
        if (extension === ".dad") {
          const names = await selectFile("nms");
          if (!names) return null;
          pendingImport = { kind: "dad", name, data: bytes, names: names.bytes };
          return { source: { kind: "dad", name, namesFile: names.name } };
        }
        const dataset = parseLegacy(bytes);
        pendingImport = undefined;
        return { file: loadDataset(name, dataset, bytes) };
      },
      importSurvey(options) {
        const source = pendingImport;
        if (!source) throw new Error("Selecione um arquivo de levantamento para importar.");
        const survey = source.kind === "xls"
          ? importXlsSurvey(source.book, options)
          : importDadSurvey(source.data, source.names, options);
        // Validate the export before replacing the active dataset.
        writeSurvey(survey);
        pendingImport = undefined;
        return loadDataset(source.name, survey, source.kind === "xls" ? source.bytes : undefined, true);
      },
      cancelImport() {
        pendingImport = undefined;
        return null;
      },
      editSurvey(edit) {
        if (loaded?.file.dataset.kind !== "survey") throw new Error("Abra um levantamento antes de editar.");
        const survey = editIndividual(loaded.file.dataset, edit);
        writeSurvey(survey);
        return loadDataset(loaded.file.name, survey, loaded.bytes, true);
      },
      parameters() {
        if (loaded?.file.dataset.kind !== "survey") throw new Error("Abra um levantamento antes de calcular.");
        return calculateParameters(loaded.file.dataset);
      },
      decorana(options) {
        const result = calculateDecorana(analysisMatrix(), options);
        if (loaded) loaded.dca = result;
        return result;
      },
      twinspan(options) {
        const result = calculateTwinspan(analysisMatrix(), options);
        if (loaded) loaded.twins = result;
        return result;
      },
      clusters(options) {
        const result = calculateClusters(analysisMatrix(), options);
        if (loaded) loaded.clusters = result;
        return result;
      },
      async exportData({ kind }) {
        const source = loaded;
        if (!source) throw new Error("Abra um arquivo antes de exportar.");
        const [folder] = await Utils.openFileDialog({
          startingFolder: homedir(), canChooseFiles: false, canChooseDirectory: true, allowsMultipleSelection: false,
        });
        if (!folder) return null;
        const { name, dataset } = source.file;
        const stem = basename(name, extname(name)).trimEnd();
        let filename: string;
        let data: Uint8Array | string;
        switch (kind) {
          case "parameters":
            if (dataset.kind !== "survey") throw new Error("O relatório requer um levantamento FPD.");
            filename = `${stem} - parâmetros.csv`;
            data = reportCsv(calculateParameters(dataset));
            break;
          case "matrix":
            filename = `${stem} - abundância.fpm`;
            data = writeMatrix(dataset.kind === "survey" ? surveyMatrix(dataset) : dataset);
            break;
          case "original":
            if (!source.bytes) throw new Error("Este levantamento possui mais de um arquivo de origem.");
            filename = `${stem} - cópia${extname(name)}`;
            data = source.bytes;
            break;
          case "survey":
            if (dataset.kind !== "survey") throw new Error("Abra um levantamento antes de salvar em FPD.");
            filename = `${stem}${extname(name).toLowerCase() === ".fpd" ? " - revisado" : ""}.fpd`;
            data = writeSurvey(dataset);
            break;
          case "decorana":
            if (!source.dca) throw new Error("Execute DECORANA antes de exportar as coordenadas.");
            filename = `${stem} - DECORANA${source.dca.analysis === "ca" ? " AC" : ""}.csv`;
            data = decoranaCsv(source.dca);
            break;
          case "twinspan":
            if (!source.twins) throw new Error("Execute TWINSPAN antes de exportar a tabela.");
            filename = `${stem} - TWINSPAN.csv`;
            data = twinspanCsv(source.twins);
            break;
          case "coefficients":
            if (!source.clusters) throw new Error("Calcule os coeficientes antes de exportar a matriz.");
            filename = `${stem} - coeficientes.csv`;
            data = coefficientCsv(source.clusters);
            break;
          case "clusters":
            if (!source.clusters?.merges.length) throw new Error("Execute o agrupamento antes de exportar as fusões.");
            filename = `${stem} - agrupamento.csv`;
            data = clusterCsv(source.clusters);
            break;
          default:
            throw new Error("Formato de exportação desconhecido.");
        }
        for (let version = 1; ; version++) {
          const versionedName = version === 1 ? filename : `${basename(filename, ".fpd")} (${version}).fpd`;
          const target = join(folder, versionedName);
          try {
            await writeFile(target, data, { flag: "wx" });
            if (kind === "survey" && loaded === source) source.file.modified = false;
            return target;
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
            if (kind !== "survey") throw new Error(`Já existe um arquivo chamado ${filename} nessa pasta.`);
          }
        }
      },
    },
    messages: {},
  },
});

new BrowserWindow({
  title: "Fitopac 2 Remake",
  url: "views://mainview/index.html",
  frame: { width: 1240, height: 820, x: 80, y: 70 },
  rpc,
});
