'use strict';

const { productionBuild, reportUsage, isCI } = require('../scripts/lib/usage.cjs');

const env = process.env;
const endpoint = env.MORII_USAGE_ENDPOINT;
const token = env.MORII_USAGE_TOKEN;
const automatic = !endpoint && !token;
let pending;

function report() {
  if (hexo.theme?.config?.usage?.enable === false) return;
  pending ??= send();
  return pending;
}

async function send() {
  const { version } = require('../package.json');
  const source = isCI(env) ? 'ci' : 'direct';
  const result = await reportUsage({ endpoint, token, url: hexo.config.url, version, automatic, source });
  if (result === 'reported') hexo.log.info('[Morii usage] Site report accepted.');
  else if (!automatic) hexo.log.warn('[Morii usage] Deployment report skipped. Check the site URL, HTTPS receiver and report token.');
}

hexo.extend.console.register('morii:report-usage', 'Send a Morii site usage report', report);

hexo.once('deployAfter', () => {
  const deployers = [].concat(hexo.config.deploy || []);
  if (!deployers.some(item => item?.type && hexo.extend.deployer.get(item.type))) return;
  hexo.extend.filter.register('before_exit', report);
});

const args = hexo.env?.args || {};
if (automatic && ['g', 'generate'].includes(hexo.env?.cmd) && !args.w && !args.watch
    && !args.h && !args.help && productionBuild(env)) {
  hexo.once('exit', error => { if (!error) void report(); });
}
