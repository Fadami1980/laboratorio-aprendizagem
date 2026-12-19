"""Alternância local em perfis fictícios. Nenhum acesso externo."""
import tempfile
from playwright.sync_api import sync_playwright, expect
from soma import assets, answer, journal, launch, url

base = url+'experimental/'
game = base+'treino-informatica.html'
# A página estática é a mesma. O navegador mantém a consulta na URL.
assets[game+"?conteudo=info.acesso"]=assets[game]


def run(p, mobile, after_six=None):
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
                              ('proposicoes','#choices button:first-of-type'),
                              ('constitucional','#choices button:first-of-type')]:
            page.goto(base+'treino-'+name+'.html')
            choose('#activate')
            choose('#free')
            choose(selector)
            choose('#submit')
            finish()
        page.goto(base+'treino-administrativo.html')
        choose('#activate')
        choose('#free')
        choose('button:text-is("Vinculado")')
        choose('#submit')
        finish()
        before=events()
        assert [e['disciplineId'] for e in before]==['matematica','portugues','raciocinio_logico','direito_constitucional','direito_administrativo']
        page.goto(base+'soma.html')
        page.fill('#immediate','120')
        page.click('#replan')
        expect(find('#budget')).to_contain_text('Saldo semanal')
        page.goto(base+'biblioteca.html')
        page.fill('#query','phishing')
        expect(find('#count')).to_have_text('Jogos encontrados · 1')
        expect(find('#games strong')).to_have_text('inativo')
        expect(find('#tree')).to_contain_text('Medidas de proteção')
        expect(find('#suggestion a[href*="treino-informatica"]')).to_have_count(0)
        page.goto(game)
        expect(find('#activate')).to_be_visible()
        expect(find('#free')).to_be_hidden()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        choose('#activate')
        choose('#free')

        def associate(*terms):
            for n,term in enumerate(terms,1):
                field=find('#pair-p'+str(n))
                if mobile:
                    field.tap()
                    page.keyboard.press('Escape')
                    field.select_option(term)
                else:
                    index=field.evaluate('(el,v)=>Array.from(el.options).findIndex(o=>o.value===v)',term)
                    field.press('Home')
                    for _ in range(index):
                        field.press('ArrowDown')
                expect(field).to_have_value(term)

        choose('#submit')
        expect(find('#status')).to_contain_text('Complete')
        associate('sigilo','sigilo','disponibilidade')
        choose('#submit')
        expect(find('#status')).to_contain_text('Use cada')
        assert events()==before
        associate('sigilo','integridade','disponibilidade')
        choose('#submit')
        expect(find('#feedback')).to_contain_text('Correto')
        finish()
        page.goto(base+'biblioteca.html')
        choose('#suggestion a[href*="conteudo=info.acesso"]')
        expect(find('#target')).to_have_value('info.acesso')
        choose('#guided')
        choose('#help')
        associate('permissao','identidade','fatores')
        choose('#submit')
        expect(find('#feedback')).to_contain_text('Parcial · 1/3')
        finish()
        saved=events()
        assert saved[:5]==before and len(saved)==7
        assert [e['result'] for e in saved[5:]]==['correct','partial']
        assert saved[-1]['helpUsed']
        choose('#tasks button:has-text("Medidas de proteção")')
        page.wait_for_selector('#word')
        def clues():
            return sorted(find('#choices label').evaluate_all('(els)=>els.map(e=>e.firstChild.textContent)'))
        question=clues()
        assert len(question)==3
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
        assert clues()==question
        choose('#pause')
        expect(find('#pause')).to_have_text('Retomar')
        choose('#end')
        expect(find('#menu')).to_be_visible()
        residual=next(r['args'][1] for r in journal(page) if r['action']=='finishBlock')
        assert residual['activeSeconds']>0
        for filename in ('soma.html','treino-silabas.html','treino-proposicoes.html','treino-constitucional.html','treino-administrativo.html','treino-informatica.html'):
            page.goto(base+filename)
            expect(find('#menu')).to_be_visible()
            assert events()==saved
        if after_six:
            after_six(page,choose,events,finish)
        page.context.close()
        print('Informática e seis disciplinas OK', 'toque' if mobile else 'teclado')


if __name__=='__main__':
    with sync_playwright() as p:
        for mobile in (False,True):
            run(p,mobile)
