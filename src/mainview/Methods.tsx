import { useState } from "react";
import { ArrowDownToLine, ChartScatter, GitFork, Play } from "lucide-react";
import { decoranaAxisLabel, decoranaDefaults, type DecoranaOptions, type DecoranaResult } from "../engine/decorana.ts";
import { twinspanDefaults, type TwinspanOptions, type TwinspanResult } from "../engine/twinspan.ts";
import { cellNumber } from "../engine/parameters.ts";

interface MethodProps<Options, Result> {
  enabled: boolean;
  result: Result | null;
  onRun: (options: Options) => void;
  onExport: () => void;
}

export function DecoranaPanel({ enabled, result, onRun, onExport }: MethodProps<DecoranaOptions, DecoranaResult>) {
  const [options, setOptions] = useState({ ...decoranaDefaults, analysis: result?.analysis ?? decoranaDefaults.analysis });
  const [view, setView] = useState<"samples" | "species">("samples");
  return <>
    <div className="heading split"><div><h1>DECORANA</h1><p>Ordenação por análise de correspondência.</p></div>
      {result && <button className="button outlined" disabled={!enabled} onClick={onExport}><ArrowDownToLine size={16} />Exportar coordenadas</button>}
    </div>
    <form className="method-form panel" onSubmit={(event) => { event.preventDefault(); onRun(options); }}>
      <label>Tipo de análise
        <select value={options.analysis} onChange={(event) => setOptions({ ...options, analysis: event.target.value === "ca" ? "ca" : "dca" })}>
          <option value="dca">Sem tendência (DCA)</option>
          <option value="ca">Correspondência (AC)</option>
        </select>
      </label>
      {options.analysis !== "ca" && <>
        <label>Segmentos<input type="number" min={10} max={46} required value={options.segments} onChange={(event) => setOptions({ ...options, segments: event.target.valueAsNumber })} /></label>
        <label>Ciclos de reescalonamento<input type="number" min={0} max={10} required value={options.rescaling} onChange={(event) => setOptions({ ...options, rescaling: event.target.valueAsNumber })} /></label>
      </>}
      <label className="checkbox"><input type="checkbox" checked={options.downweightRare} onChange={(event) => setOptions({ ...options, downweightRare: event.target.checked })} />Reduzir peso de espécies raras</label>
      <button className="button primary" disabled={!enabled}><Play size={15} />Executar DECORANA</button>
    </form>
    {result ? <>
      {result.axes.length > 1 && <OrdinationPlot result={result} />}
      <section className="panel method-output">
        <div className="panel-heading"><div><ChartScatter size={17} /><h2>Eixos</h2></div></div>
        <div className="table-scroll"><table><thead><tr><th>Eixo</th><th>Autovalor</th>{result.analysis === "dca" && <th>Comprimento do gradiente</th>}</tr></thead>
          <tbody>{result.axes.map((axis, index) => <tr key={index}><th scope="row">{decoranaAxisLabel(result, index)}</th><td>{cellNumber(axis.eigenvalue, 4)}</td>{result.analysis === "dca" && <td>{cellNumber(axis.gradientLength, 4)}</td>}</tr>)}</tbody>
        </table></div>
      </section>
      <section className="panel method-output">
        <div className="panel-heading"><div><h2>Coordenadas</h2></div><label className="select-label">Exibir <select value={view} onChange={(event) => setView(event.target.value === "samples" ? "samples" : "species")}><option value="samples">Amostras</option><option value="species">Espécies</option></select></label></div>
        <div className="table-scroll" tabIndex={0} aria-label="Coordenadas com rolagem"><table>
          <thead><tr><th>{view === "samples" ? "Amostra" : "Espécie"}</th>{result.axes.map((_, index) => <th key={index}>{decoranaAxisLabel(result, index)}</th>)}</tr></thead>
          <tbody>{result[view].map((label, row) => <tr key={row}><th scope="row">{label}</th>{result.axes.map((axis, column) => {
            const score = (view === "samples" ? axis.sampleScores : axis.speciesScores)[row];
            return <td key={column}>{score === null ? "—" : cellNumber(score, 4)}</td>;
          })}</tr>)}</tbody>
        </table></div>
      </section>
    </> : !enabled && <p className="method-hint">Abra uma matriz de abundância ou um levantamento para calcular as coordenadas.</p>}
  </>;
}

