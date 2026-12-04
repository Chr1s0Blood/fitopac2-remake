import { useState } from "react";
import { ArrowDownToLine, Pencil, Plus } from "lucide-react";
import { cellNumber } from "../engine/parameters.ts";
import { legacyNumber, type IndividualEdit } from "../engine/survey-records.ts";
import type { SurveyImportOptions } from "../engine/survey-import.ts";
import type { Individual, Survey } from "../engine/types.ts";
import type { SurveyImportSource } from "../rpc.ts";

interface ImportProps {
  source: SurveyImportSource;
  busy: boolean;
  onSubmit: (options: SurveyImportOptions) => void;
  onCancel: () => void;
}

export function SurveyImportForm({ source, busy, onSubmit, onCancel }: ImportProps) {
  const defaultSheet = source.kind === "xls"
    ? source.sheets.find((name) => name.toLowerCase() === "dados") ?? source.sheets[0]
    : "";
  return <>
    <div className="heading"><h1>Importar levantamento</h1>
      <p>{source.kind === "dad" ? `${source.name} · ${source.namesFile}` : source.name}</p>
    </div>
    <form className="panel survey-form" onSubmit={(event) => {
      event.preventDefault();
      const input = new FormData(event.currentTarget);
      const field = (name: string) => String(input.get(name) ?? "").trim();
      const date = new Date();
      const timestamp = [date.getDate(), date.getMonth() + 1, date.getFullYear(), date.getHours(), date.getMinutes(), date.getSeconds()].join(" ");
      onSubmit({
        metadata: { title: field("title"), author: field("author"), date: timestamp },
        plotWidthM: legacyNumber(field("width")), plotLengthM: legacyNumber(field("length")),
        sheet: source.kind === "xls" ? field("sheet") : undefined,
        hasIdentifiers: input.has("identifiers"),
      });
    }}>
      <p className="survey-hint">Use parcelas de mesmo tamanho, perímetros em centímetros e alturas em metros.</p>
      <fieldset className="survey-fields" disabled={busy}>
        <label>Título<input name="title" required defaultValue={source.name.replace(/\.[^.]+$/, "")} /></label>
        <label>Autor<input name="author" /></label>
        <label>Largura da parcela (m)<input name="width" type="number" min="0" step="any" required /></label>
        <label>Comprimento da parcela (m)<input name="length" type="number" min="0" step="any" required /></label>
        {source.kind === "xls"
          ? <label>Planilha<select name="sheet" defaultValue={defaultSheet}>{source.sheets.map((name) =>
            <option key={name}>{name}</option>)}</select></label>
          : <label className="survey-checkbox"><input name="identifiers" type="checkbox" defaultChecked />O DAD inclui identificadores de indivíduo</label>}
      </fieldset>
      <div className="survey-actions">
        <button className="button primary" disabled={busy}>Importar</button>
        <button className="button outlined" type="button" disabled={busy} onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  </>;
}

interface EditorProps {
  survey: Survey;
  busy: boolean;
  onSave: () => void;
  onEdit: (edit: IndividualEdit) => Promise<boolean>;
}

type Draft = { row: number | null; record?: Individual };

export function SurveyEditor({ survey, busy, onSave, onEdit }: EditorProps) {
  const [plotIndex, setPlotIndex] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const plot = survey.plots[plotIndex];
  const first = survey.plots.slice(0, plotIndex).reduce((sum, item) => sum + item.size, 0);
  const records = plot ? survey.individuals.slice(first, first + plot.size) : [];
  function showDraft(value: Draft | null) {
    setDraft(value);
    setConfirmRemoval(false);
  }
  async function commit(edit: IndividualEdit) {
    if (await onEdit(edit)) showDraft(null);
  }
  return <>
    <div className="heading split"><div><h1>Caderno</h1><p>{survey.metadata.title}</p></div>
      <button className="button outlined" disabled={busy} onClick={onSave}><ArrowDownToLine size={16} />Salvar FPD</button>
    </div>
    <section className="panel">
      <div className="panel-heading">
        <label className="select-label">Parcela
          <select value={plotIndex} disabled={busy || !plot} onChange={(event) => {
            setPlotIndex(Number(event.target.value));
            showDraft(null);
          }}>
            {survey.plots.map((item, index) => <option key={index} value={index}>{item.name} ({item.size})</option>)}
          </select>
        </label>
        <button className="button outlined" disabled={busy || !plot || !survey.species.length} onClick={() => showDraft({ row: null })}><Plus size={16} />Novo indivíduo</button>
      </div>
      {draft && <form key={draft.row ?? "new"} className="survey-form record-form" onSubmit={(event) => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        void commit({ plotIndex, row: draft.row, individual: {
          name: String(values.get("name")), speciesIndex: Number(values.get("species")),
          height: String(values.get("height")), perimeter: String(values.get("perimeter")),
        } });
      }}>
        <h2>{draft.record ? `Editar ${draft.record.name}` : "Novo indivíduo"}</h2>
        <fieldset className="survey-fields" disabled={busy}>
          <label>Identificador<input name="name" required defaultValue={draft.record?.name} /></label>
          <label>Espécie<select name="species" defaultValue={draft.record?.speciesIndex ?? 0}>
            {survey.species.map(({ name }, index) => <option key={index} value={index}>{name}</option>)}
          </select></label>
          <label>Altura (m)<input name="height" inputMode="decimal" required defaultValue={draft.record?.heightM} /></label>
          <label>Perímetros (cm)<input name="perimeter" required aria-describedby="stems-help" defaultValue={draft.record?.stems.join("+")} /></label>
        </fieldset>
        <p id="stems-help" className="survey-hint">Separe os caules com +. Use 18+2*21 para um caule de 18 cm e dois de 21 cm.</p>
        <div className="survey-actions">
          <button className="button primary" disabled={busy}>Aplicar</button>
          <button className="button outlined" type="button" disabled={busy} onClick={() => showDraft(null)}>Cancelar</button>
          {draft.row !== null && (confirmRemoval
            ? <button className="button outlined" type="button" disabled={busy} onClick={() => void commit({ plotIndex, row: draft.row, individual: null })}>Confirmar exclusão</button>
            : <button className="text-button" type="button" disabled={busy} onClick={() => setConfirmRemoval(true)}>Excluir indivíduo</button>)}
        </div>
      </form>}
      {records.length ? <div className="table-scroll" tabIndex={0} aria-label="Indivíduos da parcela">
        <table>
          <thead><tr><th scope="col">Indivíduo</th><th scope="col" className="text-cell">Espécie</th>
            <th scope="col">Perímetros (cm)</th><th scope="col">Altura (m)</th><th scope="col">Ações</th></tr></thead>
          <tbody>{records.map((record, row) => <tr key={row}>
            <th scope="row">{record.name}</th><td className="text-cell">{survey.species[record.speciesIndex].name}</td>
            <td>{record.stems.map((value) => value.toLocaleString("pt-BR", { maximumFractionDigits: 10 })).join(" + ") || "—"}</td>
            <td>{cellNumber(record.heightM, 2)}</td>
            <td><button className="text-button record-edit" disabled={busy} aria-label={`Editar ${record.name}`} onClick={() => showDraft({ row, record })}><Pencil size={14} />Editar</button></td>
          </tr>)}</tbody>
        </table>
      </div> : <p className="table-foot">{plot ? "Nenhum indivíduo nesta parcela." : "O levantamento não contém parcelas."}</p>}
    </section>
  </>;
}
