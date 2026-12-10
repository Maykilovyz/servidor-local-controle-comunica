# Roda de Palavras: Comunica com controle de joystick

## O que tem em cada pasta

- `site/`: o site Comunica, com o controle já integrado.
  - `servidor_controle.py`: liga o site em http://localhost:8000 e lê a placa pelo USB.
  - `iniciar-controle.sh`: liga tudo com um clique (servidor + navegador).
  - `controle_serial.js`: faz o site enxergar a placa como um controle
    (orientação das direções e botão "Calibrar direções").
  - `navegacao_controle.js`: navegação pela tela, roda de palavras e menu.
- `firmware/`: código do ESP32-C3 (projeto PlatformIO).
  - `versoes-antigas/`: versões anteriores do código, só para consulta.
- `backups/`: cópias de segurança feitas durante as mudanças.
- `docs/`: este arquivo e o `CONFIGURAR-GEMINI.md`.

## Ligação da placa (ESP32-C3 SuperMini)

| Joystick | Pino da placa |
|---|---|
| VRx | GPIO 0 |
| VRy | GPIO 1 |
| SW (clique) | GPIO 6 |
| +V (alimentação) | GPIO 5 |
| GND | G |

O VRx e o VRy precisam ficar nos GPIO 0 a 4, os únicos com leitura analógica.

## Como usar

1. Ligue a placa no cabo USB e deixe o joystick solto por 1 segundo
   (é quando ela mede o centro).
2. Rode `site/iniciar-controle.sh` (ou o atalho "Roda de Palavras"). Ele liga o
   servidor e abre o site.
   Sem o atalho: dentro de `site/`, rode `python3 servidor_controle.py` e abra
   http://localhost:8000 no Edge ou no Chrome.
3. O botão no canto de baixo deve mostrar "Controle conectado".
4. Para desligar, feche a janela do terminal (ou Ctrl+C).

No Linux, seu usuário precisa estar no grupo `dialout` (uma vez só):
`sudo usermod -aG dialout $USER` e depois reinicie o computador.

Se o site parecer desatualizado, aperte Ctrl+Shift+R.

## Requisitos

- Python 3 (o `servidor_controle.py` usa só a biblioteca padrão, não precisa
  instalar nada) e o Edge ou o Chrome.
- Grupo `dialout` no Linux (veja acima).
- Funciona sem internet, menos:
  - o rastreamento ocular, que baixa o `webgazer.js` da internet;
  - as sugestões do Gemini, que precisam do `server.js` (Node) e de uma chave
    (veja `CONFIGURAR-GEMINI.md`). Sem elas, a roda usa as sugestões locais.

## Gestos do controle

- Mexer o joystick: anda para o botão daquele lado da tela.
- Clique (apertar o joystick): entra na opção marcada.
- Segurar o clique 1 s: volta (nas telas comuns).
- Roda de palavras:
  - apontar para um lado escolhe a palavra daquele lado da roda;
  - empurrar e segurar 0,7 s troca entre a argola de dentro e a de fora;
  - sacudir **cima, baixo, cima, baixo** (soltando entre cada um) abre o menu
    de ações (limpar, excluir, recarregar, voltar, falar, concluir);
  - com o menu aberto, o joystick só anda pelo menu; fecha com o mesmo gesto,
    segurando o clique 1 s ou pelo botão "voltar".

## Gravar o firmware

1. Pare o servidor (feche a janela do atalho), porque só um programa pode usar
   a porta USB por vez. Feche também o Monitor Serial do VS Code.
2. Dentro de `firmware/`, rode `pio run -t upload` (ou o botão Upload do
   PlatformIO no VS Code).
3. Ligue o servidor de novo.

A placa manda linhas `J,x,y,sw` a 115200 baud (x e y de -1000 a 1000, sw 0 ou 1)
e corrige o centro sozinha quando o joystick fica solto.
