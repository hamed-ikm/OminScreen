from fastapi import FastAPI, HTTPException, UploadFile, File, Form, Request, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from typing import Optional
import io
import numpy as np
import pandas as pd
import sqlite3
import os
import sys
import asyncio
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from rdkit import Chem
from rdkit.Chem import Descriptors, rdMolDescriptors, MACCSkeys, AllChem
import logging
import joblib

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(level=logging.INFO)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "history.db")
TARGETS_DIR = os.path.join(BASE_DIR, "targets")

if os.path.exists(TARGETS_DIR):
    app.mount("/targets", StaticFiles(directory=TARGETS_DIR), name="targets")


def init_db():
    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()
    c.execute('''
        CREATE TABLE IF NOT EXISTS screening_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp TEXT,
            smiles TEXT,
            prediction_probability REAL,
            confidence_score REAL,
            drug_likeness_pass TEXT,
            model_type TEXT DEFAULT 'antibiotic'
        )
    ''')
    # Migrate existing databases that predate multi-model support
    c.execute("PRAGMA table_info(screening_history)")
    columns = [row[1] for row in c.fetchall()]
    if "model_type" not in columns:
        c.execute("ALTER TABLE screening_history ADD COLUMN model_type TEXT DEFAULT 'antibiotic'")
    conn.commit()
    conn.close()


init_db()


def save_to_history(records, model_type: str = "antibiotic"):
    try:
        conn = sqlite3.connect(DB_PATH)
        c = conn.cursor()
        for rec in records:
            c.execute('''
                INSERT INTO screening_history (timestamp, smiles, prediction_probability, confidence_score, drug_likeness_pass, model_type)
                VALUES (?, ?, ?, ?, ?, ?)
            ''', (
                datetime.now().isoformat(),
                rec.get('smiles', ''),
                rec.get('Prediction_Probability', 0.0),
                rec.get('Scientific_Confidence', 0.0),
                rec.get('Drug_Likeness_Pass', ''),
                rec.get('Model_Type', model_type)
            ))
        conn.commit()
        conn.close()
    except Exception as e:
        logging.error(f"Failed to save history: {e}")


# Model registry configuration
MODELS_CONFIG = {
    "antibiotic": {
        "filename": "scientific_antibiotic_model.pkl",
        "name": "Antibiotic Activity Model",
        "short_name": "Antibiotic",
        "description": "Calibrated ensemble (Random Forest, XGBoost, Logistic Regression) for antibacterial drug repurposing.",
        "default_features": [
            'TPSA', 'NumHDonors', 'MACCS_8', 'MACCS_36', 'MACCS_47', 'MACCS_71', 'MACCS_76',
            'MACCS_79', 'MACCS_89', 'MACCS_118', 'MACCS_133', 'Morgan_5', 'Morgan_314',
            'Morgan_1457', 'Morgan_1750'
        ],
        "supports_docking": True,
        "metrics": {
            "auc": 0.978,
            "precision": 0.867,
            "recall": 0.867,
            "f1": 0.867,
            "mcc": 0.733,
            "balanced_accuracy": 0.867,
        },
        "confidence_intervals": {
            "auc": [0.920, 1.000],
        },
    },
    "anticancer": {
        "filename": "scientific_anticancer_model.pkl",
        "name": "Anticancer Activity Model",
        "short_name": "Anticancer",
        "description": "Calibrated ensemble (Random Forest, XGBoost, Logistic Regression) for anticancer drug repurposing.",
        "default_features": [
            'LogP', 'MACCS_30', 'MACCS_42', 'MACCS_65', 'MACCS_77', 'Morgan_235',
            'Morgan_456', 'Morgan_491', 'Morgan_862', 'Morgan_1009', 'Morgan_1018',
            'Morgan_1150', 'Morgan_1236', 'Morgan_1299', 'Morgan_1365'
        ],
        "supports_docking": False,
        "metrics": {
            "auc": 0.777,
            "precision": 0.639,
            "recall": 0.676,
            "f1": 0.657,
            "mcc": 0.391,
            "balanced_accuracy": 0.697,
            "permutation_p_value": 0.001,
        },
        "confidence_intervals": {
            "auc": [0.672, 0.875],
            "precision": [0.483, 0.795],
            "recall": [0.516, 0.828],
            "f1": [0.519, 0.776],
            "mcc": [0.187, 0.599],
            "balanced_accuracy": [0.593, 0.801],
        },
        "base_models": {
            "RandomForest": {"validation_auc": 0.7888, "cv_score": 0.8806},
            "XGBoost": {"validation_auc": 0.7748, "cv_score": 0.8356},
            "LogisticRegression": {"validation_auc": 0.7127, "cv_score": 0.8993},
        },
        "dataset": {
            "initial_compounds": 457,
            "valid_compounds": 398,
            "removed_compounds": 59,
            "valid_smiles_pct": 87.1,
            "class_0": 231,
            "class_1": 167,
            "train_size": 254,
            "val_size": 64,
            "test_size": 80,
            "original_features": 2076,
            "selected_features": 15,
            "feature_reduction_pct": 99.3,
        },
    },
}

