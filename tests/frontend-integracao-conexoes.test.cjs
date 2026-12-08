const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('select de avaliador limita rótulo e preserva áreas completas no título', async () => {
  const listeners = {};
  const button = { addEventListener(event, listener) { listeners[event] = listener; } };
  let formulario;
  const candidato = {
    id: 7,
    usuario_nome: 'Avaliadora de Teste',
    areas_nomes: ['Ciências Agrárias', 'Educação e Tecnologias', 'Engenharia de Sistemas', 'Saúde Coletiva'],
    ativo: true,
  };
  const calls = [];
  const dom = {
    escapeHTML: String,
    extrairLista: (value) => value,
    renderLoading() {},
    renderEmpty() {},
    async chamar(url, method) {
      calls.push([url, method]);
      if (url.startsWith('/avaliadores-evento/')) return { ok: true, dados: [] };
      if (url === '/avaliadores/') return { ok: true, dados: [candidato] };
      throw new Error(`Chamada inesperada: ${url}`);
    },
    async formulario(options) { formulario = options; return null; },
  };
  const context = {
    window: { SGIE_DOM: dom, SGIE_GESTAO: { async iniciar() { return { id: 5 }; } } },
    document: {
      addEventListener(event, listener) { listeners[event] = listener; },
      getElementById(id) { return id === 'btn-vincular-avaliador' ? button : { innerHTML: '' }; },
    },
    encodeURIComponent,
  };
  vm.runInNewContext(read('eventos/avaliadores/avaliadores.js'), context);
  await listeners.DOMContentLoaded();
  await listeners.click();

  const option = formulario.campos[0].opcoes[0];
  assert.equal(option.valor, candidato.id);
  assert.ok(option.rotulo.length <= 68);
  assert.match(option.rotulo, /\(\+2\)/);
  assert.equal(option.titulo, `${candidato.usuario_nome} — ${candidato.areas_nomes.join(', ')}`);
  assert.ok(calls.every(([, method]) => method !== 'POST'));
});

test('preview de foto e banner alterna imagem, iniciais e ação de remover', () => {
  const elements = Object.fromEntries(
    ['foto-preview', 'foto-iniciais', 'foto-check', 'foto-badge', 'btn-remover-foto', 'banner-preview']
      .map((id) => [id, { style: {}, hidden: true, removeAttribute(name) { delete this[name]; } }])
  );
  const context = {
    document: { addEventListener() {}, getElementById(id) { return elements[id] || null; } },
  };
  vm.runInNewContext(read('usuarios/perfil/perfil.js'), context);

  context.definirFoto('blob:foto-qa');
  context.definirBanner('blob:banner-qa');
  assert.equal(elements['foto-preview'].src, 'blob:foto-qa');
  assert.equal(elements['foto-preview'].style.display, 'block');
  assert.equal(elements['foto-iniciais'].style.display, 'none');
  assert.equal(elements['btn-remover-foto'].style.display, 'inline-flex');
  assert.equal(elements['banner-preview'].style.display, 'block');

  context.definirFoto(null);
  context.definirBanner(null);
  assert.equal(elements['foto-preview'].hidden, true);
  assert.equal(elements['foto-iniciais'].style.display, 'inline-flex');
  assert.equal(elements['btn-remover-foto'].style.display, 'none');
  assert.equal(elements['banner-preview'].hidden, true);
});

class FakeElement {
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.style = {};
    this.value = '';
    this.checked = false;
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  appendChild(child) { this.children.push(child); return child; }
  replaceChildren(...children) { this.children = children; }
  addEventListener(event, listener) { this.listeners[event] = listener; }
  querySelector(selector) {
    const tag = selector.toUpperCase();
    const visit = (node) => node.children.find((child) => child.tagName === tag || visit(child));
    return visit(this) || null;
  }
  scrollIntoView() {}
}

