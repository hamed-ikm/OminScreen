import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Minus, Users, Globe, TrendingUp, BarChart3, ShieldCheck, Layers } from 'lucide-react';

interface ValidationRow {
  metric: string;
  value: string;
  ci: string;
  interpretation: string;
}

interface BaseModelRow {
  name: string;
  valAuc: string;
  cvScore: string;
  params: string;
}

const antibioticStats = [
  {
    icon: Users,
    value: '0.978',
    title: 'Model Accuracy',
    desc: 'Exceptional predictive performance across diverse chemical libraries using soft-voting ensemble logic.'
  },
  {
    icon: Globe,
    value: '15',
    title: 'Core Descriptors',
    desc: 'Optimized feature selection using SFS to identify the most critical physicochemical drivers of activity.'
  },
  {
    icon: TrendingUp,
    value: 'Zero',
    title: 'De Novo Lag',
    desc: 'Bypassing traditional development timelines by repurposing existing, safety-validated compounds.'
  }
];

const anticancerStats = [
  {
    icon: BarChart3,
    value: '0.777',
    title: 'Ensemble AUC-ROC',
    desc: 'Bootstrap 95% CI [0.672–0.875] across the held-out test set of 80 compounds (F1: 0.657, Bal. Acc: 0.697).'
  },
  {
    icon: Layers,
    value: '15',
    title: 'Core Descriptors',
    desc: 'Selected from 2,076 molecular features (99.3% reduction), anchored by LogP, MACCS keys, and Morgan fingerprints.'
  },
  {
    icon: ShieldCheck,
    value: 'p = 0.001',
    title: 'Statistical Significance',
    desc: 'Confirmed via 1,000-iteration permutation testing (test-label shuffling) on a calibrated RF + XGBoost + LR ensemble.'
  }
];

const anticancerValidation: ValidationRow[] = [
  { metric: 'AUC', value: '0.777', ci: '[0.672–0.875]', interpretation: 'Fair' },
  { metric: 'Precision', value: '0.639', ci: '[0.483–0.795]', interpretation: '—' },
  { metric: 'Recall', value: '0.676', ci: '[0.516–0.828]', interpretation: '—' },
  { metric: 'F1 Score', value: '0.657', ci: '[0.519–0.776]', interpretation: 'Good' },
  { metric: 'MCC', value: '0.391', ci: '[0.187–0.599]', interpretation: '—' },
  { metric: 'Balanced Accuracy', value: '0.697', ci: '[0.593–0.801]', interpretation: '—' },
];

const anticancerBaseModels: BaseModelRow[] = [
  { name: 'Random Forest (Calibrated)', valAuc: '0.7888', cvScore: '0.8806', params: 'depth=10, min_split=5, n=500' },
  { name: 'XGBoost (Calibrated)', valAuc: '0.7748', cvScore: '0.8356', params: 'lr=0.01, depth=3, n=500' },
  { name: 'Logistic Regression', valAuc: '0.7127', cvScore: '0.8993', params: 'C=10' },
];

const services = [
  {
    title: 'Antibiotic Model',
    num: '01',
    tag: 'Antibacterial Screening',
    description: 'Our ensemble machine learning pipeline integrates Random Forest, XGBoost, and Logistic Regression to virtually screen chemical libraries with surgical precision. By isolating 15 key molecular descriptors, including TPSA, we identify high-confidence antibacterial repurposing candidates and pair them with bacterial target docking.',
    stats: antibioticStats,
    validation: null as ValidationRow[] | null,
    baseModels: null as BaseModelRow[] | null,
    datasetNote: null as string | null,
    featuresNote: 'TPSA · NumHDonors · 9 MACCS keys · 4 Morgan fingerprints',
  },
  {
    title: 'Anticancer Model',
    num: '02',
    tag: 'Oncology Screening',
    description: 'A dedicated calibrated ensemble combining Random Forest, XGBoost, and Logistic Regression trained to predict anticancer activity for drug repurposing. Using correlation filtering, mutual information, and sequential feature selection, it reduces 2,076 molecular features down to 15 informative descriptors (99.3% reduction) validated on 398 curated compounds.',
    stats: anticancerStats,
    validation: anticancerValidation,
    baseModels: anticancerBaseModels,
    datasetNote: 'Dataset: 398 / 457 valid SMILES (87.1%) · Class balance: 231 negative (58.0%) / 167 positive (42.0%) · Split: 254 Train / 64 Validation / 80 Test · 59 unparsable/NaN compounds excluded.',
    featuresNote: 'LogP · MACCS (30, 42, 65, 77) · Morgan (235, 456, 491, 862, 1009, 1018, 1150, 1236, 1299, 1365)',
  },
];

