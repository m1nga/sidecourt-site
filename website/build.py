import argparse, hashlib, json, os, pathlib, shutil, urllib.request, zipfile, plistlib
from release_assets import fetch_asset
from public_pages import llms_text, publish_site_pages, read_config, sitemap_xml
parser=argparse.ArgumentParser()
parser.add_argument('--source-root',type=pathlib.Path)
args=parser.parse_args()
root=pathlib.Path(__file__).resolve().parent
out=root.parent/'_site'
if out.exists(): shutil.rmtree(out)
(out/'drops/cleanpause').mkdir(parents=True)
(out/'cleanpause').mkdir(parents=True)
html=(root/'cleanpause.html').read_text()
assert 'hero-download-windows' in html and 'download-app' in html
assert 'chatgpt' not in html.lower() and 'github' not in html.lower()
(out/'cleanpause/index.html').write_text(html)
drop_html = (root/'drop.html').read_text()
assert 'https://sidecourt.space/drops/cleanpause/' in drop_html
assert 'file:' not in drop_html
(out/'drops/cleanpause/index.html').write_text(drop_html)
(out/'drops/earbrief').mkdir(parents=True)
earbrief_html = (root/'earbrief-drop.html').read_text()
assert 'https://sidecourt.space/drops/earbrief/' in earbrief_html and 'earbrief' in earbrief_html
assert 'file:' not in earbrief_html
(out/'drops/earbrief/index.html').write_text(earbrief_html)
drops_html = (root/'drops.html').read_text()
assert 'https://sidecourt.space/drops/' in drops_html
assert 'file:' not in drops_html
(out/'drops/index.html').write_text(drops_html)
shutil.copytree(root/'origin-assets',out/'origin-assets')
(out/'index.html').write_text('<!doctype html><html lang="en"><meta charset="utf-8"><title>SideCourt</title><meta http-equiv="refresh" content="0;url=./drops/cleanpause/"><link rel="canonical" href="https://sidecourt.space/drops/cleanpause/"><script>location.replace(new URL("./drops/cleanpause/",location.href).href)</script><a href="./drops/cleanpause/">Discover CleanPause on SideCourt</a></html>')
(out/'404.html').write_text('<!doctype html><html lang="en"><meta charset="utf-8"><title>Not found</title><h1>Not found</h1></html>')
(out/'.nojekyll').touch()
(out/'robots.txt').write_text(
 'User-agent: *\n'
 'Allow: /cleanpause/\n'
 'Allow: /drops/\n'
 'Disallow: /downloads/\n'
 'Sitemap: https://sidecourt.space/sitemap.xml\n'
)
sitemap = '''<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://sidecourt.space/cleanpause/</loc></url>
  <url><loc>https://sidecourt.space/drops/</loc></url>
  <url><loc>https://sidecourt.space/drops/cleanpause/</loc></url>
  <url><loc>https://sidecourt.space/drops/earbrief/</loc></url>
</urlset>
'''
(out/'sitemap.xml').write_text(sitemap)
assert '/downloads/' not in sitemap
assets = json.loads((root/'assets.json').read_text())
updates = {}
for a in assets:
 dest=out/a['destination'];dest.parent.mkdir(parents=True,exist_ok=True)
 if args.source_root: shutil.copyfile(args.source_root/a['source'],dest)
 else:
  fetch_asset(a, dest)
 assert dest.stat().st_size==a['size'],a['destination']
 assert hashlib.sha256(dest.read_bytes()).hexdigest()==a['sha256'],a['destination']
 if dest.suffix=='.zip':
  with zipfile.ZipFile(dest) as archive: assert archive.testzip() is None
 if 'platform' in a:
  assert a['platform'] in ['mac','windows']
  expected_name = ('CleanPause-' + a['version'] + '.zip') if a['platform'] == 'mac' else ('CleanPause-Windows-' + a['version'] + '-x64.zip')
  assert dest.name == expected_name
  assert a['destination'] in html
  if a['platform'] == 'mac':
   with zipfile.ZipFile(dest) as archive:
    info = plistlib.loads(archive.read('CleanPause.app/Contents/Info.plist'))
    assert info['CFBundleShortVersionString'] == a['version']
  assert a['platform'] not in updates
  updates[a['platform']] = {'version': a['version'], 'download_url': 'https://sidecourt.space/' + a['destination']}
 print('Verified',a['destination'],a['size'],flush=True)
