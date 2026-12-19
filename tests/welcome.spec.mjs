import test from 'node:test'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'

test('static welcome plays without room, pauses and remembers mute',async t=>{
 const browser=await chromium.launch()
 t.after(()=>browser.close())
 const page=await browser.newPage({reducedMotion:'reduce'})
 page.setDefaultTimeout(4000)
 const api=[]
 page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/'))api.push(r.url())})
 const url='http://127.0.0.1:8765/chapters/01-what-is-a-microsim/'
 await page.goto(url,{waitUntil:'domcontentloaded'})
 const book=page.frameLocator('#book')
 await book.locator('.bp-play').waitFor()
 assert.equal(await book.locator('.bp-stage').isVisible(),false)
 await book.locator('.bp-play').click()
 await book.locator('.bp-cap .on').first().waitFor()
 await book.locator('.bp-play').click()
 await book.locator('.bp-mute').click()
 await page.waitForFunction(()=>localStorage.getItem('bounce-muted')==='true')
 await page.reload({waitUntil:'domcontentloaded'})
 await book.getByRole('button',{name:'Unmute'}).waitFor()
 assert.deepEqual(api,[])
})
