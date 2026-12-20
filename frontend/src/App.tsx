import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight,
  Activity,
  Zap,
  Upload,
  ArrowLeft,
  XCircle,
  History,
  Compass,
  Share2,
  Save,
  Check,
  Sparkles,
  FlaskConical,
  Dna,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { ScoreDial } from './components/ScoreDial';
import { MetricCard } from './components/MetricCard';
import { ResultsTable } from './components/ResultsTable';
import { Batch3DPlots } from './components/Batch3DPlots';
import { DockingStudio } from './components/DockingStudio';
import { ShareHistoryModal } from './components/ShareHistoryModal';
import Landing from './Landing';
import { OmniLogo } from './components/OmniLogo';
import { PredictionOverlay } from './components/PredictionOverlay';
import {
  addHistoryRow,
  addHistoryRows,
  clearHistoryRows,
  deleteHistoryRow,
  getHistoryRows,
  decodeHistoryFromShare,
  type ModelType,
} from './lib/localHistory';
import { HIGH_CONFIDENCE_CANDIDATES, ANTICANCER_CANDIDATES } from './lib/candidatePresets';
import './index.css';

interface PredictionResponse {
  model_type?: ModelType;
  features: Record<string, number>;
  druglikeness: {
    MolecularWeight: number;
    LogP: number;
    HBD: number;
    HBA: number;
    PassesLipinski: boolean;
  };
  predicted_probability: number;
  confidence_score: number;
  structure_3d?: any;
}

interface ModelMeta {
  id: ModelType;
  label: string;
  badge: string;
  description: string;
  placeholder: string;
  metricsStrip: string;
  probabilityTitle: string;
  csvFilename: string;
  supportsDocking: boolean;
}

const MODEL_META: Record<ModelType, ModelMeta> = {
  antibiotic: {
    id: 'antibiotic',
    label: 'Antibiotic Model',
    badge: '01 · Antibacterial',
    description:
      'Antibacterial drug repurposing module. Enter a SMILES string to virtually screen your chemical compound\'s predicted antibiotic activity.',
    placeholder: 'e.g. CC1(C(N2C(S1)C(C2=O)NC(=O)C(C3=CC=CC=C3O)N)C(=O)O)C (Amoxicillin)',
    metricsStrip: 'AUC-ROC: 0.978 · 15 Core Descriptors · RF + XGBoost + LR Ensemble',
    probabilityTitle: 'Antibiotic Activity Probability',
    csvFilename: 'OmniScreen_Antibiotic_Results.csv',
    supportsDocking: true,
  },
  anticancer: {
    id: 'anticancer',
    label: 'Anticancer Model',
    badge: '02 · Oncology',
    description:
      'Anticancer drug repurposing module. Enter a SMILES string to virtually screen your chemical compound\'s predicted anticancer activity.',
    placeholder: 'e.g. CC1=C(C=C(C=C1)NC(=O)C2=CC=C(C=C2)CN3CCN(CC3)C)NC4=NC=CC(=N4)C5=CN=CC=C5 (Imatinib)',
    metricsStrip: 'AUC-ROC: 0.777 [0.672–0.875] · F1: 0.657 · Bal. Acc: 0.697 · p = 0.001',
    probabilityTitle: 'Anticancer Activity Probability',
    csvFilename: 'OmniScreen_Anticancer_Results.csv',
    supportsDocking: true,
  },
};

const ANTICANCER_VALIDATION_TABLE = [
  { metric: 'AUC', value: '0.777', ci: '[0.672–0.875]', rating: 'Fair' },
  { metric: 'Precision', value: '0.639', ci: '[0.483–0.795]', rating: '—' },
  { metric: 'Recall', value: '0.676', ci: '[0.516–0.828]', rating: '—' },
  { metric: 'F1', value: '0.657', ci: '[0.519–0.776]', rating: 'Good' },
  { metric: 'MCC', value: '0.391', ci: '[0.187–0.599]', rating: '—' },
  { metric: 'Balanced Accuracy', value: '0.697', ci: '[0.593–0.801]', rating: '—' },
];

const ANTICANCER_BASE_MODELS = [
  { name: 'RandomForest (Calibrated)', valAuc: '0.7888', cv: '0.8806' },
  { name: 'XGBoost (Calibrated)', valAuc: '0.7748', cv: '0.8356' },
  { name: 'LogisticRegression', valAuc: '0.7127', cv: '0.8993' },
];