sys.path.append('..')
try:
    import VotingClassifier  # noqa: F401
except Exception:
    pass


def load_models():
    loaded = {}
    for key, cfg in MODELS_CONFIG.items():
        model_path = os.path.join(BASE_DIR, cfg["filename"])
        features = list(cfg["default_features"])
        model_obj = None
        perf_metrics = dict(cfg["metrics"])
        conf_intervals = dict(cfg.get("confidence_intervals", {}))

        try:
            if not os.path.exists(model_path):
                logging.warning(f"Model file not found for '{key}': {model_path}")
            else:
                model_dict = joblib.load(model_path)
                model_obj = model_dict.get('model')
                if 'features' in model_dict:
                    features = list(model_dict['features'])
                if isinstance(model_dict.get('performance_metrics'), dict):
                    for mk, mv in model_dict['performance_metrics'].items():
                        perf_metrics[mk] = round(float(mv), 4)
                if isinstance(model_dict.get('confidence_intervals'), dict):
                    for ck, cv in model_dict['confidence_intervals'].items():
                        conf_intervals[ck] = [round(float(cv[0]), 4), round(float(cv[1]), 4)]
                logging.info(f"Loaded '{key}' model with {len(features)} features: {features}")
        except Exception as e:
            logging.error(f"Could not load '{key}' model properly: {e}")

        loaded[key] = {
            "model": model_obj,
            "features": features,
            "name": cfg["name"],
            "short_name": cfg["short_name"],
            "description": cfg["description"],
            "supports_docking": cfg["supports_docking"],
            "metrics": perf_metrics,
            "confidence_intervals": conf_intervals,
            "base_models": cfg.get("base_models"),
            "dataset": cfg.get("dataset"),
        }
    return loaded


MODELS = load_models()


def get_model_bundle(model_type: str):
    key = (model_type or "antibiotic").strip().lower()
    if key not in MODELS:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid model_type '{model_type}'. Supported models: {list(MODELS.keys())}"
        )
    return key, MODELS[key]


@app.get("/")
@app.get("/health")
def health():
    models_loaded = {k: (v["model"] is not None) for k, v in MODELS.items()}
    return {
        "status": "ok",
        "model_loaded": models_loaded.get("antibiotic", False),
        "models_loaded": models_loaded,
    }


@app.get("/models")
def list_models():
    return {
        "models": [
            {
                "id": k,
                "name": v["name"],
                "short_name": v["short_name"],
                "description": v["description"],
                "loaded": v["model"] is not None,
                "features": v["features"],
                "supports_docking": v["supports_docking"],
                "metrics": v["metrics"],
                "confidence_intervals": v["confidence_intervals"],
                "base_models": v["base_models"],
                "dataset": v["dataset"],
            }
            for k, v in MODELS.items()
        ]
    }


class SmilesRequest(BaseModel):
    smiles: str
    model_type: str = "antibiotic"


