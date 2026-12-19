"""Mapas após as seis disciplinas anteriores em um perfil descartável."""
from playwright.sync_api import sync_playwright, expect
from informatica import run, assets, base, journal

game=base+'treino-mapas.html'
assets[game+'?conteudo=cartografia.escala']=assets[game]


def maps(page,choose,events,finish):
    find=page.locator
    before=events()
    assert len(set(e['disciplineId'] for e in before))==6
    page.goto(base+'biblioteca.html')
    page.fill('#query','CARTOGRAFIA')
    expect(find('#count')).to_have_text('Jogos encontrados · 1')
    expect(find('#games strong')).to_have_text('inativo')
    expect(find('#tree')).to_contain_text('Escalas cartográficas')
    expect(find('a[href*="treino-mapas"]')).to_have_count(0)
    page.goto(game)
    expect(find('#free')).to_be_hidden()
    choose('#activate')
    choose('#free')

    def graphic():
        svg=find('#map svg')
        expect(svg).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert svg.evaluate("""s=>s.clientWidth>=270 && [...s.querySelectorAll('text')].every(t=>{
            const b=t.getBBox();
            return b.x>=0 && b.y>=0 && b.x+b.width<=300 && b.y+b.height<=180;
        })""")
        return svg

    def pair(a,b):
        for i,answer in enumerate((a,b),1):
            choose(f'#choices fieldset:nth-child({i}) button:text-is("{answer}")')
        choose('#submit')

    assert graphic().locator('circle').evaluate_all("cs=>cs.map(c=>[+c.getAttribute('cx'),+c.getAttribute('cy')])")==[[150,30],[250,90],[150,90]]
    choose('#submit')
    expect(find('#status')).to_contain_text('Responda')
    assert events()==before
    pair('Norte','Leste')
    expect(find('#feedback')).to_contain_text('Correto')
    finish()
    page.goto(base+'biblioteca.html')
    choose('#suggestion a[href*="conteudo=cartografia.escala"]')
    expect(find('#target')).to_have_value('cartografia.escala')
    choose('#guided')
    svg=graphic()
    expect(svg).to_contain_text('1 : 10000')
    assert svg.evaluate("""s=>{
      const l=s.querySelector('line'),r=s.querySelector('rect');
      return (l.x2.baseVal.value-l.x1.baseVal.value)/r.width.baseVal.value===2;
    }""")
    choose('#help')
    pair('100 m','300 m')
    expect(find('#feedback')).to_contain_text('Parcial · 1/2')
    finish()
    saved=events()
    assert saved[:-2]==before and saved[-1]['helpUsed']
    assert [e['score'] for e in saved[-2:]]==[2,1]
    choose('#tasks button:has-text("Legendas e leitura espacial")')
    svg=graphic()
    shapes=svg.locator('path[transform]').evaluate_all("ps=>ps.map(p=>p.getAttribute('d'))")
    assert shapes[:2]==shapes[2:4] and len(set(shapes))==3
    drawing=svg.inner_html()
    page.wait_for_timeout(800)
    other=page.context.new_page()
    other.goto(game)
    expect(other.locator('#menu')).to_be_visible()
    assert other.evaluate("""async()=>{
      const {openExperimentalCore}=await import('/sgpa/persistencia.mjs');
      const core=await openExperimentalCore({gameScope:null});
      try {
        await core.pauseSession(core.planning().blocks.at(-1).sessionId);
        return false;
      } catch(e) {return e.message.includes('Reserva pertence a outra aba');}
      finally {core.close();}
    }""")
    other.close()
    page.reload()
    expect(find('#pause')).to_have_text('Retomar')
    choose('#pause')
    assert graphic().inner_html()==drawing
    choose('#pause')
    choose('#end')
    expect(find('#menu')).to_be_visible()
    assert [r['args'][1] for r in journal(page) if r['action']=='finishBlock'][-1]['activeSeconds']>0
    page.goto(base+'soma.html')
    expect(find('#menu')).to_be_visible()
    assert events()==saved
    print('Sete disciplinas OK',page.viewport_size)


def figures(p):
    from tempfile import TemporaryDirectory
    from soma import launch
    answers=[('Norte','Leste'),('Oeste','Sul'),('Sul','Norte'),
             ('100 m','200 m'),('200 m','600 m'),('500 m','1 500 m'),
             ('Escola','Praça'),('Hospital','Escola'),('Praça','Hospital')]
    with TemporaryDirectory() as folder:
        page=launch(p,folder,True)
        page.goto(game)
        page.tap('#activate')
        page.tap('#free')
        for n,pair in enumerate(answers):
            if n:
                page.tap('#next')
            svg=page.locator('#map svg')
            expect(svg).to_be_visible()
            for width,height in [(740,360),(360,740)]:
                page.set_viewport_size(dict(width=width,height=height))
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                assert svg.evaluate("""s=>{
                  const boxes=[...s.querySelectorAll('text')].map(t=>t.getBBox());
                  return boxes.every((b,i)=>b.x>=0 && b.y>=0 && b.x+b.width<=300 && b.y+b.height<=180
                    && b.height*s.clientWidth/300>=14 && boxes.slice(i+1).every(c=>
                      c.x>=b.x+b.width || b.x>=c.x+c.width || c.y>=b.y+b.height || b.y>=c.y+c.height));
                }"""), (n,width)
            for index,value in enumerate(pair,1):
                page.tap(f'#choices fieldset:nth-child({index}) button:text-is("{value}")')
            page.tap('#submit')
            expect(page.locator('#feedback')).to_contain_text('Correto · 2/2')
        page.tap('#end')
        expect(page.locator('#menu')).to_be_visible()
        assert len({r['args'][0]['exerciseId'] for r in journal(page) if r['action']=='record'})==9
        page.context.close()
        print('Nove figuras em duas orientações OK')


if __name__=='__main__':
    with sync_playwright() as p:
        figures(p)
        for mobile in (False,True):
            run(p,mobile,maps)
