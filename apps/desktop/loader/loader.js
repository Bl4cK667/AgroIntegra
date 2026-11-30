// Página local do app desktop.
// - Sem endereço configurado (primeira abertura do app empacotado): pede o endereço do painel.
// - Com endereço: espera o painel responder e entra nele.
// - #config (menu AgroIntegra → Conexão com o servidor): edita o endereço.
// A validação de verdade é no Rust (src/connection.rs); aqui só exibe o resultado.
(function () {
  var invoke = window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke;
  var $ = function (id) { return document.getElementById(id); };

  var state = null; // ConnectionInfo do Rust
  var attempts = 0;
  var timer = null;
  var inFlight = false;
  var generation = 0; // invalida tentativas antigas ao trocar de tela

  function show(view) {
    $('view-wait').hidden = view !== 'wait';
    $('view-config').hidden = view !== 'config';
  }

  function fatal(message) {
    show(null);
    $('fatal').textContent = message;
    $('fatal').hidden = false;
  }

  function setStatus(text) {
    $('wait-status').lastChild.textContent = text;
  }

  // ---------- esperando o painel ----------

  function startWaiting() {
    generation += 1;
    attempts = 0;
    inFlight = false;
    clearTimeout(timer);
    show('wait');
    $('wait-url').textContent = state.url;
    // Interface embutida (Windows): não há "servidor" para mostrar a quem usa.
    $('wait-url').parentNode.hidden = state.source === 'embedded';
    $('wait-help').hidden = true;
    $('wait-help-local').hidden = !state.local;
    $('wait-help-remote').hidden = state.local;
    $('change').hidden = state.locked || !state.configurable;
    setStatus(state.source === 'embedded' ? 'Iniciando o AgroIntegra…' : 'Conectando ao painel…');
    check();
  }

  function check() {
    if (inFlight || !state || !state.url) return;
    inFlight = true;
    clearTimeout(timer);
    attempts += 1;
    var mine = generation;
    var target = state.url;
    // Tempo limite: servidor que aceita a conexão mas não responde não prende a espera.
    var controller = new AbortController();
    var abort = setTimeout(function () { controller.abort(); }, 8000);
    // no-cors: só interessa se o servidor responde (resposta opaca = no ar).
    fetch(target, { mode: 'no-cors', cache: 'no-store', signal: controller.signal })
      .then(function () {
        clearTimeout(abort);
        inFlight = false;
        if (mine !== generation) return;
        setStatus('Abrindo o painel…');
        window.location.replace(target);
      })
      .catch(function () {
        clearTimeout(abort);
        inFlight = false;
        if (mine !== generation) return;
        if (attempts >= 3) {
          setStatus('Aguardando o painel responder.');
          $('wait-help').hidden = false;
        }
        timer = setTimeout(check, attempts < 10 ? 2000 : 5000);
      });
  }

  // ---------- endereço do servidor ----------

  function openConfig() {
    // Windows: interface embutida, não existe endereço para configurar.
    if (!state.configurable) {
      if (!state.url) missingRuntime();
      return;
    }
    generation += 1;
    clearTimeout(timer);
    show('config');
    var input = $('url');
    input.value = state.url ? state.url.replace(/\/$/, '') : '';
    input.disabled = state.locked;
    $('save').disabled = state.locked;
    $('locked').hidden = !state.locked;
    $('cancel').hidden = !state.url;
    $('reset').hidden = !(state.source === 'saved' && state.buildDefault);
    setError(null);
    if (!state.locked) input.focus();
  }

  function setError(message) {
    $('url-error').textContent = message || '';
    $('url-error').hidden = !message;
    $('url-hint').hidden = !!message; // o erro já diz a regra; não repete a dica
    $('url').setAttribute('aria-invalid', message ? 'true' : 'false');
  }

  function leaveConfig() {
    if (location.hash) history.replaceState(null, '', location.pathname);
    startWaiting();
  }

  $('view-config').addEventListener('submit', function (e) {
    e.preventDefault();
    var button = $('save');
    button.disabled = true;
    invoke('connection_save', { url: $('url').value })
      .then(function (info) {
        state = info;
        leaveConfig();
      })
      .catch(function (err) {
        setError(String(err));
        $('url').focus();
      })
      .then(function () { button.disabled = state.locked; });
  });

  $('cancel').addEventListener('click', leaveConfig);
  $('reset').addEventListener('click', function () {
    invoke('connection_reset')
      .then(function (info) {
        state = info;
        if (state.url) leaveConfig();
        else openConfig();
      })
      .catch(function (err) { setError(String(err)); });
  });
  $('retry').addEventListener('click', check);
  $('change').addEventListener('click', openConfig);
  window.addEventListener('hashchange', function () {
    if (location.hash === '#config' && state) openConfig();
  });

  function missingRuntime() {
    fatal('A instalação do AgroIntegra está incompleta. Desinstale e instale o app de novo.');
  }

  // ---------- botões da janela (Windows, sem moldura nativa) ----------

  if (document.documentElement.getAttribute('data-desktop') === 'windows' && typeof invoke === 'function') {
    Array.prototype.forEach.call(document.querySelectorAll('[data-window]'), function (button) {
      button.addEventListener('click', function () {
        invoke('plugin:window|' + button.getAttribute('data-window'), { label: 'main' }).catch(function () {});
      });
    });
    document.querySelector('.window-controls').hidden = false;
  }

  // ---------- início ----------

  if (typeof invoke !== 'function') {
    fatal('Esta página só funciona dentro do app AgroIntegra.');
    return;
  }
  invoke('connection_get')
    .then(function (info) {
      state = info;
      if (!state.url || location.hash === '#config') openConfig();
      else startWaiting();
    })
    .catch(function (err) { fatal('Não foi possível ler a configuração: ' + err); });
})();
