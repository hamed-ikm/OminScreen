import { Download, Trash2, Compass, Share2, Upload } from 'lucide-react';
import { motion } from 'framer-motion';

export function ResultsTable({ 
  data, 
  title = "Batch Screening Results", 
  filename = "OmniScreen_Results.csv",
  onClearAll,
  onDeleteRow,
  onDock,
  onShare,
  onImport
}: { 
  data: any[],
  title?: string,
  filename?: string,
  onClearAll?: () => void,
  onDeleteRow?: (id: string) => void,
  onDock?: (smiles: string, modelType?: 'antibiotic' | 'anticancer') => void,
  onShare?: () => void,
  onImport?: () => void
}) {
  if (!data || data.length === 0) return null;

  // Extract all keys from the first row to determine columns
  const allKeys = Object.keys(data[0]);
  
  // Custom headers that we added, we want them nicely formatted
  const metricKeys = ['Model_Type', 'Prediction_Probability', 'Scientific_Confidence', 'Drug_Likeness_Pass'];

  // Physicochemical properties used by the 3D plots — kept out of the table view, exported to CSV
  const chemKeys = ['Molecular_Weight', 'LogP', 'HBD', 'HBA', 'TPSA'];

  // Original keys are everything else, exclude 'id' from generic display
  const originalKeys = allKeys.filter(k => !metricKeys.includes(k) && k !== 'id' && !chemKeys.includes(k));
  const hasModelType = data.some(r => Boolean(r.Model_Type));
  const canDockRow = (row: any) => (row.Prediction_Probability ?? 0) >= 0.6;

  const downloadCSV = () => {
    // Generate CSV string
    const headers = [...originalKeys, ...metricKeys, ...chemKeys.filter(k => allKeys.includes(k))];
    const csvRows = [];
    csvRows.push(headers.join(',')); // Header row
    
    for (const row of data) {
      const values = headers.map(header => {
        const val = row[header];
        // Wrap strings in quotes to handle commas
        return `"${String(val).replace(/"/g, '""')}"`;
      });
      csvRows.push(values.join(','));
    }
    
    const csvString = csvRows.join('\n');
    const blob = new Blob([csvString], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="glass-panel" 
      style={{ padding: '30px', marginTop: '20px', width: '100%', overflowX: 'auto' }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <h3 style={{ margin: 0, color: 'var(--text-main)' }}>{title} ({data.length} compounds)</h3>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          {onShare && (
            <button 
              className="glow-btn"
              onClick={onShare}
              style={{ background: 'var(--accent)', color: 'white', display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 18px', fontSize: '0.88rem' }}
            >
              <Share2 size={16} /> Share History
            </button>
          )}
          {onImport && (
            <button 
              className="glow-btn"
              onClick={onImport}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 18px', fontSize: '0.88rem' }}
            >
              <Upload size={16} /> Import
            </button>
          )}
          {onClearAll && (
            <button 
              className="glow-btn"
              onClick={onClearAll}
              style={{ background: '#ef4444', color: 'white', display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 18px', fontSize: '0.88rem', border: 'none' }}
            >
              <Trash2 size={16} /> Clear History
            </button>
          )}
          <button 
            className="glow-btn"
            onClick={downloadCSV}
            style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 18px', fontSize: '0.88rem' }}
          >
            <Download size={16} /> Download CSV
          </button>
        </div>
      </div>

      <div style={{ overflowX: 'auto', borderRadius: '8px', border: '1px solid var(--border-light)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '800px' }}>
          <thead>
            <tr style={{ background: 'var(--bg-light)', borderBottom: '1px solid var(--border-light)' }}>
              {originalKeys.map(k => (
                <th key={k} style={{ padding: '15px', color: 'var(--text-muted)', fontWeight: 500 }}>{k}</th>
              ))}
              {hasModelType && (
                <th style={{ padding: '15px', color: 'var(--accent)', fontWeight: 600 }}>Model</th>
              )}
              <th style={{ padding: '15px', color: 'var(--accent)', fontWeight: 600 }}>Probability</th>
              <th style={{ padding: '15px', color: 'var(--accent)', fontWeight: 600 }}>Confidence</th>
              <th style={{ padding: '15px', color: 'var(--accent)', fontWeight: 600 }}>Lipinski</th>
              {onDeleteRow && <th style={{ padding: '15px' }}></th>}
              {onDock && <th style={{ padding: '15px', color: 'var(--accent)', fontWeight: 600 }}>Dock</th>}
            </tr>
          </thead>
          <tbody>
            {data.map((row, idx) => (
              <tr key={idx} style={{ borderBottom: '1px solid var(--border-light)' }}>
                {originalKeys.map(k => (
                  <td key={k} style={{ padding: '12px 15px', fontSize: '0.9rem' }}>{row[k]}</td>
                ))}
                {hasModelType && (
                  <td style={{ padding: '12px 15px', fontSize: '0.8rem' }}>
                    {String(row.Model_Type || 'antibiotic').toLowerCase() === 'anticancer' ? (
                      <span style={{
                        display: 'inline-block',
                        padding: '3px 9px',
                        borderRadius: '999px',
                        fontWeight: 600,
                        background: 'rgba(15, 23, 42, 0.07)',
                        color: 'var(--text-main)',
                        border: '1px solid var(--border-light)',
                      }}>
                        Anticancer
                      </span>
                    ) : (
                      <span style={{
                        display: 'inline-block',
                        padding: '3px 9px',
                        borderRadius: '999px',
                        fontWeight: 600,
                        background: 'rgba(0, 51, 160, 0.08)',
                        color: 'var(--accent)',
                        border: '1px solid rgba(0, 51, 160, 0.2)',
                      }}>
                        Antibiotic
                      </span>
                    )}
                  </td>
                )}
                
                {/* Metric Columns */}
                <td style={{ padding: '12px 15px', fontSize: '0.9rem', fontWeight: 'bold' }}>
                  {(row.Prediction_Probability * 100).toFixed(1)}%
                </td>
                <td style={{ padding: '12px 15px', fontSize: '0.9rem' }}>
                  {(row.Scientific_Confidence * 100).toFixed(1)}%
                </td>
                <td style={{ padding: '12px 15px', fontSize: '0.9rem', color: row.Drug_Likeness_Pass === 'Yes' ? 'var(--success)' : 'var(--error)' }}>
                  {row.Drug_Likeness_Pass}
                </td>
                
                {onDeleteRow && (
                  <td style={{ padding: '12px 15px', textAlign: 'right' }}>
                    <button 
                      onClick={() => onDeleteRow(String(row.id))}
                      style={{ background: 'none', border: 'none', color: 'var(--error)', cursor: 'pointer', padding: '5px' }}
                      title="Delete Record"
                    >
                      <Trash2 size={16} />
                    </button>
                  </td>
                )}
                {onDock && (
                  <td style={{ padding: '12px 15px', textAlign: 'center' }}>
                    {canDockRow(row) ? (
                      <button
                        onClick={() => {
                          const mt = String(row.Model_Type || 'antibiotic').toLowerCase() === 'anticancer' ? 'anticancer' : 'antibiotic';
                          onDock(row.SMILES || row.smiles || '', mt);
                        }}
                        className="glow-btn"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 14px', fontSize: '0.8rem' }}
                        title={String(row.Model_Type || 'antibiotic').toLowerCase() === 'anticancer' ? 'Test in Anticancer Docking Studio' : 'Test in Antibiotic Docking Studio'}
                      >
                        <Compass size={14} /> Dock
                      </button>
                    ) : (
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>—</span>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </motion.div>
  );
}
