"""PTB-XL valódi EKG-készlet építése a CardioCase-hez.

GitHub Actions-ben fut (ott van internet). Letölti a PTB-XL metaadatait a PhysioNetről,
kiválaszt címkénként néhány jó minőségű, egyértelmű felvételt, és kompakt JSON-ba menti:
  web/ecg/index.json   – lista + metaadatok
  web/ecg/r/<id>.json  – 12 elvezetés, 250 Hz, µV, int16 base64

Forrás: Wagner P. et al. PTB-XL, a large publicly available electrocardiography dataset.
PhysioNet, v1.0.3. Licenc: CC BY 4.0.
"""
import ast, base64, io, json, os, sys, time
from concurrent.futures import ThreadPoolExecutor
import numpy as np, pandas as pd, requests, wfdb
from scipy.signal import medfilt

BASE = 'https://physionet.org/files/ptb-xl/1.0.3/'
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'web', 'ecg')
PER_LABEL = int(os.environ.get('PER_LABEL', '10'))
TARGET = json.load(open(os.path.join(os.path.dirname(__file__), 'labels.json'), encoding='utf-8'))
RHYTHM = {'SR', 'AFIB', 'AFLT', 'STACH', 'SBRAD', 'SARRH', 'SVTAC', 'PSVT', 'PACE', 'BIGU', 'TRIGU', 'SVARR'}
# jelentéktelen kísérő állítások, amelyek nem teszik kétértelművé a fő diagnózist
BENIGN = {'SR', 'NORM', 'NST_', 'LVOLT', 'HVOLT', 'LOWT', 'NT_', 'ABQRS', 'QWAVE', 'TAB_', 'INVT', 'STD_', 'STE_', 'LPR', 'PRC(S)'}
S = requests.Session(); S.headers['User-Agent'] = 'CardioCase-builder'

def get(url, tries=5):
    for i in range(tries):
        try:
            r = S.get(url, timeout=60); r.raise_for_status(); return r.content
        except Exception as e:
            if i == tries - 1: raise
            time.sleep(2 * (i + 1))

def main():
    db = pd.read_csv(io.BytesIO(get(BASE + 'ptbxl_database.csv')), index_col='ecg_id')
    scp = pd.read_csv(io.BytesIO(get(BASE + 'scp_statements.csv')), index_col=0)
    desc = {k: str(v) for k, v in scp['description'].items()}
    db['codes'] = db.scp_codes.apply(ast.literal_eval)
    clean = lambda v: not (isinstance(v, str) and v.strip())
    good = db[db.baseline_drift.apply(clean) & db.static_noise.apply(clean) & db.burst_noise.apply(clean) & db.electrodes_problems.apply(clean)]
    print('records', len(db), 'clean', len(good))

    def label_of(row):
        c = row.codes
        if any(k not in TARGET and k not in BENIGN and k not in RHYTHM and v >= 50 for k, v in c.items()): return None
        labs = {k for k, v in c.items() if k in TARGET and k != 'NORM' and (k in RHYTHM or v >= 50)}
        labs.discard('SR')
        if not labs:
            return 'NORM' if c.get('NORM', 0) >= 80 and set(c) <= {'NORM', 'SR'} else None
        if len(labs) != 1: return None
        lab = labs.pop()
        if lab != 'PACE' and isinstance(row.pacemaker, str) and row.pacemaker.strip(): return None
        if lab not in RHYTHM and c.get(lab, 0) < 80: return None
        return lab

    good = good.assign(label=good.apply(label_of, axis=1)).dropna(subset=['label'])
    good = good.assign(pri=(good.validated_by_human.astype(int) * 2 + good.strat_fold.isin([9, 10]).astype(int)))
    pick = []
    for lab in TARGET:
        sub = good[good.label == lab].sort_values(['pri', 'ecg_id'], ascending=[False, True])
        sub = sub.drop_duplicates('patient_id').head(PER_LABEL)
        print(f'{lab:8s} {len(good[good.label == lab]):5d} -> {len(sub)}')
        pick += list(sub.index)

    os.makedirs(os.path.join(OUT, 'r'), exist_ok=True)

    def fetch(eid):
        row = db.loc[eid]; fn = row.filename_hr
        dst = os.path.join(OUT, 'r', f'{eid}.json')
        if os.path.exists(dst): return eid
        tmp = f'/tmp/ptb/{eid}'; os.makedirs(tmp, exist_ok=True)
        for ext in ('.hea', '.dat'):
            open(os.path.join(tmp, 'x' + ext), 'wb').write(get(BASE + fn + ext))
        h = open(os.path.join(tmp, 'x.hea')).read().replace(os.path.basename(fn), 'x')
        open(os.path.join(tmp, 'x.hea'), 'w').write(h)
        rec = wfdb.rdrecord(os.path.join(tmp, 'x'))
        sig = rec.p_signal  # mV, 500 Hz, (5000, 12)
        names = [n.upper() for n in rec.sig_name]
        order = ['I', 'II', 'III', 'AVR', 'AVL', 'AVF', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6']
        sig = sig[:, [names.index(n) for n in order]]
        sig = np.nan_to_num(sig)
        out = []
        for i in range(12):
            x = sig[:, i]
            base = medfilt(medfilt(x, 101), 301)  # 200 ms + 600 ms mediánszűrő: alapvonal-vándorlás eltávolítása
            y = x - base
            y = y[: len(y) // 2 * 2].reshape(-1, 2).mean(1)  # 500 -> 250 Hz
            out.append(np.clip(np.round(y * 1000), -32000, 32000).astype('<i2'))
        arr = np.stack(out)
        json.dump({'fs': 250, 'n': int(arr.shape[1]), 'leads': order, 'data': base64.b64encode(arr.tobytes()).decode()}, open(dst, 'w'))
        return eid

    with ThreadPoolExecutor(8) as ex:
        done = list(ex.map(fetch, pick))
    axis_hu = {'MID': 'normál', 'LAD': 'bal tengely', 'ALAD': 'kifejezett bal tengely', 'RAD': 'jobb tengely', 'ARAD': 'kifejezett jobb tengely', 'AXR': 'jobb felé forduló', 'AXL': 'bal felé forduló', 'SAG': 'sagittalis'}
    idx = []
    for eid in done:
        row = db.loc[eid]
        age = int(row.age) if not np.isnan(row.age) else None
        idx.append({
            'id': int(eid), 'label': row.label if eid in good.index else None,
            'age': ('90+' if age and age >= 90 else age), 'sex': 'nő' if row.sex == 1 else 'férfi',
            'codes': {k: int(v) for k, v in row.codes.items()},
            'axis': axis_hu.get(str(row.heart_axis), None),
            'report': str(row.report).strip(),
        })
    for it in idx: it['label'] = good.loc[it['id'], 'label']
    used = {k for it in idx for k in it['codes']}
    json.dump({'source': 'PTB-XL v1.0.3 (Wagner et al., PhysioNet), CC BY 4.0', 'built': time.strftime('%Y-%m-%d'),
               'desc': {k: desc.get(k, k) for k in used}, 'items': idx},
              open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    print('saved', len(idx))

if __name__ == '__main__':
    main()
