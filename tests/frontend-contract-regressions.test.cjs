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

test('evento 404 exibe erro e oculta cabeçalho e conteúdo com placeholders', async () => {
  const alert = { className: '', innerHTML: '', style: {} };
  const placeholders = [
    { label: 'status INSCRIÇÕES ABERTAS', style: {} },
    { label: 'preço 100% Gratuito', style: {} },
    { label: 'título Carregando evento...', style: {} },
    { label: 'organizador Coordenação', style: {} },
    { label: 'conteúdo do evento', style: {} },
  ];
  const requested = [];
  const hiddenSelector = [];
  const context = {
    document: {
      addEventListener() {},
      getElementById(id) { return id === 'mensagem-alerta' ? alert : null; },
      querySelector(selector) {
        assert.equal(selector, '.main');
        return {
          querySelectorAll(childrenSelector) {
            hiddenSelector.push(childrenSelector);
            return placeholders;
          },
        };
      },
    },
    window: {},
    apiFetch: async (url) => {
      requested.push(url);
      return { ok: false, status: 404 };
    },
    clearAlert() {},
  };
  vm.runInNewContext(read('eventos/detalhes-do-evento/detalhes_do_evento.js'), context);

  await context.carregarDetalhesEvento('999999');

  assert.deepEqual(requested, ['/eventos/999999/']);
  assert.equal(alert.style.display, 'block');
  assert.match(alert.innerHTML, /não foi encontrado ou não está mais disponível/);
  assert.match(alert.innerHTML, /Voltar para Explorar Eventos/);
  assert.match(hiddenSelector[0], /\.page-head/);
  assert.match(hiddenSelector[0], /#painel-gestao-organizador/);
  assert.ok(placeholders.every((node) => node.style.display === 'none'));
});

test('PATCH do perfil organizador homologado confirma atualização sem anunciar nova análise', async () => {
  const alertCalls = [];
  const updates = [];
  const requested = [];
  let usuario = {
    id: 17,
    perfil_organizador: { homologado: true, status_homologacao: 'homologado', biografia: 'Bio antiga' },
  };
  const fields = {
    id_biografia: { value: 'Bio atualizada' },
    'btn-salvar-organizador': { textContent: 'Atualizar Dados de Organizador', disabled: false },
  };
  class FormDataFixture {
    constructor() { this.values = []; }
    append(key, value) { this.values.push([key, value]); }
  }
  const context = {
    document: { addEventListener() {}, getElementById(id) { return fields[id] || null; } },
    window: { scrollTo() {} },
    FormData: FormDataFixture,
    clearAlert() {},
    showAlert(...args) { alertCalls.push(args); },
    getUser() { return usuario; },
    setUser(next) { usuario = next; updates.push(next); },
    apiFetch: async (url, options) => {
      requested.push([url, options]);
      return { ok: true, async json() { return { biografia: 'Bio atualizada' }; } };
    },
    rolarParaTopo() {},
    console,
  };
  vm.runInNewContext(read('usuarios/perfil/perfil.js'), context);
  context.carregarPerfil = async () => {};

  await context.salvarDadosOrganizador({ preventDefault() {} });

  assert.equal(requested[0][0], '/usuarios/perfil/organizador/');
  assert.equal(requested[0][1].method, 'PATCH');
  assert.equal(usuario.perfil_organizador.homologado, true);
  assert.equal(usuario.perfil_organizador.status_homologacao, 'homologado');
  assert.equal(updates.length, 1);
  assert.equal(alertCalls[0][0], 'mensagem-alerta');
  assert.match(alertCalls[0][1], /dados de organizador atualizados com sucesso/i);
  assert.match(alertCalls[0][1], /homologação foi preservada/i);
  assert.doesNotMatch(alertCalls[0][1], /aguarda homologação|em análise/i);
});

test('avatar circular centraliza iniciais horizontal e verticalmente mesmo com display inline-flex', () => {
  const css = read('sgie.css');
  const match = css.match(/^\.avatar\s*\{([^}]+)\}/m);
  assert.ok(match, 'regra .avatar deve existir em sgie.css');
  const rule = match[1];
  assert.match(rule, /display:\s*inline-flex\b/);
  assert.match(rule, /align-items:\s*center\b/);
  assert.match(rule, /justify-content:\s*center\b/);
});
