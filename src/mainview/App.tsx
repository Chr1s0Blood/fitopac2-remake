import { useMemo, useState } from "react";
import {
  ArrowDownToLine, ArrowRight, ChartScatter, ChevronRight, CircleHelp, FileSpreadsheet,
  FolderOpen, GitFork, Leaf, ListTree, Network, NotebookPen, Rows3, Table2,
} from "lucide-react";
import { cellNumber, parameterColumns, surveyMatrix } from "../engine/parameters.ts";
import type { ParametersReport } from "../engine/parameters.ts";
import type { Matrix } from "../engine/types.ts";
import type { ExportKind, LoadedFile, OpenResult, SurveyImportSource } from "../rpc.ts";
import type { SurveyImportOptions } from "../engine/survey-import.ts";
import type { IndividualEdit } from "../engine/survey-records.ts";
import type { DecoranaOptions, DecoranaResult } from "../engine/decorana.ts";
import type { TwinspanOptions, TwinspanResult } from "../engine/twinspan.ts";
import type { ClusterOptions, ClusterResult } from "../engine/clustering.ts";
import { DecoranaPanel, TwinspanPanel } from "./Methods.tsx";
import { SurveyEditor, SurveyImportForm } from "./SurveyEditor.tsx";
import { ClusteringPanel } from "./ClusteringPanel.tsx";

type Section = "data" | "survey" | "parameters" | "clustering" | "decorana" | "twinspan";
type Api = {
  open: (params?: undefined) => Promise<OpenResult>;
  importSurvey: (params: SurveyImportOptions) => Promise<LoadedFile>;
  cancelImport: (params?: undefined) => Promise<null>;
  editSurvey: (params: IndividualEdit) => Promise<LoadedFile>;
  parameters: (params?: undefined) => Promise<ParametersReport>;
  decorana: (params: DecoranaOptions) => Promise<DecoranaResult>;
  twinspan: (params: TwinspanOptions) => Promise<TwinspanResult>;
  clusters: (params: ClusterOptions) => Promise<ClusterResult>;
  exportData: (params: { kind: ExportKind }) => Promise<string | null>;
};

const sections = [
  { id: "data", name: "Dados", icon: Table2 },
  { id: "survey", name: "Caderno", icon: NotebookPen },
  { id: "parameters", name: "Parâmetros", icon: ListTree },
  { id: "clustering", name: "Agrupamento", icon: Network },
  { id: "decorana", name: "DECORANA", icon: ChartScatter },
  { id: "twinspan", name: "TWINSPAN", icon: GitFork },
] as const;

