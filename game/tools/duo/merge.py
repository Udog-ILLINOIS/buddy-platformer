# Puts reworked rooms (src/both/new/x.ts) in place of the old ones with the same id, and their written-down ways into routes.ts.   python3 tools/duo/merge.py src/both/new/b.ts
import re, sys, json
src = open(sys.argv[1]).read(); only = sys.argv[2:]
def entries(s):   # id -> (start, end) of comment lines + the whole L(...) or {...} entry
    out = {}
    for m in re.finditer(r'^  L\("(f\d-\d\d)"', s, re.M):
        i = s.index('(', m.start()); d = 0; q = False; j = i
        while True:
            c = s[j]
            if c == '"': q = not q
            elif not q and c in '([{': d += 1
            elif not q and c in ')]}':
                d -= 1
                if d == 0: break
            j += 1
        e = j + 1
        if s[e] == ',': e += 1
        a = m.start()
        while True:
            p = s.rfind('\n', 0, a - 1) + 1
            if s[p:a].startswith('  //'): a = p
            else: break
        out[m.group(1)] = (a, e)
    return out
new = entries(src); n = 0
for id, (a, e) in new.items():
    if only and id not in only: continue
    f = f"src/both/{id[:2]}.ts"; t = open(f).read(); x, y = entries(t)[id]; body = re.sub(r'(L\("[^"]+", "[^"]+"), \d, ', r'\1, ', src[a:e]); body = body if body.endswith(',') else body + ','
    body = re.sub(r'By hand:', 'Way:', body); open(f, 'w').write(t[:x] + body + t[y:]); n += 1
r = open("src/both/routes.ts").read()
for name in ("ROUTES", "STARS"):
    g = lambda s: dict(re.findall(r'"(f\d-\d\d)": "([^"]*)"', re.search(name + r'[^{]*\{(.*?)\}', s, re.S).group(1))) if re.search(name + r'[^{]*\{', s) else {}
    old, add = g(r), g(src)
    for id in new:
        if (not only or id in only) and id in add: old[id] = add[id]   # a room without a new way keeps the old one; ways.ts says so if that no longer arrives
    r = re.sub(r'(export const ' + name + r'[^{]*\{).*?\}', lambda m: m.group(1) + '\n' + ''.join(f'  "{k}": "{old[k]}",\n' for k in sorted(old)) + '}', r, flags=re.S)
open("src/both/routes.ts", 'w').write(r); print(n, "rooms put in")
