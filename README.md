# Servidor local Controle Comunica

O site Comunica com o controle de joystick USB (ESP32-C3) integrado, rodando
num servidor local (`http://localhost:8000`).

- `site/`: o site e o servidor (`servidor_controle.py`, `iniciar-controle.sh`).
- `firmware/`: código do ESP32-C3 (PlatformIO).
- `docs/`: instruções de uso (`LEIA-ME.md`) e descrição técnica.

Como usar: veja `docs/LEIA-ME.md`.

## Origem

Baseado no commit `09e7ee4` (28/10/2026) do JOGO-COMUNICA, "Adiciona controle
por joystick USB com roda de palavras estilo roda de armas", com as melhorias
feitas depois: gesto cima-baixo-cima-baixo para abrir o menu de ações, roda de
palavras maior, firmware com autocentro e desligamento.
