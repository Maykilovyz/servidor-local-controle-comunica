(function () {
  // O clique do joystick (SW) vira os botoes 10 (L3) e 11 (R3) do gamepad.
  // O site ja aceita esses botoes como selecionar.
  const INDICES_BOTAO_SW = [10, 11];
  const TOTAL_BOTOES = 12;

  const botoes = Array.from({ length: TOTAL_BOTOES }, () => ({ pressed: false, touched: false, value: 0 }));
  const padSerial = {
    id: 'Roda de Palavras (USB Serial)',
    index: 0,
    connected: false,
    mapping: '',
    timestamp: 0,
    axes: [0, 0, 0, 0],
    buttons: botoes,
  };

  const getGamepadsOriginal = navigator.getGamepads ? navigator.getGamepads.bind(navigator) : () => [];
  navigator.getGamepads = function () {
    const reais = Array.from(getGamepadsOriginal()).filter(Boolean);
    return padSerial.connected ? [padSerial, ...reais] : reais;
  };

  // Orientacao: como o analogico esta montado em relacao a pegada (cabo para o
  // pulso = parte de baixo do controle). trocarEixos troca X e Y da placa;
  // sinalX/sinalY invertem. Fica salva no navegador depois da calibracao.
  // Medido na placa com o cabo para o pulso: cima = +X da placa, direita = +Y.
  const ORIENTACAO_PADRAO = { trocarEixos: true, sinalX: 1, sinalY: -1 };
  const CHAVE_ORIENTACAO = 'orientacaoControleRoda';
  let orientacao = { ...ORIENTACAO_PADRAO };
  try {
    const salva = JSON.parse(localStorage.getItem(CHAVE_ORIENTACAO) || 'null');
    if (salva) orientacao = { ...ORIENTACAO_PADRAO, ...salva };
  } catch (e) {}

  let ouvinteCalibracao = null;

  function processarLinha(linha) {
    const partes = linha.trim().split(',');
    if (partes.length !== 4 || partes[0] !== 'J') return;
    const brutoX = parseInt(partes[1], 10) / 1000;
    const brutoY = parseInt(partes[2], 10) / 1000;
    const sw = partes[3] === '1';
    if (Number.isNaN(brutoX) || Number.isNaN(brutoY)) return;
    if (ouvinteCalibracao) ouvinteCalibracao(brutoX, brutoY);

    const [a, b] = orientacao.trocarEixos ? [brutoY, brutoX] : [brutoX, brutoY];
    const x = a * orientacao.sinalX;
    const y = b * orientacao.sinalY;
    padSerial.axes[0] = x;
    padSerial.axes[1] = y;
    INDICES_BOTAO_SW.forEach(i => {
      botoes[i].pressed = sw;
      botoes[i].touched = sw;
      botoes[i].value = sw ? 1 : 0;
    });
    padSerial.timestamp = performance.now();
  }

  async function conectar() {
    if (ponteAtiva) {
      alert('O controle ja esta conectado pelo servidor local.');
      return;
    }
    if (!('serial' in navigator)) {
      alert('Este navegador nao tem Web Serial. Use o Chrome ou o Edge.');
      return;
    }
    let porta;
    try {
      porta = await navigator.serial.requestPort();
      await porta.open({ baudRate: 115200 });
      await porta.setSignals({ dataTerminalReady: true, requestToSend: false });
    } catch (e) {
      alert('Nao foi possivel abrir a porta: ' + e.message + '\nFeche o Monitor Serial do VS Code e tente de novo.');
      return;
    }

    padSerial.connected = true;
    window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: padSerial }));
    window.dispatchEvent(new CustomEvent('controleserial', { detail: 'conectado' }));

    const leitor = porta.readable.pipeThrough(new TextDecoderStream()).getReader();
    let resto = '';
    try {
      while (true) {
        const { value, done } = await leitor.read();
        if (done) break;
        resto += value;
        const linhas = resto.split('\n');
        resto = linhas.pop();
        linhas.forEach(processarLinha);
      }
    } catch (e) {
      // cabo desconectado ou placa reiniciada
    } finally {
      padSerial.connected = false;
      padSerial.axes[0] = padSerial.axes[1] = 0;
      INDICES_BOTAO_SW.forEach(i => { botoes[i].pressed = false; });
      window.dispatchEvent(Object.assign(new Event('gamepaddisconnected'), { gamepad: padSerial }));
      window.dispatchEvent(new CustomEvent('controleserial', { detail: 'desconectado' }));
      try { leitor.releaseLock(); await porta.close(); } catch (e) {}
    }
  }

  // Ponte do servidor_controle.py: o servidor local le a placa e manda as
  // linhas J,x,y,sw em /controle, sem precisar escolher porta no navegador.
  let ponteAtiva = false;
  function ligarPonte() {
    if (!('EventSource' in window)) return;
    const fonte = new EventSource('/controle');
    fonte.onmessage = evento => {
      if (evento.data === '-') {
        if (ponteAtiva) {
          ponteAtiva = false;
          padSerial.connected = false;
          padSerial.axes[0] = padSerial.axes[1] = 0;
          INDICES_BOTAO_SW.forEach(i => { botoes[i].pressed = false; });
          window.dispatchEvent(Object.assign(new Event('gamepaddisconnected'), { gamepad: padSerial }));
          window.dispatchEvent(new CustomEvent('controleserial', { detail: 'desconectado' }));
        }
        return;
      }
      if (!ponteAtiva) {
        ponteAtiva = true;
        padSerial.connected = true;
        window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: padSerial }));
        window.dispatchEvent(new CustomEvent('controleserial', { detail: 'conectado' }));
      }
      processarLinha(evento.data);
    };
    // Servidor sem ponte (python3 -m http.server): para de tentar.
    fonte.onerror = () => { if (!ponteAtiva) fonte.close(); };
  }
  ligarPonte();

  window.addEventListener('controleserial', evento => {
    const btn = document.getElementById('btnConectarControle');
    if (btn) btn.textContent = evento.detail === 'conectado' ? 'Controle conectado' : 'Conectar controle (USB)';
  });

  // Calibracao: empurre 3 vezes para CIMA e 3 para a DIREITA, do jeito que
  // segura o controle. Descobre se os eixos estao trocados/invertidos.
  function calibrar() {
    if (!padSerial.connected) {
      alert('Conecte o controle antes de calibrar.');
      return;
    }
    const aviso = document.createElement('div');
    aviso.setAttribute('role', 'alertdialog');
    aviso.style.cssText = 'position:fixed;inset:0;z-index:2147483001;display:flex;align-items:center;justify-content:center;background:rgba(10,20,40,.85);color:#fff;font:600 28px system-ui,sans-serif;text-align:center;padding:24px;';
    document.body.appendChild(aviso);
    const etapas = [{ nome: 'CIMA', soma: [0, 0] }, { nome: 'DIREITA', soma: [0, 0] }];
    let etapa = 0;
    let feitos = 0;
    let pico = null;
    const mostrar = () => {
      aviso.textContent = `Segure o controle do seu jeito e empurre o joystick para ${etapas[etapa].nome} e solte (${feitos + 1} de 3)`;
    };
    mostrar();
    const anterior = { ...orientacao };
    ouvinteCalibracao = (x, y) => {
      const forca = Math.hypot(x, y);
      if (forca > 0.6) {
        if (!pico || forca > Math.hypot(pico[0], pico[1])) pico = [x, y];
      } else if (forca < 0.2 && pico) {
        etapas[etapa].soma[0] += pico[0];
        etapas[etapa].soma[1] += pico[1];
        pico = null;
        feitos += 1;
        if (feitos === 3) {
          etapa += 1;
          feitos = 0;
        }
        if (etapa < etapas.length) {
          mostrar();
          return;
        }
        ouvinteCalibracao = null;
        const [cima, direita] = etapas.map(e => e.soma);
        const eixoCima = Math.abs(cima[0]) > Math.abs(cima[1]) ? 0 : 1;
        const eixoDireita = Math.abs(direita[0]) > Math.abs(direita[1]) ? 0 : 1;
        if (eixoCima === eixoDireita) {
          orientacao = anterior;
          aviso.textContent = 'Nao deu para entender as direcoes. Tente calibrar de novo.';
        } else {
          orientacao = {
            trocarEixos: eixoCima === 0,
            sinalX: direita[eixoDireita] > 0 ? 1 : -1,
            sinalY: cima[eixoCima] < 0 ? 1 : -1,
          };
          try { localStorage.setItem(CHAVE_ORIENTACAO, JSON.stringify(orientacao)); } catch (e) {}
          aviso.textContent = 'Pronto! Direcoes calibradas.';
        }
        setTimeout(() => aviso.remove(), 1500);
      }
    };
    // Durante a calibracao o site nao navega.
    padSerial.connected = false;
    const religar = setInterval(() => {
      if (!ouvinteCalibracao) {
        clearInterval(religar);
        padSerial.connected = true;
      }
    }, 200);
  }
  window.calibrarControle = calibrar;

  function criarBotaoCalibrar() {
    const conectarBtn = document.getElementById('btnConectarControle');
    if (!conectarBtn || document.getElementById('btnCalibrarControle')) return;
    const btn = conectarBtn.cloneNode(false);
    btn.id = 'btnCalibrarControle';
    btn.textContent = 'Calibrar direções';
    btn.style.left = 'auto';
    btn.style.right = '16px';
    btn.style.display = 'none';
    btn.addEventListener('click', calibrar);
    conectarBtn.after(btn);
    window.addEventListener('controleserial', evento => {
      btn.style.display = evento.detail === 'conectado' ? '' : 'none';
    });
    if (padSerial.connected) btn.style.display = '';
  }

  window.conectarControleSerial = conectar;
  function ligarBotao() {
    const btn = document.getElementById('btnConectarControle');
    if (btn) btn.addEventListener('click', conectar);
    criarBotaoCalibrar();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', ligarBotao);
  } else {
    ligarBotao();
  }
})();
