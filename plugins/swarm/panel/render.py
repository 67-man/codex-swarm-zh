"""Package the verified local Antigravity installation into a self-contained Codex MCP App."""
from pathlib import Path
import hashlib,json,re
root=Path(__file__).resolve().parent
import sys
sys.path.insert(0,str(root))
from zh_cn import translate
src=Path.home()/'.gemini/antigravity/builtin/plugins/swarm/sidecars/swarm_board'
expected=json.loads((root/'compatibility.json').read_text(encoding="utf8"))
def get(name):
    file=src/name
    if file.is_symlink() or file.stat().st_size>600000: raise ValueError("Unsupported board asset")
    item=file.read_bytes()
    if hashlib.sha256(item).hexdigest()!=expected[name]:raise ValueError("Unsupported local version")
    text=item.decode('utf-8-sig')
    return translate(text,name) if name in ('index.html','app.js','hive.js') else text
def change(old,new):
    global html
    assert html.count(old)==1,old
    html=html.replace(old,new)
def js(text,label):
    safe=re.sub('</script',r'<\\/script',text,flags=re.I)
    return '<script data-source="'+label+'">'+safe+'</script>'
html=get('index.html')
html=re.sub(r'^\s*<link[^>]+https://fonts\.[^>]*>', '', html, flags=re.M)
change('<script src="/preload.js"></script>',js((root/'effort.js').read_text(encoding='utf8')+'\n'+(root/'host.js').read_text(encoding='utf8'),'codex-sidecar-host'))
for name in ['styles.css','hive.css']:
    change('<link rel="stylesheet" href="/'+name+'">','<style data-source="'+name+'">'+get(name)+'</style>')
for name in ['gif.js','hive.js','app.js']:
    change('<script src="/'+name+'"></script>',js(get(name),name))
change('</head>',"""<style data-source="codex-only">
#codex-expand{flex:none;width:22px;height:22px}
#codex-person{color:var(--sw-fg);background:var(--sw-card);width:min(88vw,480px);border:1px solid var(--sw-card-border);border-radius:12px;box-shadow:0 8px 44px #0002;padding:16px;font:13px/1.5 var(--sw-font)}
#codex-person::backdrop{background:#0004}
#codex-person header,#codex-person footer{display:flex;align-items:center;gap:8px}
#codex-person small,#codex-history strong{font-size:12px;color:var(--sw-fg-muted)}
#codex-person strong{overflow-wrap:anywhere}
#codex-history{max-height:42vh;overflow:auto;margin:10px 0}
#codex-history>div{white-space:pre-wrap;overflow-wrap:anywhere;padding:8px 0;border-top:1px solid var(--sw-border)}
#codex-person textarea{box-sizing:border-box;width:100%;border:1px solid var(--sw-border);border-radius:8px;color:inherit;background:var(--sw-field);padding:9px;margin:0 0 6px;resize:vertical;font:inherit}
#codex-error{color:var(--sw-error)}
</style></head>""")
change('</span>\n      </div>\n      <div id="swarm-meta"',"""</span>
        <button type="button" id="codex-expand" class="icon-btn" title="打开侧栏" aria-label="打开侧栏"><svg class="icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2H2v4m8 8h4v-4M2 2l5 5m7 7L9 9"/></svg></button>
      </div>
      <div id="swarm-meta" """.rstrip())
change('</body>',"""<dialog id="codex-person" aria-labelledby="codex-name">
<header><strong id="codex-name"></strong><small id="codex-model"></small><span class="spacer"></span><button type="button" id="codex-close" class="icon-btn" aria-label="关闭">✕</button></header>
<section id="codex-history"></section>
<form id="codex-form"><textarea id="codex-body" placeholder="给这位成员发指令" maxlength="8000" rows="2" aria-label="指令"></textarea>
<footer><small id="codex-error" role="status"></small><span class="spacer"></span><button type="submit" class="ghost-btn sm" id="codex-send">发送</button></footer></form>
</dialog></body>""")
assert 'https://fonts.' not in html
assert not re.search(r'<(?:script|link)\b[^>]*(?:href|src)="(?:https?:|/)',html)
for key in ['app.js','hive.js','gif.js','hive.css','styles.css']:
    tag='script' if key.endswith('.js') else 'style'
    asset=html.split('<'+tag+' data-source="'+key+'">',1)[1].split('</'+tag+'>',1)[0]
    assert asset.replace(r'<\/script','</script')==get(key),key
sys.stdout.buffer.write(html.encode('utf8'))