export default function App() {
  const [activeModel, setActiveModel] = useState<ModelType>('antibiotic');
  const [smilesByModel, setSmilesByModel] = useState<Record<ModelType, string>>({
    antibiotic: '',
    anticancer: '',
  });
  const [resultByModel, setResultByModel] = useState<Record<ModelType, PredictionResponse | null>>({
    antibiotic: null,
    anticancer: null,
  });
  const [batchResultsByModel, setBatchResultsByModel] = useState<Record<ModelType, any[] | null>>({
    antibiotic: null,
    anticancer: null,
  });
  const [batchModeByModel, setBatchModeByModel] = useState<Record<ModelType, boolean>>({
    antibiotic: false,
    anticancer: false,
  });
  const [errorByModel, setErrorByModel] = useState<Record<ModelType, string>>({
    antibiotic: '',
    anticancer: '',
  });
  const [showModelDetails, setShowModelDetails] = useState(false);

  const [loading, setLoading] = useState(false);
  const [loadingModel, setLoadingModel] = useState<ModelType>('antibiotic');
  const [showLanding, setShowLanding] = useState(true);
  const [showHistory, setShowHistory] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | ModelType>('all');
  const [showDocking, setShowDocking] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [sharedSessionRows, setSharedSessionRows] = useState<any[] | null>(null);
  const [toastNotice, setToastNotice] = useState<string>('');
  const [dockingCandidate, setDockingCandidate] = useState<string>('');
  const [dockingMode, setDockingMode] = useState<ModelType>('antibiotic');
  const [historyData, setHistoryData] = useState<any[] | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

  const currentMeta = MODEL_META[activeModel];
  const smiles = smilesByModel[activeModel];
  const result = resultByModel[activeModel];
  const batchResults = batchResultsByModel[activeModel];
  const batchMode = batchModeByModel[activeModel];
  const error = errorByModel[activeModel];

  const setSmiles = (val: string, model: ModelType = activeModel) =>
    setSmilesByModel(prev => ({ ...prev, [model]: val }));
  const setResult = (val: PredictionResponse | null, model: ModelType = activeModel) =>
    setResultByModel(prev => ({ ...prev, [model]: val }));
  const setBatchResults = (val: any[] | null, model: ModelType = activeModel) =>
    setBatchResultsByModel(prev => ({ ...prev, [model]: val }));
  const setBatchMode = (val: boolean, model: ModelType = activeModel) =>
    setBatchModeByModel(prev => ({ ...prev, [model]: val }));
  const setError = (val: string, model: ModelType = activeModel) =>
    setErrorByModel(prev => ({ ...prev, [model]: val }));

  const mapHistoryRow = (row: any) => ({
    id: row.id,
    SMILES: row.smiles,
    Model_Type: row.model_type || 'antibiotic',
    Date: new Date(row.created_at).toLocaleDateString(),
    Prediction_Probability: row.prediction_probability,
    Scientific_Confidence: row.confidence_score,
    Drug_Likeness_Pass: row.drug_likeness_pass,
    Molecular_Weight: row.molecular_weight,
    LogP: row.logp,
    TPSA: row.tpsa,
  });

  // Detect shared history link (?share=... or #share=...) on initial load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hash = window.location.hash;
    let shareToken = params.get('share');
    if (!shareToken && hash && hash.includes('share=')) {
      const match = hash.match(/share=([^&#]+)/);
      if (match) shareToken = match[1];
    }

    if (shareToken) {
      decodeHistoryFromShare(shareToken)
        .then(rows => {
          if (rows && rows.length > 0) {
            const mapped = rows.map(mapHistoryRow);
            setSharedSessionRows(mapped);
            setHistoryData(mapped);
            setShowLanding(false);
            setShowHistory(true);
            setShowDocking(false);
          }
        })
        .catch(err => {
          console.warn('Could not decode shared history from URL:', err);
        });
    }
  }, []);

  // Called when "Try Now" is clicked on Landing page
  const handleTryNow = () => {
    setShowLanding(false);
  };

  // ── History (local, per-browser — guest mode) ────────────────────────────
  const fetchHistory = async () => {
    setHistoryData(getHistoryRows().map(mapHistoryRow));
  };

  const handleClearHistory = async () => {
    clearHistoryRows();
    setHistoryData([]);
  };

  const handleDeleteHistoryRow = async (id: string) => {
    deleteHistoryRow(id);
    setHistoryData(prev => prev ? prev.filter(r => r.id !== id) : null);
  };

  const toggleHistory = () => {
    if (!showHistory) {
      setSharedSessionRows(null);
      setHistoryFilter('all');
      fetchHistory();
    }
    setShowHistory(!showHistory);
    setError('');
  };

  const handleSaveSharedToLocal = () => {
    if (!sharedSessionRows || sharedSessionRows.length === 0) return;
    addHistoryRows(sharedSessionRows.map(r => ({
      smiles: r.SMILES || r.smiles,
      predictionProbability: Number(r.Prediction_Probability ?? r.prediction_probability ?? 0),
      confidenceScore: Number(r.Scientific_Confidence ?? r.confidence_score ?? 0),
      drugLikenessPass: String(r.Drug_Likeness_Pass ?? r.drug_likeness_pass ?? 'Yes'),
      modelType: (String(r.Model_Type ?? r.model_type ?? 'antibiotic').toLowerCase() === 'anticancer'
        ? 'anticancer'
        : 'antibiotic') as ModelType,
      molecularWeight: r.Molecular_Weight !== undefined ? Number(r.Molecular_Weight) : r.molecular_weight,
      logp: r.LogP !== undefined ? Number(r.LogP) : r.logp,
      tpsa: r.TPSA !== undefined ? Number(r.TPSA) : r.tpsa,
    })));
    setToastNotice(`Saved ${sharedSessionRows.length} compounds to your local device!`);
    setTimeout(() => setToastNotice(''), 4000);
    window.history.replaceState({}, '', window.location.pathname);
    setSharedSessionRows(null);
    fetchHistory();
  };

  const handleImportSuccess = (count: number) => {
    setSharedSessionRows(null);
    fetchHistory();
    setToastNotice(`Imported ${count} compounds into your history!`);
    setTimeout(() => setToastNotice(''), 4000);
  };

  // ── Save prediction locally (guest mode) ────────────────────────────────
  const savePrediction = async (smilesStr: string, data: PredictionResponse, modelType: ModelType) => {
    addHistoryRow(
      smilesStr,
      data.predicted_probability,
      data.confidence_score,
      data.druglikeness.PassesLipinski ? 'Passed' : 'Failed',
      data.druglikeness.MolecularWeight,
      data.druglikeness.LogP,
      Number(data.features['TPSA'] ?? 0),
      modelType,
    );
  };

  const handleCancel = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setLoading(false);
    setError('Screening cancelled by user.', loadingModel);
  };

  const handleSwitchModel = (next: ModelType) => {
    if (loading) return;
    setActiveModel(next);
    setShowModelDetails(false);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const targetModel = activeModel;
    setLoading(true);
    setLoadingModel(targetModel);
    setError('', targetModel);
    setBatchMode(true, targetModel);
    setResult(null, targetModel);
    setBatchResults(null, targetModel);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('model_type', targetModel);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch(`${API_BASE_URL}/predict_batch`, {
        method: 'POST',
        body: formData,
        signal: controller.signal
      });

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.detail || 'Batch prediction failed.');
      }

      const data = await response.json();
      const rows = (data.data || []).map((r: any) => ({
        ...r,
        Model_Type: r.Model_Type || targetModel,
      }));
      setBatchResults(rows, targetModel);

      // Persist batch results to local history with their model tag
      addHistoryRows(
        rows
          .filter((r: any) => r.Drug_Likeness_Pass !== 'Error')
          .map((r: any) => ({
            smiles: String(r.SMILES ?? r.smiles ?? r['Canonical_SMILES'] ?? ''),
            predictionProbability: Number(r.Prediction_Probability ?? 0),
            confidenceScore: Number(r.Scientific_Confidence ?? 0),
            drugLikenessPass: String(r.Drug_Likeness_Pass ?? ''),
            modelType: targetModel,
            molecularWeight: r.Molecular_Weight != null ? Number(r.Molecular_Weight) : undefined,
            logp: r.LogP != null ? Number(r.LogP) : undefined,
            tpsa: r.TPSA != null ? Number(r.TPSA) : undefined,
          }))
      );
    } catch (err: any) {
      if (err.name === 'AbortError') return;
      setError(err.message || 'An error occurred during batch screening.', targetModel);
    } finally {
      setLoading(false);
      e.target.value = '';
    }
  };

  const handlePredict = async () => {
    if (!smiles) return;
    const targetModel = activeModel;
    setLoading(true);
    setLoadingModel(targetModel);
    setError('', targetModel);
    setBatchMode(false, targetModel);
    setBatchResults(null, targetModel);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch(`${API_BASE_URL}/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ smiles, model_type: targetModel }),
        signal: controller.signal
      });

      if (!response.ok) {
        let message = 'Prediction failed or invalid SMILES.';
        try {
          const errBody = await response.json();
          if (errBody?.detail) message = errBody.detail;
        } catch {
          // keep default message
        }
        throw new Error(message);
      }

      const data: PredictionResponse = await response.json();
      setResult({ ...data, model_type: data.model_type || targetModel }, targetModel);
      await savePrediction(smiles, data, targetModel);
    } catch (err: any) {
      if (err.name === 'AbortError') return;
      setError(err.message || 'An error occurred.', targetModel);
    } finally {
      setLoading(false);
    }
  };

  if (showLanding) {
    return <Landing onTryNow={handleTryNow} />;
  }

  const filteredHistory = (historyData || []).filter(row => {
    if (historyFilter === 'all') return true;
    const rowModel = String(row.Model_Type || 'antibiotic').toLowerCase();
    return rowModel === historyFilter;
  });

  const antibioticHistoryCandidates = (historyData || []).filter(
    row => String(row.Model_Type || 'antibiotic').toLowerCase() === 'antibiotic'
  );

  const anticancerHistoryCandidates = (historyData || []).filter(
    row => String(row.Model_Type || 'antibiotic').toLowerCase() === 'anticancer'
  );

  const historyCounts = {
    all: (historyData || []).length,
    antibiotic: antibioticHistoryCandidates.length,
    anticancer: anticancerHistoryCandidates.length,
  };

  return (
    <div className="omni-app-container relative">

      <div className="omni-top-nav">
        <button
          onClick={() => setShowLanding(true)}
          className="flex items-center gap-2 hover:text-[#0033A0] transition-colors font-medium text-[#64748b]"
        >
          <ArrowLeft size={20} /> Back to Home
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <button
            onClick={() => {
              if (!showDocking) {
                fetchHistory();
                setDockingMode(activeModel);
              }
              setShowDocking(!showDocking);
              setShowHistory(false);
            }}
            className="flex items-center gap-2 font-medium transition-colors"
            style={{
              color: showDocking ? 'var(--accent)' : '#64748b',
              background: showDocking ? 'rgba(0, 51, 160, 0.08)' : 'transparent',
              padding: '6px 12px',
              borderRadius: '6px',
              border: showDocking ? '1px solid var(--accent)' : '1px solid transparent',
              cursor: 'pointer',
            }}
            title={activeModel === 'anticancer' ? 'Docking Studio — EGFR, PI3Kα/mTOR, TOP-2, BCL-2' : 'Docking Studio — DNA Gyrase B, PBP2a, DHFR'}
          >
            <Compass size={19} color={showDocking ? 'var(--accent)' : '#64748b'} />
            {showDocking ? 'Close Docking' : `${activeModel === 'anticancer' ? 'Anticancer' : 'Antibiotic'} Docking`}
          </button>

          <button
            onClick={() => {
              toggleHistory();
              setShowDocking(false);
            }}
            className="flex items-center gap-2 hover:text-[#0033A0] transition-colors font-medium text-[#64748b]"
          >
            <History size={20} /> {showHistory ? 'Close History' : 'My History'}
          </button>
        </div>
      </div>

      {!showHistory && !showDocking && (
        <>
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: 'easeOut' }}
            style={{ textAlign: 'center', marginBottom: '8px' }}
          >
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', marginBottom: '18px' }}>
              <OmniLogo size="small" />
            </div>

            {/* Separated Predictive Model Switcher */}
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px',
                borderRadius: '12px',
                background: 'var(--panel-bg)',
                border: '1px solid var(--border-light)',
                boxShadow: '0 2px 6px rgba(15, 23, 42, 0.04)',
                marginBottom: '16px',
                flexWrap: 'wrap',
                justifyContent: 'center',
              }}
              role="tablist"
              aria-label="Select screening model"
            >
              {(['antibiotic', 'anticancer'] as ModelType[]).map((modelKey) => {
                const isActive = activeModel === modelKey;
                const Icon = modelKey === 'antibiotic' ? FlaskConical : Dna;
                const meta = MODEL_META[modelKey];
                return (
                  <button
                    key={modelKey}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => handleSwitchModel(modelKey)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '10px 18px',
                      borderRadius: '8px',
                      border: isActive ? '1px solid var(--accent)' : '1px solid transparent',
                      background: isActive ? 'var(--accent)' : 'transparent',
                      color: isActive ? '#ffffff' : 'var(--text-muted)',
                      fontWeight: 600,
                      fontSize: '0.92rem',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                      boxShadow: isActive ? '0 4px 10px var(--accent-glow)' : 'none',
                    }}
                  >
                    <Icon size={17} />
                    <span>{meta.label}</span>
                    <span
                      style={{
                        fontFamily: 'monospace',
                        fontSize: '0.72rem',
                        padding: '2px 7px',
                        borderRadius: '999px',
                        background: isActive ? 'rgba(255,255,255,0.2)' : 'var(--bg-light)',
                        color: isActive ? '#ffffff' : 'var(--text-muted)',
                      }}
                    >
                      {modelKey === 'antibiotic' ? 'AUC 0.978' : 'AUC 0.777'}
                    </span>
                  </button>
                );
              })}
            </div>

            <p className="omni-description">
              {currentMeta.description}
            </p>

            {/* Compact active model metrics line */}
            <div
              style={{
                marginTop: '10px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '10px',
                flexWrap: 'wrap',
                justifyContent: 'center',
                fontSize: '0.78rem',
                fontFamily: 'monospace',
                color: 'var(--text-muted)',
              }}
            >
              <span>{currentMeta.metricsStrip}</span>
              {activeModel === 'anticancer' && (
                <button
                  type="button"
                  onClick={() => setShowModelDetails(prev => !prev)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    background: 'none',
                    border: 'none',
                    color: 'var(--accent)',
                    cursor: 'pointer',
                    fontWeight: 600,
                    fontSize: '0.78rem',
                    padding: '2px 4px',
                  }}
                >
                  {showModelDetails ? 'Hide validation metrics' : 'View validation metrics'}
                  {showModelDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
              )}
            </div>

            {/* Expandable Anticancer Validation Details */}
            <AnimatePresence>
              {activeModel === 'anticancer' && showModelDetails && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.25 }}
                  style={{ overflow: 'hidden', maxWidth: '820px', margin: '14px auto 0', textAlign: 'left' }}
                >
                  <div className="glass-panel" style={{ padding: '20px', borderRadius: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--accent)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                        Ensemble Validation · 1,000 Bootstrap Iterations
                      </span>
                      <span style={{ fontSize: '0.75rem', fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                        Permutation Test: p = 0.0010 (Significant)
                      </span>
                    </div>
                    <div style={{ overflowX: 'auto', border: '1px solid var(--border-light)', borderRadius: '8px', marginBottom: '12px' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                        <thead>
                          <tr style={{ background: 'var(--bg-light)', borderBottom: '1px solid var(--border-light)' }}>
                            <th style={{ padding: '8px 12px', textAlign: 'left', color: 'var(--text-muted)' }}>Metric</th>
                            <th style={{ padding: '8px 12px', textAlign: 'left', color: 'var(--text-muted)' }}>Value</th>
                            <th style={{ padding: '8px 12px', textAlign: 'left', color: 'var(--text-muted)' }}>95% CI</th>
                            <th style={{ padding: '8px 12px', textAlign: 'left', color: 'var(--text-muted)' }}>Interpretation</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ANTICANCER_VALIDATION_TABLE.map(row => (
                            <tr key={row.metric} style={{ borderBottom: '1px solid var(--border-light)' }}>
                              <td style={{ padding: '7px 12px', fontWeight: 600 }}>{row.metric}</td>
                              <td style={{ padding: '7px 12px', fontFamily: 'monospace', fontWeight: 700, color: 'var(--accent)' }}>{row.value}</td>
                              <td style={{ padding: '7px 12px', fontFamily: 'monospace', color: 'var(--text-muted)' }}>{row.ci}</td>
                              <td style={{ padding: '7px 12px', color: 'var(--text-muted)' }}>{row.rating}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px', marginBottom: '10px' }}>
                      {ANTICANCER_BASE_MODELS.map(bm => (
                        <div key={bm.name} style={{ background: 'var(--bg-light)', padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--border-light)', fontSize: '0.78rem' }}>
                          <div style={{ fontWeight: 700, color: 'var(--text-main)', marginBottom: '4px' }}>{bm.name}</div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                            <span>Val AUC: <strong style={{ color: 'var(--accent)' }}>{bm.valAuc}</strong></span>
                            <span>CV: <strong style={{ color: 'var(--text-main)' }}>{bm.cv}</strong></span>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                      <strong>Dataset:</strong> 398 valid / 457 initial compounds (87.1%) · Class 0: 231 (58.0%), Class 1: 167 (42.0%) · Split: 254 Train / 64 Val / 80 Test · Features: 15 selected from 2,076 (99.3% reduction).
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>

          <motion.div
            className="glass-panel"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.2, duration: 0.5 }}
            style={{ padding: '30px', display: 'flex', gap: '20px', alignItems: 'center', flexDirection: 'column' }}
          >
            <div className="omni-input-row">
              <input
                type="text"
                className="input-field"
                placeholder={currentMeta.placeholder}
                value={smiles}
                onChange={(e) => { setSmiles(e.target.value); setBatchMode(false); }}
              />
              <div className="omni-input-btns">
                <button
                  className="glow-btn"
                  onClick={handlePredict}
                  disabled={loading || !smiles}
                  style={{ display: 'flex', alignItems: 'center', gap: '10px', whiteSpace: 'nowrap' }}
                >
                  {loading && !batchMode ? 'Screening...' : `Screen (${activeModel === 'antibiotic' ? 'Antibiotic' : 'Anticancer'})`}
                  {!loading && <ArrowRight size={20} />}
                </button>
                {loading && !batchMode && (
                  <button
                    onClick={handleCancel}
                    className="glow-btn"
                    style={{ background: '#ef4444', color: 'white', display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 16px' }}
                  >
                    <XCircle size={18} /> Cancel
                  </button>
                )}
              </div>
            </div>

            {/* Quick Example Candidates per Model */}
            <div style={{ width: '100%', marginTop: '-6px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Sparkles size={14} color="var(--accent)" />
                  {activeModel === 'antibiotic'
                    ? 'High-Confidence Antibiotic Candidate Examples:'
                    : 'Reference Anticancer Compound Examples:'}
                </span>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Click to load &amp; screen</span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {activeModel === 'antibiotic'
                  ? HIGH_CONFIDENCE_CANDIDATES.map((cand) => (
                      <button
                        key={cand.name}
                        type="button"
                        onClick={() => {
                          setSmiles(cand.smiles);
                          setBatchMode(false);
                          setResult(null);
                          setError('');
                        }}
                        title={`${cand.name} - P(active): ${(cand.predicted_probability * 100).toFixed(1)}%, Similar to: ${cand.most_similar_antibiotic}`}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '6px',
                          fontSize: '0.75rem',
                          background: smiles === cand.smiles ? 'var(--accent)' : 'var(--bg-light)',
                          color: smiles === cand.smiles ? '#fff' : 'var(--text-main)',
                          border: smiles === cand.smiles ? '1px solid var(--accent)' : '1px solid var(--border-light)',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '5px',
                          transition: 'all 0.15s ease',
                          fontWeight: 500,
                        }}
                      >
                        <span>{cand.name}</span>
                        <span style={{
                          fontSize: '0.68rem',
                          opacity: 0.85,
                          color: smiles === cand.smiles ? '#fff' : '#16a34a',
                          fontWeight: 600,
                        }}>
                          {(cand.predicted_probability * 100).toFixed(0)}%
                        </span>
                      </button>
                    ))
                  : ANTICANCER_CANDIDATES.map((cand) => (
                      <button
                        key={cand.name}
                        type="button"
                        onClick={() => {
                          setSmiles(cand.smiles);
                          setBatchMode(false);
                          setResult(null);
                          setError('');
                        }}
                        title={`${cand.name} (${cand.target_class}) - P(active): ${(cand.predicted_probability * 100).toFixed(1)}%`}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '6px',
                          fontSize: '0.75rem',
                          background: smiles === cand.smiles ? 'var(--accent)' : 'var(--bg-light)',
                          color: smiles === cand.smiles ? '#fff' : 'var(--text-main)',
                          border: smiles === cand.smiles ? '1px solid var(--accent)' : '1px solid var(--border-light)',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '5px',
                          transition: 'all 0.15s ease',
                          fontWeight: 500,
                        }}
                      >
                        <span>{cand.name}</span>
                        <span style={{
                          fontSize: '0.68rem',
                          opacity: 0.85,
                          color: smiles === cand.smiles ? '#fff' : '#16a34a',
                          fontWeight: 600,
                        }}>
                          {(cand.predicted_probability * 100).toFixed(0)}%
                        </span>
                      </button>
                    ))}
              </div>
            </div>

            <div style={{ margin: '20px 0 10px', color: 'var(--text-muted)', fontSize: '0.9rem', width: '100%', textAlign: 'center', borderBottom: '1px solid var(--border-light)', lineHeight: '0.1em' }}>
              <span style={{ background: 'var(--panel-bg)', padding: '0 15px' }}>OR</span>
            </div>

            <div style={{ display: 'flex', width: '100%', gap: '15px', justifyContent: 'center' }}>
              <div style={{ flex: 1, display: 'flex' }}>
                <input
                  type="file"
                  id="csvUpload"
                  accept=".csv"
                  style={{ display: 'none' }}
                  onChange={handleFileUpload}
                />
                <label
                  htmlFor="csvUpload"
                  className="glow-btn"
                  style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: (loading ? 'not-allowed' : 'pointer'), background: 'var(--bg-light)', border: '1px dashed var(--border-light)', color: 'var(--text-main)', opacity: loading ? 0.8 : 1, width: '100%', justifyContent: 'center' }}
                >
                  <Upload size={20} />
                  {loading && batchMode
                    ? 'Processing CSV...'
                    : `Upload CSV for ${activeModel === 'antibiotic' ? 'Antibiotic' : 'Anticancer'} Batch Screening`}
                </label>
              </div>
              {loading && batchMode && (
                <button
                  onClick={handleCancel}
                  className="glow-btn"
                  style={{ background: '#ef4444', color: 'white', display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 24px', flexShrink: 0 }}
                >
                  <XCircle size={18} /> Cancel
                </button>
              )}
            </div>
            {error && <div style={{ color: 'var(--error)', marginTop: '10px' }}>{error}</div>}
          </motion.div>

          <AnimatePresence>
            {loading && (
              <PredictionOverlay
                onCancel={handleCancel}
                batch={batchMode}
                compound={batchMode ? undefined : smiles}
                modelLabel={loadingModel === 'antibiotic' ? 'Antibiotic' : 'Anticancer'}
              />
            )}
          </AnimatePresence>

          <AnimatePresence>
            {result && !loading && (
              <motion.div
                key={`result-${activeModel}`}
                initial={{ opacity: 0, y: 50 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -50 }}
                transition={{ type: "spring", stiffness: 100, damping: 20 }}
                style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '24px' }}
              >
                <div className="omni-results-grid">
                  <div className="glass-panel omni-score-panel">
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        letterSpacing: '0.08em',
                        textTransform: 'uppercase',
                        color: 'var(--accent)',
                        background: 'rgba(0, 51, 160, 0.08)',
                        border: '1px solid rgba(0, 51, 160, 0.2)',
                        padding: '4px 10px',
                        borderRadius: '999px',
                        marginBottom: '14px',
                      }}
                    >
                      {currentMeta.label}
                    </span>
                    <h2 style={{ marginTop: 0, marginBottom: '26px', color: 'var(--text-main)' }}>
                      {currentMeta.probabilityTitle}
                    </h2>
                    <ScoreDial score={result.predicted_probability} />

                    <div style={{ marginTop: '30px', display: 'flex', flexDirection: 'column', gap: '15px', width: '100%' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-light)', paddingBottom: '10px' }}>
                        <span style={{ color: 'var(--text-muted)' }}>Scientific Confidence Score</span>
                        <strong>{(result.confidence_score * 100).toFixed(1)}%</strong>
                      </div>
                      {currentMeta.supportsDocking && result.predicted_probability >= 0.60 && (
                        <button
                          onClick={() => {
                            setDockingMode(activeModel);
                            setDockingCandidate(smiles);
                            setShowDocking(true);
                            setShowHistory(false);
                          }}
                          className="glow-btn"
                          style={{
                            marginTop: '6px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '8px',
                            padding: '10px 16px',
                            fontSize: '0.85rem',
                            background: 'linear-gradient(135deg, #0033A0 0%, #1e40af 100%)',
                            color: '#fff',
                            width: '100%',
                          }}
                        >
                          <Compass size={16} /> Test Pose in {activeModel === 'anticancer' ? 'Anticancer' : 'Antibiotic'} Docking Studio ➔
                        </button>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                    <div className="omni-metric-grid">
                      <MetricCard
                        title="Drug-Likeness (Lipinski)"
                        icon={<Activity size={24} color="var(--success)" />}
                        value={result.druglikeness.PassesLipinski ? "Passed" : "Failed"}
                        status={result.druglikeness.PassesLipinski ? 'success' : 'error'}
                      />
                      <MetricCard
                        title="Target Affiliation"
                        icon={<Zap size={24} color={result.predicted_probability > 0.8 ? "var(--success)" : "var(--warning)"} />}
                        value={result.predicted_probability > 0.8 ? "High" : result.predicted_probability > 0.5 ? "Moderate" : "Low"}
                        status={result.predicted_probability > 0.8 ? 'success' : 'warning'}
                      />
                    </div>

                    <div className="glass-panel" style={{ padding: '25px', flex: 1 }}>
                      <h3 style={{ margin: '0 0 20px 0', display: 'flex', alignItems: 'center', gap: '10px' }}>
                        Physicochemical Properties
                      </h3>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '15px' }}>
                        {Object.entries({
                          "Mol Weight": `${result.druglikeness.MolecularWeight.toFixed(1)} Da`,
                          "LogP": result.druglikeness.LogP.toFixed(2),
                          "HBD": result.druglikeness.HBD,
                          "HBA": result.druglikeness.HBA,
                          "TPSA": `${Number(result.features['TPSA']).toFixed(2)} Å²`
                        }).map(([key, val]) => (
                          <div key={key} style={{ background: 'var(--bg-light)', padding: '15px', borderRadius: '8px', border: '1px solid var(--border-light)' }}>
                            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '5px' }}>{key}</div>
                            <div style={{ fontSize: '1.2rem', fontWeight: 600 }}>{val}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 3D Prediction Plots */}
                <Batch3DPlots
                  data={[{
                    SMILES: smiles,
                    smiles: smiles,
                    Model_Type: activeModel,
                    Molecular_Weight: result.druglikeness.MolecularWeight,
                    LogP: result.druglikeness.LogP,
                    TPSA: Number(result.features['TPSA'] ?? 0),
                    HBD: result.druglikeness.HBD,
                    HBA: result.druglikeness.HBA,
                    Prediction_Probability: result.predicted_probability,
                    Scientific_Confidence: result.confidence_score,
                    Drug_Likeness_Pass: result.druglikeness.PassesLipinski ? 'Yes' : 'No',
                    structure_3d: result.structure_3d,
                  }]}
                  structure3d={result.structure_3d}
                  candidateSmiles={smiles}
                  title={`${currentMeta.label} — Candidate 3D Visualizations & Chemical Space`}
                />
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {batchResults && !loading && batchMode && (
              <>
                <ResultsTable
                  data={batchResults}
                  title={`${currentMeta.label} — Batch Screening Results`}
                  filename={currentMeta.csvFilename}
                  onDock={(smi, mt) => {
                    setDockingMode(mt || activeModel);
                    setDockingCandidate(smi);
                    setShowDocking(true);
                  }}
                />
                <Batch3DPlots
                  data={batchResults}
                  title={`${currentMeta.label} — Batch 3D Space & Landscapes`}
                />
              </>
            )}
          </AnimatePresence>
        </>
      )}

      {showDocking && (
        <DockingStudio
          key={dockingMode}
          mode={dockingMode}
          initialSmiles={dockingCandidate || smilesByModel[dockingMode]}
          historyCandidates={dockingMode === 'anticancer' ? anticancerHistoryCandidates : antibioticHistoryCandidates}
          onClose={() => setShowDocking(false)}
        />
      )}

      {showHistory && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
        >
          {sharedSessionRows && (
            <div
              className="glass-panel"
              style={{
                padding: '16px 24px',
                marginBottom: '16px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
                border: '1px solid #0284c7',
                background: 'rgba(2, 132, 199, 0.08)',
                borderRadius: '12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ background: '#0284c7', color: '#fff', padding: '8px', borderRadius: '8px', display: 'flex' }}>
                  <Share2 size={20} />
                </div>
                <div>
                  <div style={{ fontWeight: 600, color: 'var(--text-main)', fontSize: '0.95rem' }}>
                    Viewing Shared Screening Session ({sharedSessionRows.length} compounds)
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    Shared from another device. You can inspect results across both models or save to this device.
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                <button
                  onClick={handleSaveSharedToLocal}
                  className="glow-btn"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 16px', fontSize: '0.85rem' }}
                >
                  <Save size={15} /> Save to My Device
                </button>
                <button
                  onClick={() => {
                    setSharedSessionRows(null);
                    window.history.replaceState({}, '', window.location.pathname);
                    fetchHistory();
                  }}
                  style={{
                    padding: '8px 14px',
                    borderRadius: '6px',
                    border: '1px solid var(--border-light)',
                    background: 'transparent',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    fontSize: '0.85rem',
                  }}
                >
                  View My Local Library
                </button>
              </div>
            </div>
          )}

          {/* Model Filter Tabs for Separated History */}
          {historyData && historyData.length > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                flexWrap: 'wrap',
                marginBottom: '6px',
              }}
            >
              {([
                { id: 'all', label: `All Models (${historyCounts.all})` },
                { id: 'antibiotic', label: `Antibiotic (${historyCounts.antibiotic})` },
                { id: 'anticancer', label: `Anticancer (${historyCounts.anticancer})` },
              ] as const).map(tab => {
                const isSelected = historyFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setHistoryFilter(tab.id)}
                    style={{
                      padding: '7px 14px',
                      borderRadius: '8px',
                      border: isSelected ? '1px solid var(--accent)' : '1px solid var(--border-light)',
                      background: isSelected ? 'var(--accent)' : 'var(--panel-bg)',
                      color: isSelected ? '#fff' : 'var(--text-muted)',
                      fontSize: '0.84rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}

          <ResultsTable
            data={filteredHistory}
            title={
              sharedSessionRows
                ? `Shared Screening Session`
                : historyFilter === 'all'
                  ? `My Screening History`
                  : historyFilter === 'antibiotic'
                    ? `Antibiotic Screening History`
                    : `Anticancer Screening History`
            }
            filename={
              historyFilter === 'all'
                ? 'OmniScreen_History.csv'
                : `OmniScreen_${historyFilter}_History.csv`
            }
            onClearAll={sharedSessionRows ? undefined : handleClearHistory}
            onDeleteRow={sharedSessionRows ? undefined : handleDeleteHistoryRow}
            onDock={(smi, mt) => {
              setDockingMode(mt || 'antibiotic');
              setDockingCandidate(smi);
              setShowDocking(true);
            }}
            onShare={() => setShowShareModal(true)}
            onImport={() => setShowShareModal(true)}
          />
          {filteredHistory.length > 0 && (
            <Batch3DPlots
              data={filteredHistory}
              title="Screening History 3D Space & Landscapes"
            />
          )}
          {historyData && historyData.length > 0 && filteredHistory.length === 0 && (
            <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '60px 20px' }}>
              <p>No {historyFilter} screening records yet.</p>
            </div>
          )}
          {historyData && historyData.length === 0 && (
            <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '60px 20px' }}>
              <div style={{ fontSize: '3rem', marginBottom: '12px' }}>🧪</div>
              <p>No screening history yet. Screen your first compound to get started!</p>
            </div>
          )}
        </motion.div>
      )}

      {/* Share / Sync Modal */}
      <ShareHistoryModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        historyData={historyData || []}
        onImportSuccess={handleImportSuccess}
      />

      {/* Global Notification Toast */}
      <AnimatePresence>
        {toastNotice && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            style={{
              position: 'fixed',
              top: '24px',
              right: '24px',
              zIndex: 2000,
              background: '#16a34a',
              color: '#fff',
              padding: '12px 20px',
              borderRadius: '10px',
              boxShadow: '0 10px 25px -5px rgba(0,0,0,0.2)',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '0.9rem',
              fontWeight: 600,
            }}
          >
            <Check size={18} /> {toastNotice}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