assert set(updates) == {'mac', 'windows'}
manifest = json.dumps(updates, indent=2) + '\n'
# Existing installed versions depend on this endpoint. Keep it byte-identical.
(out/'drops/cleanpause/updates.json').write_text(manifest)
(out/'cleanpause/updates.json').write_text(manifest)
print('Verified packages and update manifest published together.')

# One production application at the canonical domain root.
platform = root / 'platform-preview'
for asset in platform.iterdir():
 if asset.name == 'admin.html': continue
 target = out / asset.name
 if asset.is_dir(): shutil.copytree(asset, target, dirs_exist_ok=True)
 else: shutil.copy2(asset, target)
(out / 'admin').mkdir(exist_ok=True)
shutil.copyfile(root / 'admin.html', out / 'admin/index.html')

def redirect_page(destination, preserve_hash=False):
 import html
 target = json.dumps(destination)
 href = html.escape(destination, quote=True)
 script = 'location.replace(' + target + ('+location.search+location.hash' if preserve_hash else '') + ')'
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SideCourt</title><link rel="icon" href="/favicon.svg"><link rel="canonical" href="https://sidecourt.space'+href+'"><meta http-equiv="refresh" content="0;url='+href+'"></head><body><script>'+script+'</script><a href="'+href+'">Continue to SideCourt</a></body></html>'

# Retire historic displays, while installed CleanPause clients retain update endpoints.
(out / 'platform-preview').mkdir(exist_ok=True)
(out / 'platform-preview/index.html').write_text(redirect_page('/', True))
# /drops and /guide are real pages of the application now; only the CleanPause slug still redirects.
(out / 'drops/cleanpause/index.html').write_text(redirect_page('/work/SC2GM4W/'))
(out / 'robots.txt').write_text('User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /platform-preview/\nDisallow: /downloads/\nSitemap: https://sidecourt.space/sitemap.xml\n')
print('Canonical SideCourt application published; historic displays redirected.')

# Every published work and public author gets its own folder with the work's title, description, canonical address
# (with the trailing slash Pages serves) and Open Graph tags, so a link opens with 200 and previews correctly even when
# it was published after the previous deploy (publishing, take-downs and discovery changes trigger this build).
# Pages the committed overlay or an earlier build had for works that are no longer listed are checked one by one:
# still public by link -> noindex page; gone -> neutral placeholder. The list is the public read the website itself
# performs, with the publishable key it ships. If that read fails the deploy still goes out with the committed pages.
# Twin of the source repository's scripts/public-page-html.mjs (same output for the same data).
from tools_pages import inject_home_tools, publish_tools
application = inject_home_tools((platform / 'index.html').read_text(encoding='utf-8'))
(out/'index.html').write_text(application)
try:
 config = read_config(platform / 'config.js')
except Exception as error:
 print('WARNING: config.js was not read (' + type(error).__name__ + '); public pages keep the committed copies.', flush=True)
 config = {}
public = publish_site_pages(out, application, config, warn=lambda message: print('WARNING: ' + message, flush=True))
static_urls = ['https://sidecourt.space/', 'https://sidecourt.space/discovery/', 'https://sidecourt.space/cleanpause/', 'https://sidecourt.space/drops/daycup/', 'https://sidecourt.space/drops/earbrief/', 'https://sidecourt.space/connect-ai/']
(out / 'sitemap.xml').write_text(sitemap_xml(static_urls + public['sitemap']))
states = [entry['state'] for entry in public['manifest']['works']]
print('Public pages:', states.count('listed'), 'listed,', states.count('unlisted'), 'link-only,', states.count('limited'), 'limited,', states.count('withdrawn'), 'withdrawn works;', len(public['manifest']['people']), 'people; sitemap lists', len(dict.fromkeys(static_urls + public['sitemap'])), 'addresses.' + ('' if public['manifest']['complete'] else ' (public list NOT read; committed pages kept)'))

# Daycup: a static, offline coffee companion published under /drops/daycup/ (landing page, app, downloads).
daycup = root / 'daycup'
assert (daycup / 'index.html').is_file() and (daycup / 'app' / 'index.html').is_file() and (daycup / 'app' / 'sw.js').is_file()
shutil.copytree(daycup, out / 'drops' / 'daycup', dirs_exist_ok=True)
assert 'file:' not in (out / 'drops/daycup/index.html').read_text()
print('Daycup published at /drops/daycup/ with', sum(1 for _ in (out / 'drops/daycup/app').iterdir()), 'app files.')

