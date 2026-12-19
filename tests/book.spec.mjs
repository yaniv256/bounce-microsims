import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const lesson = '/sims/bouncing-ball-gravity-lab/'
const chapter = '/chapters/01-what-is-a-microsim/'
test('direct links enter the sandboxed reader', () => {
  assert.match(readFileSync('site/content/index.html','utf8'),/glossary\/#p5js-library"/)
  assert.match(readFileSync('site/content/glossary/index.html','utf8'),/id="p5js-library"/)
  for(const route of [chapter,lesson]){
    assert.match(readFileSync('site/content'+route+'index.html','utf8'),/href="\/content\/license\/"/)
  }
  for (const path of [chapter+'index.html', lesson+'main.html']) {
    assert.match(readFileSync('site'+path,'utf8'), /sandbox="allow-scripts"/)
  }
})

test('one host survives lesson, fullscreen and Back', async t => {
  const {chromium} = await import('playwright')
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH})
  t.after(() => browser.close())
  const page = await browser.newPage()
  const analytics = []
  page.on('request', r => { if (/google-analytics|googletagmanager/.test(r.url())) analytics.push(r.url()) })
  await page.goto('http://127.0.0.1:8765'+chapter, {waitUntil:'domcontentloaded'})
  await page.waitForFunction(() => document.querySelector('#book')?.src)
  assert.equal(await page.evaluate(async path => {
    const shell = await import('/client/shell.mjs')
    window.visits = []
    shell.subscribe(({page,lab}) => {
      visits.push(page.url)
      window.activeLab = lab
    })
    return !shell.navigate('https://example.org/') && shell.navigate(path)
  }, lesson), true)
  await page.waitForFunction(() => !!window.activeLab)
  await page.evaluate(async () => {
    window.retired = activeLab
    await activeLab.act('gravity',{value:1.6})
  })
  await page.frameLocator('#book').getByText('Run the Bouncing Ball Gravity Lab MicroSim Fullscreen').click()
  await page.waitForURL('**/main.html',{waitUntil:'commit'})
  await page.waitForFunction(() => window.activeLab && activeLab !== retired)
  await assert.rejects(page.evaluate(() => retired.act('drop')),/Detached lab/)
  assert.equal(await page.evaluate(() => activeLab.read().gravity),1.6)
  for(const [width,height] of [[1280,800],[390,844]]){
    await page.setViewportSize({width,height})
    await page.waitForFunction(()=>{
      const book=document.querySelector('#book').getBoundingClientRect()
      const tutor=document.querySelector('aside').getBoundingClientRect()
      return book.right<=tutor.left || book.bottom<=tutor.top+1
    },null,{timeout:2000})
  }
  await page.goBack({waitUntil:'commit'})
  await page.waitForFunction(path => visits.at(-1) === path && !!window.activeLab,lesson)
  assert.equal(await page.evaluate(() => activeLab.read().running),false)
  assert.equal(await page.locator('#book').count(),1)
  assert.deepEqual(analytics,[])
})

test('keyboard learner can change gravity, drop once and read the result',async t=>{
  const {chromium}=await import('playwright')
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:390,height:844}})
  page.setDefaultTimeout(6000)
  await page.goto('http://127.0.0.1:8765'+lesson+'main.html',{waitUntil:'domcontentloaded'})
  const book=page.frameLocator('#book')
  await book.getByRole('checkbox').press('Space')
  await book.getByRole('slider',{name:'Gravity'}).press('End')
  await book.getByRole('button',{name:'Drop Again'}).press('Enter')
  await page.getByText(/19 impacts.*184 px/).waitFor()
  await page.locator('#fold').press('Enter')
  assert.equal(await page.locator('#fold').getAttribute('aria-expanded'),'false')
})
