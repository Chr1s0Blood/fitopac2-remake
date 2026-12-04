import { useState } from "react";
import { ArrowDownToLine, Network, Play } from "lucide-react";
import {
  coefficientAt, coefficients, clusterNodeName, linkageMethods,
  type ClusterOptions, type ClusterResult, type Coefficient, type Linkage,
} from "../engine/clustering.ts";
import { cellNumber } from "../engine/parameters.ts";

interface Props {
  available: boolean;
  busy: boolean;
  result: ClusterResult | null;
  onRun: (options: ClusterOptions) => void;
  onExport: (kind: "coefficients" | "clusters") => void;
}

export function ClusteringPanel({ available, busy, result, onRun, onExport }: Props) {
  const [coefficient, setCoefficient] = useState<Coefficient>(result?.options.coefficient ?? "bray");
  const [method, setMethod] = useState<Linkage | "">(result ? result.options.grouping?.method ?? "" : "average");
  const [beta, setBeta] = useState(result?.options.grouping?.method === "flexible" ? String(result.options.grouping.beta) : "-0.25");
  const [view, setView] = useState<"tree" | "matrix">("tree");
  const grouping = result?.options.grouping;
  const activeView = grouping ? view : "matrix";

  return <>
    <div className="heading"><h1>Coeficientes e agrupamento</h1>
      <p>Compare as amostras e explore os grupos no dendrograma.</p>
    </div>
    <form className="method-form panel" onSubmit={(event) => {
      event.preventDefault();
      onRun({ coefficient, grouping: method === "flexible" ? { method, beta: Number(beta) } : method ? { method } : null });
    }}>
      <label>Coeficiente
        <select value={coefficient} onChange={(event) => {
          const selected = event.target.value as Coefficient;
          setCoefficient(selected);
          if (selected !== "euclidean" && method && linkageMethods[method].euclideanOnly) setMethod("average");
        }}>
          {Object.entries(coefficients).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <label>Método de agrupamento
        <select value={method} onChange={(event) => setMethod(event.target.value as Linkage | "")}>
          <option value="">Somente coeficientes</option>
          {Object.entries(linkageMethods).map(([id, { label, euclideanOnly }]) =>
            <option key={id} value={id} disabled={euclideanOnly && coefficient !== "euclidean"}>{label}</option>)}
        </select>
      </label>
      {method === "flexible" && <label>Beta (−1 ≤ β &lt; 1)<input required type="number" min={-1} max={1} step="any" value={beta}
        onChange={(event) => setBeta(event.target.value)} /></label>}
      <button className="button primary" disabled={!available || busy}><Play size={15} />Calcular</button>
    </form>
    {!available && <p className="method-hint">Abra uma matriz FPM ou um levantamento para comparar as amostras.</p>}
    {result && <section className="panel method-output">
      <div className="panel-heading cluster-heading">
        <div><Network size={17} /><h2>{activeView === "tree" ? "Dendrograma" : "Matriz de coeficientes"}</h2></div>
        <div className="survey-actions">
          {grouping && <label className="select-label">Exibir
            <select value={activeView} onChange={(event) => setView(event.target.value === "tree" ? "tree" : "matrix")}>
              <option value="tree">Dendrograma e fusões</option><option value="matrix">Matriz de coeficientes</option>
            </select>
          </label>}
          <button className="button outlined" disabled={busy} onClick={() => onExport(activeView === "tree" ? "clusters" : "coefficients")}>
            <ArrowDownToLine size={16} />{activeView === "tree" ? "Exportar fusões" : "Exportar matriz"}
          </button>
        </div>
      </div>
      <p className="table-foot cluster-caption">
        {coefficients[result.options.coefficient].label}
        {activeView === "tree" && grouping && <> · {linkageMethods[grouping.method].label}
          {grouping.method === "flexible" && ` · β = ${cellNumber(grouping.beta, 4)}`}
          {coefficients[result.options.coefficient].similarity && " · Distância = 1 − similaridade"}
        </>}
      </p>
      {activeView === "tree" ? <ClusterTree result={result} /> : <CoefficientTable result={result} />}
    </section>}
  </>;
}

function ClusterTree({ result: { samples, merges } }: { result: ClusterResult }) {
  const root = samples.length + merges.length - 1;
  const order: number[] = [];
  const stack = [root];
  while (stack.length) {
    const node = stack.pop()!;
    if (node < samples.length) {
      order.push(node);
    } else {
      const { left, right } = merges[node - samples.length];
      stack.push(right, left);
    }
  }
  const positions: number[] = [];
  order.forEach((node, index) => { positions[node] = index + 0.5; });
  const heights = samples.map(() => 0);
  let maxHeight = 0;
  merges.forEach(({ left, right, height }, index) => {
    positions[samples.length + index] = (positions[left] + positions[right]) / 2;
    heights.push(height);
    maxHeight = Math.max(maxHeight, height);
  });
  const x = (height: number) => 100 * (1 - height / (maxHeight || 1));
  const y = (node: number) => positions[node] * 26;
  const ticks = maxHeight > 0 ? [0, 1, 2, 3, 4] : [4];
  return <>
    <figure className="cluster-figure">
      <div className="cluster-scroll" tabIndex={0} aria-label="Dendrograma com rolagem">
        <div className="cluster-chart" style={{ height: samples.length * 26 }} aria-hidden="true">
          <div className="cluster-branches">
            {ticks.map((tick) => <i className="cluster-gridline" key={tick} style={{ left: `${tick * 25}%` }} />)}
            {merges.map(({ left, right, height }, index) => {
              const parentX = x(height);
              return <div key={index}>
                <i className="cluster-vertical" style={{ left: `${parentX}%`, top: y(left), height: y(right) - y(left) }} />
                {[left, right].map((child) => {
                  const childX = x(heights[child]);
                  return <i className="cluster-horizontal" key={child} style={{
                    top: y(child), left: `${Math.min(parentX, childX)}%`, width: `${Math.abs(parentX - childX)}%`,
                  }} />;
                })}
              </div>;
            })}
          </div>
          <div className="cluster-leaves">
            {order.map((node) => <div key={node} title={samples[node]}>{samples[node]}</div>)}
          </div>
        </div>
        <div className="cluster-chart cluster-scale" aria-hidden="true"><div>
          {ticks.map((tick) => <span key={tick} style={{ left: `${tick * 25}%` }}>{cellNumber(maxHeight * (1 - tick / 4), 4)}</span>)}
        </div></div>
      </div>
      <figcaption>Distância de fusão</figcaption>
    </figure>
    <div className="panel-heading"><div><h2>Fusões</h2></div></div>
    <div className="table-scroll" tabIndex={0} aria-label="Fusões do agrupamento">
      <table>
        <thead><tr><th scope="col">Grupo</th><th scope="col" className="text-cell">Ramo esquerdo</th><th scope="col" className="text-cell">Ramo direito</th>
          <th scope="col">Distância</th><th scope="col">Amostras</th></tr></thead>
        <tbody>{merges.map(({ left, right, height, size }, index) => <tr key={index}>
          <th scope="row">{clusterNodeName(samples, samples.length + index)}</th>
          <td className="text-cell">{clusterNodeName(samples, left)}</td><td className="text-cell">{clusterNodeName(samples, right)}</td>
          <td>{cellNumber(height, 4)}</td><td>{size}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </>;
}

const pageSize = 12;

function CoefficientTable({ result: { samples, triangle } }: { result: ClusterResult }) {
  const [rowPage, setRowPage] = useState(0);
  const [columnPage, setColumnPage] = useState(0);
  const pages = Array.from({ length: Math.ceil(samples.length / pageSize) }, (_, index) => index);
  const rowStart = rowPage * pageSize;
  const columnStart = columnPage * pageSize;
  const columns = samples.slice(columnStart, columnStart + pageSize);
  const pageOptions = pages.map((index) => <option key={index} value={index}>{index * pageSize + 1} a {Math.min((index + 1) * pageSize, samples.length)}</option>);
  return <>
    {pages.length > 1 && <div className="coefficient-pages">
      <label className="select-label">Linhas <select value={rowPage} onChange={(event) => setRowPage(Number(event.target.value))}>{pageOptions}</select></label>
      <label className="select-label">Colunas <select value={columnPage} onChange={(event) => setColumnPage(Number(event.target.value))}>{pageOptions}</select></label>
    </div>}
    <div className="table-scroll" tabIndex={0} aria-label="Coeficientes entre amostras">
      <table>
        <thead><tr><th scope="col">Amostra</th>{columns.map((name, index) => <th scope="col" key={index}>{name}</th>)}</tr></thead>
        <tbody>{samples.slice(rowStart, rowStart + pageSize).map((name, row) => <tr key={row}>
          <th scope="row">{name}</th>{columns.map((_, column) => {
            const value = coefficientAt(triangle, row + rowStart, column + columnStart);
            return <td key={column}>{value === null ? <span title="Coeficiente indefinido" aria-label="Indefinido">—</span> : cellNumber(value, 4)}</td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
  </>;
}
