"""Recuperação de blocos em perfis descartáveis do Chromium."""
import tempfile
from playwright.sync_api import expect, sync_playwright
from soma import answer, journal, launch, url


def check(p, game, crash):
    with tempfile.TemporaryDirectory() as profile:
        page = launch(p, profile)
        math = game == 'soma'
        address = url+'experimental/'+game+'.html'
        page.add_init_script("""new MutationObserver(()=>{
          if (!window.began && document.querySelector('#play:not([hidden]),#practice:not([hidden])'))
            window.began=performance.now()
        }).observe(document,{subtree:true,attributes:true,attributeFilter:['hidden']})""")
        page.goto(address)
        page.set_default_timeout(8000)
        page.click('#activate')
        page.click('#startTask' if math else '#tasks button')
        selector = '#eq' if math else '#word'
        page.wait_for_selector(selector)
        question = page.inner_text(selector)
        page.wait_for_timeout(4200)
        duration = page.evaluate('(performance.now()-window.began)/1000')
        if crash:
            # Comando interno do Chromium, sem pagehide ou fechamento normal.
            cdp = page.context.new_cdp_session(page)
            target = cdp.send('Target.getTargetInfo')['targetInfo']['targetId']
            child = cdp.send('Target.attachToTarget', {'targetId':target})
            with page.expect_event('crash'):
                cdp.send('Target.sendMessageToTarget', {
                    **child, 'message':'{"id":1,"method":"Page.crash"}'})
            ctx = page.context
            page.close()
            page = ctx.new_page()
            page.goto(address)
        else:
            page.reload()
        expect(page.locator('#pause')).to_have_text('Retomar')
        assert page.text_content(selector) == question
        page.wait_for_timeout(800)
        if crash:
            page.click('#pause')
            page.wait_for_timeout(450)
            if math:
                page.keyboard.type(answer(page))
            else:
                page.click('#choices button:nth-child(3)')
                page.click('#submit')
            expect(page.locator('#status')).to_contain_text('salva localmente')
        page.click('#end')
        expect(page.locator('#menu')).to_be_visible()
        entries = journal(page)
        records = [e['args'][0] for e in entries if e['action']=='record']
        assert len(records) == int(crash)
        residual = next(e['args'][1] for e in entries if e['action']=='finishBlock')
        evidence = records[0] if crash else residual
        spans = evidence['spansV1']
        recovered = (spans[1]-spans[0])/100
        print(game, 'crash' if crash else 'reload', 'ativo', round(duration,3),
              'recuperado', recovered, 'perda', round(max(0,duration-recovered),3))
        assert duration-.35 <= recovered <= duration+.25
        if crash:
            assert len(spans)==4 and spans[2]-spans[1]>=75
            assert .4 <= evidence['activeSeconds']-recovered <= 1.1
            assert residual['activeSeconds'] < .25
        else:
            assert len(spans)==2
        page.context.close()


if __name__=='__main__':
    with sync_playwright() as p:
        for game in ('soma','treino-silabas'):
            for crash in (False, True):
                check(p,game,crash)