# Public proof of website ownership for Ming's Google brand verification.
verification = json.loads((root / 'site-verification.json').read_text())['google_site_verification']
assert all(c.isalnum() or c in '-_' for c in verification)
tag = '<meta name="google-site-verification" content="' + verification + '">'
for relative in ['index.html', 'drops/index.html', 'drops/cleanpause/index.html', 'cleanpause/index.html', 'platform-preview/index.html']:
 target = out / relative
 document = target.read_text()
 if 'name="google-site-verification"' not in document:
  assert '<title>' in document, relative
  target.write_text(document.replace('<title>', tag + '<title>', 1))
print('Google website ownership metadata included.')

# IndexNow domain proof comes from the repository secret, not public source.
# URL notification is an explicit release action; this adds no background submitter.
from seo import publish_indexnow_key
if publish_indexnow_key(out, os.environ.get('INDEXNOW_KEY', '')):
 print('IndexNow website ownership file included.')

# Structured data (schema.org JSON-LD) and a plain-text site guide for search engines and AI answer engines.
# Head-only additions: no visible markup, styles or scripts of any page change.
from seo import inject_json_ld, ORGANIZATION, SOFTWARE
for relative, data in [('index.html', ORGANIZATION), ('cleanpause/index.html', SOFTWARE['cleanpause']), ('drops/daycup/index.html', SOFTWARE['daycup']), ('drops/earbrief/index.html', SOFTWARE['earbrief'])]:
 target = out / relative
 target.write_text(inject_json_ld(target.read_text(), data))
# Listed works are added by name and address only (the makers' descriptions stay on their pages).
(out / 'llms.txt').write_text(llms_text((root / 'llms.txt').read_text(encoding='utf-8'), public['llms']), encoding='utf-8')
print('Structured data added to', 4, 'pages; llms.txt published.')

# Owned product and skill entry points share the canonical SideCourt domain.
tool_urls=publish_tools(root,out)
from redbot_assets import ensure_redbot_runtime
ensure_redbot_runtime(root,out)
from xml.etree import ElementTree as ET
existing=[node.text for node in ET.fromstring((out/'sitemap.xml').read_text()).iter('{http://www.sitemaps.org/schemas/sitemap/0.9}loc')]
(out/'sitemap.xml').write_text(sitemap_xml(existing+tool_urls))
(out/'llms.txt').write_text((out/'llms.txt').read_text()+'\n## Tools and skills by Ming\n'+''.join('- '+x['name']+': https://sidecourt.space'+x['url']+' — '+x['description']+'\n' for x in __import__('json').loads((root/'tools/catalog.json').read_text())['items']))

# Discovery directory migration: preserve query/hash, leave all product children untouched.
(out/'drops/index.html').write_text(redirect_page('/discovery/', True))

# BreakingGap: the approved interactive product page, hosted on the canonical SideCourt domain.
breakinggap = root / 'breakinggap'
breakinggap_html = (breakinggap / 'index.html').read_text(encoding='utf-8')
assert 'https://sidecourt.space/drops/breakinggap/' in breakinggap_html
assert 'file:///' not in breakinggap_html and '/Users/' not in breakinggap_html
shutil.copytree(breakinggap, out / 'drops' / 'breakinggap', dirs_exist_ok=True)
existing=[node.text for node in ET.fromstring((out/'sitemap.xml').read_text()).iter('{http://www.sitemaps.org/schemas/sitemap/0.9}loc')]
(out/'sitemap.xml').write_text(sitemap_xml(existing+['https://sidecourt.space/drops/breakinggap/']))
print('BreakingGap published at /drops/breakinggap/.')

# Shared search metadata is applied after all product overlays.
from seo import finish_search_metadata
finish_search_metadata(out)

# CleanPause test builds: a link-only page for invited testers. It is not in the sitemap and carries noindex.
# Its packages are assets.json entries without 'platform', so the update feed of installed copies is untouched.
import re
test_html = (root / 'cleanpause-test.html').read_text(encoding='utf-8')
assert 'name="robots" content="noindex' in test_html and 'file:' not in test_html and '__' not in test_html
test_links = re.findall(r'href="/(downloads/[^"]+)"', test_html)
assert test_links, 'test page has no downloads'
for link in test_links:
 entry = [a for a in assets if a['destination'] == link]
 assert len(entry) == 1 and 'platform' not in entry[0], link
 assert entry[0]['sha256'] in test_html, link
(out / 'cleanpause/test').mkdir(parents=True, exist_ok=True)
(out / 'cleanpause/test/index.html').write_text(test_html, encoding='utf-8')
print('CleanPause test page published at /cleanpause/test/ with', len(test_links), 'downloads.')
