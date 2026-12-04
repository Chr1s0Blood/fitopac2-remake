import type { RPCSchema } from "electrobun/view";
import type { ParametersReport } from "./engine/parameters.ts";
import type { Dataset } from "./engine/types.ts";
import type { DecoranaOptions, DecoranaResult } from "./engine/decorana.ts";
import type { TwinspanOptions, TwinspanResult } from "./engine/twinspan.ts";
import type { SurveyImportOptions } from "./engine/survey-import.ts";
import type { IndividualEdit } from "./engine/survey-records.ts";
import type { ClusterOptions, ClusterResult } from "./engine/clustering.ts";

export interface LoadedFile {
  name: string;
  dataset: Dataset;
  hasOriginal: boolean;
  modified?: boolean;
}

export type SurveyImportSource =
  | { kind: "xls"; name: string; sheets: string[] }
  | { kind: "dad"; name: string; namesFile: string };

export type OpenResult = { file: LoadedFile } | { source: SurveyImportSource } | null;

export type ExportKind = "matrix" | "survey" | "parameters" | "original" | "decorana" | "twinspan" | "coefficients" | "clusters";

export type AppRPC = {
  bun: RPCSchema<{
    requests: {
      open: { params: undefined; response: OpenResult };
      importSurvey: { params: SurveyImportOptions; response: LoadedFile };
      cancelImport: { params: undefined; response: null };
      editSurvey: { params: IndividualEdit; response: LoadedFile };
      parameters: { params: undefined; response: ParametersReport };
      decorana: { params: DecoranaOptions; response: DecoranaResult };
      twinspan: { params: TwinspanOptions; response: TwinspanResult };
      clusters: { params: ClusterOptions; response: ClusterResult };
      exportData: { params: { kind: ExportKind }; response: string | null };
    };
    messages: {};
  }>;
  webview: RPCSchema<{ requests: {}; messages: {} }>;
};
