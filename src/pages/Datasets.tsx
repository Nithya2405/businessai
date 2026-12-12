import { useRef, useState, useCallback } from 'react';
import { PageHeader, Card, EmptyState } from '../components/ui';
import { useDatasets, type DatasetMeta } from '../lib/store';
import {
  UploadCloud, FileSpreadsheet, Eye, Trash2, Download, CheckCircle2,
  AlertTriangle, XCircle, Database, HardDrive,
} from 'lucide-react';

interface UploadItem {
  name: string;
  state: 'pending' | 'uploading' | 'success' | 'error';
  message?: string;
}

export default function Datasets() {
  const { datasets, addFiles, removeDataset, loading } = useDatasets();
  const [dragOver, setDragOver] = useState(false);
  const [items, setItems] = useState<UploadItem[]>([]);
  const [preview, setPreview] = useState<{ meta: DatasetMeta; headers: string[]; rows: string[][] } | null>(null);
  const [deleting, setDeleting] = useState<DatasetMeta | null>(null);
  const [toasts, setToasts] = useState<{ id: number; text: string; kind: 'ok' | 'err' }[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const { preview: loadPreview, getRawText } = useDatasets();

  const toast = (text: string, kind: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  };

  const handleFiles = useCallback(async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (!files.length) return;
    setItems(files.map((f) => ({ name: f.name, state: 'pending' })));
    // mark uploading progressively
    const results = await addFiles(files);
    setItems(files.map((f) => {
      const fail = results.failed.find((x) => x.name === f.name);
      return fail
        ? { name: f.name, state: 'error' as const, message: fail.reason }
        : { name: f.name, state: 'success' as const };
    }));
    if (results.added > 0) toast(`${results.added} dataset${results.added > 1 ? 's' : ''} imported successfully.`);
    results.failed.forEach((f) => toast(`${f.name}: ${f.reason}`, 'err'));
    setTimeout(() => setItems([]), 6000);
  }, [addFiles]);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files.length) handleFiles(e.dataTransfer.files);
  };

  const openPreview = async (meta: DatasetMeta) => {
    const p = await loadPreview(meta.id, 100);
    if (p) setPreview({ meta, ...p });
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    await removeDataset(deleting.id);
    toast(`"${deleting.fileName}" deleted.`);
    setDeleting(null);
  };

  const totalRows = datasets.reduce((s, d) => s + d.rowCount, 0);
  const totalSize = datasets.reduce((s, d) => s + d.size, 0);
  const knownCount = datasets.filter((d) => d.knownTable).length;

  const fmtSize = (b: number) =>
    b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${(b / 1024).toFixed(1)} KB`;

  return (
    <>
      <PageHeader
        title="Dataset Management"
        subtitle="Upload, validate and manage Olist Brazilian E-Commerce CSV files."
      />

      <div className="grid-3" style={{ marginBottom: 16 }}>
        <Card>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="icon-ring" style={{ width: 44, height: 44, margin: 0, background: 'var(--accent-soft)', borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Database size={20} color="var(--accent)" />
            </div>
            <div>
              <div style={{ fontSize: 22, fontWeight: 800 }}>{datasets.length}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Datasets imported</div>
            </div>
          </div>
        </Card>
        <Card>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: 'var(--purple-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <FileSpreadsheet size={20} color="var(--purple)" />
            </div>
            <div>
              <div style={{ fontSize: 22, fontWeight: 800 }}>{totalRows.toLocaleString()}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Total rows</div>
            </div>
          </div>
        </Card>
        <Card>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: 'var(--green-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <HardDrive size={20} color="var(--green)" />
            </div>
            <div>
              <div style={{ fontSize: 22, fontWeight: 800 }}>{fmtSize(totalSize)}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{knownCount} recognized Olist table{knownCount === 1 ? '' : 's'}</div>
            </div>
          </div>
        </Card>
      </div>

      {/* Upload */}
      <Card title="Upload Dataset" sub="Drag & drop Olist CSV files, or browse. Files are validated before import.">
        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          onClick={() => inputRef.current?.click()}
          style={{
            border: `2px dashed ${dragOver ? 'var(--accent)' : '#c7d3e8'}`,
            borderRadius: 14, padding: '36px 24px', textAlign: 'center',
            background: dragOver ? 'var(--accent-soft)' : '#fafbfd',
            cursor: 'pointer', transition: 'all 0.15s',
          }}
        >
          <UploadCloud size={36} style={{ color: 'var(--accent)', marginBottom: 10 }} />
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>
            Drop CSV files here or click to browse
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 14 }}>
            Supported: UTF-8 CSV · max 250 MB per file · Olist tables auto-detected
          </div>
          <button
            className="btn btn-primary"
            onClick={(e) => { e.stopPropagation(); inputRef.current?.click(); }}
          >
            <UploadCloud size={15} /> Browse Files
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => { if (e.target.files) handleFiles(e.target.files); e.target.value = ''; }}
          />
        </div>

        {items.length > 0 && (
          <div style={{ marginTop: 16 }}>
            {items.map((it) => (
              <div key={it.name} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 4px', fontSize: 13, borderBottom: '1px solid #eef2f8' }}>
                {it.state === 'success' && <CheckCircle2 size={16} color="var(--green)" />}
                {it.state === 'error' && <XCircle size={16} color="var(--red)" />}
                {it.state === 'pending' && <FileSpreadsheet size={16} color="var(--text-soft)" />}
                <span style={{ flex: 1 }}>{it.name}</span>
                {it.state === 'error' && <span style={{ color: 'var(--red)', fontSize: 12 }}>{it.message}</span>}
                {it.state === 'success' && <span className="badge green">Imported</span>}
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Imported files */}
      <Card
        title="Imported Files"
        sub="All datasets are stored locally in your browser (IndexedDB). Source: Olist Brazilian E-Commerce (CC BY-NC-SA 4.0)."
        style={{ marginTop: 16 }}
      >
        {loading ? (
          <div style={{ padding: 30, textAlign: 'center', color: 'var(--text-muted)' }}>Loading datasets…</div>
        ) : datasets.length === 0 ? (
          <EmptyState
            title="No datasets imported"
            message="Download the Olist CSVs from Kaggle (olistbr/brazilian-e-commerce) and drop them above. Expected files: orders, order_items, customers, products, sellers, order_payments, order_reviews, geolocation and product_category_name_translation."
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>File Name</th><th>Table</th><th>Size</th><th>Rows</th>
                  <th>Columns</th><th>Validation</th><th>Imported</th><th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {datasets.map((d) => (
                  <tr key={d.id}>
                    <td style={{ fontWeight: 600 }}>{d.fileName}</td>
                    <td>{d.knownTable ? <span className="badge blue">{d.knownTable.replace('olist_', '').replace('_dataset', '')}</span> : <span className="badge gray">custom</span>}</td>
                    <td>{fmtSize(d.size)}</td>
                    <td>{d.rowCount.toLocaleString()}</td>
                    <td>{d.headers.length}</td>
                    <td>
                      <span className="badge green"><CheckCircle2 size={11} /> Valid</span>
                      {d.warnings.length > 0 && (
                        <span className="badge amber" style={{ marginLeft: 6 }} title={d.warnings.join('\n')}>
                          <AlertTriangle size={11} /> {d.warnings.length} warning{d.warnings.length > 1 ? 's' : ''}
                        </span>
                      )}
                    </td>
                    <td>{new Date(d.addedAt).toLocaleString()}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => openPreview(d)} title="Preview">
                        <Eye size={14} /> Preview
                      </button>
                      <button className="btn btn-ghost btn-sm" onClick={async () => {
                        const text = await getRawText(d.id);
                        if (!text) { toast('Original file content is not available for download.', 'err'); return; }
                        const blob = new Blob([text], { type: 'text/csv' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url; a.download = d.fileName;
                        a.click();
                        URL.revokeObjectURL(url);
                      }} title="Download">
                        <Download size={14} />
                      </button>
                      <button className="btn btn-ghost btn-sm" style={{ color: 'var(--red)' }} onClick={() => setDeleting(d)} title="Delete">
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Preview modal */}
      {preview && (
        <Modal onClose={() => setPreview(null)} title={`Preview — ${preview.meta.fileName}`} wide>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 10 }}>
            Showing first {preview.rows.length} of {preview.meta.rowCount.toLocaleString()} rows · {preview.headers.length} columns
          </div>
          <div className="table-wrap" style={{ maxHeight: 420, overflow: 'auto', border: '1px solid var(--border)', borderRadius: 10 }}>
            <table className="data-table" style={{ fontSize: 12 }}>
              <thead>
                <tr>{preview.headers.map((h) => <th key={h} style={{ position: 'sticky', top: 0 }}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {preview.rows.map((r, i) => (
                  <tr key={i}>
                    {preview.headers.map((_, j) => <td key={j}>{r[j] ?? ''}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Modal>
      )}

      {/* Delete confirm */}
      {deleting && (
        <Modal onClose={() => setDeleting(null)} title="Delete dataset">
          <p style={{ fontSize: 13.5, color: 'var(--text-muted)', lineHeight: 1.6 }}>
            Delete <b>{deleting.fileName}</b>? This removes {deleting.rowCount.toLocaleString()} rows and
            all analytics derived from it. This cannot be undone.
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
            <button className="btn btn-secondary" onClick={() => setDeleting(null)}>Cancel</button>
            <button className="btn btn-primary" style={{ background: 'var(--red)', boxShadow: 'none' }} onClick={confirmDelete}>
              <Trash2 size={15} /> Delete
            </button>
          </div>
        </Modal>
      )}

      {/* Toasts */}
      <div style={{ position: 'fixed', bottom: 20, right: 20, zIndex: 100, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {toasts.map((t) => (
          <div key={t.id} className="card" style={{
            padding: '11px 16px', fontSize: 13, fontWeight: 600,
            borderLeft: `4px solid ${t.kind === 'ok' ? 'var(--green)' : 'var(--red)'}`,
            display: 'flex', alignItems: 'center', gap: 8,
          }}>
            {t.kind === 'ok' ? <CheckCircle2 size={15} color="var(--green)" /> : <XCircle size={15} color="var(--red)" />}
            {t.text}
          </div>
        ))}
      </div>
    </>
  );
}

function Modal({ children, onClose, title, wide }: { children: React.ReactNode; onClose: () => void; title: string; wide?: boolean }) {
  return (
    <div
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, background: 'rgba(10,20,40,0.45)', zIndex: 90, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
    >
      <div
        className="card"
        onClick={(e) => e.stopPropagation()}
        style={{ width: wide ? 'min(1100px, 95vw)' : 'min(480px, 92vw)', maxHeight: '88vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
          <h3 style={{ margin: 0, fontSize: 15.5 }}>{title}</h3>
          <button className="icon-btn" style={{ width: 32, height: 32 }} onClick={onClose}><XCircle size={16} /></button>
        </div>
        <div style={{ padding: 20, overflowY: 'auto' }}>{children}</div>
      </div>
    </div>
  );
}