function OrdinationPlot({ result }: { result: DecoranaResult }) {
  const horizontal = result.axes[0].sampleScores;
  const vertical = result.axes[1].sampleScores;
  const extent = (values: number[]) => values.reduce(([min, max], value) => [Math.min(min, value), Math.max(max, value)], [Infinity, -Infinity]);
  const [minX, maxX] = extent(horizontal);
  const [minY, maxY] = extent(vertical);
  const position = (value: number, min: number, max: number) => 5 + 90 * (value - min) / (max - min || 1);
  const xAxis = decoranaAxisLabel(result, 0);
  const yAxis = decoranaAxisLabel(result, 1);
  return <section className="panel method-output" aria-label={`Gráfico ${xAxis} por ${yAxis}`}>
    <div className="panel-heading"><div><ChartScatter size={17} /><h2>Ordenação das amostras</h2></div></div>
    <div className="ordination" aria-hidden="true">
      <span className="axis-y">{yAxis}</span>
      <div className="ordination-field">
        {result.samples.map((sample, index) => <span key={index} className="sample-point" title={sample} style={{ left: `${position(horizontal[index], minX, maxX)}%`, bottom: `${position(vertical[index], minY, maxY)}%` }}>
          {result.samples.length <= 20 && <span>{sample}</span>}
        </span>)}
      </div>
      <span className="axis-x">{xAxis}</span>
    </div>
  </section>;
}

export function TwinspanPanel({ enabled, result, onRun, onExport }: MethodProps<TwinspanOptions, TwinspanResult>) {
  const [cuts, setCuts] = useState(twinspanDefaults.cutLevels.join(" "));
  const [groupSize, setGroupSize] = useState(twinspanDefaults.minimumGroupSize);
  const [depth, setDepth] = useState(twinspanDefaults.maximumDepth);
  const [indicators, setIndicators] = useState(twinspanDefaults.maximumIndicators);
  return <>
    <div className="heading split"><div><h1>TWINSPAN</h1><p>Classificação divisiva de amostras e espécies. Resultados experimentais.</p></div>
      {result && <button className="button outlined" disabled={!enabled} onClick={onExport}><ArrowDownToLine size={16} />Exportar tabela</button>}
    </div>
    <form className="method-form panel" onSubmit={(event) => {
      event.preventDefault();
      onRun({ cutLevels: cuts.trim().split(/\s+/).map((cut) => Number(cut.replace(",", "."))), minimumGroupSize: groupSize, maximumDepth: depth, maximumIndicators: indicators });
    }}>
      <label>Níveis de corte<input type="text" required value={cuts} onChange={(event) => setCuts(event.target.value)} /></label>
      <label>Tamanho mínimo<input type="number" min={2} required value={groupSize} onChange={(event) => setGroupSize(event.target.valueAsNumber)} /></label>
      <label>Níveis de divisão<input type="number" min={1} max={15} required value={depth} onChange={(event) => setDepth(event.target.valueAsNumber)} /></label>
      <label>Máx. de indicadores<input type="number" min={0} max={15} required value={indicators} onChange={(event) => setIndicators(event.target.valueAsNumber)} /></label>
      <button className="button primary" disabled={!enabled}><Play size={15} />Executar TWINSPAN</button>
    </form>
    {result ? <>
      <section className="panel method-output">
        <div className="panel-heading"><div><GitFork size={17} /><h2>Divisões</h2></div></div>
        {result.divisions.length ? <div className="table-scroll" tabIndex={0} aria-label="Divisões com rolagem"><table>
          <thead><tr><th>Grupo</th><th>Amostras</th><th>Autovalor</th><th>Filhos − / +</th><th scope="col" className="text-cell">Indicadores</th></tr></thead>
          <tbody>{result.divisions.map((division) => <tr key={division.group}><th scope="row">{division.group}</th><td>{division.sampleCount}</td><td>{cellNumber(division.eigenvalue, 4)}</td><td>{division.negative} / {division.positive}</td><td className="text-cell wrap-cell">{division.indicators.map((item) => `${item.direction === "positive" ? "+" : "−"} ${item.species} (${item.cut ? `≥${item.cut}` : ">0"})`).join(", ") || "—"}</td></tr>)}</tbody>
        </table></div> : <p className="table-foot">As amostras permaneceram em um único grupo.</p>}
      </section>
      <section className="panel method-output">
        <div className="panel-heading"><div><h2>Tabela de abundância ordenada</h2></div></div>
        <div className="table-scroll" tabIndex={0} aria-label="Espécies classificadas com rolagem"><table>
          <thead><tr><th>Espécie</th><th>Grupo</th>{result.sampleOrder.map((name, index) => <th key={index}>{name}</th>)}</tr></thead>
          <tbody>{result.species.map(({ name, group, abundance }, index) => <tr key={index}><th scope="row">{name}</th><td>{group ?? "—"}</td>{abundance.map((count, column) => <td className={count === 0 ? "zero" : ""} key={column}>{count}</td>)}</tr>)}</tbody>
        </table></div>
      </section>
      <section className="panel method-output">
        <div className="panel-heading"><div><h2>Grupos finais</h2></div></div>
        <div className="table-scroll" tabIndex={0} aria-label="Grupos com rolagem"><table>
          <thead><tr><th>Grupo</th><th scope="col" className="text-cell">Amostras</th></tr></thead>
          <tbody>{result.groups.map(({ group, samples }) => <tr key={group}><th scope="row">{group}</th><td className="text-cell wrap-cell">{samples.join(", ")}</td></tr>)}</tbody>
        </table></div>
      </section>
    </> : !enabled && <p className="method-hint">Abra uma matriz de abundância ou um levantamento para executar a classificação.</p>}
  </>;
}
