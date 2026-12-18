"""Perfis descartáveis sem acesso à rede externa."""
import tempfile
from playwright.sync_api import expect, sync_playwright
from soma import launch, url, journal, answer

base = url+'experimental/'
game = base+'treino-proposicoes.html'


def practice(p, mobile):
    with tempfile.TemporaryDirectory() as profile:
        page = launch(p,profile,mobile)
        page.set_default_timeout(8000)
        find = page.locator

        def press(selector):
            button = find(selector)
            expect(button).to_be_visible()
            page.wait_for_function("!document.querySelector('main').inert")
            if mobile:
                button.tap()
            else:
                button.press('Enter')

        def records():
            return [e['args'][0] for e in journal(page) if e['action']=='record']

        def saved():
            expect(find('#status')).to_contain_text('salva localmente')

        def fits():
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')

        press('#activate')
        press('#free')
        page.wait_for_selector("#eq")
        page.keyboard.type(answer(page))
        saved()
        page.click('#end')
        expect(find('#menu')).to_be_visible()
        page.goto(base+'treino-silabas.html')
        press('#activate')
        press('#free')
        press('#choices button:nth-child(3)')
        press('#submit')
        saved()
        press('#end')
        before = records()
        assert [e['disciplineId'] for e in before]==['matematica','portugues']
        page.goto(base+'biblioteca.html')
        page.fill('#query','proposicoes')
        expect(find('#count')).to_have_text('Jogos encontrados · 1')
        expect(find('#games strong').first).to_have_text('inativo')
        expect(find('#tree')).to_contain_text('Construção e operadores')
        page.goto(game)
        fits()
        expect(find('#free')).to_be_hidden()
        press('#activate')
        expect(find('#metrics')).to_contain_text('Sem evidências')
        press('#free')
        press('#choices button:first-of-type')
        press('#submit')
        saved()
        expect(find('#feedback')).to_contain_text('Correto')
        press('#end')
        expect(find("#menu")).to_be_visible()
        page.select_option('#target','rl.composta')
        press('#guided')
        fits()
        press('#choices button:has-text("Verdadeiro")')
        press('#submit')
        expect(find('#status')).to_contain_text('Use ¬P')
        assert len(records())==3
        press('#help')
        press('#choices button[aria-label^="¬"]')
        press('#choices button[aria-label^="P"]')
        press('#submit')
        saved()
        expect(find('#feedback')).to_contain_text('Parcial')
        press('#end')
        expect(find('#metrics')).to_contain_text('Com dica · 1')
        page.goto(base+'soma.html')
        page.fill('#immediate','60')
        page.click('#replan')
        expect(find('#task')).to_be_visible()
        page.goto(game)
        press('#tasks button:has-text("Construção e operadores")')
        page.wait_for_selector("#exercise")
        page.wait_for_timeout(650)
        prompt=page.inner_text('#prompt')
        second=page.context.new_page()
        second.goto(game)
        expect(second.locator('#menu')).to_be_visible()
        expect(find('#exercise')).to_be_visible()
        # A segunda aba conhece a sessão, mas não detém a reserva.
        assert second.evaluate('''async()=>{
          const {openExperimentalCore}=await import('/sgpa/persistencia.mjs');
          const core=await openExperimentalCore({gameScope:null});
          const block=core.planning().blocks.at(-1);
          const previous=core.byContent('rl.composta')[0];
          try {
            await core.record({...previous,attemptId:crypto.randomUUID(),sessionId:block.sessionId});
            return false;
          } catch(error) {
            return error.message.includes('Reserva pertence a outra aba');
          } finally { core.close(); }
        }''')
        second.close()
        page.reload()
        expect(find('#pause')).to_have_text('Retomar')
        press('#pause')
        expect(find('#prompt')).to_have_text(prompt)
        page.wait_for_timeout(250)
        press('#end')
        expect(find('#menu')).to_be_visible()
        fits()
        residual=[e for e in journal(page) if e['action']=='finishBlock'][-1]['args'][1]
        assert residual['activeSeconds']>0
        after=records()
        assert after[:2]==before and len(after)==4
        assert after[2]['contentId']=='rl.proposicao' and after[3]['contentId']=='rl.composta'
        assert after[3]['score']==1 and after[3]['helpUsed']
        assert len(set(e['attemptId'] for e in after))==4
        page.goto(base+'treino-silabas.html')
        expect(find('#metrics')).to_contain_text('Parciais 1')
        page.goto(base+'soma.html')
        expect(find('#history')).to_contain_text('Respostas salvas · 1')
        assert records()==after
        page.context.close()
        print('Lógica e alternância OK', 'toque' if mobile else 'teclado')


if __name__=='__main__':
    with sync_playwright() as p:
        for mobile in (False,True):
            practice(p,mobile)
