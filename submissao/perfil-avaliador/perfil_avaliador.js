/* SGIE — submissao/perfil-avaliador/perfil_avaliador.js
 * Perfil de avaliador do usuário logado.
 * Endpoints: GET /areas/, GET /avaliadores/ (localiza o perfil do usuário), POST /avaliadores/, PATCH /avaliadores/{uuid}/
 */
(function () {
    'use strict';
    const D = window.SGIE_DOM;
    const esc = D.escapeHTML;
    let perfil = null;
    let usuario = null;
    let atribuicoesCarregadas = false;

    function badge(texto, classe) {
        const b = document.getElementById('badge-perfil-status');
        b.textContent = texto;
        b.className = `badge ${classe}`;
    }

    function erro(id, msg) {
        const el = document.getElementById(id);
        if (!el) return;
        el.textContent = msg || '';
        el.hidden = !msg;
    }

    function urlValida(v) {
        if (!v) return true;
        return Boolean(D.urlSegura(v));
    }

    async function carregar() {
        const carregando = document.getElementById('carregando-perfil');
        const form = document.getElementById('form-avaliador');
        D.renderLoading(carregando, 'Carregando perfil...');
        const [areas, avs] = await Promise.all([D.chamar('/areas/'), D.chamar('/avaliadores/')]);
        if (!areas.ok || !avs.ok) {
            D.renderError(carregando, { titulo: 'Não foi possível carregar o perfil', mensagem: areas.erro || avs.erro, tentarNovamenteFn: carregar });
            return;
        }
        carregando.innerHTML = '';
        perfil = D.extrairLista(avs.dados).find((a) => String(a.usuario) === String(usuario.id)) || null;
        const selecionadas = new Set((perfil ? perfil.areas || [] : []).map(String));
        const listaAreas = D.extrairLista(areas.dados);
        document.getElementById('lista-areas').innerHTML = listaAreas.length
            ? listaAreas.map((a) => `
                <label class="check" for="area-${esc(a.id)}">
                    <input type="checkbox" id="area-${esc(a.id)}" value="${esc(a.id)}" data-area ${selecionadas.has(String(a.id)) ? 'checked' : ''}>
                    <div><b>${esc(a.nome)}</b>${a.descricao ? `<span>${esc(a.descricao)}</span>` : ''}</div>
                </label>`).join('')
            : '<p class="muted small">Nenhuma área cadastrada pela organização.</p>';
        if (perfil) {
            document.getElementById('campo-afiliacao').value = perfil.afiliacao_institucional || '';
            document.getElementById('campo-titulacao').value = perfil.maior_titulacao || '';
            document.getElementById('campo-lattes').value = perfil.lattes_url || '';
            document.getElementById('campo-linkedin').value = perfil.linkedin_url || '';
            document.getElementById('campo-ativo').checked = perfil.ativo !== false;
            badge(perfil.ativo !== false ? 'Perfil ativo' : 'Perfil inativo', perfil.ativo !== false ? 'badge-success' : 'badge-neutral');
        } else {
            badge('Perfil ainda não criado', 'badge-warning');
        }
        form.hidden = false;
    }

    async function salvar(e) {
        e.preventDefault();
        const areasSel = Array.from(document.querySelectorAll('[data-area]:checked')).map((i) => i.value);
        const lattes = document.getElementById('campo-lattes').value.trim();
        const linkedin = document.getElementById('campo-linkedin').value.trim();
        erro('erro-areas', areasSel.length ? '' : 'Selecione ao menos uma área de atuação.');
        erro('erro-lattes', urlValida(lattes) ? '' : 'Informe uma URL começando com http:// ou https://.');
        erro('erro-linkedin', urlValida(linkedin) ? '' : 'Informe uma URL começando com http:// ou https://.');
        if (!areasSel.length || !urlValida(lattes) || !urlValida(linkedin)) return;

        const corpo = {
            areas: areasSel,
            afiliacao_institucional: document.getElementById('campo-afiliacao').value.trim(),
            maior_titulacao: document.getElementById('campo-titulacao').value,
            lattes_url: lattes,
            linkedin_url: linkedin,
            ativo: document.getElementById('campo-ativo').checked,
        };
        const btn = document.getElementById('btn-salvar-avaliador');
        btn.disabled = true;
        const r = perfil
            ? await D.chamar(`/avaliadores/${encodeURIComponent(perfil.id)}/`, 'PATCH', corpo)
            : await D.chamar('/avaliadores/', 'POST', { ...corpo, usuario: usuario.id });
        btn.disabled = false;
        if (r.ok) {
            D.showAlert('mensagem-alerta', 'Perfil de avaliador salvo.', 'success');
            window.scrollTo({ top: 0, behavior: 'smooth' });
            await carregar();
        } else {
            D.showAlert('mensagem-alerta', r.erro, 'danger');
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    }

    function configurarAbas() {
        document.querySelectorAll('[data-aba]').forEach((botao) => {
            botao.addEventListener('click', async (event) => {
                event.preventDefault();
                const aba = botao.dataset.aba;
                document.querySelectorAll('[data-aba]').forEach((item) => {
                    const ativo = item === botao;
                    item.classList.toggle('is-active', ativo);
                    if (ativo) item.setAttribute('aria-current', 'page');
                    else item.removeAttribute('aria-current');
                });
                document.getElementById('painel-aba-perfil').hidden = aba !== 'perfil';
                document.getElementById('painel-aba-atribuicoes').hidden = aba !== 'atribuicoes';
                if (aba === 'atribuicoes' && !atribuicoesCarregadas) await carregarAtribuicoes();
            });
        });
    }

    async function carregarAtribuicoes() {
        const container = document.getElementById('lista-atribuicoes');
        D.renderLoading(container, 'Carregando submissões atribuídas...');
        const r = await D.chamar('/submissoes/?minhas_atribuicoes=true');
        if (!r.ok) {
            D.renderError(container, { titulo: 'Não foi possível carregar as submissões', mensagem: r.erro, tentarNovamenteFn: carregarAtribuicoes });
            return;
        }
        const lista = D.extrairLista(r.dados);
        atribuicoesCarregadas = true;
        const contador = document.getElementById('contador-atribuicoes');
        contador.textContent = String(lista.filter((sub) => sub.atribuicao_avaliacao?.status === 'Pendente').length);
        contador.hidden = false;
        if (!lista.length) {
            D.renderEmpty(container, { titulo: 'Nenhuma submissão atribuída', mensagem: 'Quando um organizador sortear você para um trabalho, ele aparecerá aqui.' });
            return;
        }
        container.innerHTML = lista.map((sub) => {
            const atribuicao = sub.atribuicao_avaliacao || {};
            const pendente = atribuicao.status === 'Pendente';
            return `<article class="card stack">
                <div class="row between">
                    <div class="grow"><h2 class="h3">${esc(sub.titulo || 'Submissão')}</h2><p class="small muted">${esc(sub.evento_nome || 'Evento')} · ${esc(sub.area_nome || 'Área não informada')}</p></div>
                    <span class="badge ${pendente ? 'badge-warning' : 'badge-success'}">${esc(atribuicao.status_display || atribuicao.status || 'Atribuída')}</span>
                </div>
                <div class="row"><span class="small muted">Status do trabalho: ${esc(sub.status_display || sub.status || '—')}</span>${sub.autor_nome ? `<span class="small muted">Autor: ${esc(sub.autor_nome)}</span>` : ''}</div>
                ${pendente ? `<button type="button" class="btn btn-secondary btn-sm" data-abrir-avaliacao="${esc(sub.id)}"><i class="ic ic-file"></i>Abrir para avaliar</button>` : '<p class="small muted">Esta avaliação foi concluída.</p>'}
                <div data-detalhe-avaliacao="${esc(sub.id)}" hidden></div>
            </article>`;
        }).join('');
        container.querySelectorAll('[data-abrir-avaliacao]').forEach((botao) => {
            botao.addEventListener('click', () => abrirAvaliacao(botao.dataset.abrirAvaliacao));
        });
    }

    async function abrirAvaliacao(id) {
        const detalhe = Array.from(document.querySelectorAll('[data-detalhe-avaliacao]'))
            .find((item) => item.dataset.detalheAvaliacao === id);
        if (!detalhe) return;
        detalhe.hidden = false;
        D.renderLoading(detalhe, 'Carregando detalhes do trabalho...');
        const r = await D.chamar(`/submissoes/${encodeURIComponent(id)}/`);
        if (!r.ok) {
            D.renderError(detalhe, { titulo: 'Não foi possível abrir o trabalho', mensagem: r.erro });
            return;
        }
        const sub = r.dados;
        const versoes = Array.isArray(sub.versoes) ? sub.versoes : [];
        const versao = versoes[versoes.length - 1];
        const arquivo = versao?.caminho_arquivo
            ? `<a class="btn btn-secondary btn-sm" href="${esc(versao.caminho_arquivo)}" target="_blank" rel="noopener noreferrer"><i class="ic ic-download"></i>Baixar trabalho</a>`
            : '<p class="small muted">Nenhum arquivo disponível.</p>';
        const pareceres = Array.isArray(sub.avaliacoes) ? sub.avaliacoes.filter((item) => String(item.avaliador) === String(usuario.id)) : [];
        detalhe.innerHTML = `<div class="stack mt-3">
            <div class="field"><span class="label">Resumo</span><p class="small">${esc(sub.resumo || sub.abstract || 'Sem resumo informado.')}</p></div>
            ${arquivo}
            ${pareceres.length ? `<div class="alert alert-info"><div><b>Parecer já registrado</b><p class="small">${esc(pareceres[0].status_parecer_display || pareceres[0].status_parecer)} · ${esc(pareceres[0].observacoes)}</p></div></div>` : `<form class="stack" data-form-avaliacao>
                <div class="field"><label class="label" for="parecer-status-${esc(id)}">Parecer</label><select class="select" id="parecer-status-${esc(id)}" name="status_parecer" required><option value="">Selecione...</option><option value="Aprovado">Aprovado</option><option value="Necessita correção">Necessita correção</option><option value="Rejeitado">Rejeitado</option></select></div>
                <div class="field"><label class="label" for="parecer-nota-${esc(id)}">Pontuação <span class="opt">(0 a 100; obrigatória para solicitar correção)</span></label><input class="input num" id="parecer-nota-${esc(id)}" name="pontuacao" type="number" min="0" max="100" step="0.01"></div>
                <div class="field"><label class="label" for="parecer-obs-${esc(id)}">Observações</label><textarea class="textarea" id="parecer-obs-${esc(id)}" name="observacoes" required maxlength="5000"></textarea></div>
                <button class="btn btn-primary" type="submit"><i class="ic ic-check"></i>Enviar parecer</button>
            </form>`}
        </div>`;
        const form = detalhe.querySelector('[data-form-avaliacao]');
        if (form) form.addEventListener('submit', (event) => enviarAvaliacao(event, form, sub));
    }

    async function enviarAvaliacao(event, form, submissao) {
        event.preventDefault();
        const dados = new FormData(form);
        const statusParecer = dados.get('status_parecer');
        const observacoes = String(dados.get('observacoes') || '').trim();
        const pontuacao = String(dados.get('pontuacao') || '').trim();
        if (!observacoes || (statusParecer === 'Necessita correção' && !pontuacao)) {
            D.showAlert('mensagem-alerta', 'Informe as observações e, para solicitar correção, a pontuação.', 'warning');
            return;
        }
        const corpo = { submissao: submissao.id, status_parecer: statusParecer, observacoes };
        if (pontuacao) corpo.pontuacao = pontuacao;
        const botao = form.querySelector('button[type="submit"]');
        botao.disabled = true;
        const r = await D.chamar('/avaliacoes/', 'POST', corpo);
        botao.disabled = false;
        if (!r.ok) {
            D.showAlert('mensagem-alerta', r.erro, 'danger');
            return;
        }
        D.showAlert('mensagem-alerta', 'Parecer enviado com sucesso.', 'success');
        await carregarAtribuicoes();
    }

    document.addEventListener('DOMContentLoaded', () => {
        if (!window.isAuthenticated()) { window.location.href = window.resolveAppUrl('usuarios/login/login.html'); return; }
        window.atualizarCabecalhoUsuario('');
        usuario = window.SGIE_ROLES.getUsuarioLogado();
        if (!usuario || !usuario.id) {
            D.showAlert('mensagem-alerta', 'Não foi possível identificar o usuário. Entre novamente.', 'danger');
            return;
        }
        configurarAbas();
        document.getElementById('form-avaliador').addEventListener('submit', salvar);
        carregar();
    });
})();
