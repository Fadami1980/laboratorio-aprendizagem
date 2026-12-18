"""Desloca apenas a origem temporal da página recuperada, sem mudar o sistema."""
import math as rounding
import tempfile
from playwright.sync_api import expect, sync_playwright
from soma import launch, journal, url


def recover(p, math, shift):
    with tempfile.TemporaryDirectory() as profile:
        page = launch(p, profile)
        if not math:
            page.goto(url+'experimental/treino-silabas.html')
        page.click('#activate')
        page.click('#startTask' if math else '#tasks button')
        page.wait_for_selector('#eq' if math else '#word')
        page.wait_for_timeout(750)
        page.click('#pause')
        expect(page.locator('#pause')).to_have_text('Retomar')
        before = [r for r in journal(page) if r['action']=='checkpoint'][-1]['args'][1]['timing']
        page.add_init_script(f"""Object.defineProperty(performance,'timeOrigin',
            {{value:performance.timeOrigin+({shift})}})""")
        page.reload()
        expect(page.locator('#pause')).to_have_text('Retomar')
        page.wait_for_timeout(800)
        earliest = page.evaluate('performance.now()')
        page.click('#pause')
        expect(page.locator('#pause')).to_have_text('Pausar')
        expect(page.locator('#time' if math else '#elapsed')).to_contain_text('incerto')
        latest = page.evaluate('performance.now()')
        page.wait_for_timeout(3000)
        end_min = page.evaluate('performance.now()')
        page.click('#end')
        end_max = page.evaluate('performance.now()')
        expect(page.locator('#menu')).to_be_visible()
        entries = journal(page)
        assert not any(e['action']=='record' for e in entries)
        after = next(e['args'][1] for e in entries if e['action']=='finishBlock')
        spans = after['spansV1']
        assert spans[:2] == before['spansV1'] and len(spans)==4
        assert after['clockErrorMs'] is None
        delta = spans[3]-spans[2]
        assert rounding.floor((end_min-latest)/10) <= delta <= rounding.ceil((end_max-earliest)/10)
        assert round(after['activeSeconds']*100)==round(before['activeSeconds']*100)+delta
        print('Soma' if math else 'Português',shift,delta/100)
        page.context.close()


if __name__=='__main__':
    with sync_playwright() as p:
        for math in (True,False):
            for shift in (-600000,600000):
                recover(p,math,shift)