export default function Services() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <div className="bg-[#F8FAFC] py-24 md:py-32 border-b border-gray-200">
      <div className="max-w-[1800px] mx-auto px-6 lg:px-16 grid grid-cols-1 lg:grid-cols-[1fr,1.5fr] gap-16">
        <div>
          <h3 className="text-[#0033A0] font-bold tracking-widest uppercase text-sm mb-6">DRUG REPURPOSING MODELS</h3>
          <h2 className="text-4xl md:text-5xl lg:text-6xl font-black text-slate-900 leading-[1.1] tracking-tight mb-8">
            ELEVATING DRUG DISCOVERY
          </h2>
          <p className="text-slate-600 text-lg font-medium max-w-md">
            OmniScreen develops focused machine learning models for drug repurposing—separate, validated pipelines that are accurate, cost-saving, and fast.
          </p>
        </div>

        <div className="flex flex-col border-t border-gray-200">
          {services.map((service, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div key={idx} className="border-b border-gray-200 group">
                <button
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                  className="w-full py-8 flex items-center justify-between text-left focus:outline-none"
                >
                  <div className="flex items-center gap-8">
                    <span className="font-mono text-[#0033A0] font-bold text-sm">{service.num}</span>
                    <div className="flex flex-col">
                      <span className={`text-2xl md:text-4xl font-black transition-colors ${isOpen ? 'text-[#0033A0]' : 'text-slate-900 group-hover:text-[#0033A0]'}`}>
                        {service.title}
                      </span>
                      <span className="text-xs font-bold uppercase tracking-widest text-slate-400 mt-1">
                        {service.tag}
                      </span>
                    </div>
                  </div>
                  <div className={`w-12 h-12 rounded-full flex items-center justify-center border transition-all ${isOpen ? 'border-[#0033A0] bg-[#0033A0] text-white' : 'border-gray-300 text-slate-400 group-hover:border-[#0033A0] group-hover:text-[#0033A0]'}`}>
                    {isOpen ? <Minus className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
                  </div>
                </button>
                <AnimatePresence>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.4, ease: "easeInOut" }}
                      className="overflow-hidden"
                    >
                      <p className="pb-8 pl-0 sm:pl-16 max-w-2xl text-slate-600 text-lg font-medium">
                        {service.description}
                      </p>

                      {service.stats && (
                        <div className="pl-0 sm:pl-16 pb-8 grid grid-cols-1 sm:grid-cols-3 gap-8 pt-4">
                          {service.stats.map((stat, statIdx) => (
                            <div key={statIdx} className="flex flex-col gap-4">
                              <div className="bg-blue-50 w-12 h-12 flex items-center justify-center rounded-xl text-[#0033A0]">
                                <stat.icon className="w-6 h-6" />
                              </div>
                              <div>
                                <div className="text-3xl font-black text-slate-900 mb-2">{stat.value}</div>
                                <div className="text-sm font-bold tracking-widest text-[#0033A0] uppercase mb-1">{stat.title}</div>
                                <p className="text-slate-500 font-medium text-sm leading-relaxed">{stat.desc}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {service.validation && (
                        <div className="pl-0 sm:pl-16 pb-8 space-y-6">
                          {/* Comprehensive Validation Table */}
                          <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
                            <div className="px-5 py-3 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2 bg-[#F8FAFC]">
                              <span className="text-xs font-bold uppercase tracking-widest text-[#0033A0]">
                                Final Ensemble Validation (1,000 Bootstrap Iterations)
                              </span>
                              <span className="font-mono text-xs font-bold text-slate-600">
                                Permutation Test: p = 0.0010
                              </span>
                            </div>
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-sm">
                                <thead>
                                  <tr className="border-b border-gray-100 text-xs uppercase tracking-wider text-slate-400">
                                    <th className="py-2.5 px-5 font-semibold">Metric</th>
                                    <th className="py-2.5 px-5 font-semibold">Value</th>
                                    <th className="py-2.5 px-5 font-semibold">95% CI</th>
                                    <th className="py-2.5 px-5 font-semibold">Rating</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 font-medium text-slate-700">
                                  {service.validation.map((row) => (
                                    <tr key={row.metric}>
                                      <td className="py-2.5 px-5 text-slate-900 font-semibold">{row.metric}</td>
                                      <td className="py-2.5 px-5 font-mono text-[#0033A0] font-bold">{row.value}</td>
                                      <td className="py-2.5 px-5 font-mono text-xs text-slate-500">{row.ci}</td>
                                      <td className="py-2.5 px-5 text-slate-500">{row.interpretation}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>

                          {/* Base Models Summary */}
                          {service.baseModels && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                              {service.baseModels.map((bm) => (
                                <div key={bm.name} className="bg-white border border-gray-200 rounded-xl p-4">
                                  <div className="text-xs font-bold text-slate-900 mb-2">{bm.name}</div>
                                  <div className="flex items-baseline justify-between text-xs text-slate-500 mb-1">
                                    <span>Validation AUC</span>
                                    <span className="font-mono font-bold text-[#0033A0]">{bm.valAuc}</span>
                                  </div>
                                  <div className="flex items-baseline justify-between text-xs text-slate-500 mb-2">
                                    <span>CV Score</span>
                                    <span className="font-mono font-bold text-slate-800">{bm.cvScore}</span>
                                  </div>
                                  <div className="font-mono text-[11px] text-slate-400 truncate" title={bm.params}>
                                    {bm.params}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Dataset & Feature Summary */}
                          {service.datasetNote && (
                            <div className="bg-white border border-gray-200 rounded-xl p-4 text-xs text-slate-500 leading-relaxed space-y-1">
                              <div><strong className="text-slate-700">Validation Cohort:</strong> {service.datasetNote}</div>
                              <div><strong className="text-slate-700">Selected Features (15):</strong> <span className="font-mono">{service.featuresNote}</span></div>
                            </div>
                          )}
                        </div>
                      )}

                      {!service.validation && service.featuresNote && (
                        <div className="pl-0 sm:pl-16 pb-8">
                          <div className="bg-white border border-gray-200 rounded-xl p-4 text-xs text-slate-500">
                            <strong className="text-slate-700">Selected Features (15):</strong> <span className="font-mono">{service.featuresNote}</span>
                          </div>
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
