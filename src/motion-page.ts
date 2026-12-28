import { frames, inputs, type Scene } from './motion-scene.ts'

const escape = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

export function previewPage(
  scene: Scene,
  proof?: { runtime: string; inputChanges: { changedPixels: number }[] },
) {
  const tiles = (proof ? ['idle', 'quarter', 'midpoint', 'late', 'active'] : ['idle', 'active']).map(
    (name, i) => {
      const path = proof ? 'renders/' + name + '.png' : 'motion/' + name + '.svg'
      const labels = proof ? ['Idle', '25%', '50%', '75%', 'Active'] : ['Idle', 'Active']
      return `<figure><a href="${path}"><img alt="${labels[i]}" src="${path}"></a><figcaption>${labels[i]}</figcaption></figure>`
    },
  )
  const rows = inputs(scene).map(
    (name, index) => `<li><bdi>${escape(name)}</bdi>
    ${proof ? '<span>' + proof.inputChanges[index].changedPixels.toLocaleString('en-US') + ' pixels changed</span>' : '<span>Unverified</span>'}</li>`,
  )
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src file: 'self'; style-src 'unsafe-inline'">
<title>Forma · Motion</title>
<style>
*{box-sizing:border-box} body{max-width:1180px;margin:auto;padding:42px;background:#f7f7f9;color:#212330;font:15px/1.55 system-ui,sans-serif}
h1{margin:0;font-size:30px;letter-spacing:-.03em;overflow-wrap:anywhere}
p,span{color:#565d71}main{display:grid;grid-template-columns:repeat(${tiles.length},1fr);gap:14px;margin-block:38px}
figure{margin:0;text-align:center}img{width:100%;height:190px;object-fit:contain;padding:12px;border-radius:14px;background:#ebedf4}
footer{margin-top:36px;display:flex;gap:22px;flex-wrap:wrap}a{color:#4736cb}
h2{font-size:17px}ul{margin:0;padding:0}li{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid #dadee8}
</style></head>
<body><h1 dir="auto">${escape(scene.name)}</h1>
<p>${scene.width} × ${scene.height} · ${frames(scene)} frames at 60 fps · ${Math.round((frames(scene) * 1000) / 60)} ms</p>
<main>${tiles.join('')}</main>
<h2>Interact · Boolean inputs</h2><ul>${rows.join('')}</ul>
<p>${proof ? 'Frame samples from ' + escape(proof.runtime) + '. Returning states and reduced motion matched the endpoints.' : 'Static artwork only. Rive runtime verification was skipped.'}</p>
<footer><a href="motion/animation.riv">Animated Rive</a><a href="motion/reduced.riv">Reduced Rive</a>
<a href="motion/Motion.tsx">React component</a><a href="scene.json">Editable scene</a><a href="manifest.json">Manifest</a></footer>
</body></html>\n`
}
