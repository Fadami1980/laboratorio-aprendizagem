"""Alternância local em perfis fictícios. Nenhum acesso externo."""
import tempfile
from playwright.sync_api import sync_playwright, expect
from soma import assets, answer, journal, launch, url

base = url+'experimental/'
game = base+'treino-administrativo.html'
# A página estática é a mesma. O navegador mantém a consulta na URL.
assets[game+"?conteudo=da.combinacao"]=assets[game]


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
                              ('proposicoes','#choices button:first-of-type'),
                              ('constitucional','#choices button:first-of-type')]:
            page.goto(base+'treino-'+name+'.html')
            choose('#activate')
            choose('#free')
            choose(selector)
            choose('#submit')
            finish()
        before=events()
        assert [e['disciplineId'] for e in before]==['matematica','portugues','raciocinio_logico','direito_constitucional']
        page.goto(base+'soma.html')
        page.fill('#immediate','90')
        page.click('#replan')
        expect(find('#budget')).to_contain_text('Saldo semanal')
        page.goto(base+'biblioteca.html')
        page.fill('#query','ATOS ADMINISTRATIVOS')
        expect(find('#count')).to_have_text('Jogos encontrados · 1')
        expect(find('#games strong')).to_have_text('inativo')
        expect(find('#tree')).to_contain_text('Critérios combinados')
        expect(find('#suggestion a[href*="treino-administrativo"]')).to_have_count(0)
        page.goto(game)
        expect(find('#activate')).to_be_visible()
        expect(find('#free')).to_be_hidden()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        choose('#activate')
        choose('#free')
        expect(find('#word')).to_contain_text('única decisão')
        choose('#submit')
        expect(find('#status')).to_contain_text('Selecione')
        assert events()==before
        choose('button:text-is("Vinculado")')
        choose('#submit')
        expect(find('#feedback')).to_contain_text('Correto')
        finish()
        page.goto(base+'biblioteca.html')
        choose('#suggestion a[href*="conteudo=da.combinacao"]')
        expect(find('#target')).to_have_value('da.combinacao')
        choose('#guided')
        choose('#help')
        choose('button:text-is("Vinculado")')
        choose('#submit')
        expect(find('#status')).to_contain_text('Selecione')
        assert len(events())==5
        choose('button:text-is("Geral")')
        choose('#submit')
        expect(find('#feedback')).to_contain_text('Parcial · 1/2')
        expect(find('#feedback')).to_contain_text('Individual')
        finish()
        page.select_option('#target','da.formacao')
        choose('#guided')
        choose('button:text-is("Complexo")')
        choose('#submit')
        expect(find('#feedback')).to_contain_text('Incorreto')
        finish()
        expect(find('#metrics')).to_contain_text('Retomadas 1')
        expect(find('#metrics')).to_contain_text('Aquisição inicial · 1')
        expect(find('#metrics')).to_contain_text('Retenção sem dica · não avaliado')
        saved=events()
        assert saved[:4]==before and len(saved)==7
        assert [e['result'] for e in saved[4:]]==['correct','partial','incorrect']
        assert saved[5]['errorTags']==['da.alcance'] and saved[5]['helpUsed']
        assert saved[6]['errorTags']==['da.formacao']
        choose('#tasks button:has-text("Destinatários")')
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
        for filename in ('soma.html','treino-silabas.html','treino-proposicoes.html','treino-constitucional.html','treino-administrativo.html'):
            page.goto(base+filename)
            expect(find('#menu')).to_be_visible()
            assert events()==saved
        page.context.close()
        print('Direito Administrativo e cinco disciplinas OK', 'toque' if mobile else 'teclado')


if __name__=='__main__':
    with sync_playwright() as p:
        for mobile in (False,True):
            run(p,mobile)