async function executarPixMockado(gatewayNome) {
  const elements = {};
  const listeners = {};
  const requests = [];
  const radio = new FakeElement('input');
  radio.value = 'pix';
  const code = '000201 MOCK PIX +?=';
  const response = (data) => ({ ok: true, async json() { return data; } });
  const document = {
    addEventListener(event, listener) { listeners[event] = listener; },
    getElementById(id) { return elements[id] ||= new FakeElement(); },
    querySelector() { return radio; },
    querySelectorAll() { return [radio]; },
    createElement(tag) { return new FakeElement(tag); },
  };
  document.getElementById('aceite-termos').checked = true;
  const apiFetch = async (url, options = {}) => {
    requests.push([url, options]);
    if (url === '/eventos/1/') return response({ id: 1, nome: 'Evento QA', e_gratuito: false, preco: '20.00' });
    if (url === '/usuarios/perfil/') return response({ nome_completo: 'Pessoa QA', email: 'qa@example.test' });
    if (url === '/inscricoes/2/') return response({ id: 2, evento: 1, status: 'pendente_pagamento' });
    if (url === '/cobrancas/') return response([{ id: 9, inscricao: 2, status: 'PENDENTE', valor_final: '20.00' }]);
    if (url === '/cobrancas/9/pagar/') return response({ id: 10, status: 'PROCESSANDO', gateway_nome: gatewayNome, qr_code_pix: code });
    throw new Error(`Chamada inesperada: ${url}`);
  };
  const context = {
    document,
    window: { location: { search: '?evento=1&inscricao=2' } },
    URLSearchParams,
    encodeURIComponent,
    apiFetch,
    isAuthenticated: () => true,
    atualizarCabecalhoUsuario() {},
    formatarMoeda: (value) => `R$ ${Number(value).toFixed(2)}`,
    formatarData: String,
    console,
  };
  vm.runInNewContext(read('pagamentos/pagamento.js'), context);
  await listeners.DOMContentLoaded();
  const button = document.getElementById('btn-ir-pagamento');
  assert.equal(button.disabled, false);
  await button.listeners.click();

  const payRequest = requests.find(([url]) => url === '/cobrancas/9/pagar/');
  assert.equal(payRequest[1].method, 'POST');
  assert.deepEqual(JSON.parse(payRequest[1].body), { metodo: 'PIX', aceite_termos: true });
  assert.equal(requests.some(([url, options]) => url === '/cobrancas/' && options.method === 'POST'), false);

  const details = document.getElementById('area-detalhes-pagamento');
  const walk = (node) => [node, ...node.children.flatMap(walk)];
  const rendered = walk(details);
  const copyCode = rendered.find((node) => node.attributes.id === 'pix-copia-cola');
  assert.equal(copyCode.value, code);
  return { rendered, code, details };
}

test('PIX simulado exibe QR de teste, código e mantém aceite explícito', async () => {
  const { rendered, code } = await executarPixMockado('GatewaySimulado');
  const image = rendered.find((node) => node.tagName === 'IMG');
  assert.ok(image);
  assert.equal(image.attributes.alt, 'QR Code PIX de teste');
  assert.match(image.attributes.src, new RegExp(encodeURIComponent(code).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.ok(rendered.some((node) => /não aceita pagamento real/i.test(node.textContent || '')));
});

test('PIX de outro gateway conserva código sem enviar payload ao gerador externo', async () => {
  const { rendered, code } = await executarPixMockado('GatewayReal');
  assert.equal(rendered.some((node) => node.tagName === 'IMG'), false);
  assert.equal(rendered.find((node) => node.attributes.id === 'pix-copia-cola').value, code);
});

test('PIX simulado oferece cópia do código quando a imagem externa falha', async () => {
  const { rendered, details, code } = await executarPixMockado('GatewaySimulado');
  const image = rendered.find((node) => node.tagName === 'IMG');
  image.listeners.error();
  const walk = (node) => [node, ...node.children.flatMap(walk)];
  assert.equal(walk(details).some((node) => node.tagName === 'IMG'), false);
  assert.ok(walk(details).some((node) => /Imagem do QR Code indisponível/.test(node.textContent || '')));
  assert.equal(walk(details).find((node) => node.attributes.id === 'pix-copia-cola').value, code);
});

test('rotas e chamadas de certificados não permanecem no frontend', () => {
  for (const file of [
    'pagamentos/certificados.html',
    'pagamentos/certificados.js',
    'pagamentos/validar-certificado.html',
    'pagamentos/validar_certificado.js',
  ]) assert.equal(fs.existsSync(path.join(root, file)), false, file);

  const files = [];
  const visit = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory() && !['.git', 'tests', 'assets'].includes(entry.name)) visit(path.join(dir, entry.name));
      else if (entry.isFile() && /\.(?:html|js)$/.test(entry.name)) files.push(path.join(dir, entry.name));
    }
  };
  visit(root);
  const references = files.filter((file) => /certificad|certificac/i.test(fs.readFileSync(file, 'utf8')));
  assert.deepEqual(references, []);
  assert.match(read('shared/layout.js'), /pagamentos\/reembolsos\.html/);
  assert.match(read('pagamentos/pagamento.js'), /pagamentos\/comprovante\.html/);
});
