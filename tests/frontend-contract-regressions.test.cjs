const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('criação de evento exige autenticação, sem exigir homologação', () => {
  const usuario = { id: 'fixture-1', is_organizador: false };
  const context = {
    window: { isAuthenticated: () => true, getUser: () => usuario },
    document: { addEventListener() {} }
  };
  vm.runInNewContext(read('shared/roles.js'), context);

  assert.equal(context.window.SGIE_ROLES.podeCriarEvento(usuario), true);
  context.window.isAuthenticated = () => false;
  assert.equal(context.window.SGIE_ROLES.podeCriarEvento(usuario), false);
  assert.match(read('eventos/cadastrar-evento/cadastrar_evento.js'), /podeCriarEvento\(usuario\)/);
});

test('inscrição promovida para pendente de pagamento oferece CTA com os IDs da inscrição e evento', () => {
  const source = read('inscricao/minhas-inscricoes/minhas_inscricoes.js');
  assert.match(source, /insc\.status === 'pendente_pagamento'/);
  assert.match(source, /pagamentos\/pagamento\.html\?\$\{paramsPagamento\.toString\(\)\}/);
  assert.match(source, /inscricao: String\(insc\.id\)/);
  assert.match(source, /evento: String\(insc\.evento\.id \|\| insc\.evento\)/);
});

test('comprovante em Minhas inscrições usa endpoint autenticado e trata 404', async () => {
  const requested = [];
  const alerts = [];
  let closed = false;
  const context = {
    URL,
    encodeURIComponent,
    document: {
      addEventListener() {},
      createElement() { return { click() {}, remove() {} }; },
      body: { appendChild() {} }
    },
    window: { open() { return { opener: {}, close() { closed = true; } }; }, setTimeout() {} },
    apiFetch: async (url) => { requested.push(url); return { ok: false, status: 404 }; },
    showAlert: (_id, message) => alerts.push(message)
  };
  vm.runInNewContext(read('inscricao/minhas-inscricoes/minhas_inscricoes.js'), context);
  await context.abrirComprovanteInscricao(42);

  assert.deepEqual(requested, ['/inscricoes/42/comprovante/']);
  assert.equal(closed, true);
  assert.match(alerts[0], /Comprovante não encontrado/);
  assert.doesNotMatch(read('inscricao/minhas-inscricoes/minhas_inscricoes.js'), /href="\$\{insc\.comprovante\}"/);
});

test('consulta de participantes busca comprovante pela rota autenticada, sem expor /media/', () => {
  const source = read('inscricao/consulta-de-participantes/consulta_participantes.js');
  assert.match(source, /apiFetch\(\s*`\/inscricoes\/\$\{encodeURIComponent\(inscricaoId\)\}\/comprovante\/`/);
  assert.match(source, /data-comprovante-inscricao/);
  assert.doesNotMatch(source, /href="\$\{window\.SGIE_DOM\.escapeHTML\(comprovanteUrl\)\}"/);
});
