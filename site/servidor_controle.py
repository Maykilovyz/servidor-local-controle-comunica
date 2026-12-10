#!/usr/bin/env python3
"""
Servidor local do Comunica + ponte do controle USB.

Serve esta pasta em http://localhost:8000 (igual ao python3 -m http.server)
e, alem disso, le a placa em /dev/ttyACM0 e entrega as linhas J,x,y,sw
para a pagina em /controle (Server-Sent Events). Assim o site recebe o
controle sem precisar da janela de escolha de porta do navegador.

Uso, dentro da pasta do site:
    python3 servidor_controle.py
Opcional: python3 servidor_controle.py --porta /dev/ttyACM1 --http 8000
"""
import argparse
import glob
import os
import select
import termios
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ultima_linha = None
conectado = False
trava = threading.Condition()


def abrir_serial(caminho):
    fd = os.open(caminho, os.O_RDONLY | os.O_NOCTTY | os.O_NONBLOCK)
    attrs = termios.tcgetattr(fd)
    attrs[0] = 0
    attrs[1] = 0
    attrs[2] = termios.CS8 | termios.CREAD | termios.CLOCAL
    attrs[3] = 0
    attrs[4] = attrs[5] = termios.B115200
    termios.tcsetattr(fd, termios.TCSANOW, attrs)
    return fd


def escolher_porta(preferida):
    if preferida and os.path.exists(preferida):
        return preferida
    candidatas = sorted(glob.glob('/dev/serial/by-id/*Espressif*')) + sorted(glob.glob('/dev/ttyACM*'))
    return candidatas[0] if candidatas else None


def ler_placa(preferida):
    global ultima_linha, conectado
    avisou = False
    while True:
        caminho = escolher_porta(preferida)
        if not caminho:
            if not avisou:
                print('Placa nao encontrada no USB. Esperando ela ser ligada...', flush=True)
                avisou = True
            time.sleep(1)
            continue
        try:
            fd = abrir_serial(caminho)
        except OSError as erro:
            print(f'Nao consegui abrir {caminho}: {erro}', flush=True)
            time.sleep(2)
            continue
        print(f'Controle conectado em {caminho}', flush=True)
        avisou = False
        resto = b''
        try:
            while True:
                pronto, _, _ = select.select([fd], [], [], 1.0)
                if not pronto:
                    continue
                dados = os.read(fd, 4096)
                if not dados:
                    raise OSError('placa desconectada')
                resto += dados
                *linhas, resto = resto.split(b'\n')
                if any(l.strip() == b'Z' for l in linhas):
                    # A placa avisou que vai dormir (desligamento automatico).
                    print('Controle desligou (economia de bateria). Aperte o joystick para ligar.', flush=True)
                    with trava:
                        conectado = False
                        ultima_linha = None
                        trava.notify_all()
                    continue
                validas = [l.strip() for l in linhas if l.startswith(b'J,')]
                if validas:
                    with trava:
                        ultima_linha = validas[-1].decode(errors='ignore')
                        conectado = True
                        trava.notify_all()
        except OSError:
            print('Controle desconectado.', flush=True)
        finally:
            os.close(fd)
            with trava:
                conectado = False
                ultima_linha = None
                trava.notify_all()
        time.sleep(1)


class Manipulador(SimpleHTTPRequestHandler):
    def log_message(self, formato, *args):
        if not self.path.startswith('/controle'):
            super().log_message(formato, *args)

    def end_headers(self):
        # Sem cache: o navegador sempre pega a versao atual dos arquivos.
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_GET(self):
        if self.path.split('?')[0] != '/controle':
            return super().do_GET()
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.send_header('Cache-Control', 'no-cache')
        self.end_headers()
        enviada = object()
        try:
            while True:
                with trava:
                    trava.wait(timeout=1.0)
                    linha = ultima_linha
                if linha != enviada:
                    self.wfile.write(f'data: {linha or "-"}\n\n'.encode())
                    self.wfile.flush()
                    enviada = linha
        except (BrokenPipeError, ConnectionResetError):
            pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--porta', default=None, help='porta serial da placa (padrao: detecta sozinho)')
    parser.add_argument('--http', type=int, default=8000, help='porta do site (padrao 8000)')
    args = parser.parse_args()

    pasta = os.path.dirname(os.path.abspath(__file__))
    threading.Thread(target=ler_placa, args=(args.porta,), daemon=True).start()
    servidor = ThreadingHTTPServer(('127.0.0.1', args.http), partial(Manipulador, directory=pasta))
    print(f'Site em http://localhost:{args.http}  (Ctrl+C para parar)', flush=True)
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