def calculate_features(smiles: str, feature_list):
    mol = Chem.MolFromSmiles(smiles)
    if not mol:
        raise HTTPException(status_code=400, detail="Invalid SMILES string")

    maccs = None
    morgan = None
    features = {}

    need_maccs = any(f.startswith("MACCS_") for f in feature_list)
    need_morgan = any(f.startswith("Morgan_") for f in feature_list)

    if need_maccs:
        maccs = MACCSkeys.GenMACCSKeys(mol)
    if need_morgan:
        morgan = rdMolDescriptors.GetMorganFingerprintAsBitVect(mol, 2, nBits=2048)

    for fname in feature_list:
        if fname == 'TPSA':
            features[fname] = rdMolDescriptors.CalcTPSA(mol)
        elif fname == 'NumHDonors':
            features[fname] = rdMolDescriptors.CalcNumHBD(mol)
        elif fname == 'NumHAcceptors':
            features[fname] = rdMolDescriptors.CalcNumHBA(mol)
        elif fname == 'LogP':
            features[fname] = Descriptors.MolLogP(mol)
        elif fname == 'MolWt':
            features[fname] = Descriptors.MolWt(mol)
        elif fname == 'NumAromaticRings':
            features[fname] = rdMolDescriptors.CalcNumAromaticRings(mol)
        elif fname == 'NumRotatableBonds':
            features[fname] = rdMolDescriptors.CalcNumRotatableBonds(mol)
        elif fname.startswith('MACCS_'):
            idx = int(fname.split('_')[1])
            features[fname] = maccs[idx]
        elif fname.startswith('Morgan_'):
            idx = int(fname.split('_')[1])
            features[fname] = morgan[idx]
        else:
            raise HTTPException(status_code=500, detail=f"Unsupported feature descriptor: {fname}")

    # Always include TPSA in response metadata for 3D visualization & properties display
    if 'TPSA' not in features:
        features['TPSA'] = rdMolDescriptors.CalcTPSA(mol)

    return features, mol, morgan


def assess_druglikeness(mol):
    mw = Descriptors.MolWt(mol)
    logp = Descriptors.MolLogP(mol)
    hbd = rdMolDescriptors.CalcNumHBD(mol)
    hba = rdMolDescriptors.CalcNumHBA(mol)

    violations = sum([mw > 600, logp > 5, hbd > 5, hba > 10])
    is_druglike = violations == 0
    return {
        "MolecularWeight": mw,
        "LogP": logp,
        "HBD": hbd,
        "HBA": hba,
        "PassesLipinski": is_druglike
    }


def generate_3d_conformer(mol):
    try:
        mol_h = Chem.AddHs(mol)
        res = AllChem.EmbedMolecule(mol_h, randomSeed=42)
        if res < 0:
            res = AllChem.EmbedMolecule(mol_h, useRandomCoords=True)
        if res >= 0:
            try:
                AllChem.MMFFOptimizeMolecule(mol_h, maxIters=150)
            except Exception:
                pass
        else:
            AllChem.Compute2DCoords(mol_h)

        conf = mol_h.GetConformer()
        atoms = []
        for i, atom in enumerate(mol_h.GetAtoms()):
            pos = conf.GetAtomPosition(i)
            atoms.append({
                "index": i,
                "symbol": atom.GetSymbol(),
                "x": round(float(pos.x), 4),
                "y": round(float(pos.y), 4),
                "z": round(float(pos.z), 4),
                "is_hydrogen": atom.GetAtomicNum() == 1
            })

        bonds = []
        for bond in mol_h.GetBonds():
            bonds.append({
                "begin": bond.GetBeginAtomIdx(),
                "end": bond.GetEndAtomIdx(),
                "order": float(bond.GetBondTypeAsDouble())
            })

        return {"atoms": atoms, "bonds": bonds}
    except Exception as e:
        logging.warning(f"Could not generate 3D conformer: {e}")
        return None


