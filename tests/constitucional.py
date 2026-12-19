"""Alternância local em perfis fictícios. Nenhum acesso externo."""
import tempfile
from playwright.sync_api import sync_playwright, expect
from soma import assets, answer, journal, launch, url

base = url+'experimental/'
game = base+'treino-constitucional.html'
# A página estática é a mesma. O navegador mantém a consulta na URL.
assets[game+"?conteudo=dc.poderes"]=assets[game]


def run(p, mobile):
    with tempfile.TemporaryDirectory() as profile:
        page=launch(p,profile,mobile)
        page.set_default_timeout(10000)
        find=page.locator

        def choose(selector):
            button=find(selector)
            expect(button).to_be_visible()
            expect(button).to_be_enabled()
            page.wait_for_function("!document.querySelector('main')?.inert")
            if mobile:
                button.tap()
            else:
                button.press('Enter')

        def events():
            return [row['args'][0] for row in journal(page) if row['action']=='record']

        def finish():
            expect(find('#status')).to_contain_text('salva localmente')
            choose('#end')
            expect(find('#menu')).to_be_visible()

        choose('#activate')
        choose('#free')
        page.wait_for_selector('#eq')
        page.keyboard.type(answer(page))
        finish()
        for name,selector in [('silabas','#choices button:nth-child(3)'),
                              ('proposicoes','#choices button:first-of-type')]:
            page.goto(base+'treino-'+name+'.html')
            choose('#activate')
            choose('#free')
            choose(selector)
            choose('#submit')
            finish()
        before=events()
        assert [e['disciplineId'] for e in before]==['matematica','portugues','raciocinio_logico']
        page.goto(base+'soma.html')
        page.fill('#immediate','60')
        page.click('#replan')
        expect(find('#budget')).to_contain_text('Saldo semanal')
        page.goto(base+'biblioteca.html')
        page.fill('#query','CONSTITUICAO')
        expect(find('#count')).to_have_text('Jogos encontrados · 1')
        expect(find('#games strong')).to_have_text('inativo')
        expect(find('#tree')).to_contain_text('Relações internacionais')
        expect(find('#suggestion a[href*="treino-constitucional"]')).to_have_count(0)
        page.goto(game)
        expect(find('#activate')).to_be_visible()
        expect(find('#free')).to_be_hidden()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        choose('#activate')
        choose('#free')
        expect(find('#word')).to_contain_text('soberania')
        choose('#submit')
        expect(find('#status')).to_contain_text('Escolha')
        assert events()==before
        choose('#choices button:first-child')
        choose('#submit')
        expect(find('#feedback')).to_contain_text('Correto')
        expect(find('#feedback')).to_contain_text('art. 1º, I')
        finish()
        page.goto(base+'biblioteca.html')
        choose('#suggestion a[href*="conteudo=dc.poderes"]')
        expect(find('#target')).to_have_value('dc.poderes')
        choose('#guided')
        choose('#help')
        choose('#choices button:last-child')
        choose('#submit')
        expect(find('#feedback')).to_contain_text('Incorreto')
        expect(find('#feedback')).to_contain_text('art. 2º')
        finish()
        expect(find('#metrics')).to_contain_text('Retomadas 1')
        expect(find('#metrics')).to_contain_text('Aquisição inicial · 1')
        expect(find('#metrics')).to_contain_text('Retenção sem dica · não avaliado')
        saved=events()
        assert saved[:3]==before and len(saved)==5
        assert saved[3]['score']==1 and saved[4]['score']==0 and saved[4]['helpUsed']
        assert 'errorTags' not in saved[4]
        choose('#tasks button:has-text("Objetivos fundamentais")')
        page.wait_for_selector('#word')
        question=page.inner_text('#word')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.wait_for_timeout(700)
        other=page.context.new_page()
        other.goto(game)
        expect(other.locator('#menu')).to_be_visible()
        expect(find('#exercise')).to_be_visible()
        assert other.evaluate("""async()=>{
          const {openExperimentalCore}=await import('/sgpa/persistencia.mjs');
          const core=await openExperimentalCore({gameScope:null});
          try {
            const {sessionId}=core.planning().blocks.at(-1);
            await core.pauseSession(sessionId);
            return false;
          } catch(e) {return e.message.includes('Reserva pertence a outra aba');}
          finally {core.close();}
        }""")
        other.close()
        page.reload()
        expect(find('#pause')).to_have_text('Retomar')
        choose('#pause')
        expect(find('#word')).to_have_text(question)
        choose('#pause')
        expect(find('#pause')).to_have_text('Retomar')
        choose('#end')
        expect(find('#menu')).to_be_visible()
        residual=next(r['args'][1] for r in journal(page) if r['action']=='finishBlock')
        assert residual['activeSeconds']>0
        for filename in ('soma.html','treino-silabas.html','treino-proposicoes.html','treino-constitucional.html'):
            page.goto(base+filename)
            expect(find('#menu')).to_be_visible()
            assert events()==saved
        page.context.close()
        print('Direito e quatro disciplinas OK', 'toque' if mobile else 'teclado')


if __name__=='__main__':
    with sync_playwright() as p:
        for mobile in (False,True):
            run(p,mobile)
