import {copyFileSync,readFileSync,writeFileSync} from 'node:fs'
const file='site/content/sims/bouncing-ball-gravity-lab/main.html'
const html=readFileSync(file,'utf8')
const cdn='https://cdn.jsdelivr.net/npm/p5@2.3.2/lib/p5.js'
if(!html.includes(cdn))throw Error('Unexpected sketch dependency')
copyFileSync('node_modules/p5/lib/p5.min.js','site/client/p5.js')
writeFileSync(file,html.replace(cdn,'/client/p5.js'))