def process_single_prediction(smiles: str, model_key: str, bundle: dict):
    try:
        model_obj = bundle["model"]
        feature_list = bundle["features"]
        features, mol, _ = calculate_features(smiles, feature_list)
        X = pd.DataFrame([features])[feature_list]
        druglikeness = assess_druglikeness(mol)

        if model_obj and hasattr(model_obj, 'predict_proba'):
            prob = float(model_obj.predict_proba(X)[0][1])
        else:
            raise HTTPException(status_code=503, detail=f"The '{model_key}' model is not loaded on the server.")

        variance_score = 1.0
        lipinski_score = 1.0 if druglikeness['PassesLipinski'] else 0.5
        confidence = (prob * 0.6) + (variance_score * 0.2) + (lipinski_score * 0.2)

        if not druglikeness['PassesLipinski']:
            confidence *= 0.7

        struct_3d = generate_3d_conformer(mol)

        return {
            "model_type": model_key,
            "features": features,
            "druglikeness": druglikeness,
            "predicted_probability": prob,
            "confidence_score": confidence,
            "structure_3d": struct_3d
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


executor = ThreadPoolExecutor(max_workers=16)


@app.post("/predict")
async def predict(request: Request, body: SmilesRequest):
    if await request.is_disconnected():
        return {}

    model_key, bundle = get_model_bundle(body.model_type)
    loop = asyncio.get_running_loop()
    result = await loop.run_in_executor(executor, process_single_prediction, body.smiles, model_key, bundle)

    save_to_history([{
        'smiles': body.smiles,
        'Prediction_Probability': result['predicted_probability'],
        'Scientific_Confidence': result['confidence_score'],
        'Drug_Likeness_Pass': "Yes" if result['druglikeness']['PassesLipinski'] else "No",
        'Model_Type': model_key,
    }], model_type=model_key)

    return result


@app.post("/structure_3d")
async def structure_3d_endpoint(body: SmilesRequest):
    mol = Chem.MolFromSmiles(body.smiles)
    if not mol:
        raise HTTPException(status_code=400, detail="Invalid SMILES string")
    struct = generate_3d_conformer(mol)
    return {"structure_3d": struct}


import docking


class DockingRequest(BaseModel):
    smiles: str
    target_id: str = "gyrase"


@app.get("/docking/targets")
def get_docking_targets(category: Optional[str] = Query(None)):
    return {"targets": docking.get_targets_list(category=category)}


@app.post("/docking/simulate")
async def simulate_docking(body: DockingRequest):
    try:
        loop = asyncio.get_running_loop()
        res = await loop.run_in_executor(executor, docking.run_docking_simulation, body.smiles, body.target_id)
        return res
    except Exception as e:
        logging.error(f"Docking error: {e}")
        raise HTTPException(status_code=400, detail=str(e))


def process_chunk(chunk, smiles_col, model_key: str, bundle: dict):
    model_obj = bundle["model"]
    feature_list = bundle["features"]
    features_list = []
    valid_indices = []
    druglikeness_list = []

    for i, (_, row) in enumerate(chunk):
        smiles_val = str(row[smiles_col]).strip()
        try:
            features, mol, _ = calculate_features(smiles_val, feature_list)
            druglikeness = assess_druglikeness(mol)
            features_list.append(features)
            druglikeness_list.append(druglikeness)
            valid_indices.append(i)
        except Exception:
            pass

    if not valid_indices:
        final_results = []
        for _, row in chunk:
            row_dict = row.to_dict()
            row_dict['Model_Type'] = model_key
            row_dict['Prediction_Probability'] = 0.0
            row_dict['Scientific_Confidence'] = 0.0
            row_dict['Drug_Likeness_Pass'] = "Error"
            final_results.append(row_dict)
        return final_results

    if not (model_obj and hasattr(model_obj, 'predict_proba')):
        raise HTTPException(status_code=503, detail=f"The '{model_key}' model is not loaded on the server.")

    X = pd.DataFrame(features_list)[feature_list]
    probs = model_obj.predict_proba(X)[:, 1]

    results = []
    for i, list_idx in enumerate(valid_indices):
        prob = float(probs[i])
        druglikeness = druglikeness_list[i]

        variance_score = 1.0
        lipinski_score = 1.0 if druglikeness['PassesLipinski'] else 0.5
        confidence = (prob * 0.6) + (variance_score * 0.2) + (lipinski_score * 0.2)
        if not druglikeness['PassesLipinski']:
            confidence *= 0.7

        _, row = chunk[list_idx]
        row_dict = row.to_dict()
        row_dict['Model_Type'] = model_key
        row_dict['Prediction_Probability'] = prob
        row_dict['Scientific_Confidence'] = confidence
        row_dict['Drug_Likeness_Pass'] = "Yes" if druglikeness['PassesLipinski'] else "No"
        row_dict['Molecular_Weight'] = round(druglikeness['MolecularWeight'], 2)
        row_dict['LogP'] = round(druglikeness['LogP'], 2)
        row_dict['HBD'] = druglikeness['HBD']
        row_dict['HBA'] = druglikeness['HBA']
        row_dict['TPSA'] = round(float(features_list[i].get('TPSA', 0.0)), 2)
        results.append(row_dict)

    final_results = []
    result_idx = 0
    for i, (_, row) in enumerate(chunk):
        if i in valid_indices:
            final_results.append(results[result_idx])
            result_idx += 1
        else:
            row_dict = row.to_dict()
            row_dict['Model_Type'] = model_key
            row_dict['Prediction_Probability'] = 0.0
            row_dict['Scientific_Confidence'] = 0.0
            row_dict['Drug_Likeness_Pass'] = "Error"
            final_results.append(row_dict)

    return final_results


@app.post("/predict_batch")
async def predict_batch(
    request: Request,
    file: UploadFile = File(...),
    model_type: str = Form("antibiotic"),
):
    model_key, bundle = get_model_bundle(model_type)

    contents = await file.read()
    try:
        df = pd.read_csv(io.StringIO(contents.decode('utf-8')))
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid CSV file: {e}")

    if df.empty:
        raise HTTPException(status_code=400, detail="CSV file is empty")

    # Detect SMILES column
    smiles_col = None
    common_names = ['smiles', 'smile', 'structure', 'canonical_smiles', 'compound_smiles']

    for col in df.columns:
        if str(col).strip().lower() in common_names:
            smiles_col = col
            break

    if not smiles_col:
        for col in df.columns:
            for idx in range(min(5, len(df))):
                val = str(df[col].iloc[idx]).strip()
                if val and not pd.isna(val):
                    mol = Chem.MolFromSmiles(val)
                    if mol is not None:
                        smiles_col = col
                        break
            if smiles_col:
                break

    if not smiles_col:
        raise HTTPException(status_code=400, detail="Could not auto-detect SMILES column in CSV")

    results = []
    rows = list(df.iterrows())
    chunk_size = 500
    loop = asyncio.get_running_loop()

    for i in range(0, len(rows), chunk_size):
        if await request.is_disconnected():
            logging.info("Client disconnected, aborting batch processing.")
            return {"model_type": model_key, "data": []}

        chunk = rows[i:i + chunk_size]
        chunk_results = await loop.run_in_executor(executor, process_chunk, chunk, smiles_col, model_key, bundle)
        results.extend(chunk_results)

        history_records = []
        for res in chunk_results:
            rec = dict(res)
            rec['smiles'] = rec.get(smiles_col, '')
            rec['Model_Type'] = model_key
            history_records.append(rec)
        save_to_history(history_records, model_type=model_key)

    results = sorted(results, key=lambda x: x.get('Prediction_Probability', 0), reverse=True)
    return {"model_type": model_key, "data": results}


@app.get("/history")
async def get_history(model_type: Optional[str] = Query(None)):
    try:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        c = conn.cursor()
        if model_type:
            key, _ = get_model_bundle(model_type)
            c.execute('SELECT * FROM screening_history WHERE model_type = ? ORDER BY id DESC LIMIT 1000', (key,))
        else:
            c.execute('SELECT * FROM screening_history ORDER BY id DESC LIMIT 1000')
        rows = c.fetchall()
        conn.close()

        data = []
        for r in rows:
            data.append({
                'id': r['id'],
                'Timestamp': r['timestamp'][:19].replace('T', ' '),
                'SMILES': r['smiles'],
                'Model_Type': r['model_type'] if 'model_type' in r.keys() and r['model_type'] else 'antibiotic',
                'Prediction_Probability': r['prediction_probability'],
                'Scientific_Confidence': r['confidence_score'],
                'Drug_Likeness_Pass': r['drug_likeness_pass']
            })
        return {"data": data}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.delete("/history")
async def clear_history(model_type: Optional[str] = Query(None)):
    try:
        conn = sqlite3.connect(DB_PATH)
        c = conn.cursor()
        if model_type:
            key, _ = get_model_bundle(model_type)
            c.execute('DELETE FROM screening_history WHERE model_type = ?', (key,))
        else:
            c.execute('DELETE FROM screening_history')
        conn.commit()
        conn.close()
        return {"message": "History cleared"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.delete("/history/{item_id}")
async def delete_history_item(item_id: int):
    try:
        conn = sqlite3.connect(DB_PATH)
        c = conn.cursor()
        c.execute('DELETE FROM screening_history WHERE id = ?', (item_id,))
        conn.commit()
        conn.close()
        return {"message": "Item deleted"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
