"""Wikimedia Commons echokardiográfiás képek/videók letöltése (GitHub Actions-ben fut).
Kimenet: web/echo/m/<n>.jpg|mp4 és web/echo/raw.json (metaadatok, licenc, szerző).
Csak szabad licenc (CC0, PD, CC BY, CC BY-SA) kerül be."""
import json, os, re, subprocess, time, html, sys, hashlib
T0 = time.time(); BUDGET = int(os.environ.get('BUDGET_MIN', '45')) * 60
import requests
API = 'https://commons.wikimedia.org/w/api.php'
S = requests.Session(); S.headers['User-Agent'] = 'CardioCase-echo-builder/1.0 (education; github.com/kwgcwzj5j2-del/CardioCase)'
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'web', 'echo')
ROOTS = ['Category:Echocardiography', 'Category:Echocardiograms', 'Category:Transesophageal echocardiography', 'Category:Videos of echocardiography']
OK_LIC = re.compile(r'^(CC0|Public domain|PD|CC BY(-SA)? [0-9.]+|CC BY(-SA)?)', re.I)

def api(**p):
    p.update(format='json', formatversion=2)
    err = None
    for i in range(10):
        try:
            r = S.post(API, data=p, timeout=90)
            if r.status_code == 429:
                time.sleep(int(r.headers.get('Retry-After', '20')) + 5 * i); err = '429'; continue
            r.raise_for_status(); return r.json()
        except Exception as e:
            err = e; time.sleep(5 * (i + 1))
    raise RuntimeError(f'api: {err}')

def members(cat, depth, seen):
    if cat in seen or depth < 0: return []
    seen.add(cat); files = []; cont = {}
    while True:
        d = api(action='query', list='categorymembers', cmtitle=cat, cmlimit=500, cmtype='file|subcat', **cont)
        for m in d.get('query', {}).get('categorymembers', []):
            if m['ns'] == 6: files.append(m['title'])
            elif m['ns'] == 14: files += members(m['title'], depth - 1, seen)
        if 'continue' in d: cont = d['continue']
        else: break
    return files

def strip(s): return html.unescape(re.sub('<[^>]+>', '', s or '')).strip()

def main():
    os.makedirs(os.path.join(OUT, 'm'), exist_ok=True)
    titles = []; seen = set()
    for r in ROOTS: titles += members(r, 1, seen)
    titles = list(dict.fromkeys(titles)); print('files', len(titles))
    meta = []
    for i in range(0, len(titles), 50):
        time.sleep(3)
        d = api(action='query', titles='|'.join(titles[i:i + 50]), prop='imageinfo', iiprop='url|mime|size|extmetadata|derivatives', iiurlwidth=900)
        for p in d['query']['pages']:
            ii = (p.get('imageinfo') or [{}])[0]; em = ii.get('extmetadata', {})
            lic = strip(em.get('LicenseShortName', {}).get('value'))
            meta.append({'title': p['title'], 'mime': ii.get('mime'), 'url': ii.get('url'), 'thumb': ii.get('thumburl'), 'page': ii.get('descriptionurl'),
                         'license': lic, 'artist': strip(em.get('Artist', {}).get('value'))[:200], 'desc': strip(em.get('ImageDescription', {}).get('value'))[:600],
                         'cats': strip(em.get('Categories', {}).get('value'))[:400], 'w': ii.get('width'), 'h': ii.get('height'), 'dur': ii.get('duration'), 'deriv': [d.get('src') for d in (ii.get('derivatives') or []) if 'transcoded' in (d.get('src') or '')][:6]})
    if os.environ.get('MODE') == 'meta':
        json.dump(meta, open(os.path.join(OUT, 'all.json'), 'w'), ensure_ascii=False, indent=0); print('meta saved', len(meta)); return
    pick = set(json.load(open(os.path.join(os.path.dirname(__file__), 'pick.json'))))
    meta = [m for m in meta if m['title'] in pick]
    vids = [m for m in meta if (m['mime'] or '').startswith('video/') or m['mime'] in ('application/ogg', 'image/gif')]
    imgs = [m for m in meta if m['mime'] in ('image/jpeg', 'image/png', 'image/webp')]
    print('videos', len(vids), 'images', len(imgs))
    meta = vids + imgs
    keep = []
    def dl(url):
        for i in range(6):
            r = S.get(url, timeout=120)
            if r.status_code == 429: time.sleep(int(r.headers.get('Retry-After', '20')) + 5 * i); continue
            r.raise_for_status(); time.sleep(1); return r.content
        raise RuntimeError('dl 429')
    rawp = os.path.join(OUT, 'raw.json')
    if os.path.exists(rawp):
        keep = json.load(open(rawp)); done = {k['title'] for k in keep}
    else: done = set()
    for n, m in enumerate(meta):
        if m['title'] in done: continue
        if time.time() - T0 > BUDGET: print('time budget reached', flush=True); break
        if n % 20 == 0:
            print('progress', n, len(keep), flush=True); json.dump(keep, open(rawp, 'w'), ensure_ascii=False, indent=0)
        if not m['url'] or not OK_LIC.match(m['license'] or ''): print('skip lic', m['title'], m['license']); continue
        mime = m['mime'] or ''
        nid = hashlib.md5(m['title'].encode()).hexdigest()[:10]; base = os.path.join(OUT, 'm', f'e{nid}')
        try:
            if mime.startswith('video/') or mime == 'application/ogg' or mime == 'image/gif':
                src = base + '.src'; small = [d for d in m.get('deriv') or [] if '360p' in d or '480p' in d]
                open(src, 'wb').write(dl(small[0] if small else m['url']))
                dst = base + '.mp4'
                subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', src, '-t', '12', '-an', '-vf', "scale='min(640,iw)':-2,fps=25", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', dst], check=True)
                os.remove(src)
                subprocess.run(['ffmpeg', '-y', '-v', 'error', '-ss', '0.5', '-i', dst, '-frames:v', '1', '-vf', 'scale=320:-2', base + '_p.jpg'], check=False)
                m['file'] = f'm/e{nid}.mp4'; m['poster'] = f'm/e{nid}_p.jpg'; m['kind'] = 'video'
            elif mime in ('image/jpeg', 'image/png', 'image/webp'):
                url = m['thumb'] or m['url']
                open(base + '.jpg', 'wb').write(dl(url))
                m['file'] = f'm/e{nid}.jpg'; m['kind'] = 'image'
            else:
                print('skip mime', m['title'], mime); continue
            keep.append(m)
        except Exception as e:
            print('fail', m['title'], e)
    json.dump(keep, open(os.path.join(OUT, 'raw.json'), 'w'), ensure_ascii=False, indent=0)
    print('kept', len(keep))

if __name__ == '__main__':
    main()
