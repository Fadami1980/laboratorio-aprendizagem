"""Integração da Soma em Chromium, com perfil descartável e sem rede externa."""
import json
import shutil
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
url = 'https://sgpa.invalid/'
assets = {url + str(p.relative_to(root)): p.read_bytes()
          for folder in ('experimental', 'sgpa') for p in (root / folder).iterdir()
          if p.suffix in ('.html', '.mjs', '.json')}


def serve(route):
    address = route.request.url
    if address not in assets:
        route.abort()
        return
    mime = 'text/javascript' if address.endswith('.mjs') else 'text/html'
    route.fulfill(content_type=mime, body=assets[address])


def launch(p, profile, mobile=False):
    ctx = p.chromium.launch_persistent_context(
        profile, executable_path=shutil.which('chromium'), service_workers='block',
        viewport=dict(width=360, height=740) if mobile else dict(width=1100, height=800),
        is_mobile=mobile, has_touch=mobile)
    ctx.route('**/*', serve)
    page = ctx.new_page()
    page.goto(url + 'experimental/soma.html')
    return page


def journal(page):
    raw = page.evaluate("""async () => {
      const {openExperimentalCore} = await import('/sgpa/persistencia.mjs');
      const core = await openExperimentalCore();
      const text = await core.exportBackup();
      core.close();
      return text;
    }""")
    return json.loads(json.loads(raw)['payload'])['entries']


def answer(page):
    return str(sum(map(int, page.inner_text('#eq').split('+'))))


def run(p, profile):
    page = launch(p, profile)
    expect(page.locator('#activate')).to_be_visible()
    expect(page.locator('#free')).to_be_hidden()
    expect(page.locator('#metrics')).to_contain_text('Não avaliado')
    expect(page.locator('#reason')).to_contain_text('Ative')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.click('#activate')
    expect(page.locator('#reason')).to_contain_text('primeiras evidências')
    # Forçar 10 + 10 no primeiro sorteio para testar autoenvio de dois dígitos.
    page.evaluate('''() => {
      const random = Math.random;
      let n = 0;
      Math.random = () => {
        if (++n < 121) return 0;
        Math.random = random;
        return 0.99;
      };
    }''')
    page.click('#free')
    expect(page.locator('#mode')).to_have_text('Livre · Soma')
    assert answer(page) == '20'
    page.keyboard.press('1')
    assert page.text_content('#answer') == '1'
    page.keyboard.press('Backspace')
    page.wait_for_timeout(300)
    page.click('#pause')
    expect(page.locator('#pause')).to_have_text('Retomar')
    page.wait_for_timeout(150)
    frozen = page.inner_text('#time')
    page.keyboard.type('11')
    page.wait_for_timeout(400)
    assert page.inner_text('#time') == frozen
    assert not page.text_content('#answer')
    page.click('#pause')
    expect(page.locator('#pause')).to_have_text('Pausar')
    # Interromper apenas a gravação da primeira resposta.
    page.evaluate("""() => {
      const add = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = function() {
        IDBObjectStore.prototype.add = add;
        this.transaction.abort();
      };
    }""")
    page.keyboard.type(answer(page))
    expect(page.locator('#retry')).to_be_visible()
    assert not any(e['action'] == 'record' for e in journal(page))
    page.click('#retry')
    expect(page.locator('#status')).to_have_text('Resposta salva localmente.')
    expect(page.locator('#pause')).to_be_enabled()
    first = journal(page)
    events = [e['args'][0] for e in first if e['action'] == 'record']
    assert len(events) == 1 and events[0]['score'] == 1 and events[0]['activeSeconds'] > 0
    assert next(e for e in first if e['action'] == 'startSession')['args'][1] is None
    page.context.close()

    page = launch(p, profile, True)
    expect(page.locator('#pause')).to_have_text('Retomar')
    expect(page.locator('#stats')).to_have_text('Acertos · 1 de 1')
    page.tap('#pause')
    page.tap('#end')
    page.tap('#guided')
    expect(page.locator('#mode')).to_have_text('Dirigido · Soma')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    assert page.locator('#keys button').first.bounding_box()['height'] >= 48
    expected = answer(page)
    wrong = '1' * len(expected) if expected != '1' * len(expected) else '2' * len(expected)
    for digit in wrong:
        page.get_by_role('button', name=digit, exact=True).tap()
    expect(page.locator('#feedback')).to_have_text('Resposta correta: ' + expected)
    expect(page.locator('#status')).to_have_text('Resposta salva localmente.')
    page.tap('#end')
    expect(page.locator('#history')).to_have_text('Respostas salvas · 2')
    rows = journal(page)
    attempts = [e['args'][0] for e in rows if e['action'] == 'record']
    assert [a['score'] for a in attempts] == [1, 0]
    assert len({a['sessionId'] for a in attempts}) == 2
    assert [e['args'][1] for e in rows if e['action'] == 'startSession'] == [None, 'mat.soma']
    assert sum(e['action'] == 'endSession' for e in rows) == 2
    assert page.evaluate('!localStorage.length && !sessionStorage.length')
    page.reload()
    expect(page.locator('#free')).to_be_visible()
    expect(page.locator('#history')).to_have_text('Respostas salvas · 2')
    expect(page.locator('#metrics dd').nth(0)).to_have_text('50% · 1/2')
    expect(page.locator('#metrics dd').nth(1)).to_have_text('50% · 1/2')
    expect(page.locator('#metrics dd').nth(2)).to_have_text('0 de 121')
    assert attempts[0]['exerciseId'] == attempts[1]['exerciseId']
    expect(page.locator('#metrics dd').nth(4)).to_have_text('1')
    expect(page.locator('#reason')).to_contain_text('erros anteriores')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.context.close()
    print('Soma OK')


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as profile, sync_playwright() as p:
        run(p, profile)
