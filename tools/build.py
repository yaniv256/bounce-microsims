"""Build a private reader without writing into the upstream checkout."""
from pathlib import Path
import base64
import html
import json
import re
import shutil
import subprocess
import tempfile
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
BOOK = ROOT / 'textbook'
SITE = ROOT / 'site'
AVATAR = ROOT / 'upstream-avatar'
HOST = """<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>MicroSims with Bounce</title>
<style>body{margin:0}#book{display:block;border:0;width:100%;height:100dvh}</style>
<body><iframe id="book" title="MicroSims textbook" sandbox="allow-scripts"
 allow="microphone 'none'; camera 'none'" referrerpolicy="no-referrer"></iframe>
<script type="module" src="/client/shell.mjs"></script>
<script type="module" src="/client/app.mjs"></script></body></html>"""


def welcome():
    # The book runs in an opaque sandbox. Package local media without CORS.
    avatar = AVATAR
    def data(path, mime):
        return 'data:' + mime + ';base64,' + base64.b64encode((avatar / path).read_bytes()).decode()
    clip = json.loads((avatar / 'demo/clips/hello.json').read_text())
    clip['audio'] = data('demo/clips/hello.mp3', 'audio/mpeg')
    frame = data('frame.html', 'text/html')
    return f'''<style>
#welcome-player:not(.playing) .bp-stage {{display:none}}
@media(prefers-reduced-motion:reduce){{#welcome-player .bp-stage {{display:none}}}}
</style><div id="welcome-player"></div>
<script src="/client/avatar/player.js"></script>
<script>const panel = document.getElementById('welcome-player');
const welcome = BouncePlayer.mount(panel, {{frame:{json.dumps(frame)}}});
const play = panel.querySelector('.bp-play');
new MutationObserver(()=>panel.classList.toggle('playing',play.textContent==='Pause'))
  .observe(play,{{childList:true}});
welcome.setMuted(new URLSearchParams(location.search).get('muted')==='1');
welcome.load({json.dumps(clip).replace('<','&lt;')});</script>'''


def build():
    with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
        stage = Path(tmp)
        for folder in ('docs', 'overrides', 'hooks'):
            shutil.copytree(BOOK / folder, stage / folder)
        config = (BOOK / 'mkdocs.yml').read_text()
        # The upstream footer is shared across routes of different depths.
        config = config.replace('href="license/"', 'href="/content/license/"')
        home = stage / 'docs/index.md'
        home.write_text(home.read_text().replace('(./glossary.md#p5js)', '(./glossary.md#p5js-library)'))
        config = re.sub(r'(?m)^  analytics:\n(?:    .*\n?)+', '', config)
        (stage / 'mkdocs.yml').write_text(config)
        subprocess.run(['zensical', 'build', '--clean'], cwd=stage, check=True)
        content = stage / 'site'
        output = stage / 'reader'
        pages = {}
        for file in content.rglob('*.html'):
            relative = file.relative_to(content)
            path = '/' + quote(relative.as_posix())
            if file.name == 'index.html':
                path = path[:-10]
            source = file.read_text(errors='replace')
            if path == '/chapters/01-what-is-a-microsim/':
                marker = '<div class="admonition mascot-welcome">'
                start = source.index(marker)
                end = source.index('</div>', start)
                source = source[:end] + welcome() + source[end:]
            title = re.search(r'<title>(.*?)</title>', source, re.I | re.S)
            pages[path] = dict(title=html.unescape(title[1]).strip() if title else path,
                               anchors=re.findall(r"""\sid=["']([^"']+)["']""", source))
            host = output / relative
            host.parent.mkdir(parents=True, exist_ok=True)
            host.write_text(HOST)
            # Classic script: opaque frames cannot import same-site ES modules.
            script = '<script src="/client/reader.js"></script>'
            if path == '/sims/bouncing-ball-gravity-lab/main.html':
                script += '<script src="/client/gravity.js"></script>'
            file.write_text(source.replace('</head>', script + '</head>', 1))
        (output / 'pages.json').write_text(json.dumps(pages))
        content.rename(output / 'content')
        shutil.copytree(ROOT / 'client', output / 'client')
        target = output / 'client/avatar'
        target.mkdir()
        for name in ('frame.html', 'manifest.json', 'player.js', 'LICENSE-ART', 'LICENSE-CODE'):
            shutil.copyfile(AVATAR / name, target / name)
        assets = target / 'assets'
        assets.mkdir()
        for sound in (AVATAR / 'assets').glob('*.wav'):
            shutil.copyfile(sound, assets / sound.name)
        shell = (ROOT / 'client/shell.mjs').read_text()
        (output / 'client/reader.js').write_text(shell.split('// Host module')[0] + '\nreader()')
        if SITE.exists():
            raise SystemExit('Move the previous site/ aside before packaging')
        output.rename(SITE)


if __name__ == '__main__':
    build()
