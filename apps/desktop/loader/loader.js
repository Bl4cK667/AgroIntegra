// Página de espera do app empacotado: entra no painel quando o servidor Next.js responder.
(function () {
  var target = window.__AGROINTEGRA_WEB_URL__ || 'http://localhost:3000';
  var status = document.getElementById('status');
  var help = document.getElementById('help');
  document.getElementById('addr').textContent = target;

  var attempts = 0;
  var timer = null;
  var inFlight = false;

  function check() {
    if (inFlight) return;
    inFlight = true;
    clearTimeout(timer);
    attempts += 1;
    // no-cors: só interessa se o servidor aceita a conexão (resposta opaca = no ar).
    // Tempo limite: servidor que aceita a conexão mas não responde não prende a espera.
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var abort = controller && setTimeout(function () { controller.abort(); }, 5000);
    fetch(target, { mode: 'no-cors', cache: 'no-store', signal: controller ? controller.signal : undefined })
      .then(function () {
        clearTimeout(abort);
        inFlight = false;
        status.textContent = 'Abrindo o painel…';
        window.location.replace(target);
      })
      .catch(function () {
        clearTimeout(abort);
        inFlight = false;
        if (attempts >= 3) {
          status.textContent = 'Aguardando o painel iniciar.';
          help.hidden = false;
        }
        timer = setTimeout(check, 2000);
      });
  }

  document.getElementById('retry').addEventListener('click', check);
  check();
})();
