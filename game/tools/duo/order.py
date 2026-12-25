# Moves a room to stand before another one in its floor file; ids stay (saves and ways hang on them).   python3 tools/duo/order.py f2-09 f2-12
import re, sys; sys.argv, a = [sys.argv[0], 'src/both/routes.ts'], sys.argv[1:]
src = open('tools/duo/merge.py').read(); exec(src[src.index('import re'):src.index('new = entries')].replace('src = open(sys.argv[1]).read(); only = sys.argv[2:]', ''))
f = f'src/both/{a[0][:2]}.ts'; t = open(f).read(); e = entries(t); x, y = e[a[0]]; room = t[x:y].rstrip(','); t2 = t[:x] + t[y:].lstrip('\n'); p, _ = entries(t2)[a[1]]; open(f, 'w').write(t2[:p] + room + ',\n' + t2[p:]); print(' '.join(entries(open(f).read())))