export function App({ api }: { api: Api }) {
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [importSource, setImportSource] = useState<SurveyImportSource | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [report, setReport] = useState<ParametersReport | null>(null);
  const [dca, setDca] = useState<DecoranaResult | null>(null);
  const [twins, setTwins] = useState<TwinspanResult | null>(null);
  const [clusters, setClusters] = useState<ClusterResult | null>(null);
  const [section, setSection] = useState<Section>("data");
  const [status, setStatus] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const dataset = file?.dataset;
  const matrix = useMemo(() => dataset?.kind === "survey" ? surveyMatrix(dataset) : dataset, [dataset]);
  const current = sections.find(({ id }) => id === section)!;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setStatus(null);
    try {
      await action();
      return true;
    } catch (error) {
      setStatus({ tone: "error", text: error instanceof Error ? error.message : String(error) });
      return false;
    } finally {
      setBusy(false);
    }
  }

  function load(opened: LoadedFile) {
    setFile(opened);
    setReport(null);
    setDca(null);
    setTwins(null);
    setClusters(null);
  }

  function open() {
    if (file?.modified && !confirmOpen) {
      setConfirmOpen(true);
      return;
    }
    setConfirmOpen(false);
    void run(async () => {
      const opened = await api.open();
      if (opened && "file" in opened) {
        load(opened.file);
        setImportSource(null);
        setSection("data");
      }
      if (opened && "source" in opened) setImportSource(opened.source);
    });
  }

  function importSurvey(options: SurveyImportOptions) {
    void run(async () => {
      load(await api.importSurvey(options));
      setImportSource(null);
      setSection("data");
    });
  }

  function calculate() {
    void run(async () => {
      setReport(await api.parameters());
      setSection("parameters");
    });
  }

  function save(kind: ExportKind) {
    void run(async () => {
      const path = await api.exportData({ kind });
      if (path) {
        if (kind === "survey") {
          setFile((current) => current && { ...current, modified: false });
          setConfirmOpen(false);
        }
        setStatus({ tone: "success", text: `Arquivo salvo em ${path}` });
      }
    });
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark"><Leaf size={21} strokeWidth={1.8} /></span><span>Fitopac <span className="brand-version">2</span></span></div>
        <nav aria-label="Áreas de trabalho">
          {sections.map(({ id, name, icon: Icon }) => (
            <button key={id} className={id === section ? "nav-item selected" : "nav-item"} disabled={!!importSource} onClick={() => setSection(id)} aria-label={name} aria-current={section === id ? "page" : undefined}>
              <Icon size={18} strokeWidth={1.65} /><span>{name}</span>{section === id && <ChevronRight className="nav-arrow" size={15} />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom"><CircleHelp size={16} /><span>Piloto de compatibilidade</span></div>
      </aside>
      <div className="app-body">
        <header className="toolbar">
          <div className="breadcrumb"><current.icon size={18} strokeWidth={1.6} /><span>{importSource ? "Importar levantamento" : current.name}</span>{file && !importSource && <><ChevronRight size={14} /><span className="file-crumb" title={file.name}>{file.name}</span></>}</div>
          <button className="button primary" onClick={open} disabled={busy || !!importSource || confirmOpen}><FolderOpen size={17} />Abrir arquivo</button>
        </header>
        <main className="workspace" aria-busy={busy}>
          {status && <div className={`notice ${status.tone}`} role={status.tone === "error" ? "alert" : "status"}>{status.text}<button aria-label="Dispensar mensagem" onClick={() => setStatus(null)}>×</button></div>}
          {confirmOpen && <div className="notice open-warning" role="status">
            <span>O levantamento tem alterações sem arquivo FPD salvo.</span>
            <div className="survey-actions">
              <button className="button outlined" onClick={() => setConfirmOpen(false)}>Continuar editando</button>
              <button className="button outlined" onClick={open} disabled={busy}>Abrir outro arquivo</button>
            </div>
          </div>}
          {importSource ? <SurveyImportForm source={importSource} busy={busy} onSubmit={importSurvey}
            onCancel={() => void run(async () => { await api.cancelImport(); setImportSource(null); })} />
          : <>
          {section === "data" && (!matrix ? (
            <>
              <div className="heading"><h1>Dados do levantamento</h1><p>Abra um levantamento ou uma matriz de abundância para explorar os dados.</p></div>
              <div className="empty">
                <div className="matrix-glyph" aria-hidden="true">{Array.from({ length: 36 }, (_, index) => <i key={index} className={[2, 7, 9, 14, 15, 19, 23, 25, 29, 34].includes(index) ? "filled" : ""} />)}</div>
                <h2>Nenhum arquivo aberto</h2>
                <p>Levantamentos FPD, XLS e DAD com NMS, ou matrizes quantitativas FPM.</p>
                <button className="button outlined" onClick={open} disabled={busy}><FolderOpen size={17} />Selecionar arquivo</button>
              </div>
            </>
          ) : (
            <>
              <div className="heading split"><div><h1>{dataset?.metadata.title || file?.name}</h1><p>{[dataset?.kind === "survey" ? "Levantamento por parcelas" : "Matriz quantitativa", dataset?.metadata.author, dataset?.kind === "survey" && dataset.location].filter(Boolean).join(" · ")}</p></div>
                {dataset?.kind === "survey" && <div className="survey-actions">
                  <button className="button outlined" onClick={() => save("survey")} disabled={busy}><ArrowDownToLine size={16} />Salvar FPD</button>
                  <button className="button primary" onClick={calculate} disabled={busy}>Calcular parâmetros<ArrowRight size={16} /></button>
                </div>}
              </div>
              <div className="metrics" aria-label="Resumo dos dados">
                <Metric label="Amostras" value={matrix.samples.length} />
                <Metric label="Espécies cadastradas" value={matrix.species.length} />
                {dataset?.kind === "survey" && <><Metric label="Indivíduos" value={dataset.individuals.length} /><Metric label="Área amostrada (m²)" value={dataset.plots.length * dataset.areaPerPlotM2} /></>}
              </div>
              <section className="panel" aria-label="Matriz de abundância">
                <div className="panel-heading"><div><Rows3 size={18} /><h2>Matriz de abundância</h2></div><button className="button outlined" disabled={busy} onClick={() => save("matrix")}><ArrowDownToLine size={16} />Exportar FPM</button></div>
                <MatrixTable matrix={matrix} />
              </section>
              {file?.hasOriginal && <div className="under-panel"><button className="text-button" disabled={busy} onClick={() => save("original")}>Salvar cópia do arquivo aberto</button></div>}
            </>
          ))}
          {section === "survey" && (dataset?.kind === "survey" ?
            <SurveyEditor survey={dataset} busy={busy} onSave={() => save("survey")} onEdit={(edit) => run(async () => load(await api.editSurvey(edit)))} />
            : <div className="empty analysis-empty"><NotebookPen size={36} strokeWidth={1.4} /><h2>Abra um levantamento para editar os indivíduos</h2>
              <p>O caderno reúne as medidas de cada indivíduo por parcela.</p>
              <button className="button outlined" onClick={open} disabled={busy}>Abrir arquivo</button>
            </div>)}
          {section === "parameters" && <>
            <div className="heading split"><div><h1>Parâmetros fitossociológicos</h1><p>{file?.dataset.metadata.title || "Densidade, dominância, frequência e diversidade do levantamento."}</p></div>
              {report && <button className="button outlined" onClick={() => save("parameters")} disabled={busy}><ArrowDownToLine size={16} />Exportar CSV</button>}
            </div>
            {report ? <Report report={report} /> : <div className="empty analysis-empty"><ListTree size={36} strokeWidth={1.4} /><h2>{dataset?.kind === "survey" ? "Calcular parâmetros do levantamento" : "Abra um levantamento FPD"}</h2>
              <p>{dataset?.kind === "survey" ? "O relatório reúne os valores gerais e os resultados por espécie." : "Os parâmetros precisam das parcelas e das medidas individuais."}</p>
              <button className="button outlined" disabled={busy} onClick={dataset?.kind === "survey" ? calculate : open}>{dataset?.kind === "survey" ? "Calcular parâmetros" : "Abrir arquivo"}</button>
            </div>}
          </>}
          {section === "clustering" && <ClusteringPanel key={file?.name} available={Boolean(matrix)} busy={busy} result={clusters}
            onRun={(options) => void run(async () => { setClusters(await api.clusters(options)); })} onExport={save} />}
          {section === "decorana" && <DecoranaPanel key={file?.name} enabled={Boolean(matrix) && !busy} result={dca} onRun={(options) => void run(async () => { setDca(await api.decorana(options)); })} onExport={() => save("decorana")} />}
          {section === "twinspan" && <TwinspanPanel key={file?.name} enabled={Boolean(matrix) && !busy} result={twins} onRun={(options) => void run(async () => { setTwins(await api.twinspan(options)); })} onExport={() => save("twinspan")} />}
          </>}
        </main>
        <footer className="status-bar"><span><FileSpreadsheet size={15} />{file ? file.name : "Nenhum arquivo aberto"}</span><span>{busy ? "Aguarde…" : file?.modified ? "FPD a salvar" : "Fitopac 2 Remake"}</span></footer>
      </div>
    </div>
  );
}

function Metric({ label, value, digits = 0 }: { label: string; value: number; digits?: number }) {
  return <div className="metric"><span>{label}</span><strong>{cellNumber(value, digits)}</strong></div>;
}

function MatrixTable({ matrix }: { matrix: Matrix }) {
  const [showAll, setShowAll] = useState(false);
  const visibleRows = showAll ? matrix.species.length : Math.min(matrix.species.length, 30);
  const visibleColumns = Math.min(matrix.samples.length, 50);
  return <>
    <div className="table-scroll" tabIndex={0} aria-label="Tabela de abundância com rolagem"><table>
      <thead><tr><th scope="col">Espécie</th>{matrix.samples.slice(0, visibleColumns).map((sample, index) => <th scope="col" key={index}>{sample}</th>)}</tr></thead>
      <tbody>{matrix.species.slice(0, visibleRows).map((species, index) => <tr key={index}><th scope="row">{species}</th>{matrix.values.slice(0, visibleColumns).map((row, sampleIndex) => <td className={row[index] === 0 ? "zero" : ""} key={sampleIndex}>{row[index]}</td>)}</tr>)}</tbody>
    </table></div>
    {(visibleRows < matrix.species.length || visibleColumns < matrix.samples.length) && <div className="table-foot">Exibindo {visibleRows} de {matrix.species.length} espécies e {visibleColumns} de {matrix.samples.length} amostras. {visibleRows < matrix.species.length && <button className="text-button" onClick={() => setShowAll(true)}>Exibir todas as espécies</button>}</div>}
  </>;
}

function Report({ report }: { report: ParametersReport }) {
  return <>
    <div className="metrics" aria-label="Parâmetros gerais">
      <Metric label="Densidade (ind./ha)" value={report.densityPerHectare} digits={2} />
      <Metric label="Área basal (m²)" value={report.basalAreaM2} digits={3} />
      <Metric label="Diversidade de Shannon" value={report.shannon} digits={3} />
      {report.pielou !== null && <Metric label="Equabilidade de Pielou" value={report.pielou} digits={3} />}
    </div>
    <section className="panel" aria-label="Resultados por espécie">
      <div className="panel-heading"><div><ListTree size={18} /><h2>Resultados por espécie</h2></div><span>{report.speciesCount} espécies observadas</span></div>
      <div className="table-scroll" tabIndex={0} aria-label="Tabela de parâmetros com rolagem"><table>
        <thead><tr><th scope="col">Espécie</th><th scope="col">Família</th>{parameterColumns.map(([key, label]) => <th scope="col" key={key}>{label}</th>)}</tr></thead>
        <tbody>{report.species.map((species, index) => <tr key={index}><th scope="row">{species.name}</th><td className="text-cell">{species.family}</td>{parameterColumns.map(([key]) => <td key={key}>{cellNumber(species[key], key === "basalAreaM2" ? 3 : key === "individuals" || key === "frequencyCount" ? 0 : 2)}</td>)}</tr>)}</tbody>
      </table></div>
    </section>
  </>;
}
