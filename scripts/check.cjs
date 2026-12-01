const fs = require('node:fs');
const vm = require('node:vm');
const manifest = JSON.parse(fs.readFileSync('manifest.json','utf8'));
for (const file of ['background.js','rules.js','adapter.js','content.js','page-client.js','panel.js']) {
  new vm.Script(fs.readFileSync(file,'utf8'),{filename:file});
  console.log('Syntax OK:',file);
}
for (const file of [manifest.background.service_worker,manifest.side_panel.default_path,...manifest.content_scripts.flatMap(x=>x.js),...Object.values(manifest.icons)]) {
  if (!fs.existsSync(file)) throw new Error(`Missing extension file: ${file}`);
}
console.log('Manifest OK');
